// Quoted-printable (RFC 2045) and RFC 2047 "encoded words" for mail headers.
import { fromBase64, toBase64 } from "./bytes";

const hx = (b: number) => "=" + b.toString(16).toUpperCase().padStart(2, "0");

/** Encode text (as UTF-8) to quoted-printable with soft line breaks at `width` characters. */
export function qpEncode(text: string, o: { width: number; binary: boolean }): string {
  const lines = o.binary ? [text] : text.replace(/\r\n?/g, "\n").split("\n");
  const enc = new TextEncoder();
  return lines
    .map((line) => {
      const bytes = enc.encode(line);
      // Encode each byte to its token first.
      const toks: string[] = [];
      bytes.forEach((b, i) => {
        const last = i === bytes.length - 1;
        if ((b >= 33 && b <= 126 && b !== 61) || ((b === 32 || b === 9) && !last)) toks.push(String.fromCharCode(b));
        else toks.push(hx(b));
      });
      // Wrap: a physical line may hold width-1 characters plus the "=" soft break.
      const out: string[] = [];
      let cur = "";
      for (const tk of toks) {
        if (cur.length + tk.length > o.width - 1) {
          out.push(cur + "=");
          cur = "";
        }
        cur += tk;
      }
      // A soft-broken line must not end with a space or tab.
      out.push(cur);
      return out.map((l, k) => (k < out.length - 1 ? l.replace(/([ \t])=$/, (_, ch: string) => hx(ch.charCodeAt(0)) + "=") : l)).join("\r\n").replace(/\r\n/g, "\n");
    })
    .join("\n");
}

/** Decode quoted-printable to bytes. Characters that are not part of an =XX escape keep their UTF-8 bytes. */
export function qpDecodeBytes(src: string): { bytes: Uint8Array; badEscapes: number } {
  const s = src.replace(/[ \t]+(\r?\n)/g, "$1").replace(/=\r?\n/g, "");
  const enc = new TextEncoder();
  const out: number[] = [];
  let bad = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "=") {
      const pair = s.slice(i + 1, i + 3);
      if (/^[0-9A-Fa-f]{2}$/.test(pair)) {
        out.push(parseInt(pair, 16));
        i += 2;
        continue;
      }
      bad++;
      out.push(61);
      continue;
    }
    const cp = s.codePointAt(i)!;
    if (cp < 0x80) out.push(cp);
    else {
      const ch2 = String.fromCodePoint(cp);
      out.push(...enc.encode(ch2));
      i += ch2.length - 1;
    }
  }
  return { bytes: Uint8Array.from(out), badEscapes: bad };
}

export function decodeWith(bytes: Uint8Array, charset: string): string {
  let dec: TextDecoder;
  try {
    dec = new TextDecoder(charset);
  } catch {
    throw new Error("bad-charset");
  }
  return dec.decode(bytes);
}

/** Decode every =?charset?Q|B?text?= word; whitespace between adjacent words is dropped (RFC 2047). */
export function decodeEncodedWords(s: string): { text: string; count: number } {
  let count = 0;
  const re = /=\?([^?\s]+)\?([QqBb])\?([^?\s]*)\?=/g;
  const text = s
    .replace(/(=\?[^?\s]+\?[QqBb]\?[^?\s]*\?=)\s+(?==\?[^?\s]+\?[QqBb]\?)/g, "$1")
    .replace(re, (m, cs: string, kind: string, data: string) => {
      try {
        const charset = cs.split("*")[0];
        const bytes = kind.toUpperCase() === "B" ? fromBase64(data) : qpDecodeBytes(data.replace(/_/g, " ")).bytes;
        count++;
        return decodeWith(bytes, charset);
      } catch {
        return m;
      }
    });
  return { text, count };
}

/** Encode a header value as RFC 2047 words (UTF-8), each at most 75 characters. */
export function encodeWords(text: string, kind: "Q" | "B"): string {
  const enc = new TextEncoder();
  const prefix = `=?UTF-8?${kind}?`;
  const words: string[] = [];
  let cur = "";
  let curBytes: number[] = [];
  const flush = () => {
    if (!curBytes.length && !cur) return;
    words.push(prefix + (kind === "B" ? toBase64(Uint8Array.from(curBytes)) : cur) + "?=");
    cur = "";
    curBytes = [];
  };
  for (const ch of text) {
    const bytes = [...enc.encode(ch)];
    if (kind === "Q") {
      const tok = bytes.map((b) => (b === 32 ? "_" : /[A-Za-z0-9!*+\-/]/.test(String.fromCharCode(b)) && b < 128 ? String.fromCharCode(b) : hx(b))).join("");
      if (prefix.length + cur.length + tok.length + 2 > 75) flush();
      cur += tok;
    } else {
      if (prefix.length + Math.ceil(((curBytes.length + bytes.length) * 4) / 3) + 4 + 2 > 75) flush();
      curBytes.push(...bytes);
    }
  }
  flush();
  return words.join("\n ");
}
