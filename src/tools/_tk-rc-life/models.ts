// AI model catalogue helpers (Raycast round). Data: OpenRouter public models API (ACAO *, no key, checked
// 2026-12-06). Prices arrive as USD-per-token strings; we keep USD per million tokens as numbers.
// Research: memory/discovery/tool-research/ai-model-prices.md.

export const MODELS_URL = "https://openrouter.ai/api/v1/models?output_modalities=all";
export const endpointsUrl = (id: string) => `https://openrouter.ai/api/v1/models/${id.split("/").map(encodeURIComponent).join("/")}/endpoints`;
export const modelPage = (id: string) => `https://openrouter.ai/${id.split("/").map(encodeURIComponent).join("/")}`;

type RawPrice = Record<string, unknown> & { overrides?: unknown };
export type RawModel = {
  id?: string;
  name?: string;
  created?: number;
  description?: string;
  context_length?: number | null;
  knowledge_cutoff?: string | null;
  expiration_date?: string | null;
  is_open_weight?: boolean;
  architecture?: { input_modalities?: string[]; output_modalities?: string[]; tokenizer?: string };
  pricing?: RawPrice;
  supported_parameters?: string[];
  top_provider?: { max_completion_tokens?: number | null };
};

/** Prices in USD per million tokens (null = not offered). `varies` marks routers whose price depends on the pick. */
export type Price = { in: number | null; out: number | null; cacheRead: number | null; cacheWrite: number | null; reasoning: number | null; image: number | null; request: number | null; webSearch: number | null };
export type Tier = { minPrompt: number; price: Price };
export type Model = {
  id: string;
  name: string;
  provider: string;
  created: number;
  description: string;
  context: number | null;
  maxOut: number | null;
  cutoff: string | null;
  expires: string | null;
  open: boolean;
  inMod: string[];
  outMod: string[];
  tokenizer: string;
  params: string[];
  price: Price;
  tiers: Tier[];
  free: boolean;
  varies: boolean;
};

const num = (v: unknown) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
};
/** Per-token string to per-million number, rounded to kill float noise (0.000003 * 1e6 = 3.0000000000000004). */
const perM = (v: unknown) => {
  const n = num(v);
  return n === null ? null : Math.round(n * 1e6 * 1e6) / 1e6;
};
const priceOf = (p: Record<string, unknown>): Price => ({
  in: perM(p.prompt),
  out: perM(p.completion),
  cacheRead: perM(p.input_cache_read),
  cacheWrite: perM(p.input_cache_write),
  reasoning: perM(p.internal_reasoning),
  image: num(p.image),
  request: num(p.request),
  webSearch: num(p.web_search),
});

/** Provider label from the id ("~anthropic/..." aliases fold into "anthropic"). */
export const providerOf = (id: string) => id.split("/")[0].replace(/^~/, "");

export function slim(r: RawModel): Model | null {
  if (!r.id || typeof r.id !== "string") return null;
  const p = r.pricing ?? {};
  const price = priceOf(p);
  const varies = String(p.prompt ?? "").startsWith("-") || String(p.completion ?? "").startsWith("-");
  const tiers: Tier[] = Array.isArray(p.overrides)
    ? (p.overrides as Record<string, unknown>[])
        .map((o) => ({ minPrompt: num(o.min_prompt_tokens) ?? 0, price: { ...price, ...Object.fromEntries(Object.entries(priceOf(o)).filter(([, v]) => v !== null)) } as Price }))
        .filter((t) => t.minPrompt > 0)
        .sort((a, b) => a.minPrompt - b.minPrompt)
    : [];
  return {
    id: r.id,
    name: (r.name ?? r.id).replace(/^[^:]{1,40}:\s+/, ""),
    provider: providerOf(r.id),
    created: typeof r.created === "number" ? r.created : 0,
    description: r.description ?? "",
    context: num(r.context_length),
    maxOut: num(r.top_provider?.max_completion_tokens),
    cutoff: r.knowledge_cutoff ?? null,
    expires: r.expiration_date ?? null,
    open: !!r.is_open_weight,
    inMod: r.architecture?.input_modalities ?? ["text"],
    outMod: r.architecture?.output_modalities ?? ["text"],
    tokenizer: r.architecture?.tokenizer ?? "",
    params: r.supported_parameters ?? [],
    price,
    tiers,
    free: !varies && price.in === 0 && price.out === 0,
    varies,
  };
}

export type Usage = { inTok: number; outTok: number; cachedPct: number; requests: number };

/** Price tier for a prompt size: long-context surcharges kick in at `min_prompt_tokens`. */
export const priceFor = (m: Model, inTok: number) => [...m.tiers].reverse().find((t) => inTok >= t.minPrompt)?.price ?? m.price;

/**
 * USD for one request and for `requests` of them. Cached share of the input bills at the cache-read price when the
 * model has one (otherwise at the normal input price). Null when the model has no token price (routers, image-only).
 */
export function cost(m: Model, u: Usage): { one: number; total: number; long: boolean } | null {
  if (m.varies) return null;
  const p = priceFor(m, u.inTok);
  if (p.in === null || p.out === null) return null;
  const cached = Math.max(0, Math.min(100, u.cachedPct)) / 100;
  const cacheRate = p.cacheRead ?? p.in;
  const one = (u.inTok * (1 - cached) * p.in + u.inTok * cached * cacheRate + u.outTok * p.out) / 1e6 + (p.request ?? 0);
  return { one, total: one * Math.max(0, u.requests), long: p !== m.price };
}

export const supports = (m: Model, k: "tools" | "reasoning" | "structured" | "vision") =>
  k === "tools" ? m.params.includes("tools") : k === "reasoning" ? m.params.includes("reasoning") || m.params.includes("include_reasoning") : k === "structured" ? m.params.includes("structured_outputs") || m.params.includes("response_format") : m.inMod.includes("image");

export type SortKey = "name" | "provider" | "in" | "out" | "context" | "created" | "cost";

export function compare(a: Model, b: Model, key: SortKey, u: Usage): number {
  const nil = (x: number | null | undefined) => (x === null || x === undefined ? Infinity : x);
  switch (key) {
    case "name":
      return a.name.localeCompare(b.name);
    case "provider":
      return a.provider.localeCompare(b.provider) || a.name.localeCompare(b.name);
    case "in":
      return nil(a.varies ? null : a.price.in) - nil(b.varies ? null : b.price.in);
    case "out":
      return nil(a.varies ? null : a.price.out) - nil(b.varies ? null : b.price.out);
    case "context":
      return (a.context ?? -1) - (b.context ?? -1);
    case "created":
      return a.created - b.created;
    case "cost":
      return nil(cost(a, u)?.one) - nil(cost(b, u)?.one);
  }
}

/** Search across name, id and description; every word must match somewhere. */
export function matches(m: Model, q: string) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = `${m.name} ${m.id} ${m.provider}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** Rough token estimate for pasted text: about 4 characters per token for English, 1.5 for CJK. */
export function estimateTokens(text: string) {
  const cjk = (text.match(/[぀-ヿ㐀-鿿가-힯]/g) ?? []).length;
  return Math.ceil((text.length - cjk) / 4 + cjk / 1.5);
}

/** Money with enough digits for fractions of a cent. */
export function usd(n: number, loc?: string) {
  const digits = n === 0 ? 2 : n < 0.0001 ? 6 : n < 0.01 ? 5 : n < 1 ? 4 : 2;
  return new Intl.NumberFormat(loc, { style: "currency", currency: "USD", minimumFractionDigits: n === 0 ? 0 : Math.min(2, digits), maximumFractionDigits: digits }).format(n);
}

/** Compact token counts: 128000 -> 128K, 1048576 -> 1M (binary-ish counts shown as the marketing size). */
export function tokens(n: number | null) {
  if (n === null) return "";
  if (n >= 1e6) return `${+(n / 1e6).toFixed(2)}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}K`;
  return String(n);
}
