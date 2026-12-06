// Chat with large language models on the user's own key. Three adapters (OpenAI-compatible, Anthropic, Gemini)
// cover twelve providers. Every request goes through vaultFetch, so a key can only reach its own provider's host.
// Node-tested with a mocked fetch: /home/usama/.cache/build-all/tk-byok-tmp/t/llm.test.mjs
import { baseUrlOf, PROVIDERS, vaultFetch, VaultError } from "@/lib/key-vault";

export const CHAT_PROVIDERS = ["openai", "anthropic", "gemini", "groq", "mistral", "deepseek", "xai", "perplexity", "openrouter", "ollama", "lmstudio", "custom"] as const;
export type ChatProvider = (typeof CHAT_PROVIDERS)[number];

/** API base per hosted provider (custom servers use the base URL saved with the entry). */
const BASE: Partial<Record<ChatProvider, string>> = {
  openai: "https://api.openai.com/v1",
  groq: "https://api.groq.com/openai/v1",
  mistral: "https://api.mistral.ai/v1",
  deepseek: "https://api.deepseek.com",
  xai: "https://api.x.ai/v1",
  perplexity: "https://api.perplexity.ai",
  openrouter: "https://openrouter.ai/api/v1",
};

/** A sensible default per provider; the live model list replaces it when available. */
export const DEFAULT_MODELS: Record<ChatProvider, string> = {
  openai: "gpt-5-mini",
  anthropic: "claude-sonnet-4-5",
  gemini: "gemini-2.5-flash",
  groq: "llama-3.3-70b-versatile",
  mistral: "mistral-small-latest",
  deepseek: "deepseek-chat",
  xai: "grok-3-mini",
  perplexity: "sonar",
  openrouter: "openrouter/auto",
  ollama: "llama3.2",
  lmstudio: "",
  custom: "",
};

export type ChatMsg = { role: "user" | "assistant"; content: string };
export type ChatReq = {
  provider: ChatProvider;
  /** Vault entry id (defaults to the provider id). */
  entry?: string;
  model: string;
  system?: string;
  messages: ChatMsg[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  onText?: (soFar: string) => void;
};
export type ChatResult = { text: string; usage?: { input?: number; output?: number }; citations?: string[] };

export type LlmErrorKind = "badKey" | "quota" | "model" | "network" | "local" | "locked" | "missing" | "host" | "tooLong" | "blocked" | "aborted" | "other";
export class LlmError extends Error {
  constructor(
    public kind: LlmErrorKind,
    message: string,
    public status = 0,
  ) {
    super(message);
    this.name = kind === "aborted" ? "AbortError" : "LlmError";
  }
}

export const isLocal = (p: string) => p === "ollama" || p === "lmstudio";
/** OpenAI reasoning models reject temperature. */
export const isReasoning = (p: string, model: string) => p === "openai" && /^(o\d|gpt-5)/.test(model) && !/chat/.test(model);

export function apiBase(provider: ChatProvider, entry: string = provider): string {
  if (provider === "ollama" || provider === "lmstudio") return baseUrlOf(entry) + "/v1";
  if (provider === "custom") return baseUrlOf(entry);
  if (provider === "anthropic") return "https://api.anthropic.com/v1";
  if (provider === "gemini") return "https://generativelanguage.googleapis.com/v1beta";
  return BASE[provider]!;
}

async function errorOf(res: Response, provider: string): Promise<LlmError> {
  let msg = `HTTP ${res.status}`;
  try {
    const txt = await res.text();
    try {
      const j = JSON.parse(txt) as { error?: { message?: string; type?: string } | string; message?: string; detail?: string };
      msg = (typeof j.error === "string" ? j.error : j.error?.message) || j.message || j.detail || msg;
    } catch {
      if (txt && txt.length < 300) msg = txt;
    }
  } catch {}
  const s = res.status;
  if (s === 401 || (s === 403 && /key|auth|permission/i.test(msg)) || /invalid.*(api[_ ]?key|x-api-key)|api key not valid|incorrect api key/i.test(msg)) return new LlmError("badKey", msg, s);
  if (s === 429 || s === 402 || /quota|rate limit|insufficient|credit/i.test(msg)) return new LlmError("quota", msg, s);
  if (s === 404 || /model.*(not found|does not exist)|unknown model|no such model/i.test(msg)) return new LlmError("model", msg, s);
  if (s === 413 || /context length|too long|maximum context|too many tokens/i.test(msg)) return new LlmError("tooLong", msg, s);
  if (s === 403) return new LlmError("badKey", msg, s);
  return new LlmError("other", `${PROVIDERS[provider]?.name ?? provider}: ${msg}`, s);
}

function wrap(e: unknown, provider: string): LlmError {
  if (e instanceof LlmError) return e;
  if ((e as { name?: string })?.name === "AbortError") return new LlmError("aborted", "aborted");
  if (e instanceof VaultError) return new LlmError(e.kind === "locked" ? "locked" : e.kind === "host" ? "host" : "missing", e.message);
  return new LlmError(isLocal(provider) || provider === "custom" ? "local" : "network", e instanceof Error ? e.message : String(e));
}

/** Server-sent events: yields each event's data (multi-line data joined), and the event name. */
export async function* sse(res: Response): AsyncGenerator<{ event: string; data: string }> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  let event = "";
  let data: string[] = [];
  const flush = function* () {
    if (data.length) yield { event, data: data.join("\n") };
    event = "";
    data = [];
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += value;
    let i: number;
    while ((i = buf.search(/\r?\n/)) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + (buf[i] === "\r" ? 2 : 1));
      if (line === "") yield* flush();
      else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
      else if (line.startsWith("event:")) event = line.slice(6).trim();
    }
  }
  if (buf.startsWith("data:")) data.push(buf.slice(5).replace(/^ /, ""));
  yield* flush();
}

/** Stream a chat answer. Resolves with the full text; onText gets the text so far. */
export async function chat(r: ChatReq): Promise<ChatResult> {
  const entry = r.entry ?? r.provider;
  try {
    if (r.provider === "anthropic") return await anthropic(r, entry);
    if (r.provider === "gemini") return await gemini(r, entry);
    return await openaiCompat(r, entry);
  } catch (e) {
    throw wrap(e, r.provider);
  }
}

async function openaiCompat(r: ChatReq, entry: string): Promise<ChatResult> {
  const msgs = [...(r.system ? [{ role: r.provider === "openai" && isReasoning("openai", r.model) ? "developer" : "system", content: r.system }] : []), ...r.messages];
  const body: Record<string, unknown> = { model: r.model, messages: msgs, stream: true };
  if (r.temperature != null && !isReasoning(r.provider, r.model)) body.temperature = r.temperature;
  if (r.maxTokens) body[r.provider === "openai" ? "max_completion_tokens" : "max_tokens"] = r.maxTokens;
  if (r.provider === "openai") body.stream_options = { include_usage: true };
  const res = await vaultFetch(entry, `${apiBase(r.provider, entry)}/chat/completions`, { method: "POST", headers: { "content-type": "application/json", accept: "text/event-stream" }, body: JSON.stringify(body), signal: r.signal });
  if (!res.ok || !res.body) throw await errorOf(res, r.provider);
  let text = "";
  let usage: ChatResult["usage"];
  let citations: string[] | undefined;
  for await (const { data } of sse(res)) {
    if (data === "[DONE]") break;
    let j: { choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[]; usage?: { prompt_tokens?: number; completion_tokens?: number }; citations?: string[]; error?: { message?: string } | string };
    try {
      j = JSON.parse(data);
    } catch {
      continue;
    }
    if (j.error) throw new LlmError("other", typeof j.error === "string" ? j.error : (j.error.message ?? "error"));
    const d = j.choices?.[0]?.delta?.content;
    if (d) {
      text += d;
      r.onText?.(text);
    }
    if (j.usage) usage = { input: j.usage.prompt_tokens, output: j.usage.completion_tokens };
    if (Array.isArray(j.citations)) citations = j.citations;
  }
  return { text, usage, citations };
}

async function anthropic(r: ChatReq, entry: string): Promise<ChatResult> {
  const body: Record<string, unknown> = { model: r.model, max_tokens: r.maxTokens || 4096, messages: r.messages, stream: true };
  if (r.system) body.system = r.system;
  if (r.temperature != null) body.temperature = Math.min(1, r.temperature);
  const res = await vaultFetch(entry, "https://api.anthropic.com/v1/messages", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: r.signal });
  if (!res.ok || !res.body) throw await errorOf(res, r.provider);
  let text = "";
  const usage: NonNullable<ChatResult["usage"]> = {};
  for await (const { event, data } of sse(res)) {
    let j: { type?: string; delta?: { type?: string; text?: string }; message?: { usage?: { input_tokens?: number } }; usage?: { output_tokens?: number }; error?: { message?: string } };
    try {
      j = JSON.parse(data);
    } catch {
      continue;
    }
    const type = j.type || event;
    if (type === "error") throw new LlmError(/overloaded|rate/i.test(j.error?.message ?? "") ? "quota" : "other", j.error?.message ?? "error");
    if (type === "message_start") usage.input = j.message?.usage?.input_tokens;
    if (type === "message_delta") usage.output = j.usage?.output_tokens;
    if (type === "content_block_delta" && j.delta?.type === "text_delta" && j.delta.text) {
      text += j.delta.text;
      r.onText?.(text);
    }
  }
  return { text, usage };
}

async function gemini(r: ChatReq, entry: string): Promise<ChatResult> {
  const body: Record<string, unknown> = {
    contents: r.messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
    generationConfig: { ...(r.temperature != null ? { temperature: r.temperature } : {}), ...(r.maxTokens ? { maxOutputTokens: r.maxTokens } : {}) },
  };
  if (r.system) body.systemInstruction = { parts: [{ text: r.system }] };
  const res = await vaultFetch(entry, `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(r.model)}:streamGenerateContent?alt=sse`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: r.signal,
  });
  if (!res.ok || !res.body) throw await errorOf(res, r.provider);
  let text = "";
  let usage: ChatResult["usage"];
  for await (const { data } of sse(res)) {
    let j: { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number }; promptFeedback?: { blockReason?: string }; error?: { message?: string } };
    try {
      j = JSON.parse(data);
    } catch {
      continue;
    }
    if (j.error) throw new LlmError("other", j.error.message ?? "error");
    if (j.promptFeedback?.blockReason) throw new LlmError("blocked", j.promptFeedback.blockReason);
    for (const p of j.candidates?.[0]?.content?.parts ?? [])
      if (p.text && !p.thought) {
        text += p.text;
        r.onText?.(text);
      }
    if (j.usageMetadata) usage = { input: j.usageMetadata.promptTokenCount, output: j.usageMetadata.candidatesTokenCount };
  }
  return { text, usage };
}

/** Chat models this key can use, from the provider's own models endpoint. */
export async function listModels(provider: ChatProvider, entry: string = provider, signal?: AbortSignal): Promise<string[]> {
  try {
    if (provider === "gemini") {
      const res = await vaultFetch(entry, "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { signal });
      if (!res.ok) throw await errorOf(res, provider);
      const j = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
      return (j.models ?? [])
        .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
        .map((m) => m.name.replace(/^models\//, ""))
        .filter((n) => /^gemini/.test(n) && !/(embedding|image|tts|native-audio|live|computer-use|robotics)/.test(n))
        .sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
    }
    const url = provider === "anthropic" ? "https://api.anthropic.com/v1/models?limit=100" : `${apiBase(provider, entry)}/models`;
    const res = await vaultFetch(entry, url, { signal });
    if (!res.ok) throw await errorOf(res, provider);
    const j = (await res.json()) as { data?: { id: string }[]; models?: { id?: string; name?: string }[] };
    const ids = (j.data ?? j.models ?? []).map((m) => (m as { id?: string }).id ?? (m as { name?: string }).name ?? "").filter(Boolean);
    return filterChatModels(provider, ids);
  } catch (e) {
    throw wrap(e, provider);
  }
}

/** Drop embedding, audio, image and moderation models from a provider's list. */
export function filterChatModels(provider: string, ids: string[]): string[] {
  const drop = /(embed|whisper|tts|dall-e|davinci|babbage|moderation|transcribe|audio|realtime|image|search-preview|computer-use|guard|rerank|ocr|speech|playai)/i;
  const out = ids.filter((id) => !drop.test(id) && (provider !== "openai" || /^(gpt|o\d|chatgpt)/.test(id)));
  return [...new Set(out)].sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
}

// ---------- price hints (OpenRouter's public list, no key) ----------
export type Price = { in: number; out: number };
const OR_PREFIX: Partial<Record<ChatProvider, string>> = { openai: "openai/", anthropic: "anthropic/", gemini: "google/", mistral: "mistralai/", deepseek: "deepseek/", xai: "x-ai/", perplexity: "perplexity/" };
const norm = (s: string) => s.toLowerCase().replace(/-\d{8}$|-latest$/, "").replace(/[.\-_:]/g, "");

/** Parses OpenRouter's /models JSON into id -> USD per 1M tokens. */
export function parsePrices(j: { data?: { id: string; pricing?: { prompt?: string; completion?: string } }[] }): Map<string, Price> {
  const m = new Map<string, Price>();
  for (const x of j.data ?? []) {
    const a = Number(x.pricing?.prompt);
    const b = Number(x.pricing?.completion);
    if (Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b >= 0) m.set(x.id, { in: a * 1e6, out: b * 1e6 });
  }
  return m;
}

/** The price of a provider's model in OpenRouter's list, matched by vendor prefix and a loose id. */
export function priceOf(prices: Map<string, Price>, provider: ChatProvider, model: string): Price | undefined {
  if (!model) return undefined;
  if (provider === "openrouter") return prices.get(model);
  if (isLocal(provider)) return { in: 0, out: 0 };
  const pre = OR_PREFIX[provider];
  if (!pre) return undefined;
  const direct = prices.get(pre + model);
  if (direct) return direct;
  const want = norm(model);
  for (const [id, p] of prices) if (id.startsWith(pre) && norm(id.slice(pre.length)) === want) return p;
  return undefined;
}

let priceCache: Promise<Map<string, Price>> | null = null;
/** Fetched once per page from openrouter.ai (public, CORS *, nothing of the user's is sent). */
export function loadPrices(): Promise<Map<string, Price>> {
  if (!priceCache)
    priceCache = fetch("https://openrouter.ai/api/v1/models", { credentials: "omit", referrerPolicy: "no-referrer" })
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then(parsePrices)
      .catch(() => {
        priceCache = null;
        return new Map<string, Price>();
      });
  return priceCache;
}

/** Keeps the newest messages that fit a character budget (a rough stand-in for the context window). */
export function trimHistory(msgs: ChatMsg[], maxMessages = 20, maxChars = 120_000): ChatMsg[] {
  const out: ChatMsg[] = [];
  let n = 0;
  for (let i = msgs.length - 1; i >= 0 && out.length < maxMessages; i--) {
    n += msgs[i].content.length;
    if (n > maxChars && out.length) break;
    out.unshift(msgs[i]);
  }
  while (out.length && out[0].role !== "user") out.shift();
  return out;
}
