// Palette PNG (PNG-8) encoder: quantize to at most 256 colours (alpha kept) and write an indexed PNG.
// This is how PNG "compression" works on sites like TinyPNG; canvas.toBlob can only write true-colour PNG.
// Compression uses the browser's own zlib (CompressionStream "deflate" = zlib-wrapped, as PNG needs).
import { applyPalette, quantize } from "gifenc";

let CRC: Uint32Array | null = null;
function crc32(bytes: Uint8Array) {
  if (!CRC) {
    CRC = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array) {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

async function zlib(data: Uint8Array) {
  const s = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** Encode RGBA pixels as an indexed PNG with up to `colors` palette entries (2-256). */
export async function encodePng8(rgba: Uint8ClampedArray, width: number, height: number, colors = 256): Promise<Blob> {
  const n = Math.max(2, Math.min(256, Math.round(colors)));
  let hasAlpha = false;
  let hasClear = false;
  for (let i = 3; i < rgba.length; i += 4) {
    if (rgba[i] < 255) hasAlpha = true;
    if (rgba[i] === 0) {
      hasClear = true;
      break;
    }
  }
  // Fully transparent pixels get their own palette slot, so cut-outs stay clean even with few colours.
  const palette = quantize(rgba, hasClear ? n - 1 : n, hasAlpha ? { format: "rgba4444" } : { format: "rgb565" });
  const index = applyPalette(rgba, palette, hasAlpha ? "rgba4444" : "rgb565");
  if (hasClear) {
    palette.push([0, 0, 0, 0]);
    const clear = palette.length - 1;
    for (let p = 0, i = 3; i < rgba.length; p++, i += 4) if (rgba[i] === 0) index[p] = clear;
  }
  const bits = palette.length <= 2 ? 1 : palette.length <= 4 ? 2 : palette.length <= 16 ? 4 : 8;
  const rowBytes = Math.ceil((width * bits) / 8);
  const raw = new Uint8Array((rowBytes + 1) * height);
  for (let y = 0; y < height; y++) {
    const o = y * (rowBytes + 1); // filter byte 0 (None): indexed images compress best unfiltered
    const row = y * width;
    if (bits === 8) raw.set(index.subarray(row, row + width), o + 1);
    else {
      const per = 8 / bits;
      for (let x = 0; x < width; x++) raw[o + 1 + ((x / per) | 0)] |= index[row + x] << (8 - bits * (1 + (x % per)));
    }
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  ihdr[8] = bits;
  ihdr[9] = 3; // colour type: palette
  const plte = new Uint8Array(palette.length * 3);
  palette.forEach((p, i) => plte.set([p[0], p[1], p[2]], i * 3));
  const parts: Uint8Array[] = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("PLTE", plte)];
  if (hasAlpha) {
    let last = palette.length;
    while (last > 0 && (palette[last - 1][3] ?? 255) === 255) last--;
    if (last) parts.push(chunk("tRNS", Uint8Array.from(palette.slice(0, last).map((p) => p[3] ?? 255))));
  }
  parts.push(chunk("IDAT", await zlib(raw)), chunk("IEND", new Uint8Array(0)));
  return new Blob(parts as BlobPart[], { type: "image/png" });
}

/** Quality 10-100 to a palette size: 100 keeps 256 colours, lower values use fewer for smaller files. */
export const colorsFor = (quality: number) => Math.max(16, Math.min(256, Math.round(2 ** (4 + (4 * Math.min(100, Math.max(10, quality)) - 40) / 60))));
