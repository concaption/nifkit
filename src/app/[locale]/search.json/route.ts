// Static search index per locale, fetched by the command palette on first open (keeps it out of every page's HTML).
import { LOCALE_CODES, type Locale } from "@/lib/i18n";
import { getMessages, toolMsg } from "@/lib/messages";
import { CATEGORIES, TOOLS } from "@/lib/tools";
import { POPULAR_TAGS, TAGS, allTagsOf, keywordsOf, tagCount, tagName } from "@/lib/tags";
import { NOT_FOUND_UI } from "@/lib/not-found";
import { UNIT_PAIRS, pairIn } from "@/lib/unit-pairs";
import { englishName, pairText } from "@/lib/unit-pair-text";
import type { PairEntry } from "@/lib/pair-index";

export const dynamic = "force-static";
export function generateStaticParams() {
  return LOCALE_CODES.map((locale) => ({ locale }));
}

export async function GET(_: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const m = await getMessages(locale as Locale);
  const en = locale === "en" ? m : await getMessages("en");
  // [id, name, English name, tool count]. Popular topic tags first, then attribute tags (free, runs locally, uses the web...).
  const tagIds = [...POPULAR_TAGS, ...TAGS.filter((id) => !POPULAR_TAGS.includes(id))];
  const tags = tagIds.map((id) => [id, tagName(m, id), locale === "en" || tagName(en, id) === tagName(m, id) ? "" : tagName(en, id), tagCount(id)]);
  const tagIndex = new Map(tagIds.map((id, i) => [id, i]));
  // Compact rows: [slug, category, name, desc, English name ("" when English or the same), tag indexes, keywords?].
  // Tag names are not repeated per tool; the client resolves the indexes against `tags`.
  const tools = TOOLS.map((t) => {
    const tm = toolMsg(m, t.slug);
    const enName = locale === "en" ? "" : toolMsg(en, t.slug).name;
    const row: (string | number[])[] = [t.slug, t.category, tm.name, tm.desc, enName === tm.name ? "" : enName, allTagsOf(t.slug).map((id) => tagIndex.get(id)!).filter((i) => i !== undefined)];
    const kw = keywordsOf(t.slug);
    if (kw) row.push(kw);
    return row;
  });
  // [id, name, English name, tool count]
  const categories = CATEGORIES.map((c) => [c, m.categories[c].name, locale === "en" ? "" : en.categories[c].name, TOOLS.filter((t) => t.category === c).length]);
  // The few UI strings the static 404 page needs (it is one HTML file for every language, so it reads them here).
  const u = m.ui as unknown as Record<string, string>;
  const ui = Object.fromEntries(NOT_FOUND_UI.map((k) => [k, u[k]]).filter(([, v]) => typeof v === "string"));
  // Unit-pair pages are not tools (no category counts); the palette shows them nested under their converter.
  const pairs: PairEntry[] = await Promise.all(
    UNIT_PAIRS.map(async (p): Promise<PairEntry> => [p.slug, p.base, (await pairText(m, locale as Locale, p)).name, locale === "en" ? "" : englishName(en, p), pairIn(p, locale) ? 1 : 0, p.from, p.to]),
  );
  return Response.json({ tools, categories, tags, ui, pairs });
}
