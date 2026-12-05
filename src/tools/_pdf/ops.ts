// Page-list operations on decrypted PDF bytes.
import { loadPdfLib, normRot, openPdfLib } from "./core";

/** New PDF made of `order` (0-based page indexes, repeats allowed), with optional extra rotation per output page. */
export async function pickPages(bytes: Uint8Array, order: number[], rot?: number[]) {
  const { PDFDocument, degrees } = await loadPdfLib();
  const src = await openPdfLib(bytes);
  const out = await PDFDocument.create();
  const copied = await out.copyPages(src, order);
  copied.forEach((p, i) => {
    if (rot?.[i]) p.setRotation(degrees(normRot(p.getRotation().angle + rot[i])));
    out.addPage(p);
  });
  copyInfo(src, out);
  return out.save({ useObjectStreams: true });
}

/** Keep title/author/subject/keywords when rebuilding a document. */
export function copyInfo(src: import("pdf-lib").PDFDocument, out: import("pdf-lib").PDFDocument) {
  try {
    const title = src.getTitle(),
      author = src.getAuthor(),
      subject = src.getSubject(),
      keywords = src.getKeywords();
    if (title) out.setTitle(title);
    if (author) out.setAuthor(author);
    if (subject) out.setSubject(subject);
    if (keywords) out.setKeywords([keywords]);
  } catch {
    /* metadata is optional */
  }
}

/** Zip several named byte arrays. */
export async function zipFiles(files: { name: string; data: Uint8Array | Blob }[]) {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  for (const f of files) zip.file(f.name, f.data);
  return zip.generateAsync({ type: "blob" });
}
