// Opening and saving files in the browser: format detection, image loading/conversion, exports, printing, sample.
import { DEFAULT_PAGE, dataUrlToBytes, esc, PageSettings, sniffImage } from "./dom";
import type { ImageLoader, LoadedImage } from "./docx-write";
import { Block, blocksToHtml, readBlocks } from "./model";
import { docCss } from "./styles";

export type Opened = { html: string; page: PageSettings | null; warnings: string[] };
export const ACCEPT = ".docx,.odt,.rtf,.html,.htm,.md,.markdown,.txt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.oasis.opendocument.text,application/rtf,text/rtf,text/html,text/markdown,text/plain";
export const GENERATOR = "Nifkit Word editor";

const ext = (name: string) => name.toLowerCase().replace(/^.*\./, "");

function toHtml(blocks: Block[]) {
  return blocksToHtml(blocks.length ? blocks : [{ k: "p", style: "p", runs: [] }]);
}

export function htmlFromString(html: string): Opened {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const ours = doc.querySelector(`meta[name=generator][content="${GENERATOR}"]`);
  const pm = doc.querySelector("meta[name=nifkit-page]")?.getAttribute("content");
  let page: PageSettings | null = null;
  if (pm) {
    const v = pm.split(",").map(Number);
    if (v.length === 6 && v.every((x) => isFinite(x) && x >= 0)) page = { w: v[0], h: v[1], mt: v[2], mr: v[3], mb: v[4], ml: v[5] };
  }
  const root = doc.querySelector("main.doc") ?? doc.body;
  return { html: toHtml(readBlocks(root, { collapse: !ours })), page, warnings: [] };
}

export function textToHtml(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\f/g, "\n").split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  return toHtml(lines.map((l) => ({ k: "p" as const, style: "p" as const, runs: l ? [{ text: l, m: {} }] : [] })));
}

export async function openFile(file: File): Promise<Opened> {
  const e = ext(file.name);
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const isZip = head[0] === 0x50 && head[1] === 0x4b;
  if (head[0] === 0xd0 && head[1] === 0xcf) throw new Error("legacy-doc");
  if (e === "docx" || e === "docm" || e === "dotx" || (isZip && e !== "odt")) {
    const { readDocx } = await import("./docx-read");
    const r = await readDocx(await file.arrayBuffer());
    return { html: toHtml(r.blocks), page: r.page, warnings: r.warnings };
  }
  if (e === "odt" || e === "ott") {
    const { readOdt } = await import("./odt");
    const r = await readOdt(await file.arrayBuffer());
    return { html: toHtml(r.blocks), page: r.page, warnings: r.warnings };
  }
  const text = await file.text();
  if (e === "rtf" || /^\s*\{\\rtf/.test(text)) {
    const { readRtf } = await import("./rtf");
    return { html: toHtml(readRtf(text)), page: null, warnings: [] };
  }
  if (e === "html" || e === "htm" || e === "xhtml" || (/^\s*</.test(text) && /<(html|body|p|div|h1)\b/i.test(text.slice(0, 2000)))) return htmlFromString(text);
  if (e === "md" || e === "markdown" || e === "mdown") {
    const { marked } = await import("marked");
    const html = await marked.parse(text, { gfm: true, breaks: false });
    return { html: toHtml(readBlocks(new DOMParser().parseFromString(html, "text/html").body)), page: null, warnings: [] };
  }
  return { html: textToHtml(text), page: null, warnings: [] };
}

// ---------------------------------------------------------------- images

async function rawImage(src: string): Promise<LoadedImage | null> {
  const d = dataUrlToBytes(src);
  if (d) return { bytes: d.bytes, mime: sniffImage(d.bytes) ?? d.mime };
  try {
    const res = await fetch(src);
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    return { bytes, mime: sniffImage(bytes) ?? res.headers.get("content-type") ?? "" };
  } catch {
    return null;
  }
}
async function toPng(img: LoadedImage): Promise<LoadedImage | null> {
  const url = URL.createObjectURL(new Blob([img.bytes as BlobPart], { type: img.mime || "image/png" }));
  try {
    const el = new Image();
    el.src = url;
    await el.decode();
    const w = el.naturalWidth || 300,
      h = el.naturalHeight || 150;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    c.getContext("2d")!.drawImage(el, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
    if (!blob) return null;
    return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: "image/png" };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
/** Loader for writers: keeps formats the target supports, converts the rest (WebP, SVG, ...) to PNG. */
export function browserLoader(keep: string[]): ImageLoader {
  return async (src) => {
    const img = await rawImage(src);
    if (!img) return null;
    if (keep.includes(img.mime)) return img;
    return toPng(img);
  };
}
export const docxLoader = browserLoader(["image/png", "image/jpeg", "image/gif", "image/bmp"]);
export const pdfLoader = browserLoader(["image/png", "image/jpeg"]);

/** Read an image file as a data URL, downscaling very large photos so the document stays light. */
export async function imageFileToDataUrl(file: File, maxSide = 2000): Promise<{ src: string; w: number; h: number }> {
  const url = URL.createObjectURL(file);
  try {
    const el = new Image();
    el.src = url;
    await el.decode();
    let w = el.naturalWidth,
      h = el.naturalHeight;
    const keep = /^image\/(png|jpeg|gif)$/.test(file.type) && Math.max(w, h) <= maxSide && file.size < 3_000_000;
    if (keep) {
      const src = await new Promise<string>((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result));
        fr.onerror = () => rej(fr.error);
        fr.readAsDataURL(file);
      });
      return { src, w, h };
    }
    const k = Math.min(1, maxSide / Math.max(w, h));
    w = Math.round(w * k);
    h = Math.round(h * k);
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    c.getContext("2d")!.drawImage(el, 0, 0, w, h);
    const jpg = file.type === "image/jpeg";
    return { src: c.toDataURL(jpg ? "image/jpeg" : "image/png", 0.9), w, h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------------------------------------------------------------- html / print

export function standaloneHtml(bodyHtml: string, page: PageSettings, title: string, forPrint = false) {
  const css = docCss(".doc", page, true);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="generator" content="${GENERATOR}"><meta name="nifkit-page" content="${[page.w, page.h, page.mt, page.mr, page.mb, page.ml].join(",")}"><title>${esc(title)}</title>
<style>
@page{size:${page.w}mm ${page.h}mm;margin:${page.mt}mm ${page.mr}mm ${page.mb}mm ${page.ml}mm}
html,body{margin:0;background:${forPrint ? "#fff" : "#f3f4f6"}}
.doc{box-sizing:border-box;background:#fff;${forPrint ? "" : `max-width:${page.w}mm;margin:24px auto;padding:${page.mt}mm ${page.mr}mm ${page.mb}mm ${page.ml}mm;box-shadow:0 1px 4px rgba(0,0,0,.12);`}}
@media print{html,body{background:#fff}.doc{max-width:none;margin:0;padding:0;box-shadow:none}h1,h2,h3,h4{break-after:avoid}tr,img{break-inside:avoid}}
${css}
</style></head><body><main class="doc">${bodyHtml}</main></body></html>`;
}

/** Print through a hidden iframe so only the document prints (Save as PDF from the dialog). */
export async function printHtml(bodyHtml: string, page: PageSettings, title: string) {
  const f = document.createElement("iframe");
  f.setAttribute("aria-hidden", "true");
  f.style.cssText = "position:fixed;inset-inline-end:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(f);
  const d = f.contentDocument!;
  d.open();
  d.write(standaloneHtml(bodyHtml, page, title, true));
  d.close();
  await Promise.all(Array.from(d.images).map((i) => (i.complete ? null : i.decode().catch(() => null))));
  await new Promise((r) => setTimeout(r, 50));
  const w = f.contentWindow!;
  const done = () => setTimeout(() => f.remove(), 500);
  w.addEventListener("afterprint", done, { once: true });
  w.focus();
  w.print();
  setTimeout(done, 60_000);
}

// ---------------------------------------------------------------- sample

function chartDataUrl(): string {
  const c = document.createElement("canvas");
  c.width = 560;
  c.height = 220;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, 560, 220);
  const vals = [42, 58, 51, 74, 88, 97];
  const labels = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];
  g.strokeStyle = "#d0d7de";
  g.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    g.beginPath();
    g.moveTo(40, 20 + i * 40);
    g.lineTo(540, 20 + i * 40);
    g.stroke();
  }
  vals.forEach((v, i) => {
    const x = 70 + i * 80;
    const h = v * 1.6;
    g.fillStyle = i === vals.length - 1 ? "#2563eb" : "#93c5fd";
    g.fillRect(x, 180 - h, 44, h);
    g.fillStyle = "#57606a";
    g.font = "14px sans-serif";
    g.textAlign = "center";
    g.fillText(labels[i], x + 22, 204);
  });
  return c.toDataURL("image/png");
}

export function sampleHtml(t: Record<string, string>): string {
  const img = chartDataUrl();
  return `<p data-style="title">${esc(t.sTitle)}</p>
<p><em>${esc(t.sSubtitle)}</em></p>
<h1>${esc(t.sH1)}</h1>
<p>${esc(t.sIntro1)} <strong>${esc(t.sBold)}</strong>, <em>${esc(t.sItalic)}</em>, <u>${esc(t.sUnderline)}</u>, <span style="color: #c2410c">${esc(t.sColour)}</span> ${esc(t.sAnd)} <span style="background-color: #fff59d">${esc(t.sHighlight)}</span>. ${esc(t.sIntro2)} <a href="https://nifkit.com">nifkit.com</a>.</p>
<h2>${esc(t.sH2a)}</h2>
<ul><li>${esc(t.sL1)}</li><li>${esc(t.sL2)}<ul><li>${esc(t.sL3)}</li></ul></li><li>${esc(t.sL4)}</li></ul>
<ul data-type="check"><li data-checked="true">${esc(t.sC1)}</li><li data-checked="false">${esc(t.sC2)}</li></ul>
<h2>${esc(t.sH2b)}</h2>
<table><tbody><tr><th>${esc(t.sT1)}</th><th>${esc(t.sT2)}</th><th>${esc(t.sT3)}</th></tr><tr><td><p>${esc(t.sR1)}</p></td><td><p>${esc(t.sR1b)}</p></td><td><p>${esc(t.sR1c)}</p></td></tr><tr><td><p>${esc(t.sR2)}</p></td><td><p>${esc(t.sR2b)}</p></td><td><p>${esc(t.sR2c)}</p></td></tr></tbody></table>
<p style="text-align: center"><img src="${img}" width="420" alt="${esc(t.sChartAlt)}"></p>
<blockquote>${esc(t.sQuote)}</blockquote>
<h3>${esc(t.sH3)}</h3>
<ol><li>${esc(t.sO1)}</li><li>${esc(t.sO2)}</li><li>${esc(t.sO3)}</li></ol>
<p style="text-align: justify">${esc(t.sOutro)}</p>`;
}

export async function sampleDocx(t: Record<string, string>): Promise<File> {
  const { writeDocx } = await import("./docx-write");
  const blocks = readBlocks(new DOMParser().parseFromString(sampleHtml(t), "text/html").body);
  const bytes = await writeDocx(blocks, DEFAULT_PAGE, { load: docxLoader, meta: { title: t.sTitle } });
  return new File([bytes as BlobPart], "sample.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}
