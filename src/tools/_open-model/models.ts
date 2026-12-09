// Free, open-licence language models that run in the browser (transformers.js + ONNX Runtime Web).
// Only Apache-2.0 / MIT models, at most about 1 GB to download. Weights come from Hugging Face the first time and
// stay on the device (OPFS, see resumable.ts). Research: memory/discovery/tool-research/open-models.md.

export type OpenModelId = "granite-350m" | "qwen3-0.6b" | "smollm2-1.7b" | "deepseek-r1-1.5b" | "bonsai-27b";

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
  /**
   * A reasoning model: it always writes its thinking first (`<think>…</think>`), then the answer. The chat shows the
   * thinking in a collapsible section; other tools only get the answer. Needs room for the thinking (see client.ts).
   */
  reasons?: boolean;
  /** Which engine runs it: transformers.js (default) or bitgpu (1-bit GGUF models, see bitgpu.worker.ts). */
  runtime?: "bitgpu";
  /** Big model: offered only on a computer with WebGPU, enough GPU buffer size and memory; hidden on phones. */
  desktopOnly?: boolean;
};

export const OPEN_MODELS: OpenModel[] = [
  { id: "qwen3-0.6b", repo: "onnx-community/Qwen3-0.6B-ONNX", rev: "79346d370dfae34801d26993fda9ae2372900fd0", name: "Qwen3 0.6B", licence: "Apache-2.0", mbGpu: 570, mbCpu: 919, context: 8192, cpuOk: false, langs: "many", noThink: true },
  { id: "granite-350m", repo: "onnx-community/granite-4.0-350m-ONNX-web", rev: "62fc8f345c8aed0e1a28f856dc7e79b4cdb55cae", name: "Granite 4.0 350M", licence: "Apache-2.0", mbGpu: 350, mbCpu: 576, context: 8192, cpuOk: true, langs: "12" },
  // MIT (the ONNX conversion carries the base model's MIT licence; its card sets no other). Weights 1.37 GB (q4f16).
  { id: "deepseek-r1-1.5b", repo: "onnx-community/DeepSeek-R1-Distill-Qwen-1.5B-ONNX", rev: "90c5edf28c2538b20f85a3c83e6413810b7579ee", name: "DeepSeek-R1 1.5B (reasoning)", licence: "MIT", mbGpu: 1306, mbCpu: 1875, context: 8192, cpuOk: false, langs: "en", reasons: true },
  // PrismML Bonsai 27B, 1-bit (Apache-2.0), run by bitgpu (MIT). One 3.8 GB GGUF file; wants about 16 GB of memory.
  { id: "bonsai-27b", repo: "prism-ml/Bonsai-27B-gguf", rev: "f10afb355f104535e3e3e98cf7ab7795c72bd292", name: "Bonsai 27B (1-bit, computer only)", licence: "Apache-2.0", mbGpu: 3627, mbCpu: 3627, context: 4096, cpuOk: false, langs: "many", runtime: "bitgpu", desktopOnly: true },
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

/**
 * Files for Bonsai 27B under bitgpu. The weights are PrismML's GGUF (above); bitgpu's manifest and lookup tables
 * for it come from its GitHub release on jsDelivr; the tokenizer from PrismML's unpacked repo (the GGUF repo ships
 * none). All pinned.
 */
export const BITGPU = {
  version: "0.25.0",
  engineUrl: "https://cdn.jsdelivr.net/npm/bitgpu@0.25.0/dist/index.js",
  chatUrl: "https://cdn.jsdelivr.net/npm/bitgpu@0.25.0/dist/chat.js",
  models: {
    "bonsai-27b": {
      data: "Bonsai-27B-Q1_0.gguf",
      manifestUrl: "https://cdn.jsdelivr.net/gh/stfurkan/bitgpu@v0.25.0/models/bonsai-27b-gguf/manifest.json",
      auxUrl: "https://cdn.jsdelivr.net/gh/stfurkan/bitgpu@v0.25.0/models/bonsai-27b-gguf/Bonsai-27B-Q1_0.aux.bin",
      tokRepo: "prism-ml/Bonsai-27B-unpacked",
      tokRev: "d619b27283ac02b4199ced97a89419529dc0bfac",
      /** PrismML's recommended sampling for this model. */
      topP: 0.85,
      topK: 20,
      /** GPU buffer (and storage binding) size the model needs, in MiB: the 171 MiB embedding and output head. */
      bufMB: 256,
    },
  } as Record<string, { data: string; manifestUrl: string; auxUrl: string; tokRepo: string; tokRev: string; topP: number; topK: number; bufMB: number }>,
};
