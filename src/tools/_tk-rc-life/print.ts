// Print, PNG and PDF output for SVG pages (printable-calendar, year-progress). pdf-lib loads on demand.

export const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Print SVG pages (one per sheet) through a hidden iframe, so the tool page itself is not printed. */
export function printSvgPages(svgs: string[], paper: "a4" | "letter", landscape: boolean, title: string) {
  const size = `${paper === "a4" ? "A4" : "letter"} ${landscape ? "landscape" : "portrait"}`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escHtml(title)}</title><style>@page{size:${size};margin:0}html,body{margin:0;padding:0}.p{width:100vw;height:100vh;page-break-after:always;break-after:page;display:flex;align-items:center;justify-content:center}.p:last-child{page-break-after:auto;break-after:auto}svg{width:100%;height:100%}</style></head><body>${svgs.map((s) => `<div class="p">${s}</div>`).join("")}</body></html>`;
  const f = document.createElement("iframe");
  Object.assign(f.style, { position: "fixed", width: "0", height: "0", border: "0" });
  f.setAttribute("aria-hidden", "true");
  f.srcdoc = html;
  f.onload = () => {
    f.contentWindow?.focus();
    f.contentWindow?.print();
    setTimeout(() => f.remove(), 60_000);
  };
  document.body.appendChild(f);
}

/** Draw an SVG string onto a canvas at `scale`. */
export async function svgCanvas(svg: string, w: number, h: number, scale = 2, bg: string | null = "#ffffff"): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error("svg"));
      img.src = url;
    });
    const cv = document.createElement("canvas");
    cv.width = Math.round(w * scale);
    cv.height = Math.round(h * scale);
    const ctx = cv.getContext("2d")!;
    if (bg) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, cv.width, cv.height);
    }
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    return cv;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const canvasBlob = (cv: HTMLCanvasElement, type = "image/png", q?: number) => new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), type, q));

export async function svgToPng(svg: string, w: number, h: number, scale = 2, bg: string | null = "#ffffff") {
  return canvasBlob(await svgCanvas(svg, w, h, scale, bg));
}

const PT: Record<"a4" | "letter", [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] };

/** A PDF with one page per SVG (each page already drawn at the paper's aspect), rasterised at 200 dpi. */
export async function svgPagesToPdf(pages: { svg: string; w: number; h: number }[], paper: "a4" | "letter", landscape: boolean, title?: string): Promise<Blob> {
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  if (title) pdf.setTitle(title);
  pdf.setProducer("Nifkit");
  const [pw, ph] = landscape ? [PT[paper][1], PT[paper][0]] : PT[paper];
  for (const p of pages) {
    const cv = await svgCanvas(p.svg, p.w, p.h, 200 / 96);
    const img = await pdf.embedJpg(new Uint8Array(await (await canvasBlob(cv, "image/jpeg", 0.92)).arrayBuffer()));
    const page = pdf.addPage([pw, ph]);
    page.drawImage(img, { x: 0, y: 0, width: pw, height: ph });
  }
  const bytes = await pdf.save();
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}

/** The theme's brand colour as #rrggbb (for colours baked into exported images). */
export function brandHex(fallback = "#2563eb"): string {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue("--fx-brand-primary").trim();
    const n = raw.split(/[\s,]+/).map(Number);
    if (n.length >= 3 && n.slice(0, 3).every((x) => Number.isFinite(x))) return `#${n.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, "0")).join("")}`;
  } catch {}
  return fallback;
}
