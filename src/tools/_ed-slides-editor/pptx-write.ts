// Deck -> .pptx via pptxgenjs (loaded on demand), then a small post-process with JSZip that adds slide
// transitions (pptxgenjs has no transition API). Groups are flattened (pptxgenjs cannot write groups).
// Image crops and unsupported image types are baked by the optional `prepImage` callback (canvas in the browser).
import type JSZip from "jszip";
import { ungroup, type Deck, type ImageObj, type LineObj, type Obj, type Para, type ShapeObj, type TableObj, type TextBody } from "./model";

const IN = 72; // pt per inch
const hex = (c: string | null | undefined) => (c || "#000000").replace("#", "").toUpperCase();
const stripData = (s: string) => s.replace(/^data:/, "");

export type PrepImage = (src: string, crop?: ImageObj["crop"]) => Promise<string>;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Pptx = any;
type PSlide = any;

function runsOf(tb: TextBody, scale = 1): any[] {
  const out: any[] = [];
  tb.paras.forEach((p: Para, pi) => {
    const last = pi === tb.paras.length - 1;
    const runs = p.runs.length ? p.runs : [{ text: "", ...(p.end ?? {}) }];
    runs.forEach((r, ri) => {
      const o: any = {
        bold: !!r.b,
        italic: !!r.i,
        underline: r.u ? { style: "sng" } : undefined,
        strike: r.s ? "sngStrike" : undefined,
        fontSize: r.size ? Math.round(r.size * scale * 10) / 10 : undefined,
        color: r.color ? hex(r.color) : undefined,
        fontFace: r.font || undefined,
        align: p.align ?? "left",
        bullet: p.bullet === "disc" ? { indent: 18 } : p.bullet === "num" ? { type: "number", indent: 18 } : false,
        indentLevel: p.level || undefined,
        lineSpacingMultiple: p.lineHeight || undefined,
      };
      if (ri === runs.length - 1 && !last) o.breakLine = true;
      out.push({ text: r.text, options: o });
    });
  });
  return out;
}

const GEOM: Record<string, string> = { rect: "rect", roundRect: "roundRect", ellipse: "ellipse", triangle: "triangle", diamond: "diamond", star5: "star5", rightArrow: "rightArrow", hexagon: "hexagon" };

function shadowOpt(o: Obj) {
  if (!o.shadow) return undefined;
  return { type: "outer", blur: Math.max(0, o.shadow.blur), offset: Math.max(0, o.shadow.dist), angle: 45, color: hex(o.shadow.color), opacity: 0.4 };
}

function box(o: Obj) {
  return { x: o.x / IN, y: o.y / IN, w: Math.max(0.01, o.w) / IN, h: Math.max(0.01, o.h) / IN };
}

function addShape(p: Pptx, s: PSlide, o: ShapeObj) {
  const opts: any = {
    ...box(o),
    shape: p.ShapeType[GEOM[o.geom] ?? "rect"] ?? GEOM[o.geom] ?? "rect",
    fill: o.fill ? { color: hex(o.fill), transparency: Math.round((1 - o.opacity) * 100) } : { type: "none" },
    line: o.stroke && o.strokeW > 0 ? { color: hex(o.stroke), width: o.strokeW, dashType: o.dash === "dash" ? "dash" : o.dash === "dot" ? "sysDot" : "solid", transparency: Math.round((1 - o.opacity) * 100) } : { type: "none" },
    rotate: o.rot || undefined,
    flipH: o.flipH || undefined,
    flipV: o.flipV || undefined,
    shadow: shadowOpt(o),
  };
  if (o.geom === "roundRect") opts.rectRadius = ((o.radius ?? 0.16) * Math.min(o.w, o.h)) / IN;
  const tb = o.text;
  if (tb) {
    opts.valign = tb.anchor;
    opts.margin = [tb.inset, tb.inset, tb.insetY ?? tb.inset, tb.insetY ?? tb.inset];
    if (tb.autofit) opts.fit = "resize";
    s.addText(runsOf(tb), opts);
  } else s.addShape(opts.shape, opts);
}

function addLine(p: Pptx, s: PSlide, o: LineObj) {
  s.addShape(p.ShapeType.line, {
    ...box(o),
    h: o.h / IN,
    w: o.w / IN,
    rotate: o.rot || undefined,
    flipH: o.flipH || undefined,
    flipV: o.flipV || undefined,
    line: { color: hex(o.stroke), width: o.strokeW, dashType: o.dash === "dash" ? "dash" : o.dash === "dot" ? "sysDot" : "solid", beginArrowType: o.head ? "triangle" : undefined, endArrowType: o.tail ? "triangle" : undefined, transparency: Math.round((1 - o.opacity) * 100) },
    shadow: shadowOpt(o),
  });
}

async function addImage(s: PSlide, o: ImageObj, prep?: PrepImage) {
  let src = o.src;
  const hasCrop = o.crop && (o.crop.l || o.crop.t || o.crop.r || o.crop.b);
  if (prep && (hasCrop || !/^data:image\/(png|jpe?g|gif)/.test(src))) src = await prep(src, hasCrop ? o.crop : undefined);
  s.addImage({ data: stripData(src), ...box(o), rotate: o.rot || undefined, flipH: o.flipH || undefined, flipV: o.flipV || undefined, transparency: o.opacity < 1 ? Math.round((1 - o.opacity) * 100) : undefined, shadow: shadowOpt(o) });
}

function addTable(s: PSlide, o: TableObj) {
  const rows = o.cells.map((r) =>
    r
      .map((c) => {
        if (c.merged) return null;
        const p0 = c.text.paras[0];
        return {
          text: runsOf(c.text),
          options: {
            fill: c.fill ? { color: hex(c.fill) } : undefined,
            colspan: c.span && c.span > 1 ? c.span : undefined,
            rowspan: c.rowSpan && c.rowSpan > 1 ? c.rowSpan : undefined,
            valign: c.text.anchor,
            align: p0?.align ?? "left",
            margin: [c.text.insetY ?? c.text.inset, c.text.inset, c.text.insetY ?? c.text.inset, c.text.inset].map((v) => v / IN),
            border: { type: "solid", pt: o.borderW, color: hex(o.border) },
          },
        };
      })
      .filter(Boolean),
  );
  s.addTable(rows, { x: o.x / IN, y: o.y / IN, w: o.w / IN, colW: o.colW.map((v) => v / IN), rowH: o.rowH.map((v) => v / IN), autoPage: false });
}

const TRANS_XML: Record<string, string> = { fade: "<p:fade/>", push: '<p:push dir="u"/>', wipe: '<p:wipe dir="r"/>', zoom: "<p:zoom/>" };

export async function writePptx(deck: Deck, opts: { prepImage?: PrepImage; PptxCtor?: any; JSZipCtor?: typeof JSZip } = {}): Promise<Uint8Array> {
  const Ctor = opts.PptxCtor ?? (await import("pptxgenjs")).default;
  const p: Pptx = new Ctor();
  p.defineLayout({ name: "DECK", width: deck.w / IN, height: deck.h / IN });
  p.layout = "DECK";
  if (deck.title) p.title = deck.title;
  p.theme = { headFontFace: deck.theme.head, bodyFontFace: deck.theme.body };
  for (const sl of deck.slides) {
    const s = p.addSlide();
    if (sl.bg.image) {
      let img = sl.bg.image;
      if (opts.prepImage && !/^data:image\/(png|jpe?g|gif)/.test(img)) img = await opts.prepImage(img);
      s.background = { data: stripData(img) };
    } else s.background = { color: hex(sl.bg.color) };
    if (sl.hidden) s.hidden = true;
    const flat: Obj[] = [];
    const push = (o: Obj) => (o.kind === "group" ? ungroup(o).forEach(push) : flat.push(o));
    sl.objs.forEach(push);
    for (const o of flat) {
      if (o.kind === "shape") addShape(p, s, o);
      else if (o.kind === "line") addLine(p, s, o);
      else if (o.kind === "image") await addImage(s, o, opts.prepImage);
      else if (o.kind === "table") addTable(s, o);
    }
    if (sl.notes) s.addNotes(sl.notes);
  }
  const ab: ArrayBuffer = await p.write({ outputType: "arraybuffer" });
  // add transitions
  if (!deck.slides.some((s) => s.transition.type !== "none")) return new Uint8Array(ab);
  const Z = opts.JSZipCtor ?? (await import("jszip")).default;
  const zip = await Z.loadAsync(ab);
  for (let i = 0; i < deck.slides.length; i++) {
    const tr = deck.slides[i].transition;
    if (tr.type === "none") continue;
    const f = `ppt/slides/slide${i + 1}.xml`;
    const xml = await zip.file(f)?.async("string");
    if (!xml) continue;
    const spd = tr.dur <= 0.5 ? "fast" : tr.dur <= 0.8 ? "med" : "slow";
    const tx = `<p:transition spd="${spd}">${TRANS_XML[tr.type] ?? "<p:fade/>"}</p:transition>`;
    const out = xml.includes("<p:timing") ? xml.replace("<p:timing", `${tx}<p:timing`) : xml.replace("</p:sld>", `${tx}</p:sld>`);
    zip.file(f, out);
  }
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
