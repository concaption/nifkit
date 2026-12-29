// Canvas to PNG, JPG or a true-size PDF page.
import { canvasToBlob } from "../_image-3/img";

export const MM = 72 / 25.4;
export type Out = "png" | "jpg" | "pdf";

/** One PDF page per canvas, each `mm` wide and tall. */
export async function canvasesToPdf(pages: HTMLCanvasElement[], mm: [number, number]): Promise<Blob> {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  for (const cv of pages) {
    const img = await doc.embedJpg(new Uint8Array(await (await canvasToBlob(cv, "image/jpeg", 0.93)).arrayBuffer()));
    const page = doc.addPage([mm[0] * MM, mm[1] * MM]);
    page.drawImage(img, { x: 0, y: 0, width: mm[0] * MM, height: mm[1] * MM });
  }
  return new Blob([(await doc.save()) as BlobPart], { type: "application/pdf" });
}

export async function exportCanvas(cv: HTMLCanvasElement, out: Out, mm?: [number, number]): Promise<Blob> {
  if (out === "png") return canvasToBlob(cv, "image/png");
  if (out === "jpg") return canvasToBlob(cv, "image/jpeg", 0.93);
  // Screen sizes have no paper size: 150 px per inch.
  return canvasesToPdf([cv], mm ?? [(cv.width / 150) * 25.4, (cv.height / 150) * 25.4]);
}
