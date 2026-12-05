// Builds the edited PDF: page order/rotation/inserts, form values, every object drawn as real
// PDF content (text, vector shapes, images, comment and link annotations), and redacted pages
// flattened into images so the hidden content is really gone.
import type { PDFDocument, PDFFont, PDFImage, PDFPage } from "pdf-lib";
import { canvasBlob, openPdfjs, pageFrame, toUser, hexToRgb01 } from "../_pdf/core";
import { ASCENT, bounds, cssFont, lineWidth, norm, rotPt, type Box, type DocState, type EdObj, type FontKey } from "./model";
import type { Source } from "./textlayer";

export type Meta = { title: string; author: string; subject: string; keywords: string };
export type ExportOpts = {
  flattenForm: boolean;
  /** Flatten pages that have edited text, so the replaced words are gone from the file. */
  secureEdits: boolean;
  meta?: Meta;
  /** Only these page ids, in document order. */
  only?: string[];
  dpi?: number;
};

type Lib = typeof import("pdf-lib");

async function color(lib: Lib, hex: string) {
  const [r, g, b] = hexToRgb01(hex);
  return lib.rgb(r, g, b);
}

const STD: Record<FontKey, [string, string, string, string]> = {
  Helvetica: ["Helvetica", "Helvetica-Bold", "Helvetica-Oblique", "Helvetica-BoldOblique"],
  Times: ["Times-Roman", "Times-Bold", "Times-Italic", "Times-BoldItalic"],
  Courier: ["Courier", "Courier-Bold", "Courier-Oblique", "Courier-BoldOblique"],
};

class Painter {
  fonts = new Map<string, PDFFont>();
  images = new Map<string, PDFImage>();
  constructor(
    public lib: Lib,
    public doc: PDFDocument,
  ) {}

  async font(o: EdObj) {
    const name = STD[o.font ?? "Helvetica"][(o.bold ? 1 : 0) + (o.italic ? 2 : 0)];
    let f = this.fonts.get(name);
    if (!f) this.fonts.set(name, (f = await this.doc.embedFont(name)));
    return f;
  }

  async image(src: string) {
    let img = this.images.get(src);
    if (!img) {
      const [head, b64] = src.split(",");
      const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
      img = head.includes("png") ? await this.doc.embedPng(bytes) : await this.doc.embedJpg(bytes);
      this.images.set(src, img);
    }
    return img;
  }

  /** Draw an SVG path given in visual page coordinates. */
  async path(page: PDFPage, d: string, o: { fill?: string | null; stroke?: string | null; sw?: number; opacity?: number; dash?: boolean; multiply?: boolean; round?: boolean }) {
    const { lib } = this;
    const origin = toUser(page, 0, 0);
    page.drawSvgPath(d, {
      x: origin.x,
      y: origin.y,
      rotate: lib.degrees(pageFrame(page).rot),
      color: o.fill ? await color(lib, o.fill) : undefined,
      borderColor: o.stroke ? await color(lib, o.stroke) : undefined,
      borderWidth: o.stroke ? (o.sw ?? 1) : 0,
      opacity: o.opacity ?? 1,
      borderOpacity: o.opacity ?? 1,
      borderDashArray: o.dash && o.stroke ? [(o.sw ?? 1) * 3, (o.sw ?? 1) * 2] : undefined,
      borderLineCap: o.round ? lib.LineCapStyle.Round : undefined,
      blendMode: o.multiply ? lib.BlendMode.Multiply : undefined,
    });
  }

  async draw(page: PDFPage, o: EdObj, destRef?: (id: string) => unknown) {
    const b = norm(o);
    const rot = o.rot ?? 0;
    const cx = b.x + b.w / 2,
      cy = b.y + b.h / 2;
    const P = (dx: number, dy: number) => {
      const r = rotPt(dx, dy, rot);
      return { x: cx + r.x, y: cy + r.y };
    };
    const poly = (pts: { x: number; y: number }[]) => pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(3)} ${p.y.toFixed(3)}`).join(" ") + " Z";
    const rectPath = (bx: Box) => {
      const ox = bx.x - cx,
        oy = bx.y - cy;
      return poly([P(ox, oy), P(ox + bx.w, oy), P(ox + bx.w, oy + bx.h), P(ox, oy + bx.h)]);
    };
    switch (o.kind) {
      case "rect":
        return this.path(page, rectPath(b), { fill: o.fill, stroke: o.stroke, sw: o.sw, opacity: o.opacity, dash: o.dash });
      case "mark": {
        if (o.role === "highlight") return this.path(page, rectPath(b), { fill: o.color ?? "#facc15", opacity: o.opacity ?? 0.45, multiply: true });
        const y = o.role === "underline" ? b.y + b.h * 0.94 : b.y + b.h * 0.56;
        const t = Math.max(0.75, b.h * 0.07);
        return this.path(page, poly([{ x: b.x, y: y - t / 2 }, { x: b.x + b.w, y: y - t / 2 }, { x: b.x + b.w, y: y + t / 2 }, { x: b.x, y: y + t / 2 }]), { fill: o.color ?? "#dc2626", opacity: o.opacity ?? 1 });
      }
      case "ellipse": {
        const k = 0.5523,
          rx = b.w / 2,
          ry = b.h / 2;
        const q = (dx: number, dy: number) => {
          const p = P(dx, dy);
          return `${p.x.toFixed(3)} ${p.y.toFixed(3)}`;
        };
        const d = `M${q(rx, 0)} C${q(rx, ry * k)} ${q(rx * k, ry)} ${q(0, ry)} C${q(-rx * k, ry)} ${q(-rx, ry * k)} ${q(-rx, 0)} C${q(-rx, -ry * k)} ${q(-rx * k, -ry)} ${q(0, -ry)} C${q(rx * k, -ry)} ${q(rx, -ry * k)} ${q(rx, 0)} Z`;
        return this.path(page, d, { fill: o.fill, stroke: o.stroke, sw: o.sw, opacity: o.opacity, dash: o.dash });
      }
      case "line":
      case "arrow": {
        const x2 = o.x + o.w,
          y2 = o.y + o.h;
        const sw = o.sw ?? 2;
        await this.path(page, `M${o.x} ${o.y} L${x2} ${y2}`, { stroke: o.stroke ?? "#000000", sw, opacity: o.opacity, dash: o.dash, round: true });
        if (o.kind === "arrow") {
          const a = Math.atan2(o.h, o.w),
            L = Math.max(8, sw * 4);
          const p1 = { x: x2 - L * Math.cos(a - 0.45), y: y2 - L * Math.sin(a - 0.45) },
            p2 = { x: x2 - L * Math.cos(a + 0.45), y: y2 - L * Math.sin(a + 0.45) };
          await this.path(page, poly([{ x: x2, y: y2 }, p1, p2]), { fill: o.stroke ?? "#000000", opacity: o.opacity });
        }
        return;
      }
      case "ink": {
        const pts = o.pts ?? [];
        if (pts.length < 2) return;
        let d = `M${(pts[0] + o.x).toFixed(2)} ${(pts[1] + o.y).toFixed(2)}`;
        for (let i = 2; i + 1 < pts.length; i += 2) d += ` L${(pts[i] + o.x).toFixed(2)} ${(pts[i + 1] + o.y).toFixed(2)}`;
        if (pts.length === 2) d += ` L${(pts[0] + o.x + 0.01).toFixed(2)} ${(pts[1] + o.y).toFixed(2)}`;
        return this.path(page, d, { stroke: o.stroke ?? "#000000", sw: o.sw ?? 2, opacity: o.opacity, round: true, multiply: o.role === "highlighter" });
      }
      case "image": {
        if (!o.src) return;
        const img = await this.image(o.src);
        const p = toUser(page, P(-b.w / 2, b.h / 2).x, P(-b.w / 2, b.h / 2).y);
        page.drawImage(img, { x: p.x, y: p.y, width: b.w, height: b.h, opacity: o.opacity ?? 1, rotate: this.lib.degrees(pageFrame(page).rot - rot) });
        return;
      }
      case "text":
        return this.text(page, o, P, rectPath);
      case "note":
        return this.annot(page, o, "note");
      case "link":
        return this.annot(page, o, "link", destRef);
    }
  }

  async text(page: PDFPage, o: EdObj, P: (dx: number, dy: number) => { x: number; y: number }, rectPath: (b: Box) => string) {
    const { lib } = this;
    if (o.cover) await this.path(page, rectPath2(o.cover), { fill: o.bg ?? "#ffffff" });
    const b = norm(o);
    if (o.bg) await this.path(page, rectPath({ x: b.x - 1, y: b.y - 1, w: b.w + 2, h: b.h + 2 }), { fill: o.bg, opacity: o.opacity });
    if (!o.text) return;
    const size = o.size ?? 12,
      lh = o.lh ?? 1.2,
      ls = o.ls ?? 0,
      rot = o.rot ?? 0;
    const hex = o.color ?? "#000000";
    const font = await this.font(o);
    const col = await color(lib, hex);
    const prot = pageFrame(page).rot;
    const encodable = (s: string) => {
      try {
        font.encodeText(s);
        return true;
      } catch {
        return false;
      }
    };
    for (const [i, line] of o.text.split("\n").entries()) {
      const top = i * size * lh;
      const lw = encodable(line) ? font.widthOfTextAtSize(line, size) + ls * Math.max(0, [...line].length - 1) : lineWidth(o, line, size);
      const lx = o.align === "center" ? (b.w - lw) / 2 : o.align === "end" ? b.w - lw : 0;
      const L = (dx: number, dy: number) => P(lx + dx - b.w / 2, top + dy - b.h / 2);
      if (line && encodable(line)) {
        if (!ls) {
          const p = L(0, size * ASCENT);
          const u = toUser(page, p.x, p.y);
          page.drawText(line, { x: u.x, y: u.y, size, font, color: col, opacity: o.opacity ?? 1, rotate: lib.degrees(prot - rot) });
        } else {
          let adv = 0;
          for (const ch of line) {
            const p = L(adv, size * ASCENT);
            const u = toUser(page, p.x, p.y);
            page.drawText(ch, { x: u.x, y: u.y, size, font, color: col, opacity: o.opacity ?? 1, rotate: lib.degrees(prot - rot) });
            adv += font.widthOfTextAtSize(ch, size) + ls;
          }
        }
      } else if (line) {
        // Scripts the standard fonts cannot encode (Arabic, CJK, Devanagari...) go in as a crisp image.
        const k = 4;
        const cv = document.createElement("canvas");
        cv.width = Math.max(1, Math.ceil((lw + 4) * k));
        cv.height = Math.max(1, Math.ceil(size * 1.3 * k));
        const c = cv.getContext("2d")!;
        c.font = cssFont(o, size * k);
        (c as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${ls * k}px`;
        c.fillStyle = hex;
        c.fillText(line, 2 * k, size * (0.1 + ASCENT) * k);
        const bytes = new Uint8Array(await (await canvasBlob(cv, "image/png")).arrayBuffer());
        const img = await this.doc.embedPng(bytes);
        const p = L(-2, size * 1.2);
        const u = toUser(page, p.x, p.y);
        page.drawImage(img, { x: u.x, y: u.y, width: lw + 4, height: size * 1.3, opacity: o.opacity ?? 1, rotate: lib.degrees(prot - rot) });
      }
      const deco = async (dy: number) => {
        const a = L(0, dy),
          z = L(lw, dy);
        await this.path(page, `M${a.x} ${a.y} L${z.x} ${z.y}`, { stroke: hex, sw: Math.max(0.5, size * 0.06), opacity: o.opacity });
      };
      if (o.underline && line) await deco(size * (ASCENT + 0.1));
      if (o.strike && line) await deco(size * (ASCENT - 0.28));
    }
  }

  async annot(page: PDFPage, o: EdObj, type: "note" | "link", destRef?: (id: string) => unknown) {
    const { PDFName, PDFString, PDFHexString, PDFNumber } = this.lib;
    const b = type === "note" ? { x: o.x, y: o.y, w: 20, h: 20 } : bounds(o);
    const a = toUser(page, b.x, b.y),
      z = toUser(page, b.x + b.w, b.y + b.h);
    const Rect = [Math.min(a.x, z.x), Math.min(a.y, z.y), Math.max(a.x, z.x), Math.max(a.y, z.y)];
    const ctx = this.doc.context;
    let annot;
    if (type === "note") {
      const [r, g, bl] = hexToRgb01(o.color ?? "#facc15");
      annot = ctx.obj({ Type: "Annot", Subtype: "Text", Rect, Name: "Comment", C: [r, g, bl], F: 4, Open: false });
      annot.set(PDFName.of("Contents"), PDFHexString.fromText(o.text ?? ""));
      annot.set(PDFName.of("M"), PDFString.fromDate(new Date()));
      annot.set(PDFName.of("CA"), PDFNumber.of(1));
    } else {
      annot = ctx.obj({ Type: "Annot", Subtype: "Link", Rect, Border: [0, 0, 0], F: 4 });
      if (o.dest && destRef?.(o.dest)) annot.set(PDFName.of("Dest"), ctx.obj([destRef(o.dest), "XYZ", null, null, null] as never));
      else if (o.url) {
        const act = ctx.obj({ Type: "Action", S: "URI" });
        act.set(PDFName.of("URI"), PDFString.of(o.url));
        annot.set(PDFName.of("A"), act);
      } else return;
    }
    page.node.addAnnot(ctx.register(annot));
  }
}

function rectPath2(b: Box) {
  return `M${b.x} ${b.y} L${b.x + b.w} ${b.y} L${b.x + b.w} ${b.y + b.h} L${b.x} ${b.y + b.h} Z`;
}

/** Apply form values to the first source's form. */
function fillForm(lib: Lib, d: PDFDocument, values: Record<string, string | boolean>) {
  let form;
  try {
    form = d.getForm();
  } catch {
    return null;
  }
  for (const [name, v] of Object.entries(values)) {
    try {
      const f = form.getField(name);
      if (f instanceof lib.PDFTextField) f.setText(String(v ?? ""));
      else if (f instanceof lib.PDFCheckBox) (v ? f.check() : f.uncheck());
      else if (f instanceof lib.PDFRadioGroup) (v ? f.select(String(v)) : f.clear());
      else if (f instanceof lib.PDFDropdown) (v ? f.select(String(v)) : f.clear());
      else if (f instanceof lib.PDFOptionList) (v ? f.select(String(v)) : f.clear());
    } catch {
      /* read-only or unusual field */
    }
  }
  return form;
}

export async function buildPdf(sources: Source[], s: DocState, opts: ExportOpts): Promise<Uint8Array> {
  const lib = await import("pdf-lib");
  const refs = opts.only ? s.pages.filter((p) => opts.only!.includes(p.id)) : s.pages;
  const d = sources[0] ? await lib.PDFDocument.load(sources[0].bytes, { ignoreEncryption: true, updateMetadata: false }) : await lib.PDFDocument.create();
  const redacted = new Set(s.objs.filter((o) => o.role === "redact").map((o) => o.page));
  const flat = new Set(redacted);
  if (opts.secureEdits) for (const o of s.objs) if (o.cover) flat.add(o.page);

  // 1. Form values (first source only), flattened when asked or when a page will become an image.
  const form = sources[0] && Object.keys(s.form).length ? fillForm(lib, d, s.form) : null;
  const flatHasMain = refs.some((r) => flat.has(r.id) && r.src === 0);
  if (opts.flattenForm || flatHasMain) {
    try {
      (form ?? d.getForm()).flatten();
    } catch {
      /* no form */
    }
  }

  // 2. Compose pages in order. Pages of the first source are reused (links and fields survive);
  //    a page used twice is copied; other sources are copied in.
  const own = d.getPages();
  const used = new Set<number>();
  const others = new Map<number, PDFDocument>();
  const out: PDFPage[] = [];
  for (const r of refs) {
    if (r.src < 0) out.push(d.addPage([r.w, r.h]));
    else if (r.src === 0) {
      if (!used.has(r.n)) {
        used.add(r.n);
        out.push(own[r.n]);
      } else out.push((await d.copyPages(d, [r.n]))[0]);
    } else {
      let od = others.get(r.src);
      if (!od) others.set(r.src, (od = await lib.PDFDocument.load(sources[r.src].bytes, { ignoreEncryption: true, updateMetadata: false })));
      out.push((await d.copyPages(od, [r.n]))[0]);
    }
  }
  for (let i = d.getPageCount() - 1; i >= 0; i--) d.removePage(i);
  for (const p of out) d.addPage(p);

  // 3. Objects, in stacking order. Redaction boxes are burned in below.
  const index = new Map(refs.map((r, i) => [r.id, i]));
  const painter = new Painter(lib, d);
  const final = d.getPages();
  for (const o of s.objs) {
    if (o.role === "redact" || o.kind === "note" || o.kind === "link") continue;
    const i = index.get(o.page);
    if (i === undefined) continue;
    await painter.draw(final[i], o);
  }

  // 4. Flatten pages with redactions (and edited text, when asked) into images.
  const flatIdx = refs.map((r, i) => (flat.has(r.id) ? i : -1)).filter((i) => i >= 0);
  let doc = d;
  if (flatIdx.length) {
    const mid = await d.save();
    const js = await openPdfjs(mid);
    doc = await lib.PDFDocument.load(mid, { updateMetadata: false });
    const scale = (opts.dpi ?? 200) / 72;
    for (const i of flatIdx) {
      const page = await js.getPage(i + 1);
      const vp = page.getViewport({ scale });
      const cv = document.createElement("canvas");
      cv.width = Math.ceil(vp.width);
      cv.height = Math.ceil(vp.height);
      const ctx = cv.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      ctx.fillStyle = "#000";
      for (const o of s.objs) {
        if (o.role !== "redact" || o.page !== refs[i].id) continue;
        const b = norm(o);
        ctx.fillRect(Math.floor(b.x * scale) - 1, Math.floor(b.y * scale) - 1, Math.ceil(b.w * scale) + 2, Math.ceil(b.h * scale) + 2);
      }
      page.cleanup();
      const img = await doc.embedJpg(new Uint8Array(await (await canvasBlob(cv, "image/jpeg", 0.92)).arrayBuffer()));
      const { width, height } = pageFrame(doc.getPage(i));
      const np = doc.insertPage(i, [width, height]);
      np.drawImage(img, { x: 0, y: 0, width, height });
      doc.removePage(i + 1);
      cv.width = cv.height = 0;
    }
    js.destroy();
  }

  // 5. Comments and links go on last, so flattening a page does not drop them.
  const pages = doc.getPages();
  const painter2 = new Painter(lib, doc);
  const destRef2 = (id: string) => (index.has(id) ? pages[index.get(id)!].ref : undefined);
  for (const o of s.objs) {
    if (o.kind !== "note" && o.kind !== "link") continue;
    const i = index.get(o.page);
    if (i !== undefined) await painter2.draw(pages[i], o, destRef2);
  }

  // 6. Editor rotations.
  refs.forEach((r, i) => {
    if (!r.rot) return;
    const base = flat.has(r.id) ? 0 : pages[i].getRotation().angle;
    pages[i].setRotation(lib.degrees((((base + r.rot) % 360) + 360) % 360));
  });

  if (opts.meta) {
    doc.setTitle(opts.meta.title);
    doc.setAuthor(opts.meta.author);
    doc.setSubject(opts.meta.subject);
    doc.setKeywords(opts.meta.keywords.split(/[,;]\s*/).filter(Boolean));
  }
  doc.setModificationDate(new Date());
  return doc.save({ useObjectStreams: true });
}
