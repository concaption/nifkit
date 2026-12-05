// Table-driven CRC (Rocksoft model) for widths up to 32 bits, plus Adler-32. All streaming.

export type CrcSpec = { id: string; name: string; width: number; poly: number; init: number; refin: boolean; xorout: number; check: number };

// Parameters from the CRC RevEng catalogue. `check` is the CRC of the ASCII string "123456789".
export const CRCS: CrcSpec[] = [
  { id: "crc32", name: "CRC-32", width: 32, poly: 0x04c11db7, init: 0xffffffff, refin: true, xorout: 0xffffffff, check: 0xcbf43926 },
  { id: "crc32c", name: "CRC-32C", width: 32, poly: 0x1edc6f41, init: 0xffffffff, refin: true, xorout: 0xffffffff, check: 0xe3069283 },
  { id: "crc32bzip2", name: "CRC-32/BZIP2", width: 32, poly: 0x04c11db7, init: 0xffffffff, refin: false, xorout: 0xffffffff, check: 0xfc891918 },
  { id: "crc32mpeg2", name: "CRC-32/MPEG-2", width: 32, poly: 0x04c11db7, init: 0xffffffff, refin: false, xorout: 0, check: 0x0376e6e7 },
  { id: "crc16arc", name: "CRC-16/ARC", width: 16, poly: 0x8005, init: 0, refin: true, xorout: 0, check: 0xbb3d },
  { id: "crc16modbus", name: "CRC-16/MODBUS", width: 16, poly: 0x8005, init: 0xffff, refin: true, xorout: 0, check: 0x4b37 },
  { id: "crc16ccitt", name: "CRC-16/CCITT-FALSE", width: 16, poly: 0x1021, init: 0xffff, refin: false, xorout: 0, check: 0x29b1 },
  { id: "crc16xmodem", name: "CRC-16/XMODEM", width: 16, poly: 0x1021, init: 0, refin: false, xorout: 0, check: 0x31c3 },
  { id: "crc16kermit", name: "CRC-16/KERMIT", width: 16, poly: 0x1021, init: 0, refin: true, xorout: 0, check: 0x2189 },
  { id: "crc8", name: "CRC-8/SMBUS", width: 8, poly: 0x07, init: 0, refin: false, xorout: 0, check: 0xf4 },
];

function reflect(v: number, bits: number) {
  let r = 0;
  for (let i = 0; i < bits; i++) {
    r = (r << 1) | (v & 1);
    v >>>= 1;
  }
  return r >>> 0;
}

const tables = new Map<string, Uint32Array>();

export class Crc {
  private crc: number;
  private table: Uint32Array;
  private mask: number;
  constructor(private s: CrcSpec) {
    this.mask = s.width === 32 ? 0xffffffff : (1 << s.width) - 1;
    let tb = tables.get(s.id);
    if (!tb) {
      tb = new Uint32Array(256);
      if (s.refin) {
        const rp = reflect(s.poly, s.width);
        for (let i = 0; i < 256; i++) {
          let c = i;
          for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ rp : c >>> 1;
          tb[i] = c >>> 0;
        }
      } else {
        const top = 2 ** (s.width - 1);
        for (let i = 0; i < 256; i++) {
          // Work in a width >= 8 register.
          let c = s.width >= 8 ? (i * 2 ** (s.width - 8)) >>> 0 : i;
          for (let k = 0; k < 8; k++) c = c >= top ? (((c - top) * 2) ^ s.poly) >>> 0 : (c * 2) >>> 0;
          tb[i] = (c & this.mask) >>> 0;
        }
      }
      tables.set(s.id, tb);
    }
    this.table = tb;
    this.crc = s.refin ? reflect(s.init, s.width) : s.init;
  }
  update(b: Uint8Array) {
    const tb = this.table;
    let c = this.crc;
    if (this.s.refin) {
      for (let i = 0; i < b.length; i++) c = (tb[(c ^ b[i]) & 0xff] ^ (c >>> 8)) >>> 0;
    } else {
      const sh = this.s.width - 8;
      const m = this.mask;
      for (let i = 0; i < b.length; i++) c = (tb[((c >>> sh) ^ b[i]) & 0xff] ^ ((c << 8) & m)) >>> 0;
    }
    this.crc = c;
  }
  digest() {
    // Every refin entry here also has refout, so the register is already in output order.
    return ((this.crc ^ this.s.xorout) & this.mask) >>> 0;
  }
}

export class Adler32 {
  private a = 1;
  private b = 0;
  update(buf: Uint8Array) {
    let a = this.a,
      b = this.b;
    for (let i = 0; i < buf.length; ) {
      // 5552 is the most bytes that can be summed before the 32-bit sums may overflow.
      const end = Math.min(buf.length, i + 5552);
      for (; i < end; i++) {
        a += buf[i];
        b += a;
      }
      a %= 65521;
      b %= 65521;
    }
    this.a = a;
    this.b = b;
  }
  digest() {
    return ((this.b << 16) | this.a) >>> 0;
  }
}
