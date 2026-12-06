import "server-only";
import { LOCALE_CODES, localeDir, type Locale } from "./i18n";
import enBase from "@/messages/en.json";
import { PACKS } from "./tools";

export type Messages = typeof enBase & { tools: Record<string, ToolMessages> };
export type ToolStrings = Record<string, string>;
export type ToolMessages = { name: string; desc: string; howto?: string[]; t?: ToolStrings };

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

const rawCache = new Map<Locale, Record<string, ToolMessages>>();

/** The tool strings a locale's own pack files carry, before any English fallback. */
async function toolStrings(locale: Locale): Promise<Record<string, ToolMessages>> {
  if (rawCache.has(locale)) return rawCache.get(locale)!;
  const out: Record<string, ToolMessages> = {};
  for (const { pack } of PACKS) {
    try {
      Object.assign(out, (await import(`@/messages/tools/${pack}/${locale}.json`)).default);
    } catch {}
  }
  rawCache.set(locale, out);
  return out;
}

/**
 * Whether a tool's strings exist in this locale or fell back to English. A tool counts as translated when its pack's
 * <locale>.json has an entry for the slug and, if the English entry has tool strings (`t`), at least half of those
 * keys. Checked at build time; English is always translated.
 */
export async function toolTranslated(locale: Locale, slug: string): Promise<boolean> {
  if (locale === "en" || !LOCALE_CODES.includes(locale)) return true;
  const own = (await toolStrings(locale))[slug];
  if (!own) return false;
  const enKeys = Object.keys((await toolStrings("en"))[slug]?.t ?? {});
  if (!enKeys.length) return true;
  const have = enKeys.filter((k) => own.t?.[k]).length;
  return have * 2 >= enKeys.length;
}

/**
 * Attributes for the element that wraps a tool component (owner decision 2026-12-06): in a right-to-left locale, a
 * tool whose strings fell back to English renders as an English, left-to-right island, so its sentences, punctuation
 * and numbers keep their order. The page shell (header, breadcrumbs, FAQ, footer) stays right to left.
 */
export async function toolAreaAttrs(locale: Locale, slug: string): Promise<{ dir?: "ltr"; lang?: "en" }> {
  if (localeDir(locale) !== "rtl" || (await toolTranslated(locale, slug))) return {};
  return { dir: "ltr", lang: "en" };
}
