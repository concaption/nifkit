import "server-only";
import { LOCALE_CODES, type Locale } from "./i18n";
import enBase from "@/messages/en.json";
import { PACKS } from "./tools";

export type Messages = typeof enBase & { tools: Record<string, ToolMessages> };
export type ToolStrings = Record<string, string>;
export type ToolMessages = { name: string; desc: string; t?: ToolStrings };

// Deep-merge so a locale file may be partial; missing keys fall back to English.
function merge<T>(base: T, over: unknown): T {
  if (over === null || typeof over !== "object" || Array.isArray(over)) return (over as T) ?? base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(over as Record<string, unknown>)) {
    const b = (base as Record<string, unknown>)?.[k];
    out[k] = b && typeof b === "object" && !Array.isArray(b) ? merge(b, v) : v;
  }
  return out as T;
}

const cache = new Map<Locale, Messages>();

export async function getMessages(locale: Locale): Promise<Messages> {
  if (!LOCALE_CODES.includes(locale)) locale = "en";
  if (cache.has(locale)) return cache.get(locale)!;
  // Site strings: src/messages/<locale>.json. Tool strings: src/messages/tools/<pack>/<locale>.json.
  // Both are deep-merged over English, so any missing key shows the English text.
  let m: Messages = { ...enBase, tools: await toolStrings("en") };
  if (locale !== "en") {
    let base: unknown = {};
    try {
      base = (await import(`@/messages/${locale}.json`)).default;
    } catch {}
    m = merge(m, { ...(base as object), tools: await toolStrings(locale) });
  }
  cache.set(locale, m);
  return m;
}

export function toolMsg(m: Messages, slug: string): ToolMessages {
  return m.tools[slug] ?? { name: slug, desc: "" };
}

async function toolStrings(locale: Locale): Promise<Record<string, ToolMessages>> {
  const out: Record<string, ToolMessages> = {};
  for (const { pack } of PACKS) {
    try {
      Object.assign(out, (await import(`@/messages/tools/${pack}/${locale}.json`)).default);
    } catch {}
  }
  return out;
}
