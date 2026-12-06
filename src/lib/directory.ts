// Builds the data ToolDirectory needs (server side), for any subset of tools.
import type { Locale } from "./i18n";
import { getMessages, toolMsg, type Messages } from "./messages";
import { allTagsOf, keywordsOf, tagName } from "./tags";
import { CATEGORIES, TOOLS, type Category } from "./tools";

export type DirItem = { slug: string; name: string; desc: string; href: string; alt?: string; tags?: string; tagIds: string[]; kw?: string; rank: number };
export type DirGroup = { key: Category; name: string; href: string; items: DirItem[] };

export async function buildDirectory(m: Messages, locale: Locale, include: (slug: string) => boolean = () => true) {
  const en = locale === "en" ? null : await getMessages("en");
  const groups: DirGroup[] = CATEGORIES.map((c) => ({
    key: c,
    name: m.categories[c].name,
    href: `/${locale}/c/${c}/`,
    items: TOOLS.filter((t) => t.category === c)
      .map((t, i) => ({ t, i }))
      .filter(({ t }) => include(t.slug))
      .map(({ t, i }) => {
        const tm = toolMsg(m, t.slug);
        const ids = allTagsOf(t.slug);
        // alt = English name so English searches work in every locale; rank = registry order (most popular first).
        return {
          slug: t.slug,
          name: tm.name,
          desc: tm.desc,
          href: `/${locale}/${t.slug}/`,
          alt: en ? toolMsg(en, t.slug).name : undefined,
          tags: ids.map((id) => (en ? `${tagName(m, id)} ${tagName(en, id)}` : tagName(m, id))).join(" "),
          tagIds: ids,
          kw: keywordsOf(t.slug) || undefined,
          rank: 1 - Math.min(i, 40) / 40,
        };
      }),
  })).filter((g) => g.items.length);
  const tagNames = Object.fromEntries([...new Set(groups.flatMap((g) => g.items.flatMap((i) => i.tagIds)))].map((id) => [id, tagName(m, id)]));
  return { groups, tagNames };
}
