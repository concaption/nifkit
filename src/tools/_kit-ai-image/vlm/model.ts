// Small open vision-language models for chat-with-image, pinned to exact Hugging Face revisions, and the worker
// messages. Both are SmolVLM (Hugging Face, Apache-2.0) with ONNX weights in the original repos, run by
// transformers.js on WebGPU, or WebAssembly on the CPU. The vision encoder and decoder are 4-bit; the token
// embeddings are fp16 where the GPU supports half floats.
import type { Device, Hw } from "../local";

export type VlmId = "smolvlm-256m" | "smolvlm-500m";
type Dtypes = { embed_tokens: "fp16" | "fp32"; vision_encoder: "q4"; decoder_model_merged: "q4" };
export type VlmVariant = { device: Device; dtype: Dtypes; bytes: number; tag: string };
export type VlmModel = { id: VlmId; name: string; repo: string; rev: string; licence: "Apache-2.0"; context: number; gpu16: VlmVariant; full: number };

const MB = 1_000_000;
/** Tokenizer, configs and chat template, on top of the weights. */
const EXTRA = 5 * MB;
export const VLM_MODELS: Record<VlmId, VlmModel> = {
  "smolvlm-256m": {
    id: "smolvlm-256m",
    name: "SmolVLM 256M",
    repo: "HuggingFaceTB/SmolVLM-256M-Instruct",
    rev: "d039ab0d4b9311b617e8ffec1d06c8464364aeb3",
    licence: "Apache-2.0",
    context: 8192,
    // embed fp16 56.8 + vision q4 63.8 + decoder q4 86.6 MB
    gpu16: { device: "webgpu", dtype: { embed_tokens: "fp16", vision_encoder: "q4", decoder_model_merged: "q4" }, bytes: 207.2 * MB + EXTRA, tag: "gpu16" },
    // embed fp32 113.5 + vision q4 63.8 + decoder q4 86.6 MB
    full: 263.9 * MB + EXTRA,
  },
  "smolvlm-500m": {
    id: "smolvlm-500m",
    name: "SmolVLM 500M",
    repo: "HuggingFaceTB/SmolVLM-500M-Instruct",
    rev: "753c1752602b5e739af7a7fa6947a635051897a3",
    licence: "Apache-2.0",
    context: 8192,
    // embed fp16 94.6 + vision q4 66.7 + decoder q4 229.1 MB
    gpu16: { device: "webgpu", dtype: { embed_tokens: "fp16", vision_encoder: "q4", decoder_model_merged: "q4" }, bytes: 390.4 * MB + EXTRA, tag: "gpu16" },
    // embed fp32 189.2 + vision q4 66.7 + decoder q4 229.1 MB
    full: 485 * MB + EXTRA,
  },
};

/** Weights this device should use: fp16 embeddings on a GPU with half floats, fp32 otherwise. */
export function vlmVariant(m: VlmModel, hw: Hw): VlmVariant {
  if (hw.webgpu && hw.f16) return m.gpu16;
  const dtype: Dtypes = { embed_tokens: "fp32", vision_encoder: "q4", decoder_model_merged: "q4" };
  return hw.webgpu ? { device: "webgpu", dtype, bytes: m.full, tag: "gpu32" } : { device: "wasm", dtype, bytes: m.full, tag: "cpu" };
}

/** One turn: text, plus the ids of images attached to it (sent to the model in this order). */
export type Turn = { role: "user" | "assistant"; text: string; images: string[] };

export type VlmIn =
  | { type: "load"; id: number; model: VlmId; variant: VlmVariant }
  | { type: "generate"; id: number; turns: Turn[]; images: { id: string; blob: Blob }[]; detail: boolean; maxNew: number }
  | { type: "stop" }
  | { type: "pause" }
  | { type: "forget"; images: string[] };

export type VlmOut =
  | { id: number; type: "download"; loaded: number; total: number }
  | { id: number; type: "loading" }
  | { id: number; type: "ready"; device: Device }
  | { id: number; type: "text"; text: string }
  | { id: number; type: "done"; text: string; tokens: number; ms: number }
  | { id: number; type: "error"; kind: "network" | "memory" | "space" | "paused" | "tooLong" | "other"; message: string };

/** Longest side of the copy of a photo handed to the model (the processor resizes to at most 2048 anyway). */
export const IMAGE_MAX = 2048;
