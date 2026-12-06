"use client";
// Direct browser calls to Google's Gemini API with the user's own key. No proxy: the request goes from this
// tab to generativelanguage.googleapis.com, so Google sees it and Nifkit never does.
// Docs: https://ai.google.dev/api/generate-content
import { vaultFetch, VaultError } from "@/lib/key-vault";

export const GEMINI_HOST = "https://generativelanguage.googleapis.com/v1beta";
/** Pass as `key` to use the saved key: the vault attaches it (host allowlist, no referrer, no redirects). */
export const USE_VAULT = "vault:gemini";

/** The only fetch in this file. A typed (not yet saved) key is used only to verify it, against the fixed Google host. */
function gFetch(key: string, url: string, init: RequestInit): Promise<Response> {
  if (!url.startsWith(GEMINI_HOST + "/")) throw new GeminiError("other", "bad host");
  if (key === USE_VAULT) return vaultFetch("gemini", url, init);
  const headers = new Headers(init.headers);
  headers.set("x-goog-api-key", key);
  return fetch(url, { ...init, headers, credentials: "omit", referrerPolicy: "no-referrer", redirect: "error" });
}

export type Part = { text: string } | { inline_data: { mime_type: string; data: string } };
export type GeminiErrorKind = "badKey" | "quota" | "denied" | "model" | "tooBig" | "blocked" | "network" | "aborted" | "locked" | "other";
export class GeminiError extends Error {
  constructor(
    public kind: GeminiErrorKind,
    message: string,
  ) {
    super(message);
    this.name = kind === "aborted" ? "AbortError" : "GeminiError";
  }
}

/** Largest inline payload we send (Google's limit for a whole request is 20 MB, base64 adds a third). */
export const MAX_INLINE_BYTES = 14 * 1024 * 1024;

async function toError(res: Response): Promise<GeminiError> {
  let msg = `HTTP ${res.status}`;
  let status = "";
  try {
    const j = (await res.json()) as { error?: { message?: string; status?: string; details?: { reason?: string }[] } };
    msg = j.error?.message || msg;
    status = (j.error?.status || "") + " " + (j.error?.details ?? []).map((d) => d.reason ?? "").join(" ");
  } catch {}
  if (/API_KEY_INVALID|API key not valid|API_KEY/i.test(status + msg) && res.status !== 429) return new GeminiError("badKey", msg);
  if (res.status === 429 || /RESOURCE_EXHAUSTED/.test(status)) return new GeminiError("quota", msg);
  if (res.status === 404) return new GeminiError("model", msg);
  if (res.status === 413) return new GeminiError("tooBig", msg);
  if (res.status === 403 || res.status === 401) return new GeminiError("denied", msg);
  return new GeminiError("other", msg);
}

function wrapFetchError(e: unknown): GeminiError {
  if (e instanceof GeminiError) return e;
  if (e instanceof VaultError) return new GeminiError(e.kind === "locked" ? "locked" : "badKey", e.kind);
  if ((e as { name?: string })?.name === "AbortError") return new GeminiError("aborted", "aborted");
  return new GeminiError("network", e instanceof Error ? e.message : String(e));
}

/** Verify a key with a tiny, free call (list models) and return the text models it can use, newest first. */
export async function listModels(key: string, signal?: AbortSignal): Promise<string[]> {
  let res: Response;
  try {
    res = await gFetch(key, `${GEMINI_HOST}/models?pageSize=200`, { signal });
  } catch (e) {
    throw wrapFetchError(e);
  }
  if (!res.ok) throw await toError(res);
  const j = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
  return (j.models ?? [])
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => m.name.replace(/^models\//, ""))
    .filter((n) => /^gemini/.test(n) && !/(embedding|image-generation|tts|native-audio|live|computer-use|robotics)/.test(n))
    .sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
}

export type GenerateReq = {
  key: string;
  model: string;
  system?: string;
  /** User turn parts (text, inline images, audio, PDFs). */
  parts: Part[];
  /** Earlier turns for chat, oldest first. */
  history?: { role: "user" | "model"; text: string }[];
  /** JSON Schema (OpenAPI subset) for structured output; the reply is then JSON text. */
  schema?: object;
  temperature?: number;
  signal?: AbortSignal;
  onText?: (soFar: string) => void;
};

/** Stream a reply (server-sent events) and return the full text. */
export async function generate(req: GenerateReq): Promise<string> {
  const body: Record<string, unknown> = {
    contents: [...(req.history ?? []).map((h) => ({ role: h.role, parts: [{ text: h.text }] })), { role: "user", parts: req.parts }],
    generationConfig: {
      ...(req.temperature != null ? { temperature: req.temperature } : {}),
      ...(req.schema ? { responseMimeType: "application/json", responseSchema: toGeminiSchema(req.schema) } : {}),
    },
  };
  if (req.system) body.systemInstruction = { parts: [{ text: req.system }] };
  let res: Response;
  try {
    res = await gFetch(req.key, `${GEMINI_HOST}/models/${encodeURIComponent(req.model)}:streamGenerateContent?alt=sse`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: req.signal,
    });
  } catch (e) {
    throw wrapFetchError(e);
  }
  if (!res.ok || !res.body) throw await toError(res);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  let full = "";
  let blocked = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      let i: number;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line.startsWith("data:")) continue;
        const ev = JSON.parse(line.slice(5)) as {
          candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
          promptFeedback?: { blockReason?: string };
          error?: { message?: string };
        };
        if (ev.error) throw new GeminiError("other", ev.error.message ?? "error");
        if (ev.promptFeedback?.blockReason) blocked = ev.promptFeedback.blockReason;
        const cand = ev.candidates?.[0];
        for (const p of cand?.content?.parts ?? []) if (p.text && !p.thought) full += p.text;
        if (cand?.finishReason && /SAFETY|PROHIBITED|BLOCKLIST|RECITATION/.test(cand.finishReason) && !full) blocked = cand.finishReason;
        req.onText?.(full);
      }
    }
  } catch (e) {
    throw wrapFetchError(e);
  }
  if (!full && blocked) throw new GeminiError("blocked", blocked);
  return full;
}

/** Read a file as a base64 inline part. */
export async function filePart(file: Blob, mime = file.type || "application/octet-stream"): Promise<Part> {
  if (file.size > MAX_INLINE_BYTES) throw new GeminiError("tooBig", String(file.size));
  const data = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).replace(/^data:[^,]*,/, ""));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });
  return { inline_data: { mime_type: mime, data } };
}

/** Parse a JSON reply, tolerating a ```json fence (the on-device model sometimes adds one). */
export function parseJsonReply<T = unknown>(s: string): T {
  const m = /```(?:json)?\s*([\s\S]*?)```/.exec(s);
  return JSON.parse((m ? m[1] : s).trim()) as T;
}

/** Convert a plain JSON Schema (as the on-device Prompt API takes) into Gemini's OpenAPI-style schema. */
export function toGeminiSchema(s: unknown): unknown {
  if (Array.isArray(s)) return s.map(toGeminiSchema);
  if (!s || typeof s !== "object") return s;
  const o = s as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (k === "additionalProperties" || k === "$schema" || k === "title") continue;
    if (k === "type") out.type = typeof v === "string" ? v.toUpperCase() : v;
    else if (k === "properties" && v && typeof v === "object") out.properties = Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, toGeminiSchema(pv)]));
    else if (k === "items") out.items = toGeminiSchema(v);
    else out[k] = v;
  }
  return out;
}
