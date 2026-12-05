// Password file encryption shared by encrypt-file and decrypt-file. The format must stay stable.
//
// Header (38 bytes, big-endian):
//   "TKENC" (5) | version=1 (1) | kdf=1 PBKDF2-SHA256 (1) | iterations (4) | salt (16) | nonce prefix (7) | chunk size (4)
// Metadata block: length L (4) | AES-256-GCM( JSON {name,type,size,mtime} ) (L bytes, incl. 16-byte tag)
// Data: chunks of `chunk size` plaintext bytes, each encrypted on its own (+16-byte tag).
//   The last chunk is shorter (it may hold 0 plaintext bytes) so truncation is detected.
// Nonce per block (12 bytes) = prefix (7) | flag (1: 0 data, 1 final data, 2 metadata) | counter (4).
// Every block authenticates the full header as additional data, so header edits are detected.

export const MAGIC = "TKENC";
export const VERSION = 1;
export const HEADER_LEN = 38;
export const DEFAULT_ITERATIONS = 600_000;
export const CHUNK = 1024 * 1024;
const TAG = 16;

export type Meta = { name: string; type: string; size: number; mtime?: number };
export type Header = { version: number; iterations: number; salt: Uint8Array<ArrayBuffer>; prefix: Uint8Array<ArrayBuffer>; chunk: number; raw: Uint8Array<ArrayBuffer> };

export class FormatError extends Error {
  constructor(public code: "notEnc" | "version" | "truncated") {
    super(code);
  }
}
/** Wrong password or modified file (GCM authentication failed). */
export class AuthError extends Error {}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

function nonce(prefix: Uint8Array, flag: number, counter: number) {
  const n = new Uint8Array(12);
  n.set(prefix);
  n[7] = flag;
  new DataView(n.buffer).setUint32(8, counter);
  return n;
}

export function parseHeader(b: Uint8Array): Header {
  if (b.length < 6 || String.fromCharCode(...b.subarray(0, 5)) !== MAGIC) throw new FormatError("notEnc");
  if (b[5] !== VERSION || b[6] !== 1) throw new FormatError("version");
  if (b.length < HEADER_LEN) throw new FormatError("truncated");
  const dv = new DataView(b.buffer, b.byteOffset, HEADER_LEN);
  const raw = b.slice(0, HEADER_LEN);
  return { version: b[5], iterations: dv.getUint32(7), salt: b.slice(11, 27), prefix: b.slice(27, 34), chunk: dv.getUint32(34), raw };
}

export async function readHeader(file: Blob) {
  return parseHeader(new Uint8Array(await file.slice(0, HEADER_LEN).arrayBuffer()));
}

const yieldUi = () => new Promise<void>((r) => setTimeout(r, 0));

/** Encrypt a file. Returns a Blob made of encrypted parts (no single giant buffer). */
export async function encryptFile(file: File, password: string, opts: { iterations?: number; keepName?: boolean; onProgress?: (done: number) => void; signal?: { aborted: boolean } } = {}): Promise<Blob> {
  const iterations = opts.iterations ?? DEFAULT_ITERATIONS;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prefix = crypto.getRandomValues(new Uint8Array(7));
  const header = new Uint8Array(HEADER_LEN);
  header.set(new TextEncoder().encode(MAGIC));
  header[5] = VERSION;
  header[6] = 1;
  const dv = new DataView(header.buffer);
  dv.setUint32(7, iterations);
  header.set(salt, 11);
  header.set(prefix, 27);
  dv.setUint32(34, CHUNK);

  const key = await deriveKey(password, salt, iterations);
  const meta: Meta = { name: opts.keepName === false ? "" : file.name, type: file.type, size: file.size, mtime: opts.keepName === false ? undefined : file.lastModified };
  const metaCt = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce(prefix, 2, 0), additionalData: header }, key, new TextEncoder().encode(JSON.stringify(meta))));
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, metaCt.length);
  const parts: BlobPart[] = [header, len, metaCt];

  const full = Math.floor(file.size / CHUNK);
  for (let i = 0; i <= full; i++) {
    if (opts.signal?.aborted) throw new Error("aborted");
    const start = i * CHUNK;
    const final = i === full;
    const pt = await file.slice(start, final ? file.size : start + CHUNK).arrayBuffer();
    parts.push(new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce(prefix, final ? 1 : 0, i), additionalData: header }, key, pt)));
    opts.onProgress?.(Math.min(file.size, start + CHUNK));
    if (i % 8 === 7) await yieldUi();
  }
  return new Blob(parts, { type: "application/octet-stream" });
}

/** Decrypt. Throws FormatError for non-Toolkit files, AuthError for a wrong password or a modified file. */
export async function decryptFile(file: Blob, password: string, opts: { onProgress?: (done: number) => void; signal?: { aborted: boolean } } = {}): Promise<{ blob: Blob; meta: Meta }> {
  const h = await readHeader(file);
  if (file.size < HEADER_LEN + 4 + TAG) throw new FormatError("truncated");
  const key = await deriveKey(password, h.salt, h.iterations);
  const metaLen = new DataView(await file.slice(HEADER_LEN, HEADER_LEN + 4).arrayBuffer()).getUint32(0);
  let p = HEADER_LEN + 4;
  if (metaLen < TAG || p + metaLen > file.size) throw new FormatError("truncated");
  let meta: Meta;
  try {
    const m = await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce(h.prefix, 2, 0), additionalData: h.raw }, key, await file.slice(p, p + metaLen).arrayBuffer());
    meta = JSON.parse(new TextDecoder().decode(m));
  } catch {
    throw new AuthError();
  }
  p += metaLen;
  const seg = h.chunk + TAG;
  const parts: BlobPart[] = [];
  let i = 0;
  let sawFinal = false;
  while (p < file.size) {
    if (opts.signal?.aborted) throw new Error("aborted");
    const remaining = file.size - p;
    const final = remaining < seg;
    const len = final ? remaining : seg;
    if (len < TAG) throw new FormatError("truncated");
    try {
      parts.push(new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce(h.prefix, final ? 1 : 0, i), additionalData: h.raw }, key, await file.slice(p, p + len).arrayBuffer())));
    } catch {
      throw new AuthError();
    }
    p += len;
    i++;
    opts.onProgress?.(p);
    if (final) sawFinal = true;
    if (i % 8 === 0) await yieldUi();
  }
  if (!sawFinal) throw new FormatError("truncated");
  return { blob: new Blob(parts, { type: meta.type || "application/octet-stream" }), meta };
}

/** Rough strength estimate in bits (character pool x length), for a hint only. */
export function passwordBits(pw: string) {
  if (!pw) return 0;
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/[0-9]/.test(pw)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(pw)) pool += 33;
  return Math.round(pw.length * Math.log2(Math.max(pool, 2)));
}
