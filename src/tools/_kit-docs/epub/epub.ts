// Open an EPUB (2 or 3) with JSZip: container -> OPF (metadata, manifest, spine, cover) -> table of contents
// (EPUB 3 nav document, else EPUB 2 NCX). Detects DRM before anything else. Own code (MIT).
import type JSZip from "jszip";
import { find, findAll, kids, parseXml, textOf, type XEl } from "./xml";

export type TocItem = { title: string; href: string; children: TocItem[] };
export type Manifest = { id: string; href: string; type: string; props: string };
export type Book = {
  title: string;
  author: string;
  lang: string;
  /** Page progression from the spine (rtl for Arabic, Hebrew, vertical Japanese books). */
  dir: "ltr" | "rtl";
  /** Zip path of the cover image, if any. */
  cover: string | null;
  /** Zip paths of the reading order (linear items first-class, non-linear kept at the end). */
  spine: string[];
  toc: TocItem[];
  manifest: Map<string, Manifest>;
  zip: JSZip;
};

export type EpubErrorCode = "notZip" | "kindle" | "pdf" | "notEpub" | "noOpf" | "drmAdobe" | "drmApple" | "drmLcp" | "drm" | "empty";
export class EpubError extends Error {
  constructor(public code: EpubErrorCode) {
    super(code);
  }
}

/** Resolve a relative href against the directory of `base` (zip paths, no leading slash). */
export function resolve(base: string, href: string): string {
  const clean = decodeURIComponentSafe(href.split("#")[0].split("?")[0]);
  if (!clean) return base;
  if (/^[a-z][a-z0-9+.-]*:/i.test(clean)) return clean;
  const parts = (clean.startsWith("/") ? [] : base.split("/").slice(0, -1)).concat(clean.replace(/^\/+/, "").split("/"));
  const out: string[] = [];
  for (const p of parts) {
    if (p === "..") out.pop();
    else if (p !== "." && p !== "") out.push(p);
  }
  return out.join("/");
}
function decodeURIComponentSafe(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
const frag = (href: string) => {
  const i = href.indexOf("#");
  return i >= 0 ? href.slice(i + 1) : "";
};
/** "chapter.xhtml#id" with the path resolved; the key the layout uses for anchors. */
export const target = (base: string, href: string) => {
  const f = frag(href);
  return resolve(base, href) + (f ? "#" + decodeURIComponentSafe(f) : "");
};

const FONT_OBFUSCATION = ["http://www.idpf.org/2008/embedding", "http://ns.adobe.com/pdf/enc#RC"];

/** Throws the specific DRM kind when the book is protected. Font obfuscation alone is fine. */
export async function checkDrm(zip: JSZip): Promise<void> {
  const has = (p: string) => !!zip.file(p) || !!zip.file(p.toLowerCase());
  if (has("META-INF/license.lcpl")) throw new EpubError("drmLcp");
  if (has("META-INF/sinf.xml")) throw new EpubError("drmApple");
  if (has("META-INF/rights.xml")) throw new EpubError("drmAdobe");
  const enc = zip.file("META-INF/encryption.xml");
  if (!enc) return;
  const doc = parseXml(await enc.async("string"));
  for (const ed of findAll(doc, "encrypteddata")) {
    const alg = find(ed, "encryptionmethod")?.attrs.algorithm ?? "";
    if (FONT_OBFUSCATION.includes(alg)) continue;
    const uri = find(ed, "cipherreference")?.attrs.uri ?? "";
    if (/\.(ttf|otf|woff2?)$/i.test(uri)) continue;
    throw new EpubError(/adobe/i.test(alg) ? "drmAdobe" : "drm");
  }
}

/** Sniff obvious wrong formats so the message is helpful. */
export function sniff(bytes: Uint8Array): EpubErrorCode | null {
  const s = String.fromCharCode(...bytes.subarray(0, 68));
  if (s.startsWith("%PDF")) return "pdf";
  if (s.slice(60, 68) === "BOOKMOBI" || s.slice(60, 68) === "TEXtREAd") return "kindle";
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return "notZip";
  return null;
}

export async function openEpub(bytes: Uint8Array, JSZipCtor: typeof JSZip): Promise<Book> {
  const bad = sniff(bytes);
  if (bad) throw new EpubError(bad);
  let zip: JSZip;
  try {
    zip = await JSZipCtor.loadAsync(bytes);
  } catch {
    throw new EpubError("notZip");
  }
  await checkDrm(zip);
  const container = zip.file("META-INF/container.xml");
  let opfPath = "";
  if (container) {
    const doc = parseXml(await container.async("string"));
    opfPath = find(doc, "rootfile")?.attrs["full-path"] ?? "";
  }
  if (!opfPath || !zip.file(opfPath)) {
    // Some broken books skip container.xml; take the first .opf.
    opfPath = Object.keys(zip.files).find((p) => /\.opf$/i.test(p)) ?? "";
    if (!opfPath) throw new EpubError(Object.keys(zip.files).some((p) => /\.x?html?$/i.test(p)) ? "noOpf" : "notEpub");
  }
  const opf = parseXml(await zip.file(opfPath)!.async("string"));
  const pkg = find(opf, "package") ?? opf;
  const meta = find(pkg, "metadata") ?? pkg;
  const first = (n: string) => textOf(find(meta, n) ?? { type: "text", text: "" }).trim();
  const authors = findAll(meta, "creator")
    .filter((c) => !c.attrs.role || c.attrs.role === "aut")
    .map((c) => textOf(c).trim())
    .filter(Boolean);

  const manifest = new Map<string, Manifest>();
  const byPath = new Map<string, Manifest>();
  for (const it of findAll(find(pkg, "manifest") ?? pkg, "item")) {
    const m: Manifest = { id: it.attrs.id ?? "", href: resolve(opfPath, it.attrs.href ?? ""), type: (it.attrs["media-type"] ?? "").toLowerCase(), props: it.attrs.properties ?? "" };
    manifest.set(m.id, m);
    byPath.set(m.href, m);
  }
  const spineEl = find(pkg, "spine");
  const linear: string[] = [];
  const extra: string[] = [];
  for (const ref of spineEl ? kids(spineEl, "itemref") : []) {
    const m = manifest.get(ref.attrs.idref ?? "");
    if (!m || !/html|xml/.test(m.type) || !zip.file(m.href)) continue;
    (ref.attrs.linear === "no" ? extra : linear).push(m.href);
  }
  const spine = [...linear, ...extra];
  if (!spine.length) throw new EpubError("empty");

  // Cover: EPUB 3 property, EPUB 2 <meta name="cover">, guide reference, then a file named cover.*.
  let cover: string | null = null;
  for (const m of manifest.values()) if (/\bcover-image\b/.test(m.props)) cover = m.href;
  if (!cover) {
    const id = findAll(meta, "meta").find((m) => m.attrs.name === "cover")?.attrs.content;
    const m = id ? (manifest.get(id) ?? byPath.get(resolve(opfPath, id))) : undefined;
    if (m && m.type.startsWith("image/")) cover = m.href;
  }
  if (!cover) {
    const ref = findAll(find(pkg, "guide") ?? { type: "el", name: "", attrs: {}, children: [] }, "reference").find((r) => /cover/i.test(r.attrs.type ?? ""));
    if (ref) {
      const page = resolve(opfPath, ref.attrs.href ?? "");
      const f = zip.file(page);
      if (f && /html?$/i.test(page)) {
        const d = parseXml(await f.async("string"));
        const img = find(d, "img") ?? find(d, "image");
        const src = img?.attrs.src ?? img?.attrs["xlink:href"] ?? img?.attrs.href;
        if (src) cover = resolve(page, src);
      }
    }
  }
  if (!cover) {
    for (const m of manifest.values()) if (m.type.startsWith("image/") && /(^|\/)cover[^/]*$/i.test(m.href)) cover = m.href;
  }
  if (cover && !zip.file(cover)) cover = null;

  // Table of contents.
  let toc: TocItem[] = [];
  const nav = [...manifest.values()].find((m) => /\bnav\b/.test(m.props));
  if (nav && zip.file(nav.href)) toc = navToc(parseXml(await zip.file(nav.href)!.async("string")), nav.href);
  if (!toc.length) {
    const ncxId = spineEl?.attrs.toc;
    const ncx = (ncxId && manifest.get(ncxId)) || [...manifest.values()].find((m) => m.type === "application/x-dtbncx+xml");
    if (ncx && zip.file(ncx.href)) toc = ncxToc(parseXml(await zip.file(ncx.href)!.async("string")), ncx.href);
  }

  const lang = first("language");
  const dir = spineEl?.attrs["page-progression-direction"] === "rtl" || /^(ar|he|fa|ur|yi)\b/i.test(lang) ? "rtl" : "ltr";
  return { title: first("title"), author: authors.join(", "), lang, dir, cover, spine, toc, manifest, zip };
}

export function navToc(doc: XEl, base: string): TocItem[] {
  const navs = findAll(doc, "nav");
  const nav = navs.find((n) => /\btoc\b/.test(n.attrs.type ?? n.attrs["epub:type"] ?? "")) ?? navs[0];
  const ol = nav ? (find(nav, "ol") ?? find(nav, "ul")) : undefined;
  return ol ? listItems(ol, base) : [];
}
function listItems(ol: XEl, base: string): TocItem[] {
  const out: TocItem[] = [];
  for (const li of kids(ol, "li")) {
    const a = find(li, "a") ?? find(li, "span");
    const sub = kids(li).find((k) => k.name === "ol" || k.name === "ul");
    const title = clean(a ? textOf(a) : "");
    const children = sub ? listItems(sub, base) : [];
    const href = a?.attrs.href;
    if (title && href) out.push({ title, href: target(base, href), children });
    else if (children.length) out.push(...(title ? [{ title, href: children[0].href, children }] : children));
  }
  return out;
}
export function ncxToc(doc: XEl, base: string): TocItem[] {
  const map = find(doc, "navmap");
  const walk = (el: XEl): TocItem[] =>
    kids(el, "navpoint").flatMap((np) => {
      const label = clean(textOf(find(np, "navlabel") ?? np));
      const src = find(np, "content")?.attrs.src;
      const children = walk(np);
      if (!src) return children;
      return [{ title: label || "-", href: target(base, src), children }];
    });
  return map ? walk(map) : [];
}
const clean = (s: string) => s.replace(/\s+/g, " ").trim();
