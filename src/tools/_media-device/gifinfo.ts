// Reads a GIF's size, frame count, frame delays and loop count by walking its blocks (no pixel decoding).

export type GifInfo = { w: number; h: number; frames: number; durationMs: number; delays: number[]; loops: number | null; transparent: boolean };

/** Browsers show delays under 20 ms as 100 ms, so we time frames the same way. */
export const effDelay = (cs: number) => (cs < 2 ? 100 : cs * 10);

export function gifInfo(buf: Uint8Array): GifInfo {
  const sig = String.fromCharCode(...buf.subarray(0, 6));
  if (sig !== "GIF87a" && sig !== "GIF89a") throw new Error("not a GIF");
  const w = buf[6] | (buf[7] << 8);
  const h = buf[8] | (buf[9] << 8);
  let p = 13;
  if (buf[10] & 0x80) p += 3 * (1 << ((buf[10] & 7) + 1));
  const skipSub = () => {
    while (p < buf.length) {
      const n = buf[p++];
      if (!n) return;
      p += n;
    }
  };
  const delays: number[] = [];
  let pending = 0;
  let loops: number | null = null;
  let transparent = false;
  while (p < buf.length) {
    const b = buf[p++];
    if (b === 0x3b) break;
    if (b === 0x21) {
      const label = buf[p++];
      if (label === 0xf9 && buf[p] === 4) {
        const flags = buf[p + 1];
        pending = buf[p + 2] | (buf[p + 3] << 8);
        if (flags & 1) transparent = true;
        p += 5;
        skipSub();
      } else if (label === 0xff && buf[p] === 11 && String.fromCharCode(...buf.subarray(p + 1, p + 12)) === "NETSCAPE2.0") {
        p += 12;
        if (buf[p] === 3 && buf[p + 1] === 1) loops = buf[p + 2] | (buf[p + 3] << 8);
        skipSub();
      } else skipSub();
    } else if (b === 0x2c) {
      const flags = buf[p + 8];
      p += 9;
      if (flags & 0x80) p += 3 * (1 << ((flags & 7) + 1));
      p++; // LZW minimum code size
      skipSub();
      delays.push(effDelay(pending));
      pending = 0;
    } else break; // corrupt or padding: stop with what we have
  }
  if (!delays.length) throw new Error("no frames");
  return { w, h, frames: delays.length, durationMs: delays.reduce((s, d) => s + d, 0), delays, loops, transparent };
}

/** A frame rate that keeps the GIF's timing: the rate of its shortest frame, capped. */
export function gifFps(info: GifInfo, cap = 50) {
  const min = Math.min(...info.delays);
  return Math.max(1, Math.min(cap, Math.round(1000 / min)));
}
