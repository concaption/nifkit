// Read ZIP (and ZIP-based formats), TAR, TAR.GZ and single-file GZ archives in the browser.
import type JSZip from "jszip";

export type ArcEntry = {
  path: string;
  dir: boolean;
  /** Uncompressed size in bytes, null when the archive does not say. */
  size: number | null;
  /** Compressed size (ZIP only). */
  csize?: number | null;
  date?: Date | null;
  comment?: string;
  read: () => Promise<Uint8Array<ArrayBuffer>>;
};

export type Archive = { kind: "zip" | "tar" | "tar.gz" | "gz"; entries: ArcEntry[]; comment?: string };

export class ArchiveError extends Error {
  constructor(public code: "encrypted" | "unsupported" | "corrupt") {
    super(code);
  }
}

export async function loadJSZip() {
  return (await import("jszip")).default;
}

async function gunzip(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof DecompressionStream === "undefined") throw new ArchiveError("unsupported");
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function gzName(b: Uint8Array): string | null {
  if (!(b[3] & 0x08)) return null;
  let p = 10;
  if (b[3] & 0x04) p += 2 + (b[10] | (b[11] << 8));
  let s = "";
  while (p < b.length && b[p] !== 0 && s.length < 255) s += String.fromCharCode(b[p++]);
  try {
    return decodeURIComponent(escape(s));
  } catch {
    return s;
  }
}

const dec = new TextDecoder();
const cstr = (b: Uint8Array, off: number, len: number) => {
  const sub = b.subarray(off, off + len);
  const z = sub.indexOf(0);
  return dec.decode(z < 0 ? sub : sub.subarray(0, z));
};
function octal(b: Uint8Array, off: number, len: number) {
  if (b[off] & 0x80) {
    // GNU base-256 for sizes over 8 GB.
    let n = b[off] & 0x7f;
    for (let i = 1; i < len; i++) n = n * 256 + b[off + i];
    return n;
  }
  const s = cstr(b, off, len).trim();
  return s ? parseInt(s, 8) || 0 : 0;
}

export function isTar(b: Uint8Array) {
  if (b.length < 512) return false;
  if (cstr(b, 257, 5) === "ustar") return true;
  // Old V7 tar: verify the header checksum.
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : b[i];
  return sum === octal(b, 148, 8) && sum > 256;
}

export function parseTar(b: Uint8Array<ArrayBuffer>): ArcEntry[] {
  const out: ArcEntry[] = [];
  let p = 0;
  let longName: string | null = null;
  let pax: Record<string, string> = {};
  while (p + 512 <= b.length) {
    const h = b.subarray(p, p + 512);
    if (h.every((x) => x === 0)) break;
    const type = String.fromCharCode(h[156] || 48);
    let size = octal(h, 124, 12);
    const start = p + 512;
    const body = () => b.subarray(start, start + size);
    if (type === "x" || type === "L" || type === "g") {
      if (type === "L") longName = cstr(b, start, size);
      if (type === "x") {
        pax = {};
        const txt = dec.decode(body());
        let i = 0;
        while (i < txt.length) {
          const sp = txt.indexOf(" ", i);
          if (sp < 0) break;
          const len = parseInt(txt.slice(i, sp), 10);
          if (!len) break;
          const rec = txt.slice(sp + 1, i + len - 1);
          const eq = rec.indexOf("=");
          if (eq > 0) pax[rec.slice(0, eq)] = rec.slice(eq + 1);
          i += len;
        }
      }
      p = start + Math.ceil(size / 512) * 512;
      continue;
    }
    const prefix = cstr(h, 257, 6) === "ustar" ? cstr(h, 345, 155) : "";
    let name = pax.path ?? longName ?? (prefix ? prefix + "/" : "") + cstr(h, 0, 100);
    if (pax.size) size = parseInt(pax.size, 10) || size;
    const mtime = pax.mtime ? parseFloat(pax.mtime) : octal(h, 136, 12);
    longName = null;
    pax = {};
    const dir = type === "5" || name.endsWith("/");
    name = name.replace(/^\.\//, "").replace(/\/+$/, "");
    const s0 = start,
      sz = size;
    if (name && (type === "0" || type === "\0" || type === "5" || type === "7" || dir))
      out.push({ path: name, dir, size: dir ? 0 : sz, date: mtime ? new Date(mtime * 1000) : null, read: async () => b.slice(s0, s0 + sz) });
    p = start + Math.ceil(size / 512) * 512;
  }
  return out;
}

export async function openArchive(file: File): Promise<Archive> {
  const head = new Uint8Array(await file.slice(0, 600).arrayBuffer());
  const zipSig = head[0] === 0x50 && head[1] === 0x4b;
  const gzSig = head[0] === 0x1f && head[1] === 0x8b;
  if (zipSig || (!gzSig && !isTar(head) && /\.(zip|jar|apk|docx|xlsx|pptx|odt|ods|odp|epub|crx|xpi|ipa|kmz|nupkg|whl|aar|vsix)$/i.test(file.name))) return openZip(file);
  if (gzSig) {
    const raw = await gunzip(new Uint8Array(await file.arrayBuffer()));
    if (isTar(raw)) return { kind: "tar.gz", entries: parseTar(raw) };
    const name = gzName(head) ?? file.name.replace(/\.(gz|gzip)$/i, "") ?? "file";
    return { kind: "gz", entries: [{ path: name, dir: false, size: raw.length, date: new Date(file.lastModified), read: async () => raw }] };
  }
  if (isTar(head)) return { kind: "tar", entries: parseTar(new Uint8Array(await file.arrayBuffer())) };
  throw new ArchiveError("unsupported");
}

async function openZip(file: File): Promise<Archive> {
  const JSZipCtor = await loadJSZip();
  let zip: JSZip;
  try {
    zip = await JSZipCtor.loadAsync(await file.arrayBuffer());
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/encrypt/i.test(msg)) throw new ArchiveError("encrypted");
    throw new ArchiveError("corrupt");
  }
  const entries: ArcEntry[] = [];
  zip.forEach((path, f) => {
    const internal = (f as unknown as { _data?: { uncompressedSize?: number; compressedSize?: number } })._data;
    entries.push({
      path: path.replace(/\/+$/, ""),
      dir: f.dir,
      size: f.dir ? 0 : internal?.uncompressedSize ?? null,
      csize: f.dir ? 0 : internal?.compressedSize ?? null,
      date: f.date,
      comment: f.comment || undefined,
      read: async () => new Uint8Array(await f.async("arraybuffer")),
    });
  });
  return { kind: "zip", entries, comment: (zip as unknown as { comment?: string }).comment || undefined };
}

/** Folder paths implied by the files (some archives list no directory entries). */
export function withImpliedDirs(entries: ArcEntry[]): ArcEntry[] {
  const have = new Set(entries.filter((e) => e.dir).map((e) => e.path));
  const extra: ArcEntry[] = [];
  for (const e of entries) {
    const parts = e.path.split("/");
    for (let i = 1; i < parts.length; i++) {
      const dpath = parts.slice(0, i).join("/");
      if (!have.has(dpath)) {
        have.add(dpath);
        extra.push({ path: dpath, dir: true, size: 0, read: async () => new Uint8Array(0) });
      }
    }
  }
  return [...entries, ...extra];
}

const MIME: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", bmp: "image/bmp", ico: "image/x-icon",
  pdf: "application/pdf", mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", mp4: "video/mp4", webm: "video/webm", json: "application/json", txt: "text/plain", html: "text/html", css: "text/css", js: "text/javascript",
};
export function mimeOf(path: string) {
  const e = path.split(".").pop()?.toLowerCase() ?? "";
  return MIME[e] ?? "application/octet-stream";
}

const TEXT_EXT = /\.(txt|md|markdown|json|xml|html?|css|js|mjs|cjs|ts|tsx|jsx|py|rb|php|java|kt|go|rs|c|h|cpp|hpp|cs|sh|bat|ps1|ya?ml|toml|ini|cfg|conf|env|csv|tsv|log|sql|svg|gitignore|gitattributes|editorconfig|license|properties|gradle|rels|plist|vtt|srt|tex|rst|lock)$/i;
export function looksText(path: string, sample?: Uint8Array) {
  if (TEXT_EXT.test(path) || /(^|\/)(README|LICENSE|Makefile|Dockerfile|CHANGELOG|NOTICE)$/i.test(path)) return true;
  if (!sample) return false;
  const n = Math.min(sample.length, 4096);
  for (let i = 0; i < n; i++) if (sample[i] === 0) return false;
  return n > 0;
}
export const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif|svg|bmp|ico)$/i;

/** Build a ZIP Blob from paths + data. level 0 = store. */
export async function buildZip(files: { path: string; data: Blob | Uint8Array<ArrayBuffer> | string; date?: Date }[], opts: { level?: number; comment?: string; onProgress?: (pct: number) => void } = {}) {
  const JSZipCtor = await loadJSZip();
  const zip = new JSZipCtor();
  for (const f of files) zip.file(f.path, f.data, f.date ? { date: f.date } : undefined);
  const level = opts.level ?? 6;
  return zip.generateAsync(
    {
      type: "blob",
      compression: level === 0 ? "STORE" : "DEFLATE",
      compressionOptions: { level: Math.max(1, Math.min(9, level)) },
      comment: opts.comment || undefined,
      streamFiles: true,
      platform: "UNIX",
    },
    (m) => opts.onProgress?.(m.percent),
  );
}
