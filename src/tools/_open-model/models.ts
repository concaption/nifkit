// Free, open-licence language models that run in the browser (transformers.js + ONNX Runtime Web).
// Only Apache-2.0 / MIT models, at most about 1 GB to download. Weights come from Hugging Face the first time and
// stay on the device (OPFS, see resumable.ts). Research: memory/discovery/tool-research/open-models.md.

export type OpenModelId = "granite-350m" | "qwen3-0.6b" | "smollm2-1.7b";

export type OpenModel = {
  id: OpenModelId;
  /** Hugging Face repo with ONNX weights. */
  repo: string;
  /** Pinned commit, so cached files stay valid and nothing changes under the user. */
  rev: string;
  name: string;
  licence: "Apache-2.0" | "MIT";
  /** Download size in MB for the WebGPU (q4f16) and CPU (q4) weights. */
  mbGpu: number;
  mbCpu: number;
  /** Prompt + answer tokens the model is asked to handle at once (memory grows with this). */
  context: number;
  /** Fast enough on a CPU without WebGPU. */
  cpuOk: boolean;
  /** Languages it writes well; "many" = 100+. */
  langs: "en" | "12" | "many";
  /** Qwen3 thinks before answering unless told not to. */
  noThink?: boolean;
};

export const OPEN_MODELS: OpenModel[] = [
  { id: "qwen3-0.6b", repo: "onnx-community/Qwen3-0.6B-ONNX", rev: "79346d370dfae34801d26993fda9ae2372900fd0", name: "Qwen3 0.6B", licence: "Apache-2.0", mbGpu: 570, mbCpu: 919, context: 8192, cpuOk: false, langs: "many", noThink: true },
  { id: "granite-350m", repo: "onnx-community/granite-4.0-350m-ONNX-web", rev: "62fc8f345c8aed0e1a28f856dc7e79b4cdb55cae", name: "Granite 4.0 350M", licence: "Apache-2.0", mbGpu: 350, mbCpu: 576, context: 8192, cpuOk: true, langs: "12" },
  { id: "smollm2-1.7b", repo: "HuggingFaceTB/SmolLM2-1.7B-Instruct", rev: "31b70e2e869a7173562077fd711b654946d38674", name: "SmolLM2 1.7B", licence: "Apache-2.0", mbGpu: 1109, mbCpu: 1412, context: 8192, cpuOk: false, langs: "en" },
];

export const DEFAULT_MODEL: OpenModelId = "qwen3-0.6b";
export const CPU_MODEL: OpenModelId = "granite-350m";
export const modelById = (id: string | null | undefined) => OPEN_MODELS.find((m) => m.id === id);

/** The pinned runtime, loaded from jsDelivr the first time (cached by the service worker afterwards). */
export const TF_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js";
export const MODEL_CACHE = "transformers-cache";

/** OPFS folder for downloaded weights (one subfolder per repo). */
export const ROOT = "nifkit-models";
