"use client";
// Main-thread side of the AI background remover: picks WebGPU (fp16 weights) or the CPU (fp32 weights), runs the
// worker, and turns its 1024 x 1024 matte into an alpha mask that scales to any image size.
import { useCallback, useEffect, useRef, useState } from "react";
import type { MatteIn, MatteOut } from "./bgremove.worker";

/** Download sizes in MB: model weights + ONNX Runtime wasm (about 22 MB) + transformers.js (about 1 MB). */
export const AI_MB = { webgpu: 138, wasm: 247 } as const;
export type Backend = { device: "webgpu" | "wasm"; dtype: "fp16" | "fp32" };

let backend: Promise<Backend> | null = null;
/** WebGPU with 16-bit float shaders gets the half-size fp16 model; everything else runs fp32 on the CPU. */
export function pickBackend(): Promise<Backend> {
  backend ??= (async () => {
    try {
      const gpu = (navigator as unknown as { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu;
      const ad = gpu ? await gpu.requestAdapter() : null;
      if (ad && ad.features.has("shader-f16")) return { device: "webgpu", dtype: "fp16" } as Backend;
    } catch {
      /* no WebGPU */
    }
    return { device: "wasm", dtype: "fp32" } as Backend;
  })();
  return backend;
}

/** Turn a matte (0..255 per pixel) into a canvas whose alpha is the matte. */
export function maskCanvas(w: number, h: number, m: Uint8ClampedArray): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const img = new ImageData(w, h);
  for (let i = 0; i < m.length; i++) img.data[i * 4 + 3] = m[i];
  cv.getContext("2d")!.putImageData(img, 0, 0);
  return cv;
}

/** `src` with its background made transparent by `mask` (any size; it is stretched to fit). */
export function applyMask(src: HTMLCanvasElement, mask: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = src.width;
  out.height = src.height;
  const x = out.getContext("2d")!;
  x.drawImage(src, 0, 0);
  x.globalCompositeOperation = "destination-in";
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = "high";
  x.drawImage(mask, 0, 0, src.width, src.height);
  return out;
}

export type AiState = { phase: "idle" | "download" | "run" | "done" | "error"; progress: number; error?: string };

export function useAiMatte() {
  const worker = useRef<Worker | null>(null);
  const seq = useRef(0);
  const [state, setState] = useState<AiState>({ phase: "idle", progress: 0 });
  useEffect(() => () => worker.current?.terminate(), []);

  const run = useCallback(async (src: HTMLCanvasElement, force?: Backend): Promise<HTMLCanvasElement | null> => {
    const b = force ?? (await pickBackend());
    // The model works at 1024 px; a copy no larger than 1536 px is plenty and keeps the transfer small.
    const s = Math.min(1, 1536 / Math.max(src.width, src.height));
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(src.width * s));
    cv.height = Math.max(1, Math.round(src.height * s));
    const x = cv.getContext("2d")!;
    x.fillStyle = "#ffffff";
    x.fillRect(0, 0, cv.width, cv.height);
    x.drawImage(src, 0, 0, cv.width, cv.height);
    const rgba = x.getImageData(0, 0, cv.width, cv.height).data.buffer;
    const id = ++seq.current;
    worker.current ??= new Worker(new URL("./bgremove.worker.ts", import.meta.url));
    const w = worker.current;
    setState({ phase: "download", progress: 0 });
    return new Promise((resolve) => {
      w.onmessage = (e: MessageEvent<MatteOut>) => {
        const m = e.data;
        if (m.id !== seq.current) return;
        if (m.type === "progress") setState({ phase: m.phase, progress: m.value });
        else if (m.type === "error") {
          setState({ phase: "error", progress: 0, error: m.message });
          resolve(null);
        } else {
          setState({ phase: "done", progress: 1 });
          resolve(maskCanvas(m.w, m.h, new Uint8ClampedArray(m.mask)));
        }
      };
      w.onerror = () => {
        setState({ phase: "error", progress: 0, error: "worker" });
        worker.current = null;
        resolve(null);
      };
      const msg: MatteIn = { id, device: b.device, dtype: b.dtype, w: cv.width, h: cv.height, rgba: rgba as ArrayBuffer };
      w.postMessage(msg, [rgba as ArrayBuffer]);
    });
  }, []);

  return { state, run, setState };
}
