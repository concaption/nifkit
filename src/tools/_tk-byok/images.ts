// Image generation on the user's own key: OpenAI (gpt-image, DALL-E 3), Stability AI (Core, Ultra, SD 3.5) and
// Gemini image models. Requests go through vaultFetch. Node-tested with mocked fetch (t/images.test.mjs).
import { vaultFetch } from "@/lib/key-vault";
import { LlmError } from "./llm";
import { httpError, netError } from "./http";

export type ImgProvider = "openai" | "stability" | "gemini";
export type Aspect = "1:1" | "3:2" | "2:3" | "16:9" | "9:16";
export type ImgModel = { id: string; provider: ImgProvider; label: string; qualities?: string[]; maxN: number; transparent?: boolean; negative?: boolean; seed?: boolean; cost: (q: string) => number };

export const IMG_MODELS: ImgModel[] = [
  { id: "gpt-image-1", provider: "openai", label: "GPT Image 1", qualities: ["low", "medium", "high"], maxN: 4, transparent: true, cost: (q) => ({ low: 0.011, medium: 0.042, high: 0.167 })[q] ?? 0.042 },
  { id: "gpt-image-1-mini", provider: "openai", label: "GPT Image 1 mini", qualities: ["low", "medium", "high"], maxN: 4, transparent: true, cost: (q) => ({ low: 0.005, medium: 0.011, high: 0.036 })[q] ?? 0.011 },
  { id: "dall-e-3", provider: "openai", label: "DALL-E 3", qualities: ["standard", "hd"], maxN: 1, cost: (q) => (q === "hd" ? 0.08 : 0.04) },
  { id: "core", provider: "stability", label: "Stable Image Core", maxN: 1, negative: true, seed: true, cost: () => 0.03 },
  { id: "ultra", provider: "stability", label: "Stable Image Ultra", maxN: 1, negative: true, seed: true, cost: () => 0.08 },
  { id: "sd3.5-large", provider: "stability", label: "Stable Diffusion 3.5 Large", maxN: 1, negative: true, seed: true, cost: () => 0.065 },
  { id: "gemini-2.5-flash-image", provider: "gemini", label: "Gemini 2.5 Flash Image", maxN: 1, cost: () => 0.039 },
];

/** Pixel size for an aspect on OpenAI models (each supports a fixed set). */
export function openaiSize(model: string, a: Aspect): string {
  if (model === "dall-e-3") return a === "1:1" ? "1024x1024" : a === "16:9" || a === "3:2" ? "1792x1024" : "1024x1792";
  return a === "1:1" ? "1024x1024" : a === "16:9" || a === "3:2" ? "1536x1024" : "1024x1536";
}

export type GenReq = { provider: ImgProvider; model: string; prompt: string; aspect: Aspect; quality?: string; n?: number; transparent?: boolean; negative?: string; seed?: number; format?: "png" | "jpeg" | "webp"; signal?: AbortSignal };
export type GenImage = { blob: Blob; revised?: string; size?: string };

function b64ToBlob(b64: string, type: string): Blob {
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type });
}

export async function generateImages(r: GenReq): Promise<GenImage[]> {
  try {
    if (r.provider === "openai") return await openai(r);
    if (r.provider === "stability") return await stability(r);
    return await gemini(r);
  } catch (e) {
    throw refine(netError(e));
  }
}

/** Safety refusals get their own kind so the tool can say "rephrase". */
function refine(e: unknown): unknown {
  if (e instanceof LlmError && /safety|content[_ ]policy|moderation|filtered|blocked|not allowed/i.test(e.message)) return new LlmError("blocked", e.message, e.status);
  return e;
}

async function openai(r: GenReq): Promise<GenImage[]> {
  const gpt = r.model.startsWith("gpt-image");
  const size = openaiSize(r.model, r.aspect);
  const body: Record<string, unknown> = { model: r.model, prompt: r.prompt, n: Math.max(1, Math.min(gpt ? 4 : 1, r.n ?? 1)), size };
  if (gpt) {
    if (r.quality) body.quality = r.quality;
    const fmt = r.transparent && r.format === "jpeg" ? "png" : (r.format ?? "png");
    body.output_format = fmt;
    if (r.transparent) body.background = "transparent";
  } else {
    body.response_format = "b64_json";
    if (r.quality) body.quality = r.quality;
  }
  const res = await vaultFetch("openai", "https://api.openai.com/v1/images/generations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: r.signal });
  if (!res.ok) throw await httpError(res);
  const j = (await res.json()) as { data?: { b64_json?: string; revised_prompt?: string }[]; output_format?: string };
  const type = `image/${(body.output_format as string) ?? "png"}`;
  return (j.data ?? []).filter((d) => d.b64_json).map((d) => ({ blob: b64ToBlob(d.b64_json!, type), revised: d.revised_prompt, size }));
}

async function stability(r: GenReq): Promise<GenImage[]> {
  const path = r.model === "core" ? "core" : r.model === "ultra" ? "ultra" : "sd3";
  const fd = new FormData();
  fd.append("prompt", r.prompt);
  fd.append("aspect_ratio", r.aspect);
  fd.append("output_format", r.format ?? "png");
  if (path === "sd3") fd.append("model", r.model);
  if (r.negative?.trim()) fd.append("negative_prompt", r.negative.trim());
  if (r.seed != null && Number.isFinite(r.seed)) fd.append("seed", String(Math.max(0, Math.min(4294967294, Math.round(r.seed)))));
  const res = await vaultFetch("stability", `https://api.stability.ai/v2beta/stable-image/generate/${path}`, { method: "POST", headers: { accept: "image/*" }, body: fd, signal: r.signal });
  if (!res.ok) throw await httpError(res);
  if (/CONTENT_FILTERED/i.test(res.headers.get("finish-reason") ?? "")) throw new LlmError("blocked", "CONTENT_FILTERED");
  const blob = await res.blob();
  return [{ blob: blob.type ? blob : new Blob([blob], { type: `image/${r.format ?? "png"}` }) }];
}

async function gemini(r: GenReq): Promise<GenImage[]> {
  const body = { contents: [{ role: "user", parts: [{ text: r.prompt }] }], generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: r.aspect } } };
  const res = await vaultFetch("gemini", `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(r.model)}:generateContent`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: r.signal });
  if (!res.ok) throw await httpError(res);
  const j = (await res.json()) as { candidates?: { content?: { parts?: { text?: string; inlineData?: { mimeType: string; data: string }; inline_data?: { mime_type: string; data: string } }[] }; finishReason?: string }[]; promptFeedback?: { blockReason?: string } };
  if (j.promptFeedback?.blockReason) throw new LlmError("blocked", j.promptFeedback.blockReason);
  const out: GenImage[] = [];
  let text = "";
  for (const p of j.candidates?.[0]?.content?.parts ?? []) {
    const d = p.inlineData ?? (p.inline_data ? { mimeType: p.inline_data.mime_type, data: p.inline_data.data } : undefined);
    if (d?.data) out.push({ blob: b64ToBlob(d.data, d.mimeType || "image/png") });
    else if (p.text) text += p.text;
  }
  if (!out.length) throw new LlmError(/SAFETY|PROHIBITED|BLOCK/i.test(j.candidates?.[0]?.finishReason ?? "") ? "blocked" : "other", text || j.candidates?.[0]?.finishReason || "no image");
  return out.map((x) => ({ ...x, revised: text || undefined }));
}
