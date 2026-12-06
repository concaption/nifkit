// On-device face finding for blur-faces.
//  1. The browser's own FaceDetector (Shape Detection API) when it exists and works: no download at all.
//  2. Otherwise MediaPipe's BlazeFace short-range detector (Apache-2.0, 0.23 MB model) through the MediaPipe Tasks
//     runtime the vision tools already load from jsDelivr on demand. BlazeFace is trained on close faces, so the
//     photo is also scanned in overlapping tiles to catch small faces in group shots; duplicates are merged.
// Nothing leaves the device either way.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { RUNTIME_MB, task } from "../_vision-sc/mp";

export type Box = { id: number; x: number; y: number; w: number; h: number; score: number; on: boolean; manual?: boolean };
export type Engine = "native" | "model";

const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite";
/** First-use download for the model path, in MB (runtime + model). */
export const MODEL_MB = Math.round(RUNTIME_MB + 0.25);

let nextId = 1;
export const newId = () => nextId++;

export function hasNativeDetector(): boolean {
  return typeof window !== "undefined" && "FaceDetector" in window;
}

async function nativeDetect(cv: HTMLCanvasElement): Promise<Omit<Box, "id" | "on">[]> {
  const FD = (window as any).FaceDetector;
  const det = new FD({ maxDetectedFaces: 100, fastMode: false });
  const faces: any[] = await det.detect(cv);
  return faces.map((f) => ({ x: f.boundingBox.x, y: f.boundingBox.y, w: f.boundingBox.width, h: f.boundingBox.height, score: 1 }));
}

function iou(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) {
  const x1 = Math.max(a.x, b.x),
    y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w),
    y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const small = Math.min(a.w * a.h, b.w * b.h);
  // Overlap relative to the smaller box, so a face found whole and again in a tile counts as one.
  return small > 0 ? inter / small : 0;
}

/** Keep the best-scoring box of each overlapping group. */
export function merge<T extends { x: number; y: number; w: number; h: number; score: number }>(list: T[], thr = 0.5): T[] {
  const sorted = [...list].sort((a, b) => b.score - a.score);
  const out: T[] = [];
  for (const b of sorted) if (!out.some((o) => iou(o, b) > thr)) out.push(b);
  return out;
}

/** Overlapping tiles (n x n, 25% overlap) covering a w x h image. */
export function tiles(w: number, h: number, n: number) {
  const tw = w / (n - (n - 1) * 0.25),
    th = h / (n - (n - 1) * 0.25);
  const out: { x: number; y: number; w: number; h: number }[] = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) out.push({ x: Math.round(i * tw * 0.75), y: Math.round(j * th * 0.75), w: Math.round(Math.min(tw, w - i * tw * 0.75)), h: Math.round(Math.min(th, h - j * th * 0.75)) });
  return out;
}

async function modelDetect(cv: HTMLCanvasElement, minScore: number, thorough: boolean): Promise<Omit<Box, "id" | "on">[]> {
  // The task API names the detector "FaceDetector"; mp.ts types only the kinds the vision tools use.
  const det = await task("FaceDetector" as "ObjectDetector", MODEL_URL, { minDetectionConfidence: minScore, minSuppressionThreshold: 0.3 });
  const found: Omit<Box, "id" | "on">[] = [];
  const run = (src: HTMLCanvasElement, ox: number, oy: number, k: number) => {
    const r = det.detect(src);
    for (const d of r.detections ?? []) {
      const b = d.boundingBox;
      if (!b) continue;
      found.push({ x: ox + b.originX / k, y: oy + b.originY / k, w: b.width / k, h: b.height / k, score: d.categories?.[0]?.score ?? 0.5 });
    }
  };
  run(cv, 0, 0, 1);
  const grids = thorough ? [2, 3, 4] : [2];
  const tile = document.createElement("canvas");
  for (const n of grids) {
    for (const r of tiles(cv.width, cv.height, n)) {
      // Upscale small tiles a little: the detector works on a 128 px input either way.
      const k = Math.min(2, 640 / Math.max(r.w, r.h));
      tile.width = Math.max(1, Math.round(r.w * k));
      tile.height = Math.max(1, Math.round(r.h * k));
      tile.getContext("2d")!.drawImage(cv, r.x, r.y, r.w, r.h, 0, 0, tile.width, tile.height);
      run(tile, r.x, r.y, k);
    }
    await new Promise((res) => setTimeout(res, 0));
  }
  return found.filter((b) => b.w > 4 && b.h > 4);
}

/**
 * Find faces in `cv` (image pixels). Uses the native detector when present unless `forceModel`; falls back to the
 * model when the native one throws (it exists but is disabled on many desktop builds).
 */
export async function detectFaces(cv: HTMLCanvasElement, opts: { minScore: number; thorough: boolean; forceModel?: boolean }): Promise<{ engine: Engine; boxes: Box[] }> {
  let raw: Omit<Box, "id" | "on">[] | null = null;
  let engine: Engine = "model";
  if (!opts.forceModel && hasNativeDetector()) {
    try {
      raw = await nativeDetect(cv);
      engine = "native";
    } catch {
      raw = null;
    }
  }
  if (!raw) raw = await modelDetect(cv, opts.minScore, opts.thorough);
  const boxes = merge(raw).map((b) => ({ ...b, id: newId(), on: true }));
  return { engine, boxes };
}
