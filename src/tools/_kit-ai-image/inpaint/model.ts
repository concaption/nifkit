// Pinned model and runtime for the object remover, and the worker message types.
// Model: Carve/LaMa-ONNX (Apache-2.0, port of advimman/lama big-lama, Apache-2.0), lama_fp32.onnx,
// input image [1,3,512,512] RGB 0..1 and mask [1,1,512,512] 0/1, output [1,3,512,512] RGB 0..255.
// Runtime: onnxruntime-web (MIT), all-in-one ESM build with WebGPU and WebAssembly.

export const SIZE = 512;
export const LAMA_REV = "c3c0c9e468934d62e79c329e35d82dd09ff8c444";
export const LAMA_URL = `https://huggingface.co/Carve/LaMa-ONNX/resolve/${LAMA_REV}/lama_fp32.onnx`;
export const LAMA_BYTES = 208_044_816;
export const ORT_URL = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.all.min.mjs";

export type WIn =
  | { type: "status" }
  | { type: "load" }
  | { type: "cancel" }
  | { type: "lama"; id: number; image: Float32Array; mask: Float32Array }
  | { type: "patch"; id: number; rgba: Uint8ClampedArray; w: number; h: number; mask: Uint8Array };

export type WOut =
  | { type: "status"; cached: boolean; webgpu: boolean }
  | { type: "progress"; loaded: number; total: number }
  | { type: "loading" }
  | { type: "ready"; backend: "webgpu" | "wasm" }
  | { type: "lamaDone"; id: number; out: Float32Array }
  | { type: "patchProgress"; id: number; f: number }
  | { type: "patchDone"; id: number; rgba: Uint8ClampedArray }
  | { type: "error"; id?: number; kind: "network" | "memory" | "space" | "other" | "aborted"; message: string };
