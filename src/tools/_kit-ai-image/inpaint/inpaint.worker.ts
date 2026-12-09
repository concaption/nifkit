/// <reference lib="webworker" />
// Object-remover worker: LaMa (Apache-2.0, big-lama ONNX port by Carve, fixed 512 x 512) on ONNX Runtime Web,
// WebGPU when the browser has it and WebAssembly otherwise, plus the non-AI PatchMatch fill. The 208 MB model is
// downloaded once, resumably, into the browser's private file system (shared downloader of the open-model tools),
// so later visits and offline use load it from disk. Nothing else leaves the device.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { cachedFile, download } from "../../_open-model/resumable";
import { patchFill } from "./patchmatch";
import { LAMA_URL, ORT_URL, SIZE, type WIn, type WOut } from "./model";

const post = (m: WOut, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

let ort: any = null;
let session: Promise<{ s: any; backend: "webgpu" | "wasm" }> | null = null;
let dl: AbortController | null = null;

const opfs = () => typeof navigator !== "undefined" && !!navigator.storage?.getDirectory && typeof (self as any).FileSystemSyncAccessHandle !== "undefined";

async function hasGpu(): Promise<boolean> {
  try {
    const gpu = (navigator as any).gpu;
    return !!(gpu && (await gpu.requestAdapter()));
  } catch {
    return false;
  }
}

/** The model file: from disk, or downloaded (resumably when OPFS works, else into memory). */
let memFile: Blob | null = null;
async function modelFile(signal: AbortSignal, progress: (l: number, t: number) => void): Promise<Blob> {
  if (memFile) return memFile;
  if (opfs()) {
    try {
      const f = await cachedFile(LAMA_URL);
      if (f) return f;
      return await download(LAMA_URL, signal, (_f, l, t) => progress(l, t));
    } catch (e: any) {
      if (signal.aborted) throw e;
      if (/quota|space/i.test(String(e?.message ?? e?.name))) throw Object.assign(new Error("space"), { kind: "space" });
      // Fall through to a plain download when the private file system refuses (some private windows).
    }
  }
  const r = await fetch(LAMA_URL, { signal });
  if (!r.ok || !r.body) throw Object.assign(new Error(`HTTP ${r.status}`), { kind: "network" });
  const total = Number(r.headers.get("content-length") ?? 0);
  const reader = r.body.getReader();
  const parts: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    progress(loaded, total);
  }
  memFile = new Blob(parts as BlobPart[]);
  return memFile;
}

async function load(signal: AbortSignal, progress: (l: number, t: number) => void) {
  if (!ort) {
    ort = await import(/* webpackIgnore: true */ ORT_URL as string);
    ort.env.wasm.wasmPaths = ORT_URL.slice(0, ORT_URL.lastIndexOf("/") + 1);
    ort.env.logLevel = "error";
  }
  const file = await modelFile(signal, progress);
  post({ type: "loading" });
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (await hasGpu()) {
    try {
      const s = await ort.InferenceSession.create(bytes, { executionProviders: ["webgpu"], graphOptimizationLevel: "all" });
      return { s, backend: "webgpu" as const };
    } catch {
      // Some GPUs lack an operator or the memory; the CPU path always works.
    }
  }
  const s = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
  return { s, backend: "wasm" as const };
}

function kindOf(e: any): "network" | "memory" | "space" | "other" | "aborted" {
  if (e?.name === "AbortError") return "aborted";
  if (e?.kind) return e.kind;
  const m = String(e?.message ?? e);
  if (/memory|allocation|RangeError|out of bounds/i.test(m)) return "memory";
  if (/fetch|network|HTTP|Failed to/i.test(m)) return "network";
  if (/quota/i.test(m)) return "space";
  return "other";
}

self.onmessage = async (ev: MessageEvent<WIn>) => {
  const m = ev.data;
  try {
    if (m.type === "status") {
      const cached = opfs() ? !!(await cachedFile(LAMA_URL).catch(() => null)) : !!memFile;
      post({ type: "status", cached, webgpu: await hasGpu() });
    } else if (m.type === "cancel") {
      dl?.abort();
    } else if (m.type === "load") {
      if (!session) {
        dl = new AbortController();
        let last = 0;
        session = load(dl.signal, (loaded, total) => {
          const now = performance.now();
          if (now - last > 150 || loaded === total) {
            last = now;
            post({ type: "progress", loaded, total });
          }
        });
        session.catch(() => (session = null));
      }
      const { backend } = await session;
      post({ type: "ready", backend });
    } else if (m.type === "lama") {
      if (!session) throw new Error("not loaded");
      const { s } = await session;
      const feeds = { image: new ort.Tensor("float32", m.image, [1, 3, SIZE, SIZE]), mask: new ort.Tensor("float32", m.mask, [1, 1, SIZE, SIZE]) };
      const out = await s.run(feeds);
      const t = out[s.outputNames[0]];
      const data = new Float32Array(t.data as Float32Array);
      t.dispose?.();
      post({ type: "lamaDone", id: m.id, out: data }, [data.buffer]);
    } else if (m.type === "patch") {
      const rgba = new Uint8ClampedArray(m.rgba);
      patchFill(rgba, m.w, m.h, m.mask, 7, (f) => post({ type: "patchProgress", id: m.id, f }));
      post({ type: "patchDone", id: m.id, rgba }, [rgba.buffer]);
    }
  } catch (e: any) {
    post({ type: "error", id: "id" in m ? (m as { id: number }).id : undefined, kind: kindOf(e), message: String(e?.message ?? e) });
  }
};
