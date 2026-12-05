// Background compositing for portrait blur: person mask -> alpha canvas -> blurred, colour, grey or transparent
// background with the person kept sharp on top. The background is blurred with the person cut out first, so the
// subject's colours do not bleed into a halo around them.

const supportsFilter = (() => {
  if (typeof document === "undefined") return true;
  try {
    const ctx = document.createElement("canvas").getContext("2d");
    return !!ctx && "filter" in ctx && ((ctx.filter = "blur(1px)"), ctx.filter === "blur(1px)");
  } catch {
    return false;
  }
})();

export function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** Gaussian-like blur; falls back to repeated down/up scaling where ctx.filter is missing (older Safari). */
export function blurInto(dst: CanvasRenderingContext2D, src: CanvasImageSource, w: number, h: number, px: number) {
  if (px <= 0) {
    dst.drawImage(src, 0, 0, w, h);
    return;
  }
  if (supportsFilter) {
    dst.save();
    dst.filter = `blur(${px}px)`;
    dst.drawImage(src, 0, 0, w, h);
    dst.restore();
    return;
  }
  const f = Math.max(1, px / 2);
  const sw = Math.max(1, Math.round(w / f));
  const sh = Math.max(1, Math.round(h / f));
  const a = canvas(sw, sh);
  const ac = a.getContext("2d")!;
  ac.imageSmoothingQuality = "high";
  ac.drawImage(src, 0, 0, sw, sh);
  ac.drawImage(a, 0, 0, sw, sh);
  dst.save();
  dst.imageSmoothingQuality = "high";
  dst.drawImage(a, 0, 0, w, h);
  dst.restore();
}

/** Person probability (0..1 per pixel, mask size mw x mh) to an alpha mask canvas of the output size. */
export function maskCanvas(prob: Float32Array, mw: number, mh: number, w: number, h: number, threshold: number, feather: number) {
  const small = canvas(mw, mh);
  const sc = small.getContext("2d")!;
  const img = sc.createImageData(mw, mh);
  const lo = Math.max(0, threshold - 0.15);
  const hi = Math.min(1, threshold + 0.15);
  for (let i = 0; i < prob.length; i++) {
    let a = (prob[i] - lo) / (hi - lo);
    a = a < 0 ? 0 : a > 1 ? 1 : a * a * (3 - 2 * a);
    img.data[i * 4 + 3] = Math.round(a * 255);
  }
  sc.putImageData(img, 0, 0);
  const out = canvas(w, h);
  const oc = out.getContext("2d")!;
  oc.imageSmoothingQuality = "high";
  blurInto(oc, small, w, h, feather);
  return out;
}

export type Effect = "blur" | "color" | "gray" | "transparent";

/** Compose the result into `out` (sized w x h). */
export function compose(out: HTMLCanvasElement, src: CanvasImageSource, mask: HTMLCanvasElement, w: number, h: number, o: { effect: Effect; blur: number; color: string }) {
  if (out.width !== w || out.height !== h) {
    out.width = w;
    out.height = h;
  }
  const ctx = out.getContext("2d")!;
  ctx.clearRect(0, 0, w, h);
  if (o.effect === "color") {
    ctx.fillStyle = o.color;
    ctx.fillRect(0, 0, w, h);
  } else if (o.effect === "gray") {
    ctx.save();
    if (supportsFilter) ctx.filter = "grayscale(1)";
    ctx.drawImage(src, 0, 0, w, h);
    ctx.restore();
    if (!supportsFilter) grayscale(ctx, w, h);
  } else if (o.effect === "blur") {
    // 1) a very soft full-frame blur fills the hole where the person was;
    blurInto(ctx, src, w, h, o.blur * 2);
    // 2) the background alone, blurred: canvas blurs premultiplied colour, so the cut-out does not leak in.
    const bg = canvas(w, h);
    const bc = bg.getContext("2d")!;
    bc.drawImage(src, 0, 0, w, h);
    bc.globalCompositeOperation = "destination-out";
    bc.drawImage(mask, 0, 0);
    blurInto(ctx, bg, w, h, o.blur);
  }
  const fg = canvas(w, h);
  const fc = fg.getContext("2d")!;
  fc.drawImage(src, 0, 0, w, h);
  fc.globalCompositeOperation = "destination-in";
  fc.drawImage(mask, 0, 0);
  ctx.drawImage(fg, 0, 0);
}

function grayscale(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const d = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < d.data.length; i += 4) {
    const y = 0.2126 * d.data[i] + 0.7152 * d.data[i + 1] + 0.0722 * d.data[i + 2];
    d.data[i] = d.data[i + 1] = d.data[i + 2] = y;
  }
  ctx.putImageData(d, 0, 0);
}
