// Generic CRC (Rocksoft model) for widths 1..64 using BigInt, plus the textbook long-division steps.

export type CrcParams = { width: number; poly: bigint; init: bigint; refin: boolean; refout: boolean; xorout: bigint };
export type CrcPreset = CrcParams & { name: string; check: bigint };

const P = (name: string, width: number, poly: bigint, init: bigint, refin: boolean, refout: boolean, xorout: bigint, check: bigint): CrcPreset => ({ name, width, poly, init, refin, refout, xorout, check });

export const PRESETS: CrcPreset[] = [
  P("CRC-8/SMBUS", 8, 0x07n, 0x00n, false, false, 0x00n, 0xf4n),
  P("CRC-8/MAXIM-DOW", 8, 0x31n, 0x00n, true, true, 0x00n, 0xa1n),
  P("CRC-8/AUTOSAR", 8, 0x2fn, 0xffn, false, false, 0xffn, 0xdfn),
  P("CRC-8/BLUETOOTH", 8, 0xa7n, 0x00n, true, true, 0x00n, 0x26n),
  P("CRC-5/USB", 5, 0x05n, 0x1fn, true, true, 0x1fn, 0x19n),
  P("CRC-16/CCITT-FALSE", 16, 0x1021n, 0xffffn, false, false, 0x0000n, 0x29b1n),
  P("CRC-16/XMODEM", 16, 0x1021n, 0x0000n, false, false, 0x0000n, 0x31c3n),
  P("CRC-16/KERMIT", 16, 0x1021n, 0x0000n, true, true, 0x0000n, 0x2189n),
  P("CRC-16/X-25", 16, 0x1021n, 0xffffn, true, true, 0xffffn, 0x906en),
  P("CRC-16/ARC", 16, 0x8005n, 0x0000n, true, true, 0x0000n, 0xbb3dn),
  P("CRC-16/MODBUS", 16, 0x8005n, 0xffffn, true, true, 0x0000n, 0x4b37n),
  P("CRC-16/USB", 16, 0x8005n, 0xffffn, true, true, 0xffffn, 0xb4c8n),
  P("CRC-32", 32, 0x04c11db7n, 0xffffffffn, true, true, 0xffffffffn, 0xcbf43926n),
  P("CRC-32C", 32, 0x1edc6f41n, 0xffffffffn, true, true, 0xffffffffn, 0xe3069283n),
  P("CRC-32/BZIP2", 32, 0x04c11db7n, 0xffffffffn, false, false, 0xffffffffn, 0xfc891918n),
  P("CRC-32/MPEG-2", 32, 0x04c11db7n, 0xffffffffn, false, false, 0x00000000n, 0x0376e6e7n),
  P("CRC-64/ECMA-182", 64, 0x42f0e1eba9ea3693n, 0n, false, false, 0n, 0x6c40df5f0b497347n),
  P("CRC-64/XZ", 64, 0x42f0e1eba9ea3693n, 0xffffffffffffffffn, true, true, 0xffffffffffffffffn, 0x995dc9bbdf1939fan),
];

export const maskW = (w: number) => (1n << BigInt(w)) - 1n;

export function reflect(v: bigint, w: number): bigint {
  let r = 0n;
  for (let i = 0; i < w; i++) if ((v >> BigInt(i)) & 1n) r |= 1n << BigInt(w - 1 - i);
  return r;
}

/** Message bits in processing order (each byte reflected when refin). */
export function messageBits(bytes: Uint8Array, refin: boolean): number[] {
  const out: number[] = [];
  for (const b of bytes) for (let i = 0; i < 8; i++) out.push(refin ? (b >> i) & 1 : (b >> (7 - i)) & 1);
  return out;
}

/** Bit-by-bit CRC (direct, non-augmented form). Returns the raw register (before refout/xorout) and the final value. */
export function crc(bytes: Uint8Array, p: CrcParams): { raw: bigint; value: bigint } {
  const w = BigInt(p.width);
  const m = maskW(p.width);
  const top = 1n << (w - 1n);
  let reg = p.init & m;
  const poly = p.poly & m;
  for (const bit of messageBits(bytes, p.refin)) {
    const fb = ((reg & top) ? 1 : 0) ^ bit;
    reg = (reg << 1n) & m;
    if (fb) reg ^= poly;
  }
  const raw = reg;
  const out = (p.refout ? reflect(reg, p.width) : reg) ^ (p.xorout & m);
  return { raw, value: out };
}

export type DivStep = { pos: number; before: string; after: string };

/**
 * Textbook polynomial long division of `bits` (already augmented) by generator `gen` (degree w, leading 1).
 * Returns each XOR step and the remainder (last w bits).
 */
export function longDivision(bits: number[], gen: number[]): { steps: DivStep[]; remainder: number[]; final: number[] } {
  const a = bits.slice();
  const w = gen.length - 1;
  const steps: DivStep[] = [];
  for (let i = 0; i + w < a.length; i++) {
    if (!a[i]) continue;
    const before = a.join("");
    for (let j = 0; j <= w; j++) a[i + j] ^= gen[j];
    steps.push({ pos: i, before, after: a.join("") });
  }
  return { steps, remainder: a.slice(a.length - w), final: a };
}

/** Generator bits from "1011", "0x1021" (implicit top bit added for width) or "x^3 + x + 1". */
export function parseGenerator(s: string): number[] | null {
  const x = s.trim().toLowerCase().replace(/\s+/g, "");
  if (!x) return null;
  if (/^[01]+$/.test(x)) {
    const b = x.replace(/^0+/, "").split("").map(Number);
    return b.length >= 2 ? b : null;
  }
  if (/x/.test(x)) {
    const degs = new Set<number>();
    for (const term of x.split("+")) {
      if (term === "1") degs.add(0);
      else if (term === "x") degs.add(1);
      else {
        const m = /^x\^?(\d+)$/.exec(term);
        if (!m) return null;
        const d = +m[1];
        if (degs.has(d)) degs.delete(d);
        else degs.add(d);
      }
    }
    const deg = Math.max(...degs);
    if (!Number.isFinite(deg) || deg < 1 || deg > 64) return null;
    return Array.from({ length: deg + 1 }, (_, i) => (degs.has(deg - i) ? 1 : 0));
  }
  return null;
}

/** Polynomial text from generator bits: x^3 + x + 1. */
export function polyText(gen: number[]): string {
  const d = gen.length - 1;
  const parts: string[] = [];
  gen.forEach((b, i) => {
    if (!b) return;
    const e = d - i;
    parts.push(e === 0 ? "1" : e === 1 ? "x" : `x^${e}`);
  });
  return parts.join(" + ");
}

export function hexOf(v: bigint, w: number) {
  return "0x" + v.toString(16).toUpperCase().padStart(Math.ceil(w / 4), "0");
}
