import "server-only";
// What a tool page says to search engines when its plain name and description do not answer what people really type:
// a search title, a description and questions with answers. src/messages/search/<locale>.json, one entry per tool.
// Written separately for each language from the searches seen there, never translated from another language, so most
// tools have no entry and keep their name, description and the general questions. Rules are checked by
// scripts/test/search-text.test.mjs.
import type { Locale } from "./i18n";

export type SearchText = { title: string; desc: string; faq: { q: string; a: string }[] };

const cache = new Map<Locale, Record<string, SearchText>>();

export async function searchText(locale: Locale, slug: string): Promise<SearchText | undefined> {
  if (!cache.has(locale)) {
    let d: Record<string, SearchText> = {};
    try {
      d = (await import(`@/messages/search/${locale}.json`)).default;
    } catch {}
    cache.set(locale, d);
  }
  return cache.get(locale)![slug];
}
