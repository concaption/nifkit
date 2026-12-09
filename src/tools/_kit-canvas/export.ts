// Export helpers for canvas-kit documents: play order (holds, ping-pong), animated GIF (gifenc, MIT, already a site
// dependency), PNG sequence zip (jszip), sprite sheets with a JSON atlas. The planning functions are pure and tested
// in node; the encoders take canvases.
import { canvasToBlob, newCanvas } from "./raster";

export type LoopMode = "loop" | "pingpong" | "once";

/**
 * Frame indexes in play order for one cycle. `holds[i]` = how many ticks frame i stays on screen. Ping-pong plays
 * forward then back without repeating the end frames. Returns [index, ticks] runs.
 */
export function playOrder(holds: readonly number[], mode: LoopMode): [number, number][] {
  const n = holds.length;
  const fwd: [number, number][] = holds.map((h, i) => [i, Math.max(1, Math.round(h))]);
  if (mode !== "pingpong" || n < 3) return fwd;
  const back: [number, number][] = [];
  for (let i = n - 2; i >= 1; i--) back.push([i, Math.max(1, Math.round(holds[i]))]);
  return [...fwd, ...back];
}

/** Total ticks of a play order. */
export const orderTicks = (order: readonly [number, number][]) => order.reduce((s, [, t]) => s + t, 0);

/** The frame shown at tick `tick` (0-based) of an order, looping. */
export function frameAtTick(order: readonly [number, number][], tick: number): number {
  const total = orderTicks(order);
  if (!total) return 0;
  let t = ((tick % total) + total) % total;
  for (const [i, h] of order) {
    if (t < h) return i;
    t -= h;
  }
  return order[order.length - 1][0];
}

/** Grid for a sprite sheet: columns (0 = automatic, about square), rows, sheet size and each cell's rect. */
export function spriteLayout(count: number, fw: number, fh: number, columns = 0, padding = 0) {
  const cols = Math.max(1, Math.min(count, columns > 0 ? columns : Math.ceil(Math.sqrt(count))));
  const rows = Math.max(1, Math.ceil(count / cols));
  const width = cols * fw + (cols - 1) * padding;
  const height = rows * fh + (rows - 1) * padding;
  const cells = Array.from({ length: count }, (_, i) => ({ x: (i % cols) * (fw + padding), y: Math.floor(i / cols) * (fh + padding), w: fw, h: fh }));
  return { cols, rows, width, height, cells };
}

/** JSON atlas for a sprite sheet (a widely read "frames" hash: TexturePacker style, plus fps and durations). */
export function spriteAtlas(image: string, layout: ReturnType<typeof spriteLayout>, durationsMs: number[], fps: number) {
  const frames: Record<string, unknown> = {};
  layout.cells.forEach((c, i) => {
    frames[`frame_${String(i).padStart(3, "0")}`] = { frame: c, rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w: c.w, h: c.h }, sourceSize: { w: c.w, h: c.h }, duration: durationsMs[i] ?? Math.round(1000 / fps) };
  });
  return { frames, meta: { image, size: { w: layout.width, h: layout.height }, scale: "1", fps, format: "RGBA8888" } };
}

/**
 * Animated GIF from rendered frames. `delays` in ms per frame. Transparent output keeps pixels with alpha < 128 clear.
 * `onProgress` gets 0-1. Yields to the browser between frames.
 */
export async function encodeGif(frames: HTMLCanvasElement[], delays: number[], opts: { repeat?: number; transparent?: boolean; onProgress?: (f: number) => void } = {}): Promise<Blob> {
  const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
  const gif = GIFEncoder();
  for (let i = 0; i < frames.length; i++) {
    const c = frames[i];
    const data = c.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data;
    const delay = Math.max(20, Math.round(delays[i] ?? 100));
    const first = i === 0 ? { repeat: opts.repeat ?? 0 } : {};
    if (opts.transparent) {
      const palette = quantize(data, 256, { format: "rgba4444", oneBitAlpha: true });
      const index = applyPalette(data, palette, "rgba4444");
      const ti = palette.findIndex((p) => (p[3] ?? 255) === 0);
      gif.writeFrame(index, c.width, c.height, { palette, delay, transparent: ti >= 0, transparentIndex: Math.max(0, ti), dispose: 2, ...first });
    } else {
      const palette = quantize(data, 256);
      gif.writeFrame(applyPalette(data, palette), c.width, c.height, { palette, delay, ...first });
    }
    opts.onProgress?.((i + 1) / frames.length);
    if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0));
  }
  gif.finish();
  return new Blob([gif.bytes() as BlobPart], { type: "image/gif" });
}

/** Zip of numbered PNGs (name_000.png...). */
export async function pngSequenceZip(frames: HTMLCanvasElement[], name: string, extra: Record<string, string> = {}, onProgress?: (f: number) => void): Promise<Blob> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  const pad = Math.max(3, String(frames.length).length);
  for (let i = 0; i < frames.length; i++) {
    zip.file(`${name}_${String(i).padStart(pad, "0")}.png`, await canvasToBlob(frames[i]));
    onProgress?.((i + 1) / frames.length);
  }
  for (const [k, v] of Object.entries(extra)) zip.file(k, v);
  return zip.generateAsync({ type: "blob" });
}

/** Draw frames into one sprite sheet canvas. */
export function spriteSheet(frames: HTMLCanvasElement[], columns = 0, padding = 0) {
  const fw = frames[0]?.width ?? 1;
  const fh = frames[0]?.height ?? 1;
  const layout = spriteLayout(frames.length, fw, fh, columns, padding);
  const sheet = newCanvas(layout.width, layout.height);
  const x = sheet.getContext("2d")!;
  frames.forEach((f, i) => x.drawImage(f, layout.cells[i].x, layout.cells[i].y));
  return { sheet, layout };
}
