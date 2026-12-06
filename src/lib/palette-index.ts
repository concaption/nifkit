// Turns the search index into the ranked engine the palette uses (shared with the Start page and 404 search).
import type { Category } from "@/lib/tools";
import { prepareIndex as prepareSearchIndex, type SearchIndexData } from "@/lib/search";
import type { SearchIndex } from "@/lib/palette";

export function prepareIndex(index: SearchIndex) {
  const p = prepareSearchIndex<Category>(index as unknown as SearchIndexData);
  return { ...p, cats: index.categories, tags: index.tags ?? [] };
}
export type PreparedIndex = ReturnType<typeof prepareIndex>;
