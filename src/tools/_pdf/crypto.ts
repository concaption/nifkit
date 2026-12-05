// Small crypto primitives the PDF standard security handler needs and Web Crypto lacks
// (MD5, RC4), plus AES helpers built on Web Crypto that work without PKCS#7 padding.

const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);

export function md5(data: Uint8Array): Uint8Array {
  const len = data.length;
  const padLen = ((len + 8) >> 6) * 64 + 64;
  const buf = new Uint8Array(padLen);
  buf.set(data);
  buf[len] = 0x80;
  const bits = len * 8;
  const dv = new DataView(buf.buffer);
  dv.setUint32(padLen - 8, bits >>> 0, true);
  dv.setUint32(padLen - 4, Math.floor(bits / 2 ** 32), true);
  let a0 = 0x67452301,
    b0 = 0xefcdab89,
    c0 = 0x98badcfe,
    d0 = 0x10325476;
  const M = new Uint32Array(16);
  for (let off = 0; off < padLen; off += 64) {
    for (let j = 0; j < 16; j++) M[j] = dv.getUint32(off + j * 4, true);
    let A = a0,
      B = b0,
      C = c0,
      D = d0;
    for (let i = 0; i < 64; i++) {
      let F: number, g: number;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      F = (F + A + K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + ((F << S[i]) | (F >>> (32 - S[i])))) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }
  const out = new Uint8Array(16);
  const ov = new DataView(out.buffer);
  [a0, b0, c0, d0].forEach((v, i) => ov.setUint32(i * 4, v, true));
  return out;
}

export function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = i;
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
  }
  const out = new Uint8Array(data.length);
  for (let k = 0, i = 0, j = 0; k < data.length; k++) {
    i = (i + 1) & 255;
    j = (j + s[i]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
    out[k] = data[k] ^ s[(s[i] + s[j]) & 255];
  }
  return out;
}

export function concat(...parts: (Uint8Array | number[])[]): Uint8Array {
  const n = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const subtle = () => globalThis.crypto.subtle;
const buf = (u: Uint8Array) => u as unknown as BufferSource;

export async function sha(alg: "SHA-256" | "SHA-384" | "SHA-512", data: Uint8Array) {
  return new Uint8Array(await subtle().digest(alg, buf(data)));
}

async function aesKey(key: Uint8Array, use: KeyUsage) {
  return subtle().importKey("raw", buf(key), "AES-CBC", false, [use]);
}

/** AES-CBC encrypt without padding (data length must be a multiple of 16). */
export async function aesEncryptNoPad(key: Uint8Array, iv: Uint8Array, data: Uint8Array) {
  const k = await aesKey(key, "encrypt");
  const out = new Uint8Array(await subtle().encrypt({ name: "AES-CBC", iv: buf(iv) }, k, buf(data)));
  return out.slice(0, data.length);
}

/** AES-CBC decrypt that tolerates a missing or broken padding block. */
export async function aesDecrypt(key: Uint8Array, iv: Uint8Array, data: Uint8Array, unpad = true): Promise<Uint8Array> {
  const n = data.length - (data.length % 16);
  if (n === 0) return new Uint8Array(0);
  const c = data.subarray(0, n);
  const dk = await aesKey(key, "decrypt");
  if (unpad) {
    try {
      return new Uint8Array(await subtle().decrypt({ name: "AES-CBC", iv: buf(iv) }, dk, buf(c)));
    } catch {
      /* bad padding: fall through to the raw decrypt */
    }
  }
  // Append a block that decrypts to a full padding block, so Web Crypto accepts it.
  const last = c.subarray(n - 16);
  const ek = await aesKey(key, "encrypt");
  const extra = new Uint8Array(await subtle().encrypt({ name: "AES-CBC", iv: buf(last) }, ek, buf(new Uint8Array(16).fill(16)))).slice(0, 16);
  const raw = new Uint8Array(await subtle().decrypt({ name: "AES-CBC", iv: buf(iv) }, dk, buf(concat(c, extra))));
  if (!unpad) return raw;
  const p = raw[raw.length - 1];
  return p >= 1 && p <= 16 ? raw.slice(0, raw.length - p) : raw;
}
