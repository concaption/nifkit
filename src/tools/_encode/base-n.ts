// Base58 (Bitcoin / Flickr / Ripple alphabets, optional Base58Check) and Ascii85 (Adobe, btoa, Z85).

export const B58_ALPHABETS = {
  bitcoin: "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz",
  flickr: "123456789abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ",
  ripple: "rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz",
} as const;
export type B58Alphabet = keyof typeof B58_ALPHABETS;

export function base58Encode(b: Uint8Array, alpha: string): string {
  let zeros = 0;
  while (zeros < b.length && b[zeros] === 0) zeros++;
  const digits: number[] = [];
  for (let i = zeros; i < b.length; i++) {
    let carry = b[i];
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  return alpha[0].repeat(zeros) + digits.reverse().map((d) => alpha[d]).join("");
}

export function base58Decode(s: string, alpha: string): Uint8Array {
  const str = s.replace(/\s+/g, "");
  let zeros = 0;
  while (zeros < str.length && str[zeros] === alpha[0]) zeros++;
  const bytes: number[] = [];
  for (let i = zeros; i < str.length; i++) {
    const v = alpha.indexOf(str[i]);
    if (v < 0) throw new Error("bad-char", { cause: str[i] });
    let carry = v;
    for (let j = 0; j < bytes.length; j++) {
      carry += bytes[j] * 58;
      bytes[j] = carry & 255;
      carry >>= 8;
    }
    while (carry) {
      bytes.push(carry & 255);
      carry >>= 8;
    }
  }
  return Uint8Array.from([...new Array(zeros).fill(0), ...bytes.reverse()]);
}

async function sha256d(b: Uint8Array) {
  const one = await crypto.subtle.digest("SHA-256", b as BufferSource);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", one));
}
export async function checkEncode(payload: Uint8Array, alpha: string) {
  const sum = (await sha256d(payload)).subarray(0, 4);
  const all = new Uint8Array(payload.length + 4);
  all.set(payload);
  all.set(sum, payload.length);
  return base58Encode(all, alpha);
}
/** Decode Base58Check; returns the payload and whether the 4-byte checksum matched. */
export async function checkDecode(s: string, alpha: string) {
  const all = base58Decode(s, alpha);
  if (all.length < 5) throw new Error("too-short");
  const payload = all.subarray(0, all.length - 4);
  const sum = all.subarray(all.length - 4);
  const want = (await sha256d(payload)).subarray(0, 4);
  return { payload, ok: sum.every((x, i) => x === want[i]) };
}

// ---------------------------------------------------------------- Ascii85
export type A85Variant = "adobe" | "btoa" | "z85" | "plain";
const Z85 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ.-:+=^!/*?&<>()[]{}@%$#";

export function a85Encode(b: Uint8Array, v: A85Variant, wrap: number): string {
  if (v === "z85") {
    if (b.length % 4) throw new Error("z85-length");
    let out = "";
    for (let i = 0; i < b.length; i += 4) {
      let n = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
      const g: string[] = [];
      for (let k = 0; k < 5; k++) {
        g.unshift(Z85[n % 85]);
        n = Math.floor(n / 85);
      }
      out += g.join("");
    }
    return wrapLines(out, wrap);
  }
  let out = "";
  for (let i = 0; i < b.length; i += 4) {
    const len = Math.min(4, b.length - i);
    const chunk = [b[i], b[i + 1] ?? 0, b[i + 2] ?? 0, b[i + 3] ?? 0];
    let n = ((chunk[0] << 24) | (chunk[1] << 16) | (chunk[2] << 8) | chunk[3]) >>> 0;
    if (len === 4 && n === 0 && v !== "plain") {
      out += "z";
      continue;
    }
    if (len === 4 && n === 0x20202020 && v === "btoa") {
      out += "y";
      continue;
    }
    const g: string[] = [];
    for (let k = 0; k < 5; k++) {
      g.unshift(String.fromCharCode(33 + (n % 85)));
      n = Math.floor(n / 85);
    }
    out += g.slice(0, len + 1).join("");
  }
  if (v === "adobe") return wrapLines("<~" + out + "~>", wrap);
  return wrapLines(out, wrap);
}

function wrapLines(s: string, w: number) {
  if (!w) return s;
  const lines: string[] = [];
  for (let i = 0; i < s.length; i += w) lines.push(s.slice(i, i + w));
  return lines.join("\n");
}

export function a85Decode(src: string, v: A85Variant): Uint8Array {
  let s = src.replace(/\s+/g, "");
  if (v === "z85") {
    if (s.length % 5) throw new Error("z85-decode-length");
    const out: number[] = [];
    for (let i = 0; i < s.length; i += 5) {
      let n = 0;
      for (let k = 0; k < 5; k++) {
        const d = Z85.indexOf(s[i + k]);
        if (d < 0) throw new Error("bad-char", { cause: s[i + k] });
        n = n * 85 + d;
      }
      if (n > 0xffffffff) throw new Error("bad-group");
      out.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
    }
    return Uint8Array.from(out);
  }
  if (s.startsWith("<~")) s = s.slice(2);
  if (s.endsWith("~>")) s = s.slice(0, -2);
  const out: number[] = [];
  let group: number[] = [];
  const flush = (len: number) => {
    while (group.length < 5) group.push(84);
    let n = 0;
    for (const d of group) n = n * 85 + d;
    if (n > 0xffffffff) throw new Error("bad-group");
    const bytes = [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
    out.push(...bytes.slice(0, len));
    group = [];
  };
  for (const ch of s) {
    if (ch === "z" && group.length === 0) {
      out.push(0, 0, 0, 0);
      continue;
    }
    if (ch === "y" && group.length === 0 && v === "btoa") {
      out.push(32, 32, 32, 32);
      continue;
    }
    const c = ch.charCodeAt(0);
    if (c < 33 || c > 117) throw new Error("bad-char", { cause: ch });
    group.push(c - 33);
    if (group.length === 5) flush(4);
  }
  if (group.length === 1) throw new Error("bad-group");
  if (group.length) flush(group.length - 1);
  return Uint8Array.from(out);
}
