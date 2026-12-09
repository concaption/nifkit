// Segment Anything models for the cutout tool, pinned to exact Hugging Face revisions, and the worker messages.
// Both run through transformers.js (Apache-2.0) on ONNX Runtime Web: the image encoder once per photo, then the small
// prompt decoder on every click (milliseconds, even on a CPU).
//   SlimSAM-77 (Xenova/slimsam-77-uniform, Apache-2.0): pruned SAM ViT-B, about 14-40 MB. Points only; a box is
//     turned into a click at its centre and the mask is cut to the box.
//   SAM 2.1 hiera-tiny (onnx-community/sam2.1-hiera-tiny-ONNX, Apache-2.0, Meta SAM 2.1): sharper edges and real box
//     prompts, about 78 MB at fp16. WebGPU only (the CPU would take tens of seconds per photo).
import type { Device, Hw } from "../local";

export type SegModelId = "slimsam" | "sam2";
export type Variant = { device: Device; dtype: "fp16" | "fp32" | "q8"; bytes: number };
export type SegModel = { id: SegModelId; repo: string; rev: string; licence: "Apache-2.0"; gpuOnly: boolean; boxes: boolean; sam2: boolean; variants: { gpu16: Variant; gpu: Variant; cpu?: Variant } };

const MB = 1_000_000;
export const SEG_MODELS: Record<SegModelId, SegModel> = {
  slimsam: {
    id: "slimsam",
    repo: "Xenova/slimsam-77-uniform",
    rev: "5850ab45f587c112167512ffef949107115e26a0",
    licence: "Apache-2.0",
    gpuOnly: false,
    boxes: false,
    sam2: false,
    variants: {
      gpu16: { device: "webgpu", dtype: "fp16", bytes: 20.8 * MB },
      gpu: { device: "webgpu", dtype: "fp32", bytes: 39.9 * MB },
      cpu: { device: "wasm", dtype: "q8", bytes: 13.8 * MB },
    },
  },
  sam2: {
    id: "sam2",
    repo: "onnx-community/sam2.1-hiera-tiny-ONNX",
    rev: "b9034919d2d898944252ac8984061e0efa48ed21",
    licence: "Apache-2.0",
    gpuOnly: true,
    boxes: true,
    sam2: true,
    variants: {
      gpu16: { device: "webgpu", dtype: "fp16", bytes: 78 * MB },
      gpu: { device: "webgpu", dtype: "fp32", bytes: 155.7 * MB },
    },
  },
};

/** The weights this device should use for a model, or null when it cannot run it. */
export function variantFor(m: SegModel, hw: Hw): Variant | null {
  if (hw.webgpu) return hw.f16 ? m.variants.gpu16 : m.variants.gpu;
  return m.variants.cpu ?? null;
}
export const variantTag = (v: Variant) => `${v.device}-${v.dtype}`;

/** Longest side of the photo copy sent to the encoder (the model works at 1024 anyway). */
export const ENCODE_MAX = 1024;

/** A click: position in the encoded image's pixels and 1 = keep, 0 = remove. */
export type Pt = [x: number, y: number, label: 0 | 1];

export type SegIn =
  | { type: "load"; id: number; model: SegModelId; variant: Variant }
  | { type: "encode"; id: number; w: number; h: number; rgba: ArrayBuffer }
  | { type: "decode"; id: number; points: Pt[]; box: [number, number, number, number] | null }
  | { type: "pause" };

export type SegOut =
  | { id: number; type: "download"; loaded: number; total: number }
  | { id: number; type: "loading" }
  | { id: number; type: "ready"; device: Device }
  | { id: number; type: "encoded"; ms: number }
  | {
      id: number;
      type: "decoded";
      /** Candidate masks as logits, `count` maps of lw x lh, back to back. */
      logits: Float32Array;
      count: number;
      lw: number;
      lh: number;
      /** Fraction of the logit map that is image (the rest is padding). */
      vw: number;
      vh: number;
      scores: number[];
    }
  | { id: number; type: "error"; kind: "network" | "memory" | "space" | "paused" | "other"; message: string };
