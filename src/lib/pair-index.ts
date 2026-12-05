// Unit pairs in the per-locale search index (/<locale>/search.json `pairs`), shared by the command palette and the 404.
// Every locale lists all pairs; where a pair has no page in that language, it links to the converter preset
// by query string instead (`/<locale>/length-converter/?from=cm&to=ft`). Client-safe: no data, no server imports.

/** [slug, converter slug, localized name, English name ("" in English), has a page in this locale (1/0), from id, to id] */
export type PairEntry = [string, string, string, string, 0 | 1, string, string];

export function pairEntryHref(locale: string, e: PairEntry) {
  return e[4] ? `/${locale}/${e[0]}/` : `/${locale}/${e[1]}/?from=${encodeURIComponent(e[5])}&to=${encodeURIComponent(e[6])}`;
}
