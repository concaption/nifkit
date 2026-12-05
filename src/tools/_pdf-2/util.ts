// Shared, non-React helpers for the pdf-2 pack. Heavy libraries are imported lazily.
import type { PDFArray as PDFArrayT, PDFDocument as PDFDocumentT, PDFPage } from "pdf-lib";
import { loadPdfLib, pdfjs } from "../pdf";

export const MM = 72 / 25.4; // points per millimetre
export const INCH = 72;

/** Named paper sizes in points (portrait). */
export const PAPERS: { id: string; name: string; w: number; h: number }[] = [
  { id: "a0", name: "A0", w: 2383.94, h: 3370.39 },
  { id: "a1", name: "A1", w: 1683.78, h: 2383.94 },
  { id: "a2", name: "A2", w: 1190.55, h: 1683.78 },
  { id: "a3", name: "A3", w: 841.89, h: 1190.55 },
  { id: "a4", name: "A4", w: 595.28, h: 841.89 },
  { id: "a5", name: "A5", w: 419.53, h: 595.28 },
  { id: "a6", name: "A6", w: 297.64, h: 419.53 },
  { id: "b4", name: "B4", w: 708.66, h: 1000.63 },
  { id: "b5", name: "B5", w: 498.9, h: 708.66 },
  { id: "letter", name: "Letter", w: 612, h: 792 },
  { id: "legal", name: "Legal", w: 612, h: 1008 },
  { id: "tabloid", name: "Tabloid", w: 792, h: 1224 },
  { id: "executive", name: "Executive", w: 522, h: 756 },
  { id: "statement", name: "Statement", w: 396, h: 612 },
];

export function paperById(id: string) {
  return PAPERS.find((p) => p.id === id) ?? PAPERS[4];
}

/** Name of the paper size closest to w x h (either orientation), within 3 pt; "" if none. */
export function paperName(w: number, h: number) {
  const a = Math.min(w, h),
    b = Math.max(w, h);
  const hit = PAPERS.find((p) => Math.abs(p.w - a) < 3 && Math.abs(p.h - b) < 3);
  return hit ? hit.name : "";
}

export type Orientation = "portrait" | "landscape" | "square";
export function orientationOf(w: number, h: number): Orientation {
  return Math.abs(w - h) < 1 ? "square" : w > h ? "landscape" : "portrait";
}

export const round = (n: number, d = 2) => {
  const f = 10 ** d;
  return Math.round(n * f) / f;
};

/** Convert points to a unit. */
export function fromPt(pt: number, unit: "pt" | "mm" | "in") {
  return unit === "mm" ? pt / MM : unit === "in" ? pt / INCH : pt;
}
export function toPt(v: number, unit: "pt" | "mm" | "in") {
  return unit === "mm" ? v * MM : unit === "in" ? v * INCH : v;
}

export const isEncryptedError = (e: unknown) => /encrypt/i.test(e instanceof Error ? e.message : String(e));
export const isPasswordError = (e: unknown) => /password/i.test(e instanceof Error ? e.message : String(e)) || (e as { name?: string })?.name === "PasswordException";

/**
 * Decrypt a protected PDF with @cantoo/pdf-lib (a pdf-lib fork with encryption support)
 * and return plain bytes that the regular pdf-lib can edit. Throws "password" when the
 * password is missing or wrong.
 */
export async function decryptPdf(bytes: Uint8Array, password: string) {
  const { PDFDocument } = await import("@cantoo/pdf-lib");
  let doc;
  try {
    doc = await PDFDocument.load(bytes, { password });
  } catch (e) {
    if (isPasswordError(e)) throw new Error("password");
    throw e;
  }
  return doc.save({ useObjectStreams: false });
}

/** Load plain (unencrypted) bytes with pdf-lib for editing. */
export async function loadEditable(bytes: Uint8Array) {
  const { PDFDocument } = await loadPdfLib();
  return PDFDocument.load(bytes, { updateMetadata: false });
}

/** Open with pdf.js. pdf.js detaches the buffer it gets, so pass a copy. */
export async function openPdfjs(bytes: Uint8Array, password?: string) {
  const lib = await pdfjs();
  return lib.getDocument({ data: bytes.slice(), password, isEvalSupported: false }).promise;
}

export type PdfjsDoc = Awaited<ReturnType<typeof openPdfjs>>;

/** Render one pdf.js page into a new canvas. */
export async function renderPage(doc: PdfjsDoc, n: number, scale: number, background: string | null = "#ffffff") {
  const page = await doc.getPage(n);
  const vp = page.getViewport({ scale });
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.floor(vp.width));
  cv.height = Math.max(1, Math.floor(vp.height));
  const ctx = cv.getContext("2d")!;
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, cv.width, cv.height);
  }
  await page.render({ canvasContext: ctx, viewport: vp, background: background ?? "rgba(0,0,0,0)" }).promise;
  page.cleanup();
  return cv;
}

export const yieldToUi = () => new Promise<void>((r) => setTimeout(r, 0));

/** Zip files and download. */
export async function downloadZip(files: { name: string; data: Blob | Uint8Array | string }[], zipName: string) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const used = new Set<string>();
  for (const f of files) {
    let name = f.name || "file";
    for (let i = 2; used.has(name); i++) name = f.name.replace(/(\.[^.]*)?$/, `-${i}$1`);
    used.add(name);
    zip.file(name, f.data);
  }
  const blob = await zip.generateAsync({ type: "blob" });
  const { download } = await import("../kit");
  download(blob, zipName);
}

/** Page box as {x,y,w,h}. */
export type Box = { x: number; y: number; w: number; h: number };

export function cropBoxOf(page: PDFPage): Box {
  const b = page.getCropBox();
  return { x: b.x, y: b.y, w: b.width, h: b.height };
}

export function rotationOf(page: PDFPage) {
  return ((page.getRotation().angle % 360) + 360) % 360;
}

export type Sides = { top: number; right: number; bottom: number; left: number };

/** Margins given as the reader sees the page -> margins on the unrotated page box. */
export function visualToBoxSides(rot: number, v: Sides): Sides {
  switch (rot) {
    case 90:
      return { top: v.left, right: v.top, bottom: v.right, left: v.bottom };
    case 180:
      return { top: v.bottom, right: v.left, bottom: v.top, left: v.right };
    case 270:
      return { top: v.right, right: v.bottom, bottom: v.left, left: v.top };
    default:
      return v;
  }
}

/**
 * Transform a page's content and annotations by p' = s * p + (dx, dy), then set every
 * page box to `box`. Keeps links, form fields and comments (unlike re-embedding the page).
 */
export async function transformPage(doc: PDFDocumentT, page: PDFPage, s: number, dx: number, dy: number, box: Box, clip?: Box) {
  const lib = await loadPdfLib();
  const { PDFName, PDFArray, PDFNumber, PDFDict } = lib;
  if (s !== 1 || dx !== 0 || dy !== 0 || clip) {
    const n = (v: number) => +v.toFixed(5);
    const clipOp = clip ? `${n(clip.x)} ${n(clip.y)} ${n(clip.w)} ${n(clip.h)} re W n\n` : "";
    const start = doc.context.register(doc.context.flateStream(`q ${n(s)} 0 0 ${n(s)} ${n(dx)} ${n(dy)} cm\n${clipOp}`));
    const end = doc.context.register(doc.context.flateStream("\nQ"));
    page.node.normalize();
    page.node.wrapContentStreams(start, end);
    const annots = page.node.Annots();
    if (annots) {
      const tx = (v: number, i: number) => (i % 2 === 0 ? v * s + dx : v * s + dy);
      const mapArr = (arr: PDFArrayT) => {
        for (let i = 0; i < arr.size(); i++) {
          const v = arr.lookup(i);
          if (v instanceof PDFNumber) arr.set(i, PDFNumber.of(tx(v.asNumber(), i)));
        }
      };
      for (let i = 0; i < annots.size(); i++) {
        const a = annots.lookup(i);
        if (!(a instanceof PDFDict)) continue;
        for (const key of ["Rect", "QuadPoints", "Vertices", "L", "CL"]) {
          const arr = a.lookup(PDFName.of(key));
          if (arr instanceof PDFArray) mapArr(arr);
        }
        const ink = a.lookup(PDFName.of("InkList"));
        if (ink instanceof PDFArray) for (let j = 0; j < ink.size(); j++) {
          const sub = ink.lookup(j);
          if (sub instanceof PDFArray) mapArr(sub);
        }
      }
    }
  }
  page.setMediaBox(box.x, box.y, box.w, box.h);
  page.setCropBox(box.x, box.y, box.w, box.h);
  for (const k of ["TrimBox", "BleedBox", "ArtBox"]) page.node.delete(lib.PDFName.of(k));
}

/** Characters the standard 14 fonts (WinAnsi) cannot draw. */
const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
export function unsupportedChars(text: string) {
  const bad = new Set<string>();
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    if (c === 10 || c === 13 || c === 9) continue;
    if ((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || WIN_ANSI_EXTRA.includes(ch)) continue;
    bad.add(ch);
  }
  return [...bad];
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
}

export type Perms = { print: "none" | "low" | "high"; copy: boolean; modify: boolean; annotate: boolean; fillForms: boolean; assemble: boolean; accessibility: boolean };
export const ALL_PERMS: Perms = { print: "high", copy: true, modify: true, annotate: true, fillForms: true, assemble: true, accessibility: true };

/** Encrypt plain PDF bytes (AES-256 by default) with @cantoo/pdf-lib. */
export async function encryptPdf(plain: Uint8Array, o: { user: string; owner: string; perms: Perms; algorithm?: "AES-256" | "AES-128" }) {
  const { PDFDocument } = await import("@cantoo/pdf-lib");
  const doc = await PDFDocument.load(plain, { updateMetadata: false });
  doc.encrypt({
    userPassword: o.user,
    ownerPassword: o.owner,
    algorithm: o.algorithm ?? "AES-256",
    permissions: {
      printing: o.perms.print === "none" ? false : o.perms.print === "low" ? "lowResolution" : "highResolution",
      copying: o.perms.copy,
      modifying: o.perms.modify,
      annotating: o.perms.annotate,
      fillingForms: o.perms.fillForms,
      documentAssembly: o.perms.assemble,
      contentAccessibility: o.perms.accessibility,
    },
  });
  return doc.save({ useObjectStreams: false });
}

/** Random owner password for when the user does not choose one. */
export function randomPassword(len = 24) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const v = crypto.getRandomValues(new Uint32Array(len));
  return Array.from(v, (x) => chars[x % chars.length]).join("");
}

/** Embed the visible area (CropBox) of source pages into `target` as form XObjects. */
export async function embedVisible(target: PDFDocumentT, pages: PDFPage[]) {
  const boxes = pages.map((p) => {
    const b = p.getCropBox();
    return { left: b.x, bottom: b.y, right: b.x + b.width, top: b.y + b.height };
  });
  const emb = await target.embedPages(pages, boxes);
  return emb.map((e, i) => ({ emb: e, rot: rotationOf(pages[i]) }));
}

/** Visual (rotation applied) size of an embedded page. */
export function visualSize(e: { emb: { width: number; height: number }; rot: number }) {
  return e.rot % 180 ? { w: e.emb.height, h: e.emb.width } : { w: e.emb.width, h: e.emb.height };
}

/**
 * Draw an embedded page so it fits (keeping aspect ratio) and is centred in box,
 * honouring the source page's /Rotate. Returns the drawn rectangle.
 */
export async function placePage(sheet: PDFPage, e: { emb: import("pdf-lib").PDFEmbeddedPage; rot: number }, box: Box, align: "center" | "start" | "end" = "center", alignY: "center" | "top" = "center") {
  const { degrees } = await loadPdfLib();
  const ew = e.emb.width,
    eh = e.emb.height;
  const v = visualSize(e);
  const s = Math.min(box.w / v.w, box.h / v.h);
  const vw = v.w * s,
    vh = v.h * s;
  const x = align === "start" ? box.x : align === "end" ? box.x + box.w - vw : box.x + (box.w - vw) / 2;
  const y = alignY === "top" ? box.y + box.h - vh : box.y + (box.h - vh) / 2;
  const at = e.rot === 90 ? { x, y: y + ew * s, r: -90 } : e.rot === 180 ? { x: x + ew * s, y: y + eh * s, r: 180 } : e.rot === 270 ? { x: x + eh * s, y, r: 90 } : { x, y, r: 0 };
  sheet.drawPage(e.emb, { x: at.x, y: at.y, xScale: s, yScale: s, rotate: degrees(at.r) });
  return { x, y, w: vw, h: vh };
}

/** Remove scripts, event handlers, frames and javascript: URLs from user-supplied HTML. */
export function sanitizeHtml(html: string) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  doc.querySelectorAll("script,iframe,frame,frameset,object,embed,link,meta,base,form,noscript").forEach((el) => el.remove());
  doc.querySelectorAll("*").forEach((el) => {
    for (const a of Array.from(el.attributes)) {
      const v = a.value.trim().toLowerCase();
      if (a.name.startsWith("on") || ((a.name === "href" || a.name === "src" || a.name === "xlink:href" || a.name === "action") && (v.startsWith("javascript:") || v.startsWith("vbscript:")))) el.removeAttribute(a.name);
    }
  });
  return doc.body.innerHTML;
}
