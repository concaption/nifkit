// Vector grayscale for the pdf-5 pack: rewrites colour operators in content streams (pages,
// form XObjects, annotation appearances) and converts simple images. No DOM; a JPEG decoder
// can be injected by the browser UI. Anything that cannot be converted is counted and reported.
import type { PDFDocument } from "pdf-lib";
import type { PDFArray as TArr, PDFDict as TDict, PDFNumber as TNum, PDFRef as TRef, PDFRawStream as TRaw } from "pdf-lib";

type Tok = { s: number; e: number; kind: "num" | "name" | "op" | "other"; v: string };

const WS = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set("()<>[]{}/%".split("").map((c) => c.charCodeAt(0)));

/** Tokenize a content stream (latin1 string). Inline image data is skipped as one "other" token. */
export function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  const len = src.length;
  let i = 0;
  while (i < len) {
    const c = src.charCodeAt(i);
    if (WS.has(c)) {
      i++;
      continue;
    }
    const s = i;
    if (c === 37) {
      // comment
      while (i < len && src[i] !== "\n" && src[i] !== "\r") i++;
      continue;
    }
    if (c === 40) {
      // literal string with nesting and escapes
      let depth = 0;
      for (; i < len; i++) {
        const ch = src[i];
        if (ch === "\\") i++;
        else if (ch === "(") depth++;
        else if (ch === ")" && --depth === 0) {
          i++;
          break;
        }
      }
      out.push({ s, e: i, kind: "other", v: "" });
      continue;
    }
    if (c === 60) {
      if (src[i + 1] === "<") {
        out.push({ s, e: i + 2, kind: "other", v: "<<" });
        i += 2;
        continue;
      }
      const j = src.indexOf(">", i);
      i = j < 0 ? len : j + 1;
      out.push({ s, e: i, kind: "other", v: "" });
      continue;
    }
    if (c === 62 && src[i + 1] === ">") {
      out.push({ s, e: i + 2, kind: "other", v: ">>" });
      i += 2;
      continue;
    }
    if (c === 91 || c === 93 || c === 123 || c === 125) {
      out.push({ s, e: i + 1, kind: "other", v: src[i] });
      i++;
      continue;
    }
    if (c === 47) {
      i++;
      while (i < len && !WS.has(src.charCodeAt(i)) && !DELIM.has(src.charCodeAt(i))) i++;
      out.push({ s, e: i, kind: "name", v: src.slice(s + 1, i) });
      continue;
    }
    while (i < len && !WS.has(src.charCodeAt(i)) && !DELIM.has(src.charCodeAt(i))) i++;
    if (i === s) {
      i++;
      continue;
    }
    const word = src.slice(s, i);
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) out.push({ s, e: i, kind: "num", v: word });
    else {
      out.push({ s, e: i, kind: "op", v: word });
      if (word === "ID") {
        // Inline image data: skip to "EI" surrounded by whitespace.
        let j = i + 1;
        for (; j < len - 1; j++) if (src[j] === "E" && src[j + 1] === "I" && WS.has(src.charCodeAt(j - 1)) && (j + 2 >= len || WS.has(src.charCodeAt(j + 2)))) break;
        out.push({ s: i, e: j, kind: "other", v: "" });
        i = j;
      }
    }
  }
  return out;
}

const lum = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;
const cmykGray = (c: number, m: number, y: number, k: number) => Math.max(0, Math.min(1, 1 - Math.min(1, lum(c, m, y) + k)));
const f = (v: number) => String(+Math.max(0, Math.min(1, v)).toFixed(4));

export type GrayStats = { ops: number; images: number; indexed: number; streams: number; leftShadings: number; leftPatterns: number; leftSpot: number; leftImages: number; leftInline: number };

export const emptyStats = (): GrayStats => ({ ops: 0, images: 0, indexed: 0, streams: 0, leftShadings: 0, leftPatterns: 0, leftSpot: 0, leftImages: 0, leftInline: 0 });

/**
 * Rewrite colour operators in one content stream. `space(name)` resolves a colour space
 * resource name to "gray" | "rgb" | "cmyk" | "pattern" | "spot" | "other".
 */
export function grayContent(src: string, space: (name: string) => string, st: GrayStats) {
  const toks = tokenize(src);
  const edits: { s: number; e: number; text: string }[] = [];
  let fill = "gray",
    stroke = "gray";
  const stack: [string, string][] = [];
  let operands: Tok[] = [];
  for (const t of toks) {
    if (t.kind !== "op") {
      operands.push(t);
      continue;
    }
    const nums = operands.filter((o) => o.kind === "num").map((o) => +o.v);
    const from = operands.length ? operands[0].s : t.s;
    const rep = (text: string) => {
      edits.push({ s: from, e: t.e, text });
      st.ops++;
    };
    switch (t.v) {
      case "q":
        stack.push([fill, stroke]);
        break;
      case "Q":
        [fill, stroke] = stack.pop() ?? ["gray", "gray"];
        break;
      case "rg":
      case "RG":
        if (nums.length === 3) rep(`${f(lum(nums[0], nums[1], nums[2]))} ${t.v === "rg" ? "g" : "G"}`);
        if (t.v === "rg") fill = "gray";
        else stroke = "gray";
        break;
      case "k":
      case "K":
        if (nums.length === 4) rep(`${f(cmykGray(nums[0], nums[1], nums[2], nums[3]))} ${t.v === "k" ? "g" : "G"}`);
        if (t.v === "k") fill = "gray";
        else stroke = "gray";
        break;
      case "g":
      case "G":
        if (t.v === "g") fill = "gray";
        else stroke = "gray";
        break;
      case "cs":
      case "CS": {
        const name = operands.find((o) => o.kind === "name")?.v ?? "";
        const kind = name === "DeviceRGB" || name === "CalRGB" ? "rgb" : name === "DeviceCMYK" ? "cmyk" : name === "DeviceGray" || name === "CalGray" ? "gray" : name === "Pattern" ? "pattern" : space(name);
        let eff = kind;
        if (kind === "rgb" || kind === "cmyk") {
          rep(`/DeviceGray ${t.v}`);
          eff = kind === "rgb" ? "rgb>gray" : "cmyk>gray";
        }
        if (t.v === "cs") fill = eff;
        else stroke = eff;
        break;
      }
      case "sc":
      case "scn":
      case "SC":
      case "SCN": {
        const cur = t.v === "sc" || t.v === "scn" ? fill : stroke;
        const op = t.v.toLowerCase() === t.v ? "sc" : "SC";
        if (cur === "rgb>gray" && nums.length >= 3) rep(`${f(lum(nums[0], nums[1], nums[2]))} ${op}`);
        else if (cur === "cmyk>gray" && nums.length >= 4) rep(`${f(cmykGray(nums[0], nums[1], nums[2], nums[3]))} ${op}`);
        else if (cur === "pattern" && operands.some((o) => o.kind === "name")) st.leftPatterns++;
        else if (cur === "spot") st.leftSpot++;
        break;
      }
      case "sh":
        st.leftShadings++;
        break;
      case "BI":
        break;
      case "ID": {
        // Gray inline images (/CS /G or /DeviceGray) are fine; anything else is left as is.
        const dict = operands.map((o) => o.v).join(" ");
        if (!/\b(G|DeviceGray)\b/.test(dict) && !/\b(IM|ImageMask)\b/.test(dict)) st.leftInline++;
        break;
      }
    }
    operands = [];
  }
  if (!edits.length) return null;
  let out = "",
    pos = 0;
  for (const e of edits) {
    out += src.slice(pos, e.s) + e.text;
    pos = e.e;
  }
  return out + src.slice(pos);
}

export type JpegDecoder = (jpeg: Uint8Array) => Promise<{ w: number; h: number; rgba: Uint8ClampedArray } | null>;

const toStr = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return s;
};
const toBytes = (s: string) => {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255;
  return b;
};

/** Convert a whole document to grayscale in place (vector where possible). */
export async function grayscaleVector(doc: PDFDocument, decodeJpeg?: JpegDecoder, onProgress?: (n: number, total: number) => void) {
  const L = await import("pdf-lib");
  const { PDFName, PDFDict, PDFArray, PDFRawStream, PDFRef, PDFNumber, PDFString, PDFHexString, decodePDFRawStream } = L;
  const st = emptyStats();
  const ctx = doc.context;
  const doneStreams = new Set<string>();
  const doneImages = new Set<string>();

  const nameOf = (v: unknown): string => (v instanceof PDFName ? v.decodeText() : "");
  const kindOfCs = (v: unknown, depth = 0): string => {
    if (depth > 5) return "other";
    if (v instanceof PDFRef) v = ctx.lookup(v);
    if (v instanceof PDFName) {
      const n = v.decodeText();
      return n === "DeviceRGB" ? "rgb" : n === "DeviceCMYK" ? "cmyk" : n === "DeviceGray" ? "gray" : n === "Pattern" ? "pattern" : "other";
    }
    if (v instanceof PDFArray && v.size()) {
      const h = nameOf(v.lookup(0));
      if (h === "ICCBased") {
        const s = v.lookup(1);
        const nn = s instanceof PDFRawStream ? s.dict.lookup(PDFName.of("N")) : null;
        const N = nn instanceof PDFNumber ? nn.asNumber() : 0;
        return N === 1 ? "gray" : N === 3 ? "rgb" : N === 4 ? "cmyk" : "other";
      }
      if (h === "CalRGB") return "rgb";
      if (h === "CalGray") return "gray";
      if (h === "Pattern") return "pattern";
      if (h === "Separation" || h === "DeviceN") return "spot";
      if (h === "Indexed") return "indexed";
    }
    return "other";
  };

  const decodedContents = (s: TRaw) => {
    const filter = s.dict.lookup(PDFName.of("Filter"));
    if (!filter) return s.contents;
    return decodePDFRawStream(s).decode();
  };

  const convertImage = async (ref: TRef, img: TRaw) => {
    const key = ref.toString();
    if (doneImages.has(key)) return;
    doneImages.add(key);
    const d = img.dict;
    if (d.lookup(PDFName.of("ImageMask"))) return;
    const cs = d.lookup(PDFName.of("ColorSpace"));
    const kind = kindOfCs(cs);
    if (kind === "gray") return;
    const num = (k: string) => {
      const v = d.lookup(PDFName.of(k));
      return v instanceof PDFNumber ? v.asNumber() : 0;
    };
    const w = num("Width"),
      h = num("Height"),
      bpc = num("BitsPerComponent") || 8;
    // Indexed: convert the palette only.
    if (kind === "indexed" && cs instanceof PDFArray) {
      const arr = cs instanceof PDFRef ? (ctx.lookup(cs) as TArr) : cs;
      const baseKind = kindOfCs(arr.lookup(1));
      const hival = (arr.lookup(2) as TNum).asNumber();
      const lk = arr.lookup(3);
      let table: Uint8Array | null = null;
      if (lk instanceof PDFRawStream) table = decodedContents(lk);
      else if (lk instanceof PDFString) table = toBytes(lk.asString());
      else if (lk instanceof PDFHexString) table = lk.asBytes();
      const comps = baseKind === "rgb" ? 3 : baseKind === "cmyk" ? 4 : 0;
      if (table && comps) {
        const g = new Uint8Array(hival + 1);
        for (let i = 0; i <= hival; i++) {
          const o = i * comps;
          g[i] = comps === 3 ? Math.round(lum(table[o], table[o + 1], table[o + 2])) : Math.round(255 * cmykGray(table[o] / 255, table[o + 1] / 255, table[o + 2] / 255, table[o + 3] / 255));
        }
        d.set(PDFName.of("ColorSpace"), ctx.obj([PDFName.of("Indexed"), PDFName.of("DeviceGray"), hival, PDFHexString.of(Array.from(g, (x) => x.toString(16).padStart(2, "0")).join(""))]));
        st.indexed++;
        return;
      }
      st.leftImages++;
      return;
    }
    if (kind !== "rgb" && kind !== "cmyk") {
      st.leftImages++;
      return;
    }
    const filter = d.lookup(PDFName.of("Filter"));
    const filters = filter instanceof PDFName ? [filter.decodeText()] : filter instanceof PDFArray ? Array.from({ length: filter.size() }, (_, i) => nameOf(filter.lookup(i))) : [];
    let gray: Uint8Array | null = null;
    if (filters.length === 1 && filters[0] === "DCTDecode") {
      const dec = decodeJpeg ? await decodeJpeg(img.contents) : null;
      if (dec && dec.w === w && dec.h === h) {
        gray = new Uint8Array(w * h);
        const p = dec.rgba;
        for (let i = 0, j = 0; j < gray.length; i += 4, j++) gray[j] = Math.round(lum(p[i], p[i + 1], p[i + 2]));
      }
    } else if (bpc === 8 && !d.lookup(PDFName.of("DecodeParms")) && filters.every((x) => ["FlateDecode", "LZWDecode", "ASCII85Decode", "ASCIIHexDecode", "RunLengthDecode"].includes(x))) {
      try {
        const data = filters.length ? decodePDFRawStream(img).decode() : img.contents;
        const comps = kind === "rgb" ? 3 : 4;
        if (data.length >= w * h * comps) {
          gray = new Uint8Array(w * h);
          for (let j = 0, o = 0; j < gray.length; j++, o += comps) gray[j] = comps === 3 ? Math.round(lum(data[o], data[o + 1], data[o + 2])) : Math.round(255 * cmykGray(data[o] / 255, data[o + 1] / 255, data[o + 2] / 255, data[o + 3] / 255));
        }
      } catch {
        gray = null;
      }
    }
    if (!gray) {
      st.leftImages++;
      return;
    }
    const nd = ctx.obj({}) as TDict;
    for (const [k, v] of d.entries()) if (!["Filter", "DecodeParms", "Length", "ColorSpace", "Decode", "BitsPerComponent"].includes(k.decodeText())) nd.set(k, v);
    nd.set(PDFName.of("ColorSpace"), PDFName.of("DeviceGray"));
    nd.set(PDFName.of("BitsPerComponent"), PDFNumber.of(8));
    const stream = ctx.flateStream(gray, Object.fromEntries([...nd.entries()].map(([k, v]) => [k.decodeText(), v])) as never);
    ctx.assign(ref, stream);
    st.images++;
  };

  // Process a content stream + its resources. `owner` is a page dict or form stream dict.
  const processResources = async (res: unknown, depth: number): Promise<(n: string) => string> => {
    const resolveName = (n: string) => {
      if (!(res instanceof PDFDict)) return "other";
      const csd = res.lookup(PDFName.of("ColorSpace"));
      if (!(csd instanceof PDFDict)) return "other";
      return kindOfCs(csd.get(PDFName.of(n)));
    };
    if (res instanceof PDFDict && depth < 10) {
      const xo = res.lookup(PDFName.of("XObject"));
      if (xo instanceof PDFDict)
        for (const [, v] of xo.entries()) {
          if (!(v instanceof PDFRef)) continue;
          const o = ctx.lookup(v);
          if (!(o instanceof PDFRawStream)) continue;
          const sub = nameOf(o.dict.lookup(PDFName.of("Subtype")));
          if (sub === "Image") {
            await convertImage(v, o);
          } else if (sub === "Form") await processStream(v, o.dict.lookup(PDFName.of("Resources")) ?? res, depth + 1);
        }
    }
    return resolveName;
  };

  const processStream = async (ref: TRef, res: unknown, depth: number) => {
    const key = ref.toString();
    if (doneStreams.has(key)) return;
    doneStreams.add(key);
    const s = ctx.lookup(ref);
    if (!(s instanceof PDFRawStream)) return;
    const resolve = await processResources(res, depth);
    let text: string;
    try {
      text = toStr(decodedContents(s));
    } catch {
      return;
    }
    const out = grayContent(text, resolve, st);
    if (out === null) return;
    const nd: Record<string, unknown> = {};
    for (const [k, v] of s.dict.entries()) if (!["Filter", "DecodeParms", "Length"].includes(k.decodeText())) nd[k.decodeText()] = v;
    ctx.assign(ref, ctx.flateStream(toBytes(out), nd as never));
    st.streams++;
  };

  const pages = doc.getPages();
  for (let i = 0; i < pages.length; i++) {
    onProgress?.(i + 1, pages.length);
    const page = pages[i];
    const res = page.node.Resources();
    const contents = page.node.get(PDFName.of("Contents"));
    const refs: TRef[] = [];
    if (contents instanceof PDFRef) {
      const o = ctx.lookup(contents);
      if (o instanceof PDFArray) for (let k = 0; k < o.size(); k++) refs.push(o.get(k) as TRef);
      else refs.push(contents);
    } else if (contents instanceof PDFArray) for (let k = 0; k < contents.size(); k++) refs.push(contents.get(k) as TRef);
    // Content arrays share one graphics state across streams; colour state rarely spans streams.
    for (const r of refs) if (r instanceof PDFRef) await processStream(r, res, 0);
    if (!refs.length) await processResources(res, 0);
    // Annotation appearances.
    const annots = page.node.Annots();
    if (annots)
      for (let k = 0; k < annots.size(); k++) {
        const a = annots.lookup(k);
        if (!(a instanceof PDFDict)) continue;
        const ap = a.lookup(PDFName.of("AP"));
        if (!(ap instanceof PDFDict)) continue;
        for (const key of ["N", "R", "D"]) {
          const v = ap.get(PDFName.of(key));
          const o = v instanceof PDFRef ? ctx.lookup(v) : v;
          if (v instanceof PDFRef && o instanceof PDFRawStream) await processStream(v, o.dict.lookup(PDFName.of("Resources")), 1);
          else if (o instanceof PDFDict)
            for (const [, sv] of o.entries()) {
              const so = sv instanceof PDFRef ? ctx.lookup(sv) : null;
              if (sv instanceof PDFRef && so instanceof PDFRawStream) await processStream(sv, so.dict.lookup(PDFName.of("Resources")), 1);
            }
        }
        // Annotation /C colour arrays (RGB or CMYK) -> gray.
        for (const ck of ["C", "IC"]) {
          const c = a.lookup(PDFName.of(ck));
          if (c instanceof PDFArray && (c.size() === 3 || c.size() === 4)) {
            const v = Array.from({ length: c.size() }, (_, j) => (c.lookup(j) as TNum).asNumber?.() ?? 0);
            const g = v.length === 3 ? lum(v[0], v[1], v[2]) : cmykGray(v[0], v[1], v[2], v[3]);
            a.set(PDFName.of(ck), ctx.obj([g]));
          }
        }
      }
    await new Promise((r) => setTimeout(r, 0));
  }
  return st;
}
