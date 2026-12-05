// Basic RTF reader: paragraphs, bold/italic/underline/strike, super/subscript, font size, colours, fonts, alignment,
// line breaks, tabs, page breaks, hyperlinks (HYPERLINK fields), simple tables and PNG/JPEG pictures.
import { bytesToDataUrl, Marks } from "./dom";
import type { Align, Block, Cell, Para, Run } from "./model";

type St = { b: boolean; i: boolean; u: boolean; s: boolean; sup: boolean; sub: boolean; size: number; color: number; bg: number; font: number; uc: number; skip: boolean; dest: string };
const CP1252: Record<number, number> = {
  0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021, 0x88: 0x2c6, 0x89: 0x2030, 0x8a: 0x160, 0x8b: 0x2039, 0x8c: 0x152,
  0x8e: 0x17d, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014, 0x98: 0x2dc, 0x99: 0x2122, 0x9a: 0x161, 0x9b: 0x203a,
  0x9c: 0x153, 0x9e: 0x17e, 0x9f: 0x178,
};
const SKIP_DEST = new Set(["fonttbl", "colortbl", "stylesheet", "info", "header", "footer", "headerl", "headerr", "headerf", "footerl", "footerr", "footerf", "footnote", "pict", "object", "themedata", "colorschememapping", "latentstyles", "datastore", "xmlnstbl", "listtable", "listoverridetable", "rsidtbl", "generator", "fldinst", "listtext", "pntext", "pntxta", "pntxtb", "bkmkstart", "bkmkend", "mmathPr", "filetbl", "revtbl", "userprops", "pgdsctbl", "shppict", "nonshppict", "wgrffmtfilter", "fldrslt"]);

export function readRtf(src: string): Block[] {
  if (!/^\s*\{\\rtf/.test(src)) throw new Error("not-rtf");
  const fonts = new Map<number, string>();
  const colors: (string | null)[] = [];
  const out: Block[] = [];
  let st: St = { b: false, i: false, u: false, s: false, sup: false, sub: false, size: 24, color: 0, bg: 0, font: -1, uc: 1, skip: false, dest: "" };
  const stack: St[] = [];
  let para: Para = { k: "p", style: "p", runs: [] };
  let align: Align | undefined;
  let inTable = false;
  let row: Cell[] = [];
  let rows: Cell[][] = [];
  let cellBlocks: Block[] = [];
  let skipChars = 0;
  // destination buffers
  let fontBuf = "";
  let fontNum = -1;
  let colorBuf: [number, number, number] = [0, 0, 0];
  let colorSet = false;
  let instBuf = "";
  let linkHref: string | null = null;
  let linkDepth = -1;
  let pict = "";
  let pictType = "";
  let pictW = 0;

  const marks = (): Marks => {
    const m: Marks = {};
    if (st.b) m.b = true;
    if (st.i) m.i = true;
    if (st.u) m.u = true;
    if (st.s) m.s = true;
    if (st.sup) m.sup = true;
    if (st.sub) m.sub = true;
    if (st.size !== 24) m.size = st.size / 2;
    const c = colors[st.color];
    if (c && c !== "#000000") m.color = c;
    const bg = colors[st.bg];
    if (bg && bg !== "#ffffff" && st.bg) m.bg = bg;
    const f = fonts.get(st.font);
    if (f && st.font !== 0) m.font = f;
    if (linkHref) m.href = linkHref;
    return m;
  };
  const addText = (t: string) => {
    if (st.skip || !t) return;
    if (st.dest === "fonttbl") {
      fontBuf += t;
      return;
    }
    if (st.dest === "fldinst") {
      instBuf += t;
      return;
    }
    if (st.dest === "pict") {
      pict += t.replace(/[^0-9a-f]/gi, "");
      return;
    }
    const m = marks();
    const last = para.runs[para.runs.length - 1];
    if (last && "text" in last && JSON.stringify(last.m) === JSON.stringify(m)) last.text += t;
    else para.runs.push({ text: t, m });
  };
  const endPara = () => {
    if (align) para.align = align;
    if (!inTable && rows.length) {
      out.push({ k: "table", rows });
      rows = [];
    }
    (inTable ? cellBlocks : out).push(para);
    para = { k: "p", style: "p", runs: [] };
  };
  const finishPict = () => {
    if (pict && (pictType === "png" || pictType === "jpeg")) {
      const bytes = new Uint8Array(pict.length / 2);
      for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(pict.substr(i * 2, 2), 16);
      const r: Run = { img: { src: bytesToDataUrl(bytes, pictType === "png" ? "image/png" : "image/jpeg"), w: pictW ? Math.round(pictW / 15) : undefined } };
      para.runs.push(r);
    }
    pict = "";
    pictType = "";
    pictW = 0;
  };

  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (ch === "{") {
      stack.push({ ...st });
      i++;
      continue;
    }
    if (ch === "}") {
      const was = st;
      if (was.dest === "fonttbl" && fontNum >= 0 && fontBuf) {
        fonts.set(fontNum, fontBuf.replace(/;$/, "").trim());
        fontBuf = "";
      }
      if (was.dest === "pict" && (stack[stack.length - 1]?.dest ?? "") !== "pict") finishPict();
      if (was.dest === "fldinst" && (stack[stack.length - 1]?.dest ?? "") !== "fldinst") {
        const hm = /HYPERLINK\s+"([^"]+)"/i.exec(instBuf);
        if (hm) {
          linkHref = hm[1];
          linkDepth = stack.length - 1;
        }
        instBuf = "";
      }
      st = stack.pop() ?? st;
      if (linkHref && stack.length < linkDepth) {
        linkHref = null;
        linkDepth = -1;
      }
      i++;
      continue;
    }
    if (ch === "\\") {
      const nx = src[i + 1];
      if (nx === "\\" || nx === "{" || nx === "}") {
        addText(nx);
        i += 2;
        continue;
      }
      if (nx === "'") {
        const code = parseInt(src.substr(i + 2, 2), 16);
        i += 4;
        if (skipChars > 0) {
          skipChars--;
          continue;
        }
        addText(String.fromCharCode(CP1252[code] ?? code));
        continue;
      }
      if (nx === "*") {
        st.dest = st.dest || "*";
        st.skip = true;
        i += 2;
        continue;
      }
      if (nx === "~") {
        addText("\u00a0");
        i += 2;
        continue;
      }
      if (nx === "-" || nx === "_") {
        if (nx === "_") addText("-");
        i += 2;
        continue;
      }
      if (nx === "\n" || nx === "\r") {
        endPara();
        i += 2;
        continue;
      }
      const m = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(src.slice(i, i + 40));
      if (!m) {
        i++;
        continue;
      }
      i += m[0].length;
      const word = m[1];
      const arg = m[2] != null ? parseInt(m[2]) : null;
      const onOff = arg === null || arg !== 0;
      if (SKIP_DEST.has(word)) {
        st.dest = word;
        st.skip = !["fonttbl", "fldinst", "pict", "fldrslt", "colortbl"].includes(word);
        if (word === "fldrslt") st.skip = false;
        if (word === "fldinst" || word === "pict") st.skip = false;
        if (word === "colortbl") {
          st.skip = false;
          colorSet = false;
        }
        continue;
      }
      if (st.dest === "colortbl") {
        if (word === "red") (colorBuf[0] = arg ?? 0), (colorSet = true);
        else if (word === "green") (colorBuf[1] = arg ?? 0), (colorSet = true);
        else if (word === "blue") (colorBuf[2] = arg ?? 0), (colorSet = true);
        continue;
      }
      if (st.dest === "pict") {
        if (word === "pngblip") pictType = "png";
        else if (word === "jpegblip") pictType = "jpeg";
        else if (word === "picwgoal") pictW = arg ?? 0;
        else if (word === "bin") i += arg ?? 0;
        continue;
      }
      if (st.dest === "fonttbl") {
        if (word === "f") {
          if (fontNum >= 0 && fontBuf) fonts.set(fontNum, fontBuf.replace(/;$/, "").trim());
          fontNum = arg ?? 0;
          fontBuf = "";
        }
        continue;
      }
      if (st.skip) {
        if (word === "bin") i += arg ?? 0;
        continue;
      }
      switch (word) {
        case "par":
          endPara();
          break;
        case "line":
          para.runs.push({ br: true });
          break;
        case "tab":
          addText("\t");
          break;
        case "page":
          if (para.runs.length) endPara();
          out.push({ k: "pb" });
          break;
        case "pard":
          align = undefined;
          inTable = false;
          break;
        case "ql":
          align = undefined;
          break;
        case "qc":
          align = "center";
          break;
        case "qr":
          align = "right";
          break;
        case "qj":
          align = "justify";
          break;
        case "plain":
          Object.assign(st, { b: false, i: false, u: false, s: false, sup: false, sub: false, size: 24, color: 0, bg: 0, font: -1 });
          break;
        case "b":
          st.b = onOff;
          break;
        case "i":
          st.i = onOff;
          break;
        case "ul":
          st.u = onOff;
          break;
        case "ulnone":
          st.u = false;
          break;
        case "strike":
        case "striked":
          st.s = onOff;
          break;
        case "super":
          st.sup = onOff;
          st.sub = false;
          break;
        case "sub":
          st.sub = onOff;
          st.sup = false;
          break;
        case "nosupersub":
          st.sup = st.sub = false;
          break;
        case "fs":
          st.size = arg ?? 24;
          break;
        case "cf":
          st.color = arg ?? 0;
          break;
        case "highlight":
        case "cb":
        case "chcbpat":
          st.bg = arg ?? 0;
          break;
        case "f":
          st.font = arg ?? 0;
          break;
        case "uc":
          st.uc = arg ?? 1;
          break;
        case "u": {
          let cp = arg ?? 0;
          if (cp < 0) cp += 65536;
          addText(String.fromCharCode(cp));
          skipChars = st.uc;
          break;
        }
        case "emdash":
          addText("\u2014");
          break;
        case "endash":
          addText("\u2013");
          break;
        case "bullet":
          addText("\u2022");
          break;
        case "lquote":
          addText("\u2018");
          break;
        case "rquote":
          addText("\u2019");
          break;
        case "ldblquote":
          addText("\u201c");
          break;
        case "rdblquote":
          addText("\u201d");
          break;
        case "intbl":
          inTable = true;
          break;
        case "cell": {
          if (para.runs.length || !cellBlocks.length) endPara();
          row.push({ blocks: cellBlocks.length ? cellBlocks : [{ k: "p", style: "p", runs: [] }], cs: 1, rs: 1 });
          cellBlocks = [];
          break;
        }
        case "row":
          if (row.length) rows.push(row);
          row = [];
          break;
      }
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      i++;
      continue;
    }
    // plain text run
    let j = i;
    while (j < n && !"\\{}\r\n".includes(src[j])) j++;
    let t = src.slice(i, j);
    if (st.dest === "colortbl") {
      for (const c of t) if (c === ";") {
        colors.push(colorSet ? "#" + colorBuf.map((x) => x.toString(16).padStart(2, "0")).join("") : null);
        colorBuf = [0, 0, 0];
        colorSet = false;
      }
      i = j;
      continue;
    }
    if (skipChars > 0) {
      const k = Math.min(skipChars, t.length);
      t = t.slice(k);
      skipChars -= k;
    }
    addText(t);
    i = j;
  }
  if (para.runs.length) endPara();
  if (rows.length) out.push({ k: "table", rows });
  return out;
}
