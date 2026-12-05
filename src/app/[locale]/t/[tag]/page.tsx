import Link from "next/link";
import { LOCALE_CODES, type Locale } from "@/lib/i18n";
import { getMessages, toolMsg } from "@/lib/messages";
import { breadcrumbNode, collectionNode, jsonLd, orgNode, pageUrl, seo, websiteNode } from "@/lib/seo";
import { POPULAR_TAGS, TAGS, tagName, toolsTagged } from "@/lib/tags";
import ToolDirectory from "@/components/ToolDirectory";
import { buildDirectory } from "@/lib/directory";
import TagChip from "@/components/TagChip";
import { Tag } from "@/components/icons";

type P = { params: Promise<{ locale: string; tag: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return LOCALE_CODES.flatMap((locale) => TAGS.map((tag) => ({ locale, tag })));
}

export async function generateMetadata({ params }: P) {
  const { locale, tag } = await params;
  const m = await getMessages(locale as Locale);
  const name = tagName(m, tag);
  return seo(locale as Locale, `t/${tag}/`, m.ui.tagTitle.replace("{tag}", name), (tag === "web" ? m.ui.tagWebDesc : m.ui.tagDesc).replace("{tag}", name).replace("{count}", String(toolsTagged(tag).length)));
}

export default async function TagPage({ params }: P) {
  const { locale, tag } = await params;
  const m = await getMessages(locale as Locale);
  const name = tagName(m, tag);
  const tools = toolsTagged(tag);
  const { groups, tagNames } = await buildDirectory(m, locale as Locale, (slug) => tools.some((t) => t.slug === slug));
  const title = m.ui.tagTitle.replace("{tag}", name);
  const ld = jsonLd(
    collectionNode({ locale, path: `t/${tag}/`, name: title, description: (tag === "web" ? m.ui.tagWebDesc : m.ui.tagDesc).replace("{tag}", name).replace("{count}", String(tools.length)), items: tools.map((t) => ({ slug: t.slug, name: toolMsg(m, t.slug).name })) }),
    breadcrumbNode([
      [m.ui.allTools, pageUrl(locale, "")],
      [title, pageUrl(locale, `t/${tag}/`)],
    ]),
    websiteNode(locale),
    orgNode(),
  );
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ld }} />
      <nav className="pt-6 text-[13px] text-text-secondary">
        <Link href={`/${locale}/`} className="hover:text-text-primary">
          {m.ui.allTools}
        </Link>
      </nav>
      <section className="flex items-start gap-4 pb-6 pt-4">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-border bg-surface-card text-brand-primary" aria-hidden="true">
          <Tag size={26} />
        </span>
        <div className="min-w-0">
          <h1 className="text-[28px] font-semibold leading-9 tracking-tight text-text-primary">{m.ui.tagTitle.replace("{tag}", name)}</h1>
          <p className="mt-1 max-w-xl text-[15px] leading-6 text-text-secondary">{(tag === "web" ? m.ui.tagWebDesc : m.ui.tagDesc).replace("{tag}", name).replace("{count}", String(tools.length))}</p>
        </div>
      </section>
      <ToolDirectory groups={groups} tagNames={tagNames} ui={m.ui} locale={locale} flat hideTag={tag} />
      <section className="pt-12">
        <h2 className="mb-3 text-[16px] font-semibold">{m.ui.allTags}</h2>
        <div className="flex flex-wrap gap-1.5">
          {POPULAR_TAGS.map((id) => (
            <TagChip key={id} href={`/${locale}/t/${id}/`} name={tagName(m, id)} active={id === tag} />
          ))}
        </div>
      </section>
    </>
  );
}
