// Document information and metadata helpers.
import type { PDFDocument } from "pdf-lib";
import { loadPdfLib } from "./core";

export const INFO_KEYS = ["Title", "Author", "Subject", "Keywords", "Creator", "Producer", "CreationDate", "ModDate"] as const;

/** Read every Info dictionary entry as text (custom keys included). */
export async function readInfo(doc: PDFDocument): Promise<Record<string, string>> {
  const { PDFDict, PDFString, PDFHexString, PDFName, PDFNumber, PDFBool } = await loadPdfLib();
  const out: Record<string, string> = {};
  const ref = doc.context.trailerInfo.Info;
  const info = ref ? doc.context.lookup(ref) : undefined;
  if (!(info instanceof PDFDict)) return out;
  for (const [k, v] of info.entries()) {
    const key = k.asString().slice(1);
    const val = v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : v instanceof PDFName ? v.asString().slice(1) : v instanceof PDFNumber ? String(v.asNumber()) : v instanceof PDFBool ? String(v.asBoolean()) : "";
    out[key] = val;
  }
  return out;
}

/** "D:20240102030405+01'00'" -> Date */
export function parsePdfDate(s: string): Date | null {
  const m = s.match(/^D?:?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?([Zz+-])?(\d{2})?'?(\d{2})?/);
  if (!m) return null;
  const [, y, mo = "01", d = "01", h = "00", mi = "00", se = "00", tz, th = "00", tm = "00"] = m;
  let ms = Date.UTC(+y, +mo - 1, +d, +h, +mi, +se);
  if (tz === "+" || tz === "-") ms -= (tz === "+" ? 1 : -1) * (+th * 60 + +tm) * 60000;
  else if (!tz) return new Date(+y, +mo - 1, +d, +h, +mi, +se);
  return new Date(ms);
}

/** XMP packet text, if any. */
export async function readXmp(doc: PDFDocument): Promise<string> {
  const { PDFName, PDFRawStream, decodePDFRawStream } = await loadPdfLib();
  const m = doc.catalog.lookup(PDFName.of("Metadata"));
  if (!(m instanceof PDFRawStream)) return "";
  try {
    return new TextDecoder().decode(decodePDFRawStream(m).decode());
  } catch {
    return "";
  }
}

export type StripReport = { info: string[]; xmp: number; objectMetadata: number; pieceInfo: number };

/** Remove the Info dictionary, the catalog XMP packet and per-object Metadata / PieceInfo. */
export async function stripMetadata(doc: PDFDocument, opts: { keepTitle?: boolean } = {}): Promise<StripReport> {
  const { PDFDict, PDFName, PDFRef, PDFRawStream, PDFHexString } = await loadPdfLib();
  const report: StripReport = { info: Object.keys(await readInfo(doc)), xmp: 0, objectMetadata: 0, pieceInfo: 0 };
  const title = opts.keepTitle ? doc.getTitle() : undefined;
  const ctx = doc.context;
  const infoRef = ctx.trailerInfo.Info;
  if (infoRef instanceof PDFRef) ctx.delete(infoRef);
  ctx.trailerInfo.Info = undefined as unknown as typeof ctx.trailerInfo.Info;
  const M = PDFName.of("Metadata"),
    P = PDFName.of("PieceInfo"),
    L = PDFName.of("LastModified");
  if (doc.catalog.get(M)) report.xmp = 1;
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    const dict = obj instanceof PDFDict ? obj : obj instanceof PDFRawStream ? obj.dict : null;
    if (!dict) continue;
    const meta = dict.get(M);
    if (meta) {
      if (dict !== doc.catalog) report.objectMetadata++;
      if (meta instanceof PDFRef) ctx.delete(meta);
      dict.delete(M);
    }
    if (dict.get(P)) {
      report.pieceInfo++;
      dict.delete(P);
    }
    dict.delete(L);
    // Metadata streams that are not referenced from anywhere we visit are removed too.
    if (obj instanceof PDFRawStream && obj.dict.get(PDFName.of("Type")) === M) ctx.delete(ref);
  }
  if (title) {
    const info = ctx.obj({ Title: PDFHexString.fromText(title) });
    ctx.trailerInfo.Info = ctx.register(info);
  }
  return report;
}
