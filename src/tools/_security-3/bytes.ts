// Byte helpers for the security-3 pack.

export const utf8 = (s: string) => new TextEncoder().encode(s);
export const fromUtf8 = (b: Uint8Array, fatal = false) => new TextDecoder("utf-8", { fatal }).decode(b);

export function toHex(b: Uint8Array, upper = false) {
  let s = "";
  for (let i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, "0");
  return upper ? s.toUpperCase() : s;
}

/** Parses hex with optional spaces, colons or a 0x prefix. Returns null when invalid. */
export function fromHex(s: string): Uint8Array | null {
  const h = s.replace(/^0x/i, "").replace(/[\s:,-]|0x/gi, "");
  if (h.length % 2 || /[^0-9a-f]/i.test(h)) return null;
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.substr(i * 2, 2), 16);
  return out;
}

export function toB64(b: Uint8Array, url = false) {
  let bin = "";
  for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
  const s = btoa(bin);
  return url ? s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : s;
}

/** Accepts standard or URL-safe base64, with or without padding. Returns null when invalid. */
export function fromB64(s: string): Uint8Array | null {
  let v = s.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (/[^A-Za-z0-9+/=]/.test(v) || /=[^=]/.test(v)) return null;
  v = v.replace(/=+$/, "");
  if (v.length % 4 === 1) return null;
  v += "=".repeat((4 - (v.length % 4)) % 4);
  try {
    const bin = atob(v);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/** Compares two byte arrays in time that does not depend on where they differ. */
export function sameBytes(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

/** Streams a file in chunks, yielding to the event loop between them. */
export async function readChunks(file: Blob, onChunk: (b: Uint8Array) => void, onProgress?: (done: number) => void) {
  const reader = file.stream().getReader();
  let done = 0,
    mark = 0;
  for (;;) {
    const r = await reader.read();
    if (r.done) break;
    onChunk(r.value);
    done += r.value.length;
    // Yield every 4 MB so the page stays responsive and the progress can paint.
    if (done - mark >= 4 << 20) {
      mark = done;
      onProgress?.(done);
      await new Promise((res) => setTimeout(res, 0));
    }
  }
  onProgress?.(done);
}
