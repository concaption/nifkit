// Minimal PPTX renderer: slides -> absolutely positioned HTML, one slide per printed page.
// Covers text boxes and placeholders (with layout/master inheritance), pictures, basic shapes,
// groups, tables, backgrounds and theme colors/fonts. Charts, SmartArt, video and EMF/WMF
// images are skipped (the UI says so).
import { escapeHtml } from "./util";

const EMU_PER_PT = 12700;
type El = Element;
type Xf = (x: number, y: number, w: number, h: number) => { x: number; y: number; w: number; h: number };

const kids = (el: El | null | undefined, name: string): El[] => (el ? Array.from(el.children).filter((c) => c.localName === name) : []);
const kid = (el: El | null | undefined, name: string): El | null => kids(el, name)[0] ?? null;
const path = (el: El | null | undefined, ...names: string[]): El | null => names.reduce<El | null>((e, n) => kid(e, n), el ?? null);
const attr = (el: El | null | undefined, name: string) => el?.getAttribute(name) ?? null;
const num = (el: El | null | undefined, name: string, d = 0) => {
  const v = attr(el, name);
  return v === null || v === "" ? d : +v;
};

function resolveTarget(base: string, target: string) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = base.split("/").slice(0, -1);
  for (const seg of target.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp", svg: "image/svg+xml", webp: "image/webp", tif: "image/tiff", tiff: "image/tiff" };

// ---- colours ----
function hexToRgb(h: string) {
  const n = parseInt(h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHsl(r: number, g: number, b: number) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function hslToRgb(h: number, s: number, l: number) {
  if (!s) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s,
    p = 2 * l - q;
  const f = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

export async function pptxToHtml(buf: ArrayBuffer, opts: { hidden: boolean }) {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(buf);
  const parser = new DOMParser();
  const xmlCache = new Map<string, Document | null>();
  const xml = async (p: string) => {
    if (!xmlCache.has(p)) {
      const s = await zip.file(p)?.async("string");
      xmlCache.set(p, s ? parser.parseFromString(s, "application/xml") : null);
    }
    return xmlCache.get(p)!;
  };
  const rels = async (p: string) => {
    const dir = p.split("/").slice(0, -1).join("/");
    const file = p.split("/").pop();
    const d = await xml(`${dir}/_rels/${file}.rels`);
    const map = new Map<string, { target: string; type: string; external: boolean }>();
    if (d) for (const r of Array.from(d.getElementsByTagName("Relationship"))) {
      const external = r.getAttribute("TargetMode") === "External";
      map.set(r.getAttribute("Id")!, { target: external ? r.getAttribute("Target")! : resolveTarget(p, r.getAttribute("Target")!), type: r.getAttribute("Type") ?? "", external });
    }
    return map;
  };
  const urls: string[] = [];
  const media = new Map<string, string | null>();
  const mediaUrl = async (p: string) => {
    if (media.has(p)) return media.get(p)!;
    const ext = p.split(".").pop()!.toLowerCase();
    const f = zip.file(p);
    let url: string | null = null;
    if (f && MIME[ext]) {
      const blob = new Blob([await f.async("blob")], { type: MIME[ext] });
      url = URL.createObjectURL(blob);
      urls.push(url);
    }
    media.set(p, url);
    return url;
  };

  const pres = await xml("ppt/presentation.xml");
  if (!pres) throw new Error("not pptx");
  const presRels = await rels("ppt/presentation.xml");
  const root = pres.documentElement;
  const sz = kid(root, "sldSz");
  const W = num(sz, "cx", 9144000) / EMU_PER_PT,
    H = num(sz, "cy", 6858000) / EMU_PER_PT;
  const slidePaths = kids(kid(root, "sldIdLst"), "sldId").map((s) => presRels.get(s.getAttribute("r:id") ?? attr(s, "id") ?? "")?.target).filter((x): x is string => !!x);

  let skipped = 0;
  const slidesHtml: string[] = [];

  for (const sp of slidePaths) {
    const slide = await xml(sp);
    if (!slide) continue;
    const sroot = slide.documentElement;
    if (attr(sroot, "show") === "0" && !opts.hidden) continue;
    const sRels = await rels(sp);
    const layoutPath = [...sRels.values()].find((r) => r.type.endsWith("/slideLayout"))?.target;
    const layout = layoutPath ? await xml(layoutPath) : null;
    const lRels = layoutPath ? await rels(layoutPath) : new Map();
    const masterPath = [...lRels.values()].find((r) => r.type.endsWith("/slideMaster"))?.target as string | undefined;
    const master = masterPath ? await xml(masterPath) : null;
    const mRels = masterPath ? await rels(masterPath) : new Map();
    const themePath = [...mRels.values()].find((r) => r.type.endsWith("/theme"))?.target as string | undefined;
    const theme = themePath ? await xml(themePath) : null;

    // Theme colours and fonts.
    const scheme: Record<string, string> = {};
    const cs = theme?.getElementsByTagNameNS("*", "clrScheme")[0];
    if (cs) for (const c of Array.from(cs.children)) {
      const v = kid(c, "srgbClr") ? attr(kid(c, "srgbClr"), "val") : attr(kid(c, "sysClr"), "lastClr");
      if (v) scheme[c.localName] = v;
    }
    const clrMap = kid(master?.documentElement, "clrMap");
    const mapName = (n: string) => {
      const m = attr(clrMap, n) ?? ({ bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2" } as Record<string, string>)[n];
      return m ?? n;
    };
    const majorFont = attr(theme?.getElementsByTagNameNS("*", "majorFont")[0]?.getElementsByTagNameNS("*", "latin")[0], "typeface") ?? "";
    const minorFont = attr(theme?.getElementsByTagNameNS("*", "minorFont")[0]?.getElementsByTagNameNS("*", "latin")[0], "typeface") ?? "";

    const color = (holder: El | null, ph = "dk1"): string | null => {
      if (!holder) return null;
      const c = Array.from(holder.children).find((x) => ["srgbClr", "schemeClr", "sysClr", "prstClr", "scrgbClr", "hslClr"].includes(x.localName));
      if (!c) return null;
      let hex = "000000";
      if (c.localName === "srgbClr") hex = attr(c, "val") ?? hex;
      else if (c.localName === "sysClr") hex = attr(c, "lastClr") ?? hex;
      else if (c.localName === "schemeClr") {
        const v = attr(c, "val")!;
        hex = scheme[v === "phClr" ? ph : mapName(v)] ?? scheme[v] ?? hex;
      } else if (c.localName === "prstClr") return attr(c, "val")?.replace(/[^a-zA-Z]/g, "") || null;
      let [r, g, b] = hexToRgb(hex);
      let alpha = 1;
      for (const m of Array.from(c.children)) {
        const v = num(m, "val") / 100000;
        if (m.localName === "lumMod" || m.localName === "lumOff") {
          const [hh, ss, ll] = rgbToHsl(r, g, b);
          [r, g, b] = hslToRgb(hh, ss, m.localName === "lumMod" ? ll * v : Math.min(1, ll + v));
        } else if (m.localName === "tint") [r, g, b] = [r, g, b].map((x) => x + (255 - x) * (1 - v));
        else if (m.localName === "shade") [r, g, b] = [r, g, b].map((x) => x * v);
        else if (m.localName === "alpha") alpha = v;
      }
      const rgb = [r, g, b].map((x) => Math.round(Math.max(0, Math.min(255, x))));
      return alpha < 1 ? `rgba(${rgb.join(",")},${alpha})` : `rgb(${rgb.join(",")})`;
    };

    const fillCss = async (spPr: El | null, relMap: Map<string, { target: string }>): Promise<string> => {
      if (!spPr) return "";
      const solid = kid(spPr, "solidFill");
      if (solid) return `background:${color(solid)};`;
      const grad = kid(spPr, "gradFill");
      if (grad) {
        const stops = kids(kid(grad, "gsLst"), "gs").map((g) => `${color(g)} ${num(g, "pos") / 1000}%`);
        const ang = num(kid(grad, "lin"), "ang") / 60000;
        if (stops.length) return `background:linear-gradient(${ang + 90}deg,${stops.join(",")});`;
      }
      const blip = path(spPr, "blipFill", "blip") ?? (spPr.localName === "blipFill" ? kid(spPr, "blip") : null);
      if (blip) {
        const rel = relMap.get(blip.getAttribute("r:embed") ?? "");
        const url = rel ? await mediaUrl(rel.target) : null;
        if (url) return `background:url('${url}') center/cover no-repeat;`;
      }
      return "";
    };

    const bgOf = async (doc: Document | null, relMap: Map<string, { target: string }>) => {
      const bg = path(doc?.documentElement, "cSld", "bg");
      if (!bg) return "";
      const pr = kid(bg, "bgPr");
      if (pr) return fillCss(pr, relMap);
      const ref = kid(bg, "bgRef");
      if (ref) {
        const c = color(ref);
        return c ? `background:${c};` : "";
      }
      return "";
    };
    const bg = (await bgOf(slide, sRels)) || (await bgOf(layout, lRels)) || (await bgOf(master, mRels)) || `background:#${scheme[mapName("bg1")] ?? "ffffff"};`;

    // Placeholder lookup for inheritance.
    const phOf = (sp: El) => path(sp, "nvSpPr", "nvPr", "ph") ?? path(sp, "nvPicPr", "nvPr", "ph");
    const findPh = (doc: Document | null, ph: El) => {
      if (!doc) return null;
      const type = attr(ph, "type") ?? "body",
        idx = attr(ph, "idx");
      const all = kids(path(doc.documentElement, "cSld", "spTree"), "sp");
      const norm = (t: string | null) => (t === "ctrTitle" ? "title" : t ?? "body");
      return all.find((s) => idx !== null && attr(phOf(s), "idx") === idx) ?? all.find((s) => phOf(s) && norm(attr(phOf(s), "type")) === norm(type)) ?? null;
    };
    const txStyle = (type: string) => {
      const ts = kid(master?.documentElement, "txStyles");
      return type === "title" || type === "ctrTitle" ? kid(ts, "titleStyle") : ["body", "obj", "subTitle"].includes(type) ? kid(ts, "bodyStyle") : kid(ts, "otherStyle");
    };

    const paragraphs = (txBody: El, chain: (El | null)[], phType: string | null, scale: number) => {
      const isTitle = phType === "title" || phType === "ctrTitle";
      const out: string[] = [];
      let autoNum = 0;
      for (const p of kids(txBody, "p")) {
        const pPr = kid(p, "pPr");
        const lvl = num(pPr, "lvl", 0) + 1;
        // Inherited paragraph/run defaults: own lstStyle, layout ph, master ph, master txStyles.
        const lvls = chain.map((ls) => kid(ls, `lvl${lvl}pPr`)).filter((x): x is El => !!x);
        const inh = (name: string) => [pPr, ...lvls].map((x) => attr(x, name)).find((v) => v !== null) ?? null;
        const defR = [kid(pPr, "defRPr"), ...lvls.map((l) => kid(l, "defRPr"))];
        const defSz = defR.map((d) => attr(d, "sz")).find((v) => v) ?? null;
        const defColor = defR.map((d) => color(kid(d, "solidFill"))).find((v) => v) ?? null;
        const algn = inh("algn");
        const align = algn === "ctr" ? "center" : algn === "r" ? "end" : algn === "just" || algn === "dist" ? "justify" : "start";
        const marL = +(inh("marL") ?? 0) / EMU_PER_PT,
          indent = +(inh("indent") ?? 0) / EMU_PER_PT;
        let bullet = "";
        const bSrc = [pPr, ...lvls].find((x) => kid(x, "buNone") || kid(x, "buChar") || kid(x, "buAutoNum"));
        if (bSrc && !kid(bSrc, "buNone")) {
          if (kid(bSrc, "buChar")) bullet = attr(kid(bSrc, "buChar"), "char") ?? "•";
          else {
            autoNum++;
            const scheme2 = attr(kid(bSrc, "buAutoNum"), "type") ?? "arabicPeriod";
            bullet = scheme2.startsWith("alphaLc") ? String.fromCharCode(96 + autoNum) + "." : scheme2.startsWith("alphaUc") ? String.fromCharCode(64 + autoNum) + "." : `${autoNum}.`;
          }
        } else autoNum = 0;
        let runs = "";
        let maxSize = 0;
        for (const r of Array.from(p.children)) {
          if (r.localName === "br") {
            runs += "<br>";
            continue;
          }
          if (r.localName !== "r" && r.localName !== "fld") continue;
          const rPr = kid(r, "rPr");
          const text = kid(r, "t")?.textContent ?? "";
          const szv = attr(rPr, "sz") ?? defSz;
          const size = Math.max(1, Math.round((szv ? +szv / 100 : isTitle ? 40 : 18) * scale * 10) / 10);
          maxSize = Math.max(maxSize, size);
          const b = attr(rPr, "b") ?? defR.map((d) => attr(d, "b")).find((v) => v);
          const i = attr(rPr, "i") ?? defR.map((d) => attr(d, "i")).find((v) => v);
          const u = attr(rPr, "u");
          const strike = attr(rPr, "strike");
          const col = color(kid(rPr, "solidFill")) ?? defColor;
          let face = attr(kid(rPr, "latin"), "typeface") ?? attr(kid(rPr, "ea"), "typeface") ?? attr(kid(rPr, "cs"), "typeface");
          if (face === "+mj-lt" || face === "+mj-ea") face = majorFont;
          if (face === "+mn-lt" || face === "+mn-ea") face = minorFont;
          const base = attr(rPr, "baseline");
          const st = [
            `font-size:${size}pt`,
            b === "1" || b === "true" ? "font-weight:700" : "",
            i === "1" || i === "true" ? "font-style:italic" : "",
            u && u !== "none" ? "text-decoration:underline" : strike && strike !== "noStrike" ? "text-decoration:line-through" : "",
            col ? `color:${col}` : "",
            face ? `font-family:'${face.replace(/['"<>]/g, "")}',${isTitle ? "var(--mj)" : "var(--mn)"}` : "",
            base && +base ? `vertical-align:${+base > 0 ? "super" : "sub"};font-size:${size * 0.7}pt` : "",
          ]
            .filter(Boolean)
            .join(";");
          const link = path(rPr, "hlinkClick");
          let inner = escapeHtml(text);
          const rel = link ? sRels.get(link.getAttribute("r:id") ?? "") : undefined;
          if (rel?.external && /^https?:|^mailto:/i.test(rel.target)) inner = `<a href="${escapeHtml(rel.target)}">${inner}</a>`;
          runs += `<span style="${st}">${inner}</span>`;
        }
        const endSz = attr(kid(p, "endParaRPr"), "sz") ?? defSz;
        const emptySize = Math.max(1, Math.round((endSz ? +endSz / 100 : 18) * scale * 10) / 10);
        const lnSpc = path(pPr, "lnSpc", "spcPct");
        const lh = lnSpc ? `line-height:${(num(lnSpc, "val") / 100000) * 1.2};` : "";
        const spcB = path(pPr, "spcBef", "spcPts"),
          spcA = path(pPr, "spcAft", "spcPts");
        const mar = `${spcB ? `margin-top:${num(spcB, "val") / 100}pt;` : ""}${spcA ? `margin-bottom:${num(spcA, "val") / 100}pt;` : ""}`;
        const bul = bullet && runs ? `<span class="bu" style="font-size:${maxSize || emptySize}pt;width:${Math.max(0, -indent) || 14}pt;margin-inline-start:${indent < 0 ? 0 : -14}pt">${escapeHtml(bullet)}</span>` : "";
        out.push(`<p style="text-align:${align};padding-inline-start:${marL}pt;${lh}${mar}">${bul}${runs || `<span style="font-size:${emptySize}pt">&#8203;</span>`}</p>`);
      }
      return out.join("");
    };

    const textBox = (txBody: El | null, inherited: (El | null)[], phType: string | null, bodyPrs: (El | null)[]) => {
      if (!txBody) return "";
      const bodyPr = [kid(txBody, "bodyPr"), ...bodyPrs].filter((x): x is El => !!x);
      const pick = (n: string) => bodyPr.map((b) => attr(b, n)).find((v) => v !== null) ?? null;
      const anchor = pick("anchor") ?? (phType === "title" || phType === "ctrTitle" ? "ctr" : "t");
      const ins = (n: string, d: number) => +(pick(n) ?? d) / EMU_PER_PT;
      const fit = bodyPr.map((b) => kid(b, "normAutofit")).find((x) => x);
      const scale = fit ? num(fit, "fontScale", 100000) / 100000 : 1;
      const vert = pick("vert");
      const chain = [kid(txBody, "lstStyle"), ...inherited];
      const html = paragraphs(txBody, chain, phType, scale);
      if (!html.replace(/<[^>]+>|&#8203;/g, "").trim()) return "";
      const justify = anchor === "ctr" ? "center" : anchor === "b" ? "flex-end" : "flex-start";
      return `<div class="tx" style="justify-content:${justify};${phType === "title" || phType === "ctrTitle" ? "font-family:var(--mj);" : ""}padding:${ins("tIns", 45720)}pt ${ins("rIns", 91440)}pt ${ins("bIns", 45720)}pt ${ins("lIns", 91440)}pt;${pick("wrap") === "none" ? "white-space:nowrap;" : ""}${vert === "vert" ? "writing-mode:vertical-rl;" : vert === "vert270" ? "writing-mode:vertical-rl;transform:rotate(180deg);" : ""}">${html}</div>`;
    };

    const xfrmOf = (el: El | null) => {
      const x = kid(el, "xfrm");
      if (!x) return null;
      const off = kid(x, "off"),
        ext = kid(x, "ext");
      return { x: num(off, "x"), y: num(off, "y"), w: num(ext, "cx"), h: num(ext, "cy"), rot: num(x, "rot") / 60000, flipH: attr(x, "flipH") === "1", flipV: attr(x, "flipV") === "1", chOff: kid(x, "chOff"), chExt: kid(x, "chExt") };
    };

    const renderTree = async (tree: El | null, relMap: Map<string, { target: string; external: boolean; type: string }>, xf: Xf, own: "slide" | "layout" | "master"): Promise<string> => {
      if (!tree) return "";
      let html = "";
      for (const el of Array.from(tree.children)) {
        const name = el.localName;
        if (name === "sp" || name === "cxnSp") {
          const ph = phOf(el);
          if (ph && own !== "slide") continue; // layout/master placeholders are templates only
          const phType = ph ? attr(ph, "type") ?? "body" : null;
          if (ph && ["dt", "ftr", "sldNum"].includes(phType!)) {
            if (!kid(el, "txBody") || !kid(el, "txBody")!.textContent?.trim()) continue;
          }
          const lph = ph ? findPh(layout, ph) : null;
          const mph = ph ? findPh(master, ph) : null;
          const spPr = kid(el, "spPr");
          const box = xfrmOf(spPr) ?? xfrmOf(kid(lph, "spPr")) ?? xfrmOf(kid(mph, "spPr"));
          if (!box) continue;
          const r = xf(box.x, box.y, box.w, box.h);
          const geom = attr(kid(spPr, "prstGeom"), "prst") ?? attr(kid(kid(lph, "spPr"), "prstGeom"), "prst");
          let style = `left:${r.x}pt;top:${r.y}pt;width:${r.w}pt;height:${r.h}pt;`;
          if (box.rot || box.flipH || box.flipV) style += `transform:${box.rot ? `rotate(${box.rot}deg)` : ""}${box.flipH ? " scaleX(-1)" : ""}${box.flipV ? " scaleY(-1)" : ""};`;
          const noFill = kid(spPr, "noFill");
          let fill = noFill ? "" : await fillCss(spPr, relMap);
          const styleRef = kid(el, "style");
          if (!fill && !noFill && !spPr?.children.length && styleRef && name === "sp") {
            const fr = kid(styleRef, "fillRef");
            if (fr && num(fr, "idx") > 0) fill = `background:${color(fr) ?? "transparent"};`;
          }
          style += fill;
          const ln = kid(spPr, "ln");
          if (ln && !kid(ln, "noFill")) {
            const lc = color(kid(ln, "solidFill"));
            const lw = Math.max(0.5, num(ln, "w", 9525) / EMU_PER_PT);
            if (lc) style += name === "cxnSp" ? `border-top:${lw}pt solid ${lc};height:0;` : `border:${lw}pt solid ${lc};`;
          } else if (name === "cxnSp" && styleRef) {
            const lr = color(kid(styleRef, "lnRef"));
            if (lr) style += `border-top:1pt solid ${lr};height:0;`;
          }
          if (geom === "ellipse") style += "border-radius:50%;";
          else if (geom === "roundRect") style += `border-radius:${Math.min(r.w, r.h) * 0.16}pt;`;
          const inherited = [kid(kid(lph, "txBody"), "lstStyle"), kid(kid(mph, "txBody"), "lstStyle"), ph ? txStyle(phType!) : kid(kid(master?.documentElement, "txStyles"), "otherStyle")];
          const fontRef = attr(kid(styleRef, "fontRef"), "idx");
          const text = textBox(kid(el, "txBody"), inherited, phType ?? (fontRef === "major" ? "title" : null), [kid(kid(lph, "txBody"), "bodyPr"), kid(kid(mph, "txBody"), "bodyPr")]);
          const textColor = color(kid(styleRef, "fontRef"));
          if (!fill && !text && !style.includes("border")) continue;
          html += `<div class="sp" style="${style}${textColor ? `color:${textColor};` : ""}">${text}</div>`;
        } else if (name === "pic") {
          const box = xfrmOf(kid(el, "spPr"));
          const blip = path(el, "blipFill", "blip");
          const rel = relMap.get(blip?.getAttribute("r:embed") ?? "");
          if (!box || !rel) continue;
          const url = await mediaUrl(rel.target);
          if (!url) {
            skipped++;
            continue;
          }
          const r = xf(box.x, box.y, box.w, box.h);
          const src = path(el, "blipFill", "srcRect");
          let img = `<img src="${url}" alt="" style="width:100%;height:100%;object-fit:fill">`;
          if (src) {
            const l = num(src, "l") / 1000,
              t2 = num(src, "t") / 1000,
              rr = num(src, "r") / 1000,
              b = num(src, "b") / 1000;
            const sw = 100 - l - rr || 100,
              sh = 100 - t2 - b || 100;
            img = `<img src="${url}" alt="" style="position:absolute;width:${(100 / sw) * 100}%;height:${(100 / sh) * 100}%;left:${(-l / sw) * 100}%;top:${(-t2 / sh) * 100}%">`;
          }
          const tr = box.rot || box.flipH || box.flipV ? `transform:${box.rot ? `rotate(${box.rot}deg)` : ""}${box.flipH ? " scaleX(-1)" : ""}${box.flipV ? " scaleY(-1)" : ""};` : "";
          html += `<div class="sp" style="left:${r.x}pt;top:${r.y}pt;width:${r.w}pt;height:${r.h}pt;overflow:hidden;${tr}">${img}</div>`;
        } else if (name === "grpSp") {
          const g = xfrmOf(kid(el, "grpSpPr"));
          if (!g) {
            html += await renderTree(el, relMap, xf, own);
            continue;
          }
          const cx = num(g.chOff, "x"),
            cy = num(g.chOff, "y"),
            cw = num(g.chExt, "cx") || g.w,
            ch = num(g.chExt, "cy") || g.h;
          const sx = g.w / cw,
            sy = g.h / ch;
          const inner: Xf = (x, y, w, h) => xf(g.x + (x - cx) * sx, g.y + (y - cy) * sy, w * sx, h * sy);
          html += await renderTree(el, relMap, inner, own);
        } else if (name === "graphicFrame") {
          const box = xfrmOf(el) ?? null;
          const tbl = el.getElementsByTagNameNS("*", "tbl")[0];
          if (!box) continue;
          const r = xf(box.x, box.y, box.w, box.h);
          if (!tbl) {
            skipped++;
            continue;
          }
          const cols = kids(kid(tbl, "tblGrid"), "gridCol").map((c) => num(c, "w") / EMU_PER_PT);
          let t = `<table class="tb" style="left:${r.x}pt;top:${r.y}pt;width:${r.w}pt"><colgroup>${cols.map((w) => `<col style="width:${w}pt">`).join("")}</colgroup>`;
          for (const tr of kids(tbl, "tr")) {
            t += `<tr style="height:${num(tr, "h") / EMU_PER_PT}pt">`;
            for (const tc of kids(tr, "tc")) {
              if (attr(tc, "hMerge") === "1" || attr(tc, "vMerge") === "1") continue;
              const tcPr = kid(tc, "tcPr");
              const fillC = color(kid(tcPr, "solidFill"));
              t += `<td colspan="${num(tc, "gridSpan", 1)}" rowspan="${num(tc, "rowSpan", 1)}" style="${fillC ? `background:${fillC};` : ""}">${textBox(kid(tc, "txBody"), [], null, [])}</td>`;
            }
            t += "</tr>";
          }
          html += t + "</table>";
        } else if (name === "AlternateContent") {
          const choice = kid(el, "Fallback") ?? kid(el, "Choice");
          if (choice) html += await renderTree(choice, relMap, xf, own);
        }
      }
      return html;
    };

    const id: Xf = (x, y, w, h) => ({ x: x / EMU_PER_PT, y: y / EMU_PER_PT, w: w / EMU_PER_PT, h: h / EMU_PER_PT });
    let body = "";
    const showMaster = (d: Document | null) => attr(d?.documentElement, "showMasterSp") !== "0";
    if (showMaster(slide) && showMaster(layout)) body += await renderTree(path(master?.documentElement, "cSld", "spTree"), mRels, id, "master");
    if (showMaster(slide)) body += await renderTree(path(layout?.documentElement, "cSld", "spTree"), lRels, id, "layout");
    body += await renderTree(path(sroot, "cSld", "spTree"), sRels, id, "slide");
    const dk = scheme[mapName("tx1")] ?? "000000";
    slidesHtml.push(`<section class="slide" style="${bg}color:#${dk};--mj:${majorFont ? `'${majorFont.replace(/['"<>]/g, "")}',` : ""}system-ui,sans-serif;--mn:${minorFont ? `'${minorFont.replace(/['"<>]/g, "")}',` : ""}system-ui,sans-serif">${body}</section>`);
  }

  const css = `@page{size:${W}pt ${H}pt;margin:0}
*{box-sizing:border-box}
html,body{margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.slide{position:relative;width:${W}pt;height:${H}pt;overflow:hidden;break-after:page;font-family:var(--mn);background-size:cover}
.slide:last-child{break-after:auto}
.sp{position:absolute;display:flex}
.tx{display:flex;flex-direction:column;width:100%;height:100%;overflow:visible;font-family:var(--mn);line-height:1.2}
.tx p{margin:0;display:block;overflow-wrap:break-word}
.bu{display:inline-block}
.tb{position:absolute;border-collapse:collapse;table-layout:fixed}
.tb td{border:1px solid rgba(0,0,0,.25);vertical-align:top;padding:0;position:relative}
.tb td .tx{position:static}
a{color:inherit}
@media screen{body{background:#e5e7eb;padding:16px}.slide{margin:0 auto 16px;box-shadow:0 1px 4px rgba(0,0,0,.2);zoom:var(--z,1)}}`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Slides</title><style>${css}</style></head><body>${slidesHtml.join("")}</body></html>`;
  return { html, slides: slidesHtml.length, total: slidePaths.length, w: W, h: H, skipped, urls };
}
