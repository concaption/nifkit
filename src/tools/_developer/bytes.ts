// Byte and code point helpers shared by the developer pack's encoders.

export const utf8 = (s: string) => new TextEncoder().encode(s);

/** Decode UTF-8; `ok` is false when the bytes were not valid UTF-8 (replacement characters used). */
export function fromUtf8(b: Uint8Array): { text: string; ok: boolean } {
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(b), ok: true };
  } catch {
    return { text: new TextDecoder("utf-8").decode(b), ok: false };
  }
}

export const codePoints = (s: string) => Array.from(s, (ch) => ch.codePointAt(0)!);

export type Unit = "bytes" | "codepoints";
export type Sep = "space" | "comma" | "newline" | "none";
export const SEP: Record<Sep, string> = { space: " ", comma: ", ", newline: "\n", none: "" };

/** Encode text into numbers (UTF-8 bytes or code points) rendered in a radix. */
export function encodeNumbers(text: string, opts: { radix: number; unit: Unit; sep: Sep; upper?: boolean; prefix?: string; pad?: boolean }) {
  const nums = opts.unit === "bytes" ? Array.from(utf8(text)) : codePoints(text);
  const width = (n: number) => {
    if (!opts.pad) return 0;
    if (opts.radix === 2) return n > 0xff ? Math.ceil(n.toString(2).length / 8) * 8 : 8;
    if (opts.radix === 16) return n > 0xff ? (n > 0xffff ? 6 : 4) : 2;
    if (opts.radix === 8) return n > 0xff ? 0 : 3;
    return 0;
  };
  // With no separator, multi-unit values need fixed widths to stay decodable.
  const out = nums.map((n) => {
    let s = n.toString(opts.radix).padStart(width(n), "0");
    if (opts.upper) s = s.toUpperCase();
    return (opts.prefix ?? "") + s;
  });
  return out.join(SEP[opts.sep]);
}

const DIGITS: Record<number, RegExp> = { 2: /^[01]+$/, 8: /^[0-7]+$/, 10: /^[0-9]+$/, 16: /^[0-9a-f]+$/i };

/** Parse a list of numbers in a radix. Accepts common prefixes and any separators. Throws on bad tokens. */
export function parseNumbers(input: string, radix: number, chunk?: number): number[] {
  let s = input.trim();
  if (!s) return [];
  // strip prefixes
  s = s.replace(radix === 16 ? /0x|\\x|%|&#x|U\+/gi : radix === 2 ? /0b/gi : radix === 8 ? /0o|\\(?=[0-7])/gi : /&#/g, " ");
  const tokens = s.split(/[\s,;:|.\-_]+|;/).filter(Boolean);
  const out: number[] = [];
  for (const tok0 of tokens) {
    const tok = tok0.replace(/;$/, "");
    if (!DIGITS[radix].test(tok)) throw new Error(tok);
    if (chunk && tok.length > chunk) {
      if (tok.length % chunk) throw new Error(tok);
      for (let i = 0; i < tok.length; i += chunk) out.push(parseInt(tok.slice(i, i + chunk), radix));
    } else out.push(parseInt(tok, radix));
  }
  return out;
}

/** Turn numbers back into text. */
export function numbersToText(nums: number[], unit: Unit): { text: string; ok: boolean; bytes?: Uint8Array } {
  if (unit === "codepoints") {
    let ok = true;
    const text = nums
      .map((n) => {
        if (n > 0x10ffff || Number.isNaN(n)) {
          ok = false;
          return "�";
        }
        return String.fromCodePoint(n);
      })
      .join("");
    return { text, ok };
  }
  if (nums.some((n) => n > 255)) throw new RangeError("byte");
  const bytes = Uint8Array.from(nums);
  return { ...fromUtf8(bytes), bytes };
}

export function toHex(b: Uint8Array, upper = false) {
  let s = "";
  for (const x of b) s += x.toString(16).padStart(2, "0");
  return upper ? s.toUpperCase() : s;
}

/* ---------- Base32 (RFC 4648) ---------- */
export const B32 = {
  rfc4648: "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",
  hex: "0123456789ABCDEFGHIJKLMNOPQRSTUV",
  crockford: "0123456789ABCDEFGHJKMNPQRSTVWXYZ",
} as const;
export type B32Variant = keyof typeof B32;

export function base32Encode(bytes: Uint8Array, variant: B32Variant, pad: boolean) {
  const alpha = B32[variant];
  let out = "";
  let bits = 0;
  let val = 0;
  for (const b of bytes) {
    val = (val << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += alpha[(val >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += alpha[(val << (5 - bits)) & 31];
  if (pad && variant !== "crockford") while (out.length % 8) out += "=";
  return out;
}

export function base32Decode(input: string, variant: B32Variant): Uint8Array {
  let s = input.replace(/[\s=-]/g, "").toUpperCase();
  if (variant === "crockford") s = s.replace(/O/g, "0").replace(/[IL]/g, "1");
  const alpha = B32[variant];
  const out: number[] = [];
  let bits = 0;
  let val = 0;
  for (const ch of s) {
    const i = alpha.indexOf(ch);
    if (i < 0) throw new Error(ch);
    val = ((val << 5) | i) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      out.push((val >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Uint8Array.from(out);
}
