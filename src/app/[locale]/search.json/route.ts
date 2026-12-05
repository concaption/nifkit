// Static search index per locale, fetched by the command palette on first open (keeps it out of every page's HTML).
import { LOCALE_CODES, type Locale } from "@/lib/i18n";
import { getMessages, toolMsg } from "@/lib/messages";
import { CATEGORIES, TOOLS } from "@/lib/tools";
import { POPULAR_TAGS, TAGS, allTagsOf, tagCount, tagName } from "@/lib/tags";

export const dynamic = "force-static";
export function generateStaticParams() {
  return LOCALE_CODES.map((locale) => ({ locale }));
}

export async function GET(_: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const m = await getMessages(locale as Locale);
  const en = locale === "en" ? m : await getMessages("en");
  const tools = TOOLS.map((t) => {
    const tm = toolMsg(m, t.slug);
    // [slug, category, name, desc, english name (so English search terms work in every language), tag names]
    const tags = allTagsOf(t.slug).map((id) => (locale === "en" ? tagName(m, id) : `${tagName(m, id)} ${tagName(en, id)}`)).join(" ");
    return [t.slug, t.category, tm.name, tm.desc, locale === "en" ? "" : toolMsg(en, t.slug).name, tags];
  });
  // [id, name, English name, tool count]. Popular topic tags first, then attribute tags (offline, uses-web...).
  const categories = CATEGORIES.map((c) => [c, m.categories[c].name, locale === "en" ? "" : en.categories[c].name, TOOLS.filter((t) => t.category === c).length]);
  const tags = [...POPULAR_TAGS, ...TAGS.filter((id) => !POPULAR_TAGS.includes(id))].map((id) => [id, tagName(m, id), locale === "en" ? "" : tagName(en, id), tagCount(id)]);
  return Response.json({ tools, categories, tags });
}
