// Layer stack for raster canvas tools. A layer's settings (name, visibility, opacity, blend mode, lock) are plain data;
// its pixels live in a canvas kept by the tool (one per layer, or per layer per frame in an animation). Bottom layer
// first. `composite` draws a stack in order onto a context.

export type BlendMode = "source-over" | "multiply" | "screen" | "overlay" | "darken" | "lighten" | "color-dodge" | "color-burn" | "hard-light" | "soft-light" | "difference" | "exclusion" | "hue" | "saturation" | "color" | "luminosity";

export const BLEND_MODES: BlendMode[] = ["source-over", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"];

export type Layer = { id: string; name: string; visible: boolean; opacity: number; blend: BlendMode; locked: boolean };

export const newLayer = (id: string, name: string): Layer => ({ id, name, visible: true, opacity: 1, blend: "source-over", locked: false });

/** Draw visible layers bottom to top. `cel(id)` returns that layer's pixels (or null for an empty cel). */
export function composite(ctx: CanvasRenderingContext2D, layers: readonly Layer[], cel: (id: string) => CanvasImageSource | null | undefined, opts: { alpha?: number; only?: string } = {}) {
  for (const l of layers) {
    if (!l.visible || (opts.only && l.id !== opts.only)) continue;
    const src = cel(l.id);
    if (!src) continue;
    ctx.save();
    ctx.globalAlpha = l.opacity * (opts.alpha ?? 1);
    ctx.globalCompositeOperation = l.blend;
    ctx.drawImage(src, 0, 0);
    ctx.restore();
  }
}

/** Move an item in an array (returns a new array). */
export function moveItem<T>(arr: readonly T[], from: number, to: number): T[] {
  const out = arr.slice();
  if (from < 0 || from >= out.length || to < 0 || to >= out.length) return out;
  const [it] = out.splice(from, 1);
  out.splice(to, 0, it);
  return out;
}

/**
 * Tinted copy of an image for onion skinning: the drawing's shape in `color` (keeps alpha). Reuses `scratch`.
 */
export function tinted(scratch: HTMLCanvasElement, src: CanvasImageSource, w: number, h: number, color: string): HTMLCanvasElement {
  if (scratch.width !== w || scratch.height !== h) {
    scratch.width = w;
    scratch.height = h;
  }
  const x = scratch.getContext("2d")!;
  x.globalCompositeOperation = "source-over";
  x.clearRect(0, 0, w, h);
  x.drawImage(src, 0, 0);
  x.globalCompositeOperation = "source-in";
  x.fillStyle = color;
  x.fillRect(0, 0, w, h);
  x.globalCompositeOperation = "source-over";
  return scratch;
}
