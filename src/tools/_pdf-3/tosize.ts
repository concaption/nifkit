// Compress a PDF to fit under a size limit (upload forms: "PDF under 200 KB"), keeping the best
// quality that fits. Tries, in order: lossless clean-up, then images re-encoded on a ladder from mild
// to strong, then (if allowed) every page flattened to a JPEG on a second ladder. Each ladder is
// binary-searched for its mildest step that fits, so a typical file needs 3 to 6 attempts.
import { compressPdf, rasterizePdf } from "../_pdf/compress";

export type Step = { kind: "lossless" } | { kind: "images"; quality: number; maxDim: number } | { kind: "flatten"; dpi: number; quality: number };
export type Attempt = { step: Step; size: number };
export type SizeResult = { bytes: Uint8Array; step: Step; fits: boolean; attempts: Attempt[] };

export const IMAGE_LADDER: Step[] = [
  { kind: "images", quality: 0.85, maxDim: 3000 },
  { kind: "images", quality: 0.75, maxDim: 2400 },
  { kind: "images", quality: 0.65, maxDim: 2000 },
  { kind: "images", quality: 0.55, maxDim: 1600 },
  { kind: "images", quality: 0.5, maxDim: 1300 },
  { kind: "images", quality: 0.42, maxDim: 1050 },
  { kind: "images", quality: 0.35, maxDim: 850 },
  { kind: "images", quality: 0.3, maxDim: 650 },
];
export const FLATTEN_LADDER: Step[] = [
  { kind: "flatten", dpi: 200, quality: 0.75 },
  { kind: "flatten", dpi: 150, quality: 0.7 },
  { kind: "flatten", dpi: 125, quality: 0.62 },
  { kind: "flatten", dpi: 110, quality: 0.55 },
  { kind: "flatten", dpi: 96, quality: 0.5 },
  { kind: "flatten", dpi: 85, quality: 0.45 },
  { kind: "flatten", dpi: 72, quality: 0.4 },
  { kind: "flatten", dpi: 60, quality: 0.35 },
  { kind: "flatten", dpi: 50, quality: 0.3 },
];

/** The step halfway between two steps of the same kind (null when they are already next to each other). */
function between(a: Step, b: Step): Step | null {
  if (a.kind === "images" && b.kind === "images") {
    const q = Math.round(((a.quality + b.quality) / 2) * 100) / 100;
    const d = Math.round((a.maxDim + b.maxDim) / 2 / 10) * 10;
    return q === a.quality || q === b.quality ? null : { kind: "images", quality: q, maxDim: d };
  }
  if (a.kind === "flatten" && b.kind === "flatten") {
    const dpi = Math.round((a.dpi + b.dpi) / 2);
    const q = Math.round(((a.quality + b.quality) / 2) * 100) / 100;
    return dpi === a.dpi || dpi === b.dpi ? null : { kind: "flatten", dpi, quality: q };
  }
  return null;
}

export type ToSizeOpts = { target: number; gray: boolean; flatten: boolean };

/** `onStep` reports what is being tried, for the progress line. */
export async function compressToSize(src: Uint8Array, o: ToSizeOpts, onStep: (s: Step, n: number) => void, signal?: { cancelled: boolean }): Promise<SizeResult> {
  const attempts: Attempt[] = [];
  const cache = new Map<Step, Uint8Array>();
  let n = 0;
  const run = async (step: Step) => {
    const hit = cache.get(step);
    if (hit) return hit;
    if (signal?.cancelled) throw new Error("cancelled");
    onStep(step, ++n);
    const bytes =
      step.kind === "lossless"
        ? (await compressPdf(src, o.gray ? { quality: 0.92, maxDim: 100000, grayscale: true } : null)).bytes
        : step.kind === "images"
          ? (await compressPdf(src, { quality: step.quality, maxDim: step.maxDim, grayscale: o.gray })).bytes
          : await rasterizePdf(src, step.dpi, step.quality, o.gray);
    // Never hand back something bigger than the original when nothing was asked to change.
    const out = step.kind === "lossless" && !o.gray && bytes.length > src.length ? src : bytes;
    cache.set(step, out);
    attempts.push({ step, size: out.length });
    return out;
  };

  let best: { bytes: Uint8Array; step: Step } = { bytes: src, step: { kind: "lossless" } };
  const consider = (bytes: Uint8Array, step: Step) => {
    if (bytes.length < best.bytes.length) best = { bytes, step };
  };

  if (src.length <= o.target && !o.gray) return { bytes: src, step: { kind: "lossless" }, fits: true, attempts };
  const lossless = await run({ kind: "lossless" });
  consider(lossless, { kind: "lossless" });
  if (lossless.length <= o.target) return { bytes: lossless, step: { kind: "lossless" }, fits: true, attempts };

  // Mildest step on a ladder that fits, by binary search; null if even the strongest does not.
  const search = async (ladder: Step[]) => {
    const strongest = await run(ladder[ladder.length - 1]);
    consider(strongest, ladder[ladder.length - 1]);
    if (strongest.length > o.target) return null;
    let lo = 0,
      hi = ladder.length - 1; // hi always fits
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const b = await run(ladder[mid]);
      consider(b, ladder[mid]);
      if (b.length <= o.target) hi = mid;
      else lo = mid + 1;
    }
    let fit = { bytes: (await run(ladder[hi]))!, step: ladder[hi] };
    // Two halving steps between the fitting step and the one above it, so the result lands close
    // under the limit instead of a whole ladder step below it.
    if (hi > 0) {
      let a = ladder[hi - 1]; // too big
      let b = ladder[hi]; // fits
      for (let k = 0; k < 2; k++) {
        const mid = between(a, b);
        if (!mid) break;
        const m = await run(mid);
        consider(m, mid);
        if (m.length <= o.target) {
          fit = { bytes: m, step: mid };
          b = mid;
        } else a = mid;
      }
    }
    return fit;
  };

  const img = await search(IMAGE_LADDER);
  if (img) return { ...img, fits: true, attempts };
  if (o.flatten) {
    const flat = await search(FLATTEN_LADDER);
    if (flat) return { ...flat, fits: true, attempts };
  }
  return { ...best, fits: false, attempts };
}

/** Bytes for a target typed as "200" + "kb". KB and MB are decimal (1 KB = 1000 bytes), the stricter
 *  reading, so the file passes forms that count 1 KB as 1024 too. */
export function targetBytes(value: number, unit: "kb" | "mb") {
  return Math.floor(value * (unit === "mb" ? 1_000_000 : 1000));
}
