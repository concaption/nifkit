// Image -> PDF page helpers.
import type { PDFDocument } from "pdf-lib";
import { canvasBlob, loadPdfLib } from "./core";
import { fileBitmap } from "../kit-image";

export const PAGE_SIZES: Record<string, [number, number] | null> = { fit: null, a4: [595.28, 841.89], letter: [612, 792], legal: [612, 1008], a5: [419.53, 595.28] };

/** Embed any browser-decodable image (PNG/JPEG directly, others via canvas). */
export async function embedAnyImage(doc: PDFDocument, f: Blob) {
  const bytes = new Uint8Array(await f.arrayBuffer());
  if (f.type === "image/jpeg") return doc.embedJpg(bytes);
  if (f.type === "image/png") return doc.embedPng(bytes);
  const bmp = await fileBitmap(f);
  const cv = document.createElement("canvas");
  cv.width = bmp.width;
  cv.height = bmp.height;
  cv.getContext("2d")!.drawImage(bmp, 0, 0);
  bmp.close();
  return doc.embedPng(new Uint8Array(await (await canvasBlob(cv, "image/png")).arrayBuffer()));
}

/** Add one image as a page. size = key of PAGE_SIZES; margin in points. */
export async function addImagePage(doc: PDFDocument, f: Blob, size = "fit", margin = 0, orientation: "auto" | "portrait" | "landscape" = "auto") {
  const img = await embedAnyImage(doc, f);
  const ps = PAGE_SIZES[size] ?? null;
  const landscape = orientation === "landscape" || (orientation === "auto" && img.width > img.height);
  const [pw, ph] = ps ? (landscape ? [ps[1], ps[0]] : ps) : [img.width + margin * 2, img.height + margin * 2];
  const page = doc.addPage([pw, ph]);
  const s = Math.min((pw - margin * 2) / img.width, (ph - margin * 2) / img.height, ps ? Infinity : 1);
  const w = img.width * s,
    h = img.height * s;
  page.drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
  return page;
}

export async function imageToPdfBytes(f: Blob) {
  const { PDFDocument } = await loadPdfLib();
  const doc = await PDFDocument.create();
  await addImagePage(doc, f, "fit", 0);
  return doc.save();
}
