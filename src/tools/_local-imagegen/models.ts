// Free image-generation models that run on this device (WebGPU), for the "On this device" mode of ai-image-generator.
// Every file is pinned to an exact Hugging Face revision, downloaded once (resumably, into OPFS) and then read from
// disk, so generation works offline. Research: memory/discovery/tool-research/ai-image-generator-local.md (nifkit-pm).
//
// Licences (weights / runtime code):
//   SANA-Sprint 0.6B 1024px  Apache-2.0 (relicensed by NVIDIA 2026-07-31); text encoder Gemma 2 2B IT under the Gemma
//                            Terms of Use and Prohibited Use Policy. ONNX export by UtopiaIA (Apache-2.0).
//   FLUX.2 klein 4B          Apache-2.0 (Black Forest Labs); text encoder Qwen3-4B Apache-2.0. ONNX export by cgb (Apache-2.0).
//   SDXS-512-DreamShaper     CreativeML Open RAIL++-M (use-based restrictions). ONNX export by skillsafeai.
//   Janus-Pro 1B             MIT code, DeepSeek model licence (commercial use allowed, use-based restrictions).
//   Runtime                  onnxruntime-web (MIT), transformers.js (Apache-2.0) for tokenizers and Janus.

export const ORT_URL = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.all.min.mjs";

export type LocalModelId = "sana" | "flux" | "sdxs" | "janus";
export type Aspect = "1:1" | "3:2" | "2:3" | "16:9" | "9:16";

/** One pinned file: [path in repo, size in bytes]. */
export type FileSpec = [string, number];
export type RepoFiles = { repo: string; rev: string; files: FileSpec[] };

export type LocalModel = {
  id: LocalModelId;
  name: string;
  /** Files needed to make a picture from text. */
  repos: RepoFiles[];
  /** Extra files only needed for "use as reference" (image to image), fetched on first use. */
  refRepos?: RepoFiles[];
  /** Output sizes per shape; a model with fixed size lists only 1:1. */
  sizes: Partial<Record<Aspect, [number, number]>>;
  /** Optional faster sizes (FLUX at 512). */
  smallSizes?: Partial<Record<Aspect, [number, number]>>;
  steps: { def: number; options: number[] };
  seed: boolean;
  reference: boolean;
  licence: { name: string; url: string; extra?: { name: string; url: string }[] };
  /** Key of the use-restriction notice in the tool strings, if the licence has banned uses. */
  notice?: "noticeGemma" | "noticeRail" | "noticeDeepseek";
  req: Requirement;
};

export type Requirement = {
  /** Smallest WebGPU maxStorageBufferBindingSize the model needs. */
  minBinding: number;
  /** Smallest WebGPU maxBufferSize. */
  minBuffer: number;
  /** Runs on phones and tablets. */
  mobile: boolean;
  /** navigator.deviceMemory (GB, capped at 8 by browsers) needed when the browser reports it. */
  minDeviceMemory: number;
};

const MB = 1024 * 1024;
const GB = 1024 * MB;

const SANA_ONNX = "UtopiaIA/sana-sprint-0.6b-1024px-onnx-web";
const SANA_ONNX_REV = "131c0f31f7607f8e92e7209dfeb968e8b7f44374";
const SANA_TOK = "Efficient-Large-Model/Sana_Sprint_0.6B_1024px_diffusers";
const SANA_TOK_REV = "aa76e7f4f4928f378716b6716a2130fba3caf5b1";
const FLUX = "cgb/flux2-klein-4b-onnx-webgpu";
const FLUX_REV = "1be6b745c3fab83f318a449a88dd4895ab17ef0c";
const SDXS = "skillsafeai/sdxs-512-dreamshaper-onnx-webgpu";
const SDXS_REV = "b23bf8f4f809a0beb6d095bf52b5854e0b66caef";
export const JANUS = "onnx-community/Janus-Pro-1B-ONNX";
export const JANUS_REV = "04efdf2e36cb07a034b0d94f7322356b292f0418";

const APACHE = { name: "Apache-2.0", url: "https://www.apache.org/licenses/LICENSE-2.0" };

export const LOCAL_MODELS: LocalModel[] = [
  {
    id: "sana",
    name: "SANA-Sprint 0.6B",
    repos: [
      {
        repo: SANA_ONNX,
        rev: SANA_ONNX_REV,
        files: [
          ["text_encoder/embed_tokens_q4.bin", 294912000],
          ["text_encoder/embed_tokens_q4_scales.bin", 36864000],
          ["text_encoder/model_q4.onnx", 1298421504],
          ["transformer/model_fp16.onnx", 1189024647],
          ["vae_decoder/model_fp16.onnx", 318818869],
        ],
      },
      { repo: SANA_TOK, rev: SANA_TOK_REV, files: [["tokenizer/tokenizer.json", 34362873], ["tokenizer/tokenizer_config.json", 46996]] },
    ],
    refRepos: [{ repo: SANA_ONNX, rev: SANA_ONNX_REV, files: [["vae_encoder/model_fp16.onnx", 306441950]] }],
    sizes: { "1:1": [1024, 1024], "3:2": [1216, 832], "2:3": [832, 1216], "16:9": [1344, 768], "9:16": [768, 1344] },
    steps: { def: 2, options: [1, 2, 3, 4] },
    seed: true,
    reference: true,
    licence: { ...APACHE, extra: [{ name: "Gemma Terms of Use", url: "https://ai.google.dev/gemma/terms" }, { name: "Gemma Prohibited Use Policy", url: "https://ai.google.dev/gemma/prohibited_use_policy" }] },
    notice: "noticeGemma",
    req: { minBinding: 256 * MB, minBuffer: 1 * GB, mobile: false, minDeviceMemory: 8 },
  },
  {
    id: "flux",
    name: "FLUX.2 klein 4B",
    repos: [
      {
        repo: FLUX,
        rev: FLUX_REV,
        files: [
          ["tokenizer/tokenizer.json", 11422654],
          ["tokenizer/tokenizer_config.json", 5404],
          ["text_encoder_q4.onnx", 5341471],
          ["text_encoder_q4-00000.data", 1599733760],
          ["text_encoder_q4-00001.data", 594170880],
          ["transformer_q8_v2.onnx", 4918638],
          ["transformer_q8-00000.data", 1585446912],
          ["transformer_q8-00001.data", 1566572544],
          ["transformer_q8-00002.data", 981258240],
          ["vae_decoder.onnx", 760826],
          ["vae_decoder.onnx.data", 198508544],
        ],
      },
    ],
    refRepos: [{ repo: FLUX, rev: FLUX_REV, files: [["vae_encoder.onnx", 596081], ["vae_encoder.onnx.data", 137756672]] }],
    sizes: { "1:1": [1024, 1024], "3:2": [1216, 832], "2:3": [832, 1216], "16:9": [1344, 768], "9:16": [768, 1344] },
    smallSizes: { "1:1": [512, 512], "3:2": [624, 416], "2:3": [416, 624], "16:9": [672, 384], "9:16": [384, 672] },
    steps: { def: 4, options: [2, 3, 4, 6, 8] },
    seed: true,
    reference: true,
    licence: APACHE,
    req: { minBinding: 1 * GB, minBuffer: 1 * GB, mobile: false, minDeviceMemory: 8 },
  },
  {
    id: "sdxs",
    name: "SDXS 512 DreamShaper",
    repos: [
      {
        repo: SDXS,
        rev: SDXS_REV,
        files: [
          ["tokenizer/vocab.json", 1059962],
          ["tokenizer/merges.txt", 524619],
          ["text_encoder.onnx", 246275486],
          ["unet.onnx", 631766742],
          ["vae_decoder.onnx", 2467568],
        ],
      },
    ],
    sizes: { "1:1": [512, 512] },
    steps: { def: 1, options: [1] },
    seed: true,
    reference: false,
    licence: { name: "CreativeML Open RAIL++-M", url: "https://huggingface.co/stabilityai/stable-diffusion-2/blob/main/LICENSE-MODEL" },
    notice: "noticeRail",
    req: { minBinding: 128 * MB, minBuffer: 256 * MB, mobile: true, minDeviceMemory: 4 },
  },
  {
    id: "janus",
    name: "Janus-Pro 1B",
    repos: [
      {
        repo: JANUS,
        rev: JANUS_REV,
        files: [
          ["config.json", 1888],
          ["generation_config.json", 167],
          ["preprocessor_config.json", 346],
          ["processor_config.json", 288],
          ["special_tokens_map.json", 344],
          ["tokenizer.json", 4718995],
          ["tokenizer_config.json", 1355],
          ["onnx/prepare_inputs_embeds_q4f16.onnx", 596699315],
          ["onnx/language_model_q4f16.onnx", 698231365],
          ["onnx/lm_head_q4f16.onnx", 117965517],
          ["onnx/gen_head_q4f16.onnx", 21273332],
          ["onnx/gen_img_embeds_q4f16.onnx", 2669722],
          ["onnx/image_decode_fp16.onnx", 85297169],
        ],
      },
    ],
    sizes: { "1:1": [384, 384] },
    steps: { def: 0, options: [] },
    seed: false,
    reference: false,
    licence: { name: "DeepSeek model licence", url: "https://github.com/deepseek-ai/DeepSeek-LLM/blob/HEAD/LICENSE-MODEL" },
    notice: "noticeDeepseek",
    req: { minBinding: 256 * MB, minBuffer: 512 * MB, mobile: false, minDeviceMemory: 8 },
  },
];

export const DEFAULT_LOCAL: LocalModelId = "sana";
export const localModel = (id: string | null | undefined) => LOCAL_MODELS.find((m) => m.id === id);

export const fileUrl = (repo: string, rev: string, path: string) => `https://huggingface.co/${repo}/resolve/${rev}/${path}`;
/** Every [url, size] a model needs (plus the reference-image files when asked). */
export function modelFiles(m: LocalModel, withRef = false): [string, number][] {
  const out: [string, number][] = [];
  for (const r of [...m.repos, ...(withRef ? (m.refRepos ?? []) : [])]) for (const [p, s] of r.files) out.push([fileUrl(r.repo, r.rev, p), s]);
  return out;
}
export const modelBytes = (m: LocalModel, withRef = false) => modelFiles(m, withRef).reduce((a, [, s]) => a + s, 0);
/** URL of one file of a model, by path. */
export function urlOf(m: LocalModel, path: string): string {
  for (const r of [...m.repos, ...(m.refRepos ?? [])]) if (r.files.some(([p]) => p === path)) return fileUrl(r.repo, r.rev, path);
  throw new Error(`no file ${path} in ${m.id}`);
}
