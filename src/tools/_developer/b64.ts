// Base64 helpers for bytes (text helpers live in ../base64.tsx and are re-used by jwt-decoder).

export function bytesToB64(bytes: Uint8Array, urlSafe = false) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const out = btoa(bin);
  return urlSafe ? out.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : out;
}

/** Strict-ish decode: accepts standard and URL-safe alphabets, whitespace, missing padding. Throws on other characters. */
export function b64ToBytes(s: string): Uint8Array {
  let x = s.replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(x)) throw new Error("invalid");
  x = x.replace(/=+$/, "");
  if (x.length % 4 === 1) throw new Error("invalid");
  while (x.length % 4) x += "=";
  const bin = atob(x);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Split "data:mime;base64,xxxx" into parts. */
export function parseDataUrl(s: string): { mime: string; data: string; base64: boolean } | null {
  const m = /^data:([^,;]*)((?:;[^,;]+)*?)(;base64)?,(.*)$/is.exec(s.trim());
  if (!m) return null;
  return { mime: m[1] || "text/plain", data: m[4], base64: !!m[3] };
}

export function wrap(s: string, n: number) {
  if (!n) return s;
  return s.replace(new RegExp(`(.{${n}})(?=.)`, "g"), "$1\n");
}

const SIG: [number[], string, string][] = [
  [[0x89, 0x50, 0x4e, 0x47], "image/png", "png"],
  [[0xff, 0xd8, 0xff], "image/jpeg", "jpg"],
  [[0x47, 0x49, 0x46, 0x38], "image/gif", "gif"],
  [[0x25, 0x50, 0x44, 0x46], "application/pdf", "pdf"],
  [[0x50, 0x4b, 0x03, 0x04], "application/zip", "zip"],
  [[0x1f, 0x8b], "application/gzip", "gz"],
  [[0x42, 0x4d], "image/bmp", "bmp"],
  [[0x00, 0x00, 0x01, 0x00], "image/x-icon", "ico"],
  [[0x49, 0x44, 0x33], "audio/mpeg", "mp3"],
  [[0x4f, 0x67, 0x67, 0x53], "audio/ogg", "ogg"],
  [[0x77, 0x4f, 0x46, 0x32], "font/woff2", "woff2"],
  [[0x77, 0x4f, 0x46, 0x46], "font/woff", "woff"],
  [[0x7b], "application/json", "json"],
];

/** Guess a file type from magic bytes. */
export function sniff(b: Uint8Array): { mime: string; ext: string } | null {
  if (b.length >= 12 && String.fromCharCode(...b.subarray(0, 4)) === "RIFF") {
    const kind = String.fromCharCode(...b.subarray(8, 12));
    if (kind === "WEBP") return { mime: "image/webp", ext: "webp" };
    if (kind === "WAVE") return { mime: "audio/wav", ext: "wav" };
  }
  if (b.length >= 12 && String.fromCharCode(...b.subarray(4, 8)) === "ftyp") {
    const brand = String.fromCharCode(...b.subarray(8, 12));
    if (/avif|avis/.test(brand)) return { mime: "image/avif", ext: "avif" };
    return { mime: "video/mp4", ext: "mp4" };
  }
  const head = new TextDecoder().decode(b.subarray(0, 256)).trimStart();
  if (/^<svg|^<\?xml[^>]*>\s*<svg/i.test(head)) return { mime: "image/svg+xml", ext: "svg" };
  for (const [sig, mime, ext] of SIG) if (sig.every((v, i) => b[i] === v)) return { mime, ext };
  return null;
}

export const EXT_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/avif": "avif",
  "application/pdf": "pdf",
  "application/json": "json",
  "text/plain": "txt",
  "text/html": "html",
  "text/css": "css",
  "text/csv": "csv",
  "application/zip": "zip",
};
