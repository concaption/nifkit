// Byte helpers shared by the encode pack.

export const utf8 = (s: string) => new TextEncoder().encode(s);

/** Strict UTF-8 decode: throws on invalid bytes. */
export function utf8Strict(b: Uint8Array) {
  return new TextDecoder("utf-8", { fatal: true }).decode(b);
}

/** UTF-8 decode that reports whether replacement characters were needed. */
export function utf8Loose(b: Uint8Array): { text: string; ok: boolean } {
  try {
    return { text: utf8Strict(b), ok: true };
  } catch {
    return { text: new TextDecoder("utf-8").decode(b), ok: false };
  }
}

/** Parse hex bytes, tolerant of spaces, colons, commas, "0x" and "\x" prefixes. Throws on odd length or bad digits. */
export function parseHex(s: string): Uint8Array {
  const clean = s.replace(/0x|\\x|[\s:,;-]/gi, "");
  if (!clean) return new Uint8Array();
  if (/[^0-9a-f]/i.test(clean)) throw new Error("bad-hex");
  if (clean.length % 2) throw new Error("odd-hex");
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function toHex(b: Uint8Array, sep = "") {
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(sep);
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function toBase64(b: Uint8Array, url = false, pad = true) {
  let out = "";
  const alpha = url ? B64.slice(0, 62) + "-_" : B64;
  let i = 0;
  for (; i + 2 < b.length; i += 3) {
    const n = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2];
    out += alpha[n >> 18] + alpha[(n >> 12) & 63] + alpha[(n >> 6) & 63] + alpha[n & 63];
  }
  const rest = b.length - i;
  if (rest === 1) {
    const n = b[i] << 16;
    out += alpha[n >> 18] + alpha[(n >> 12) & 63] + (pad ? "==" : "");
  } else if (rest === 2) {
    const n = (b[i] << 16) | (b[i + 1] << 8);
    out += alpha[n >> 18] + alpha[(n >> 12) & 63] + alpha[(n >> 6) & 63] + (pad ? "=" : "");
  }
  return out;
}

/** Decode standard or URL-safe Base64, with or without padding; whitespace is ignored. Throws "bad-b64". */
export function fromBase64(s: string): Uint8Array {
  const clean = s.replace(/\s+/g, "").replace(/=+$/, "");
  if (/[^A-Za-z0-9+/_-]/.test(clean) || clean.length % 4 === 1) throw new Error("bad-b64");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  let acc = 0;
  let bits = 0;
  for (const ch of clean) {
    const v = ch === "-" ? 62 : ch === "_" ? 63 : B64.indexOf(ch);
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 255;
    }
  }
  return out.subarray(0, o);
}

/** Bytes of a text box in the chosen input format. */
export function readInput(s: string, as: "text" | "hex" | "base64"): Uint8Array {
  if (as === "hex") return parseHex(s);
  if (as === "base64") return fromBase64(s);
  return utf8(s);
}

/** Show bytes in the chosen output format. "text" falls back to hex when the bytes are not valid UTF-8. */
export function showBytes(b: Uint8Array, as: "text" | "hex" | "base64"): { out: string; fellBack: boolean } {
  if (as === "hex") return { out: toHex(b, " "), fellBack: false };
  if (as === "base64") return { out: toBase64(b), fellBack: false };
  const r = utf8Loose(b);
  return r.ok ? { out: r.text, fellBack: false } : { out: toHex(b, " "), fellBack: true };
}
