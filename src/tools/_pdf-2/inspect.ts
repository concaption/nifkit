// Read-only PDF analysis for the inspector tools (structure, version, fonts, attachments,
// color spaces). Walks the object graph with pdf-lib's low-level API.
import type { PDFDict as PDFDictT, PDFObject as PDFObjectT, PDFDocument as PDFDocumentT } from "pdf-lib";
import { loadPdfLib } from "../pdf";

export type FontInfo = {
  id: string;
  name: string;
  subset: boolean;
  type: string;
  embedded: boolean;
  standard: boolean;
  encoding: string;
  toUnicode: boolean;
  pages: number[];
};
export type ImageInfo = {
  id: string;
  width: number;
  height: number;
  bpc: number;
  colorSpace: string;
  family: "rgb" | "cmyk" | "gray" | "spot" | "lab" | "indexed" | "mask" | "other";
  format: string;
  alpha: boolean;
  pages: number[];
};
export type Attachment = { name: string; desc: string; mime: string; size: number; modified: string; source: "document" | "annotation"; page: number; data: Uint8Array | null };
export type Encryption = { filter: string; v: number; r: number; algorithm: string; bits: number; perms: Record<PermKey, boolean>; encryptMetadata: boolean };
export type PermKey = "print" | "printHigh" | "modify" | "copy" | "annotate" | "fillForms" | "accessibility" | "assemble";

export type Report = {
  size: number;
  header: string;
  catalogVersion: string;
  version: string;
  pages: number;
  objects: number;
  xrefStream: boolean;
  objectStreams: number;
  updates: number;
  linearized: boolean;
  tagged: boolean;
  structTree: boolean;
  lang: string;
  encryption: Encryption | null;
  info: { title: string; author: string; subject: string; keywords: string; creator: string; producer: string; created: string; modified: string };
  xmp: boolean;
  pdfa: string;
  pdfua: string;
  pdfx: string;
  outputIntents: string[];
  fonts: FontInfo[];
  images: ImageInfo[];
  pageColorSpaces: { label: string; family: ImageInfo["family"]; pages: number[] }[];
  annotations: { type: string; count: number; pages: number[] }[];
  attachments: Attachment[];
  outlines: number;
  formFields: number;
  signatures: number;
  xfa: boolean;
  javascript: boolean;
  layers: number;
  pageLabels: boolean;
  pageSizes: { w: number; h: number; rot: number }[];
};

const STD14 = ["Times-Roman", "Times-Bold", "Times-Italic", "Times-BoldItalic", "Helvetica", "Helvetica-Bold", "Helvetica-Oblique", "Helvetica-BoldOblique", "Courier", "Courier-Bold", "Courier-Oblique", "Courier-BoldOblique", "Symbol", "ZapfDingbats"];
const STD_ALIASES = /^(Arial|ArialMT|Arial,Bold|Arial-BoldMT|TimesNewRoman|TimesNewRomanPSMT|CourierNew|CourierNewPSMT)/;

function latin1(bytes: Uint8Array) {
  return new TextDecoder("latin1").decode(bytes);
}

/** Header, linearization, update count, xref style: read straight from the bytes. */
export function scanBytes(bytes: Uint8Array) {
  const head = latin1(bytes.subarray(0, Math.min(bytes.length, 2048)));
  const all = latin1(bytes);
  return {
    header: head.match(/%PDF-(\d\.\d)/)?.[1] ?? "",
    linearized: /\/Linearized\b/.test(head),
    updates: Math.max(0, (all.match(/%%EOF/g) ?? []).length - 1),
    xrefStream: /\/Type\s*\/XRef\b/.test(all),
    objectStreams: (all.match(/\/Type\s*\/ObjStm\b/g) ?? []).length,
  };
}

/** Encryption dictionary of the original (possibly encrypted) bytes. */
export async function readEncryption(orig: Uint8Array): Promise<Encryption | null> {
  const L = await loadPdfLib();
  const doc = await L.PDFDocument.load(orig, { ignoreEncryption: true, updateMetadata: false });
  const enc = doc.context.lookup(doc.context.trailerInfo.Encrypt);
  if (!(enc instanceof L.PDFDict)) return null;
  const num = (k: string) => {
    const v = enc.lookup(L.PDFName.of(k));
    return v instanceof L.PDFNumber ? v.asNumber() : 0;
  };
  const name = (d: PDFDictT, k: string) => {
    const v = d.lookup(L.PDFName.of(k));
    return v instanceof L.PDFName ? v.decodeText() : "";
  };
  const v = num("V"),
    r = num("R");
  let algorithm = "RC4",
    bits = num("Length") || 40;
  if (v === 1) bits = 40;
  if (v === 4 || v === 5) {
    const cf = enc.lookup(L.PDFName.of("CF"));
    const stmf = name(enc, "StmF") || "StdCF";
    const filt = cf instanceof L.PDFDict ? cf.lookup(L.PDFName.of(stmf)) : undefined;
    const cfm = filt instanceof L.PDFDict ? name(filt, "CFM") : "";
    if (cfm === "AESV3" || v === 5) (algorithm = "AES"), (bits = 256);
    else if (cfm === "AESV2") (algorithm = "AES"), (bits = 128);
    else if (cfm === "None") (algorithm = "None"), (bits = 0);
    else bits = 128;
  }
  const p = num("P") | 0;
  const bit = (n: number) => (p & (1 << (n - 1))) !== 0;
  const em = enc.lookup(L.PDFName.of("EncryptMetadata"));
  return {
    filter: name(enc, "Filter"),
    v,
    r,
    algorithm,
    bits,
    encryptMetadata: !(em instanceof L.PDFBool) || em.asBoolean(),
    perms: {
      print: bit(3),
      printHigh: r >= 3 ? bit(3) && bit(12) : bit(3),
      modify: bit(4),
      copy: bit(5),
      annotate: bit(6),
      fillForms: r >= 3 ? bit(9) : bit(6),
      accessibility: r >= 3 ? bit(10) : bit(5),
      assemble: r >= 3 ? bit(11) : bit(4),
    },
  };
}

/** Full analysis. `plain` is decrypted bytes, `orig` the bytes as uploaded. */
export async function analyze(plain: Uint8Array, orig: Uint8Array = plain): Promise<Report> {
  const L = await loadPdfLib();
  const { PDFDict, PDFName, PDFArray, PDFRef, PDFStream, PDFRawStream, PDFNumber, PDFString, PDFHexString, PDFBool } = L;
  const doc: PDFDocumentT = await L.PDFDocument.load(plain, { updateMetadata: false, throwOnInvalidObject: false });
  const ctx = doc.context;
  const N = (s: string) => PDFName.of(s);
  const look = (o: PDFObjectT | undefined) => (o instanceof PDFRef ? ctx.lookup(o) : o);
  const dictOf = (o: PDFObjectT | undefined): PDFDictT | undefined => {
    const v = look(o);
    if (v instanceof PDFDict) return v;
    if (v instanceof PDFStream) return v.dict;
    return undefined;
  };
  const nameOf = (o: PDFObjectT | undefined) => {
    const v = look(o);
    return v instanceof PDFName ? v.decodeText() : "";
  };
  const text = (o: PDFObjectT | undefined) => {
    const v = look(o);
    return v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : v instanceof PDFName ? v.decodeText() : "";
  };
  const numOf = (o: PDFObjectT | undefined) => {
    const v = look(o);
    return v instanceof PDFNumber ? v.asNumber() : 0;
  };
  const streamBytes = (o: PDFObjectT | undefined): Uint8Array | null => {
    const v = look(o);
    try {
      if (v instanceof PDFRawStream) return L.decodePDFRawStream(v).decode();
      if (v instanceof PDFStream) return v.getContents();
    } catch {
      /* unsupported filter */
    }
    return null;
  };
  const idOf = (raw: PDFObjectT | undefined, fallback: string) => (raw instanceof PDFRef ? raw.toString() : fallback);

  const scan = scanBytes(orig);
  const encryption = await readEncryption(orig).catch(() => null);
  const catalog = doc.catalog;
  const catalogVersion = nameOf(catalog.get(N("Version")));
  const version = catalogVersion && catalogVersion > scan.header ? catalogVersion : scan.header;

  // Colour space label + family.
  const csCache = new Map<PDFObjectT, { label: string; family: ImageInfo["family"] }>();
  const colorSpace = (raw: PDFObjectT | undefined, res?: PDFDictT): { label: string; family: ImageInfo["family"] } => {
    const v = look(raw);
    if (!v) return { label: "", family: "other" };
    if (csCache.has(v)) return csCache.get(v)!;
    let out: { label: string; family: ImageInfo["family"] } = { label: "?", family: "other" };
    if (v instanceof PDFName) {
      const n = v.decodeText();
      if (n === "DeviceRGB" || n === "RGB") out = { label: "DeviceRGB", family: "rgb" };
      else if (n === "DeviceCMYK" || n === "CMYK") out = { label: "DeviceCMYK", family: "cmyk" };
      else if (n === "DeviceGray" || n === "G") out = { label: "DeviceGray", family: "gray" };
      else if (n === "Pattern") out = { label: "Pattern", family: "other" };
      else {
        const named = dictOf(res?.get(N("ColorSpace")))?.get(N(n));
        out = named ? colorSpace(named, res) : { label: n, family: "other" };
      }
    } else if (v instanceof PDFArray && v.size()) {
      const kind = nameOf(v.get(0));
      if (kind === "ICCBased") {
        const comps = numOf(dictOf(v.get(1))?.get(N("N")));
        out = comps === 4 ? { label: "ICC CMYK", family: "cmyk" } : comps === 1 ? { label: "ICC Gray", family: "gray" } : { label: "ICC RGB", family: "rgb" };
      } else if (kind === "Indexed" || kind === "I") {
        const base = colorSpace(v.get(1), res);
        out = { label: `Indexed (${base.label})`, family: "indexed" };
      } else if (kind === "Separation") out = { label: `Separation (${nameOf(v.get(1))})`, family: "spot" };
      else if (kind === "DeviceN") {
        const names = look(v.get(1));
        const list = names instanceof PDFArray ? names.asArray().map((x) => nameOf(x)) : [];
        out = { label: `DeviceN (${list.join(", ")})`, family: list.every((x) => ["Cyan", "Magenta", "Yellow", "Black"].includes(x)) ? "cmyk" : "spot" };
      } else if (kind === "CalRGB") out = { label: "CalRGB", family: "rgb" };
      else if (kind === "CalGray") out = { label: "CalGray", family: "gray" };
      else if (kind === "Lab") out = { label: "Lab", family: "lab" };
      else if (kind === "Pattern") out = { label: "Pattern", family: "other" };
      else out = { label: kind || "?", family: "other" };
    }
    csCache.set(v, out);
    return out;
  };

  const fonts = new Map<string, FontInfo>();
  const images = new Map<string, ImageInfo>();
  const pageCs = new Map<string, { label: string; family: ImageInfo["family"]; pages: Set<number> }>();
  const fontPages = new Map<string, Set<number>>();
  const imgPages = new Map<string, Set<number>>();
  let direct = 0;

  const addFont = (raw: PDFObjectT, page: number) => {
    const d = dictOf(raw);
    if (!d) return;
    const id = idOf(raw, `direct-${direct++}`);
    if (!fonts.has(id)) {
      const sub = nameOf(d.get(N("Subtype")));
      let base = nameOf(d.get(N("BaseFont"))) || nameOf(d.get(N("Name"))) || "(unnamed)";
      let desc = dictOf(d.get(N("FontDescriptor")));
      let type = sub;
      if (sub === "Type0") {
        const kids = look(d.get(N("DescendantFonts")));
        const df = kids instanceof PDFArray ? dictOf(kids.get(0)) : undefined;
        if (df) {
          desc = dictOf(df.get(N("FontDescriptor")));
          type = `Type0 / ${nameOf(df.get(N("Subtype")))}`;
        }
      }
      let embedded = sub === "Type3";
      if (desc) for (const k of ["FontFile", "FontFile2", "FontFile3"]) if (desc.get(N(k))) {
        embedded = true;
        if (k === "FontFile3") {
          const st = nameOf(dictOf(desc.get(N(k)))?.get(N("Subtype")));
          if (st === "OpenType") type += " (OpenType)";
        }
      }
      const subset = /^[A-Z]{6}\+/.test(base);
      if (subset) base = base.slice(7);
      const encRaw = look(d.get(N("Encoding")));
      const encoding = encRaw instanceof PDFName ? encRaw.decodeText() : encRaw instanceof PDFDict ? nameOf(encRaw.get(N("BaseEncoding"))) || "Custom" : encRaw instanceof PDFStream ? "Embedded CMap" : "";
      fonts.set(id, { id, name: base, subset, type: type || "?", embedded, standard: !embedded && (STD14.includes(base) || STD_ALIASES.test(base)), encoding, toUnicode: !!d.get(N("ToUnicode")), pages: [] });
      fontPages.set(id, new Set());
    }
    fontPages.get(id)!.add(page);
  };

  const addImage = (raw: PDFObjectT, d: PDFDictT, page: number, res?: PDFDictT) => {
    const id = idOf(raw, `direct-${direct++}`);
    if (!images.has(id)) {
      const filters = look(d.get(N("Filter")));
      const fl = filters instanceof PDFArray ? filters.asArray().map((f) => nameOf(f)) : [nameOf(filters)];
      const last = fl[fl.length - 1];
      const format = last === "DCTDecode" ? "JPEG" : last === "JPXDecode" ? "JPEG 2000" : last === "CCITTFaxDecode" ? "CCITT fax" : last === "JBIG2Decode" ? "JBIG2" : last === "FlateDecode" ? "Flate" : last === "RunLengthDecode" ? "RunLength" : last === "LZWDecode" ? "LZW" : last || "Raw";
      const mask = look(d.get(N("ImageMask")));
      const isMask = mask instanceof PDFBool && mask.asBoolean();
      let cs = isMask ? { label: "Stencil mask", family: "mask" as const } : colorSpace(d.get(N("ColorSpace")), res);
      if (!cs.label && last === "JPXDecode") cs = { label: "JPEG 2000 (embedded)", family: "other" };
      images.set(id, {
        id,
        width: numOf(d.get(N("Width"))),
        height: numOf(d.get(N("Height"))),
        bpc: numOf(d.get(N("BitsPerComponent"))) || (isMask ? 1 : 0),
        colorSpace: cs.label || "?",
        family: cs.family,
        format,
        alpha: !!d.get(N("SMask")) || !!d.get(N("Mask")),
        pages: [],
      });
      imgPages.set(id, new Set());
    }
    imgPages.get(id)!.add(page);
  };

  const walkResources = (res: PDFDictT | undefined, page: number, seen: Set<PDFObjectT>) => {
    if (!res || seen.has(res)) return;
    seen.add(res);
    const fd = dictOf(res.get(N("Font")));
    if (fd) for (const [, f] of fd.entries()) addFont(f, page);
    const csd = dictOf(res.get(N("ColorSpace")));
    if (csd) for (const [, c] of csd.entries()) {
      const cs = colorSpace(c, res);
      if (!pageCs.has(cs.label)) pageCs.set(cs.label, { ...cs, pages: new Set() });
      pageCs.get(cs.label)!.pages.add(page);
    }
    const xd = dictOf(res.get(N("XObject")));
    if (xd) for (const [, x] of xd.entries()) {
      const xs = dictOf(x);
      if (!xs) continue;
      const st = nameOf(xs.get(N("Subtype")));
      if (st === "Image") {
        addImage(x, xs, page, res);
      } else if (st === "Form") walkResources(dictOf(xs.get(N("Resources"))), page, seen);
    }
    const pd = dictOf(res.get(N("Pattern")));
    if (pd) for (const [, p] of pd.entries()) walkResources(dictOf(dictOf(p)?.get(N("Resources"))), page, seen);
  };

  const annots = new Map<string, { count: number; pages: Set<number> }>();
  const attachments: Attachment[] = [];

  const fileSpec = (raw: PDFObjectT | undefined, source: Attachment["source"], page: number) => {
    const fs = dictOf(raw);
    if (!fs) return;
    const name = text(fs.get(N("UF"))) || text(fs.get(N("F"))) || "attachment";
    const ef = dictOf(fs.get(N("EF")));
    const sref = ef ? ef.get(N("UF")) ?? ef.get(N("F")) : undefined;
    const sd = dictOf(sref);
    const data = streamBytes(sref);
    const params = dictOf(sd?.get(N("Params")));
    let modified = "";
    const md = look(params?.get(N("ModDate")));
    if (md instanceof PDFString || md instanceof PDFHexString) {
      try {
        modified = md.decodeDate().toISOString().slice(0, 16).replace("T", " ");
      } catch {
        modified = md.decodeText();
      }
    }
    attachments.push({
      name,
      desc: text(fs.get(N("Desc"))),
      mime: nameOf(sd?.get(N("Subtype"))).replace(/#2F/gi, "/"),
      size: data?.length ?? numOf(params?.get(N("Size"))),
      modified,
      source,
      page,
      data,
    });
  };

  const pages = doc.getPages();
  const pageSizes: Report["pageSizes"] = [];
  pages.forEach((p, i) => {
    const n = i + 1;
    const cb = p.getCropBox();
    pageSizes.push({ w: cb.width, h: cb.height, rot: ((p.getRotation().angle % 360) + 360) % 360 });
    const seen = new Set<PDFObjectT>();
    const { Resources } = p.node.normalizedEntries();
    walkResources(Resources, n, seen);
    const arr = p.node.Annots();
    if (arr) for (let k = 0; k < arr.size(); k++) {
      const a = dictOf(arr.get(k));
      if (!a) continue;
      const type = nameOf(a.get(N("Subtype"))) || "?";
      if (!annots.has(type)) annots.set(type, { count: 0, pages: new Set() });
      const e = annots.get(type)!;
      e.count++;
      e.pages.add(n);
      if (type === "FileAttachment") fileSpec(a.get(N("FS")), "annotation", n);
      // Fonts and images inside appearance streams (form fields, stamps).
      const ap = dictOf(a.get(N("AP")));
      const normal = ap ? look(ap.get(N("N"))) : undefined;
      const streams = normal instanceof PDFStream ? [normal] : normal instanceof PDFDict ? normal.values().map((v) => look(v)).filter((v) => v instanceof PDFStream) : [];
      for (const s of streams) walkResources(dictOf((s as InstanceType<typeof PDFStream>).dict.get(N("Resources"))), n, seen);
    }
  });

  // Embedded files name tree.
  const names = dictOf(catalog.get(N("Names")));
  const walkTree = (node: PDFDictT | undefined, visit: (v: PDFObjectT) => void, depth = 0) => {
    if (!node || depth > 32) return;
    const list = look(node.get(N("Names")));
    if (list instanceof PDFArray) for (let k = 1; k < list.size(); k += 2) visit(list.get(k));
    const kids = look(node.get(N("Kids")));
    if (kids instanceof PDFArray) for (const kid of kids.asArray()) walkTree(dictOf(kid), visit, depth + 1);
  };
  walkTree(dictOf(names?.get(N("EmbeddedFiles"))), (v) => fileSpec(v, "document", 0));

  let javascript = false;
  walkTree(dictOf(names?.get(N("JavaScript"))), () => (javascript = true));
  const oa = dictOf(catalog.get(N("OpenAction")));
  if (oa && nameOf(oa.get(N("S"))) === "JavaScript") javascript = true;

  // Outlines.
  let outlines = 0;
  const ol = dictOf(catalog.get(N("Outlines")));
  const countOutline = (item: PDFDictT | undefined, depth: number) => {
    let cur = item;
    let guard = 0;
    while (cur && guard++ < 100000) {
      outlines++;
      if (depth < 64) countOutline(dictOf(cur.get(N("First"))), depth + 1);
      cur = dictOf(cur.get(N("Next")));
    }
  };
  if (ol) countOutline(dictOf(ol.get(N("First"))), 0);

  // Forms.
  const acro = dictOf(catalog.get(N("AcroForm")));
  let formFields = 0,
    signatures = 0;
  try {
    const fields = doc.getForm().getFields();
    formFields = fields.length;
    signatures = fields.filter((f) => f instanceof L.PDFSignature).length;
  } catch {
    /* malformed form */
  }

  // XMP.
  const metaBytes = streamBytes(catalog.get(N("Metadata")));
  const xmp = metaBytes ? new TextDecoder().decode(metaBytes) : "";
  const xget = (tag: string) => xmp.match(new RegExp(`${tag}\\s*=\\s*"([^"]*)"`))?.[1] ?? xmp.match(new RegExp(`<${tag}>([^<]*)</${tag}>`))?.[1] ?? "";
  const part = xget("pdfaid:part");
  const pdfa = part ? `PDF/A-${part}${xget("pdfaid:conformance").toLowerCase()}` : "";
  const ua = xget("pdfuaid:part");
  const pdfx = xget("pdfx:GTS_PDFXVersion") || xget("pdfxid:GTS_PDFXVersion");

  const outputIntents: string[] = [];
  const oi = look(catalog.get(N("OutputIntents")));
  if (oi instanceof PDFArray) for (const it of oi.asArray()) {
    const d = dictOf(it);
    if (d) outputIntents.push([nameOf(d.get(N("S"))), text(d.get(N("OutputConditionIdentifier"))) || text(d.get(N("Info")))].filter(Boolean).join(": "));
  }

  const ocp = dictOf(catalog.get(N("OCProperties")));
  const ocgs = look(ocp?.get(N("OCGs")));
  const mark = dictOf(catalog.get(N("MarkInfo")));
  const marked = look(mark?.get(N("Marked")));

  const dateStr = (d: Date | undefined) => (d && !isNaN(+d) ? d.toISOString().slice(0, 19).replace("T", " ") : "");
  const safe = <T,>(f: () => T, fb: T) => {
    try {
      return f() ?? fb;
    } catch {
      return fb;
    }
  };

  return {
    size: orig.length,
    header: scan.header,
    catalogVersion,
    version,
    pages: pages.length,
    objects: ctx.enumerateIndirectObjects().length,
    xrefStream: scan.xrefStream,
    objectStreams: scan.objectStreams,
    updates: scan.updates,
    linearized: scan.linearized,
    tagged: marked instanceof PDFBool && marked.asBoolean(),
    structTree: !!catalog.get(N("StructTreeRoot")),
    lang: text(catalog.get(N("Lang"))),
    encryption,
    info: {
      title: safe(() => doc.getTitle(), "") ?? "",
      author: safe(() => doc.getAuthor(), "") ?? "",
      subject: safe(() => doc.getSubject(), "") ?? "",
      keywords: safe(() => doc.getKeywords(), "") ?? "",
      creator: safe(() => doc.getCreator(), "") ?? "",
      producer: safe(() => doc.getProducer(), "") ?? "",
      created: dateStr(safe(() => doc.getCreationDate(), undefined)),
      modified: dateStr(safe(() => doc.getModificationDate(), undefined)),
    },
    xmp: !!xmp,
    pdfa,
    pdfua: ua ? `PDF/UA-${ua}` : "",
    pdfx,
    outputIntents,
    fonts: [...fonts.values()].map((f) => ({ ...f, pages: [...fontPages.get(f.id)!].sort((a, b) => a - b) })),
    images: [...images.values()].map((m) => ({ ...m, pages: [...imgPages.get(m.id)!].sort((a, b) => a - b) })),
    pageColorSpaces: [...pageCs.values()].map((c) => ({ label: c.label, family: c.family, pages: [...c.pages].sort((a, b) => a - b) })),
    annotations: [...annots.entries()].map(([type, v]) => ({ type, count: v.count, pages: [...v.pages].sort((a, b) => a - b) })).sort((a, b) => b.count - a.count),
    attachments,
    outlines,
    formFields,
    signatures,
    xfa: !!acro?.get(N("XFA")),
    javascript,
    layers: ocgs instanceof PDFArray ? ocgs.size() : 0,
    pageLabels: !!catalog.get(N("PageLabels")),
    pageSizes,
  };
}

/** "1-3, 5, 7-9" from a sorted list of page numbers. */
export function pageList(pages: number[], max = 12) {
  const parts: string[] = [];
  for (let i = 0; i < pages.length; ) {
    let j = i;
    while (j + 1 < pages.length && pages[j + 1] === pages[j] + 1) j++;
    parts.push(i === j ? `${pages[i]}` : `${pages[i]}-${pages[j]}`);
    i = j + 1;
  }
  return parts.length > max ? parts.slice(0, max).join(", ") + ", ..." : parts.join(", ");
}
