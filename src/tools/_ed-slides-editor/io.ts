"use client";
// Opening and saving: .pptx / .odp / JSON project in; .pptx, .pdf, PNG/JPG zip and JSON project out.
import { THEMES, layoutSlide, line, mix, para, shape, table, textBox, uid, type Deck, type ImageObj, type Slide } from "./model";
import { canvasBlob, loadImage, renderSlide } from "./render-canvas";

export const PROJECT_FORMAT = "nifkit-slides";

export function toProject(deck: Deck) {
  return JSON.stringify({ format: PROJECT_FORMAT, version: 1, deck });
}

function validDeck(d: unknown): d is Deck {
  const x = d as Deck;
  return !!x && typeof x.w === "number" && typeof x.h === "number" && Array.isArray(x.slides) && x.slides.every((s) => Array.isArray(s.objs));
}

export function fromProject(text: string): Deck {
  const j = JSON.parse(text);
  const d = j?.format === PROJECT_FORMAT ? j.deck : j;
  if (!validDeck(d)) throw new Error("bad-json");
  d.theme = d.theme ?? THEMES[0];
  d.slides = d.slides.map((s: Slide) => ({ ...s, id: s.id || uid("s"), bg: s.bg ?? { color: "#ffffff" }, notes: s.notes ?? "", transition: s.transition ?? { type: "none", dur: 0.5 } }));
  return d;
}

export type Opened = { deck: Deck; warnings: string[] };

export async function openFile(f: File, opts: { imageLabel?: string } = {}): Promise<Opened> {
  const name = f.name.toLowerCase();
  if (name.endsWith(".json") || f.type === "application/json") return { deck: fromProject(await f.text()), warnings: [] };
  const buf = await f.arrayBuffer();
  if (name.endsWith(".odp")) {
    const { readOdp } = await import("./odp-read");
    return { deck: await readOdp(buf), warnings: [] };
  }
  if (name.endsWith(".ppt")) throw new Error("ppt");
  const { readPptx } = await import("./pptx-read");
  return readPptx(buf, undefined, opts);
}

// ---------- images ----------

export async function fileToDataUrl(f: File, max = 2400): Promise<{ src: string; w: number; h: number }> {
  const raw = await new Promise<string>((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(fr.result as string);
    fr.onerror = () => rej(fr.error);
    fr.readAsDataURL(f);
  });
  const im = await loadImage(raw);
  if (!im) throw new Error("image");
  const w = im.naturalWidth || 400,
    h = im.naturalHeight || 300;
  if (f.type === "image/svg+xml" || (Math.max(w, h) <= max && f.size < 1.5e6)) return { src: raw, w, h };
  const s = Math.min(1, max / Math.max(w, h));
  const cv = document.createElement("canvas");
  cv.width = Math.round(w * s);
  cv.height = Math.round(h * s);
  cv.getContext("2d")!.drawImage(im, 0, 0, cv.width, cv.height);
  const png = f.type === "image/png" || f.type === "image/gif" || f.type === "image/webp";
  const blob = await canvasBlob(cv, png ? "image/png" : "image/jpeg", 0.9);
  const src = await new Promise<string>((res) => {
    const fr = new FileReader();
    fr.onload = () => res(fr.result as string);
    fr.readAsDataURL(blob);
  });
  return { src, w: cv.width, h: cv.height };
}

/** Bake a crop or convert an unsupported image (SVG, WebP, BMP) to PNG for PowerPoint. */
export async function prepImage(src: string, crop?: ImageObj["crop"]): Promise<string> {
  const im = await loadImage(src);
  if (!im) return src;
  const c = crop ?? { l: 0, t: 0, r: 0, b: 0 };
  const W = im.naturalWidth || 800,
    H = im.naturalHeight || 600;
  const sw = Math.max(1, Math.round(W * (1 - c.l - c.r))),
    sh = Math.max(1, Math.round(H * (1 - c.t - c.b)));
  const cv = document.createElement("canvas");
  cv.width = sw;
  cv.height = sh;
  cv.getContext("2d")!.drawImage(im, c.l * W, c.t * H, sw, sh, 0, 0, sw, sh);
  return cv.toDataURL("image/png");
}

// ---------- exports ----------

export async function exportPptx(deck: Deck): Promise<Blob> {
  const { writePptx } = await import("./pptx-write");
  const bytes = await writePptx(deck, { prepImage });
  return new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
}

const tick = () => new Promise((r) => setTimeout(r, 0));

export async function exportPdf(deck: Deck, opts: { includeHidden: boolean; onProgress?: (i: number, n: number) => void }): Promise<Blob> {
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  if (deck.title) pdf.setTitle(deck.title);
  const slides = deck.slides.filter((s) => opts.includeHidden || !s.hidden);
  const cv = document.createElement("canvas");
  for (let i = 0; i < slides.length; i++) {
    opts.onProgress?.(i, slides.length);
    await renderSlide(slides[i], deck, 2, cv);
    const jpg = await canvasBlob(cv, "image/jpeg", 0.92);
    const img = await pdf.embedJpg(new Uint8Array(await jpg.arrayBuffer()));
    const page = pdf.addPage([deck.w, deck.h]);
    page.drawImage(img, { x: 0, y: 0, width: deck.w, height: deck.h });
    await tick();
  }
  const bytes = await pdf.save();
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}

export async function exportImages(deck: Deck, opts: { type: "png" | "jpg"; scale: number; includeHidden: boolean; base: string; onProgress?: (i: number, n: number) => void }): Promise<Blob> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  const cv = document.createElement("canvas");
  const slides = deck.slides.filter((s) => opts.includeHidden || !s.hidden);
  for (let i = 0; i < slides.length; i++) {
    opts.onProgress?.(i, slides.length);
    await renderSlide(slides[i], deck, opts.scale, cv);
    const b = await canvasBlob(cv, opts.type === "png" ? "image/png" : "image/jpeg", 0.92);
    zip.file(`${opts.base}-${String(i + 1).padStart(2, "0")}.${opts.type}`, b);
    await tick();
  }
  return zip.generateAsync({ type: "blob" });
}

export async function exportOne(slide: Slide, deck: Deck, type: "png" | "jpg", scale: number): Promise<Blob> {
  const cv = await renderSlide(slide, deck, scale);
  return canvasBlob(cv, type === "png" ? "image/png" : "image/jpeg", 0.92);
}

// ---------- sample ----------

function sampleImage(a: string, b: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="800" height="600" fill="url(#g)"/><circle cx="600" cy="170" r="90" fill="#fff" fill-opacity=".85"/><path d="M0 600 L260 300 L430 470 L560 360 L800 600Z" fill="#000" fill-opacity=".25"/><path d="M0 600 L180 420 L330 520 L470 430 L800 600Z" fill="#000" fill-opacity=".35"/></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

/** A small deck that shows off the editor: layouts, bullets, shapes, an image, a table, notes, transitions. */
export function sampleDeck(t: Record<string, string>): Deck {
  const th = THEMES[0];
  const d: Deck = { w: 960, h: 540, title: t.sampleTitle, theme: th, slides: [] };
  const fill = (s: Slide, texts: string[][]) => {
    let k = 0;
    for (const o of s.objs) {
      if (o.kind !== "shape" || !o.text || !o.ph || o.ph === "image") continue;
      const lines = texts[k++] ?? [];
      const p0 = o.text.paras[0];
      o.text.paras = lines.map((l) => ({ ...p0, runs: [{ ...(p0.end ?? p0.runs[0]), text: l }] }));
    }
    return s;
  };
  const s1 = fill(layoutSlide("title", d), [[t.sampleTitle], [t.sampleSub]]);
  s1.bg = { color: "#0f172a" };
  s1.objs.forEach((o) => {
    if (o.kind === "shape" && o.text) o.text.paras.forEach((p) => p.runs.forEach((r) => (r.color = o.ph === "title" ? "#ffffff" : "#94a3b8")));
  });
  s1.objs.unshift({ ...shape("ellipse", 760, -120, 320, 320, th), fill: "#2563eb", opacity: 0.55, text: undefined });
  s1.objs.unshift({ ...shape("ellipse", -90, 360, 260, 260, th), fill: "#f59e0b", opacity: 0.35, text: undefined });
  s1.notes = t.sampleNotes1;
  s1.transition = { type: "fade", dur: 0.6 };

  const s2 = fill(layoutSlide("titleContent", d), [[t.sampleAgenda], [t.sampleB1, t.sampleB2, t.sampleB3, t.sampleB4]]);
  const body = s2.objs[1];
  if (body.kind === "shape" && body.text) {
    body.text.paras[1].runs = [{ ...body.text.paras[1].runs[0], text: t.sampleB2, b: true, color: th.accent }];
    body.text.paras[3].level = 1;
  }
  s2.transition = { type: "push", dur: 0.6 };
  s2.notes = t.sampleNotes2;

  const s3 = fill(layoutSlide("titleOnly", d), [[t.sampleShapes]]);
  const names = [t.sampleStep1, t.sampleStep2, t.sampleStep3];
  names.forEach((n, i) => {
    const sh = shape(i === 1 ? "ellipse" : "roundRect", 90 + i * 290, 230, 200, 120, th);
    sh.fill = [th.accent, th.accent2, "#10b981"][i];
    sh.shadow = { blur: 12, dist: 4, color: "#000000" };
    if (sh.text) sh.text.paras = [para(n, { size: 20, b: true, color: "#ffffff", font: th.body }, { align: "center" })];
    s3.objs.push(sh);
    if (i < 2) s3.objs.push({ ...line(300 + i * 290, 290, 70, 0, th, true), stroke: mix(th.fg, th.bg, 0.4) });
  });
  s3.objs.push({ ...shape("star5", 820, 60, 70, 70, th), fill: "#facc15", text: undefined, rot: 12 });
  s3.transition = { type: "wipe", dur: 0.6 };

  const s4 = fill(layoutSlide("imageCaption", d), [[t.samplePhoto], [t.samplePhotoCaption]]);
  const ph = s4.objs[0];
  s4.objs[0] = { id: uid(), kind: "image", x: ph.x, y: ph.y, w: ph.w, h: ph.h, rot: 0, opacity: 1, src: sampleImage("#38bdf8", "#6366f1"), crop: { l: 0, t: 0.03, r: 0, b: 0.03 } };

  const s5 = fill(layoutSlide("titleOnly", d), [[t.sampleTable]]);
  const tb = table(4, 3, 62, 150, 836, th);
  const data = [
    [t.sampleColPlan, t.sampleColUsers, t.sampleColGrowth],
    [t.samplePlan1, "1,240", "+12%"],
    [t.samplePlan2, "860", "+31%"],
    [t.samplePlan3, "310", "+48%"],
  ];
  tb.cells.forEach((row, r) => row.forEach((c, k) => (c.text.paras[0].runs = [{ ...(c.text.paras[0].end ?? {}), text: data[r][k] }])));
  s5.objs.push(tb);
  s5.objs.push(textBox(62, 330 + 40, 836, 60, [para(t.sampleTableNote, { size: 16, i: true, color: th.muted, font: th.body })]));
  s5.transition = { type: "zoom", dur: 0.6 };

  const s6 = fill(layoutSlide("section", d), [[t.sampleThanks], [t.sampleThanksSub]]);
  d.slides = [s1, s2, s3, s4, s5, s6];
  return d;
}
