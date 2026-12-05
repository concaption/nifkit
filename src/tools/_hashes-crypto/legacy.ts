// Small hash functions no maintained library ships for the browser: MD2 (RFC 1319) and Adler-32 (RFC 1950).
// Both are streaming (update/digest) so files can be hashed in chunks.

// RFC 1319 S table: a permutation of 0..255 built from the digits of pi.
const S = [
  41, 46, 67, 201, 162, 216, 124, 1, 61, 54, 84, 161, 236, 240, 6, 19, 98, 167, 5, 243, 192, 199, 115, 140, 152, 147, 43, 217, 188, 76, 130, 202, 30, 155, 87, 60, 253, 212, 224, 22, 103, 66, 111, 24, 138, 23, 229, 18, 190, 78, 196, 214, 218, 158, 222, 73, 160, 251, 245, 142, 187, 47, 238, 122, 169, 104, 121,
  145, 21, 178, 7, 63, 148, 194, 16, 137, 11, 34, 95, 33, 128, 127, 93, 154, 90, 144, 50, 39, 53, 62, 204, 231, 191, 247, 151, 3, 255, 25, 48, 179, 72, 165, 181, 209, 215, 94, 146, 42, 172, 86, 170, 198, 79, 184, 56, 210, 150, 164, 125, 182, 118, 252, 107, 226, 156, 116, 4, 241, 69, 157, 112, 89, 100, 113, 135, 32,
  134, 91, 207, 101, 230, 45, 168, 2, 27, 96, 37, 173, 174, 176, 185, 246, 28, 70, 97, 105, 52, 64, 126, 15, 85, 71, 163, 35, 221, 81, 175, 58, 195, 92, 249, 206, 186, 197, 234, 38, 44, 83, 13, 110, 133, 40, 132, 9, 211, 223, 205, 244, 65, 129, 77, 82, 106, 220, 55, 200, 108, 193, 171, 250, 36, 225, 123, 8, 12, 189,
  177, 74, 120, 136, 149, 139, 227, 99, 232, 109, 233, 203, 213, 254, 59, 0, 29, 57, 242, 239, 183, 14, 102, 88, 208, 228, 166, 119, 114, 248, 235, 117, 75, 10, 49, 68, 80, 180, 143, 237, 31, 26, 219, 153, 141, 51, 159, 17, 131, 20,
];

export class Md2 {
  readonly blockLen = 16;
  readonly outputLen = 16;
  private x = new Uint8Array(48);
  private c = new Uint8Array(16);
  private buf = new Uint8Array(16);
  private n = 0;

  private block(m: Uint8Array) {
    const { x, c } = this;
    // Checksum
    let l = c[15];
    for (let j = 0; j < 16; j++) {
      c[j] ^= S[m[j] ^ l];
      l = c[j];
    }
    // Compression
    for (let j = 0; j < 16; j++) {
      x[16 + j] = m[j];
      x[32 + j] = x[16 + j] ^ x[j];
    }
    let t = 0;
    for (let j = 0; j < 18; j++) {
      for (let k = 0; k < 48; k++) t = x[k] ^= S[t];
      t = (t + j) & 0xff;
    }
  }

  update(d: Uint8Array) {
    let i = 0;
    while (i < d.length) {
      const take = Math.min(16 - this.n, d.length - i);
      this.buf.set(d.subarray(i, i + take), this.n);
      this.n += take;
      i += take;
      if (this.n === 16) {
        this.block(this.buf);
        this.n = 0;
      }
    }
    return this;
  }

  digest() {
    const pad = 16 - this.n;
    this.update(new Uint8Array(pad).fill(pad));
    this.block(new Uint8Array(this.c));
    return this.x.slice(0, 16);
  }
}

export class Adler32 {
  readonly blockLen = 1;
  readonly outputLen = 4;
  private a = 1;
  private b = 0;
  update(d: Uint8Array) {
    let { a, b } = this;
    // 5552 is the largest n with 255n(n+1)/2 + (n+1)(65520) < 2^53 safe for plain numbers; keeps sums small.
    for (let i = 0; i < d.length; ) {
      const end = Math.min(d.length, i + 5552);
      for (; i < end; i++) {
        a += d[i];
        b += a;
      }
      a %= 65521;
      b %= 65521;
    }
    this.a = a;
    this.b = b;
    return this;
  }
  /** The checksum as an unsigned 32-bit number. */
  value() {
    return ((this.b << 16) | this.a) >>> 0;
  }
  digest() {
    const v = this.value();
    return new Uint8Array([v >>> 24, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff]);
  }
}
