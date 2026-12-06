import Link from "next/link";
import { LOCALE_CODES, type Locale } from "@/lib/i18n";
import { getMessages, toolMsg } from "@/lib/messages";
import { breadcrumbNode, collectionNode, jsonLd, orgNode, pageUrl, seo, websiteNode } from "@/lib/seo";
import { CATEGORIES, toolBySlug, toolsIn, type Category } from "@/lib/tools";
import { CATEGORY_STYLE } from "@/lib/categories";
import { tagsOf } from "@/lib/tags";
import { buildDirectory } from "@/lib/directory";
import ToolDirectory from "@/components/ToolDirectory";
import { cardUiOf } from "@/components/StaticToolBits";
import FeaturedToolCard, { featuredIconKeys } from "@/components/FeaturedToolCard";
import CategoryBadge from "@/components/CategoryBadge";
import CategoryArt, { categoryArtKeys } from "@/components/CategoryArt";
import CategoryCard from "@/components/CategoryCard";
import SponsorCard, { sponsorUi } from "@/components/SponsorCard";
import { sponsorForCategory } from "@/lib/sponsors";
import { SITE } from "@/lib/site";
import { ChevronRight, Gift, Github, Lock, UserX } from "@/components/icons";

type P = { params: Promise<{ locale: string; category: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return LOCALE_CODES.flatMap((locale) => CATEGORIES.map((category) => ({ locale, category })));
}

export async function generateMetadata({ params }: P) {
  const { locale, category } = await params;
  const m = await getMessages(locale as Locale);
  const c = m.categories[category as Category];
  return seo(locale as Locale, `c/${category}/`, m.ui.categoryTitle.replace("{name}", c.name), c.desc);
}

const FEATURED = 3;

export default async function CategoryPage({ params }: P) {
  const { locale, category: raw } = await params;
  const category = raw as Category;
  const m = await getMessages(locale as Locale);
  const c = m.categories[category];
  const tools = toolsIn(category);
  const accent = CATEGORY_STYLE[category].color;
  const { groups, tagNames } = await buildDirectory(m, locale as Locale, (slug) => toolBySlug(slug)?.category === category);

  // Quick filters: the tags that split this category best (used by 3+ tools, not by nearly all of them).
  const tagCount = new Map<string, number>();
  for (const t of tools) for (const id of tagsOf(t.slug)) tagCount.set(id, (tagCount.get(id) ?? 0) + 1);
  const quickTags = [...tagCount]
    .filter(([id, n]) => n >= 3 && n < tools.length * 0.8 && id !== category)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([id]) => id);

  const ld = jsonLd(
    collectionNode({ locale, path: `c/${category}/`, name: m.ui.categoryTitle.replace("{name}", c.name), description: c.desc, items: tools.map((t) => ({ slug: t.slug, name: toolMsg(m, t.slug).name })) }),
    breadcrumbNode([
      [m.ui.allTools, pageUrl(locale, "")],
      [c.name, pageUrl(locale, `c/${category}/`)],
    ]),
    websiteNode(locale),
    orgNode(),
  );

  const perks: { icon: typeof Gift; label: string; href?: string; title?: string }[] = [
    { icon: Gift, label: m.ui.perkFree },
    { icon: Lock, label: m.ui.perkPrivate },
    { icon: UserX, label: m.ui.perkNoSignup },
    { icon: Github, label: m.ui.perkOpenSource, href: SITE.repo, title: m.ui.footerOpenSourceTip },
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ld }} />
      <nav className="flex items-center gap-1.5 pt-6 text-[13px] text-text-secondary" aria-label={m.ui.allTools}>
        <Link href={`/${locale}/`} prefetch={false} className="hover:text-text-primary">
          {m.ui.allTools}
        </Link>
        <ChevronRight size={14} className="text-text-muted rtl:rotate-180" aria-hidden="true" />
        <span className="text-text-primary" aria-current="page">
          {c.name}
        </span>
      </nav>

      <section
        className="relative mt-4 overflow-hidden rounded-3xl border p-6 sm:p-8"
        style={{
          borderColor: `color-mix(in oklab, ${accent} 22%, var(--color-border))`,
          backgroundColor: `color-mix(in oklab, ${accent} 6%, rgb(var(--fx-surface-card)))`,
          backgroundImage: `radial-gradient(80% 120% at 100% 0%, color-mix(in oklab, ${accent} 14%, transparent), transparent 60%)`,
        }}
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <CategoryBadge category={category} size="lg" className="sm:hidden" />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold tabular-nums" style={{ color: accent }}>
              {m.ui.toolsCount.replace("{count}", String(tools.length))}
            </p>
            <h1 className="mt-1 text-[30px] font-semibold leading-9 tracking-tight text-text-primary sm:text-[36px] sm:leading-[44px]">{m.ui.categoryTitle.replace("{name}", c.name)}</h1>
            <p className="mt-2 max-w-2xl text-[15px] leading-6 text-text-secondary">{c.desc}</p>
            <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-text-secondary">
              {perks.map(({ icon: Icon, label, href, title }) => (
                <li key={label} className="inline-flex items-center gap-1.5">
                  <Icon size={15} aria-hidden="true" style={{ color: accent }} />
                  {href ? (
                    <a href={href} target="_blank" rel="noopener" title={title} className="underline-offset-2 hover:text-text-primary hover:underline">
                      {label}
                    </a>
                  ) : (
                    label
                  )}
                </li>
              ))}
            </ul>
          </div>
          <CategoryArt category={category} badge="xl" sprite className="hidden aspect-[4/3] w-[300px] shrink-0 rounded-2xl border border-white/40 shadow-card sm:block lg:w-[340px]" />
        </div>
      </section>

      <section className="pt-8" aria-labelledby="popular">
        <h2 id="popular" className="mb-3 text-base font-semibold text-text-primary">
          {m.ui.mostPopular}
        </h2>
        {/* Phones: swipeable row so the full list stays near the top. sm+: three columns. */}
        <div className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0">
          {tools.slice(0, FEATURED).map((t, i) => {
            const tm = toolMsg(m, t.slug);
            return (
              <div key={t.slug} className="w-[78%] shrink-0 snap-start sm:w-auto">
                <FeaturedToolCard href={`/${locale}/${t.slug}/`} name={tm.name} desc={tm.desc} slug={t.slug} category={category} rank={i + 1} sprite />
              </div>
            );
          })}
        </div>
      </section>

      <aside className="grid grid-cols-1 gap-3 pt-6 sm:grid-cols-2" aria-label={m.ui.sponsorsTitle}>
        <SponsorCard sponsor={sponsorForCategory(category)} ui={sponsorUi(m.ui as unknown as Record<string, string>)} placement="category" detail={category} variant="wide" />
        <SponsorCard sponsor={null} ui={sponsorUi(m.ui as unknown as Record<string, string>)} placement="category" detail={category} variant="wide" />
      </aside>

      <section className="pt-10" aria-labelledby="all-tools">
        <h2 id="all-tools" className="mb-1 text-base font-semibold text-text-primary">
          {m.ui.allInCategory.replace("{name}", c.name)}
        </h2>
        <ToolDirectory groups={groups} tagNames={tagNames} ui={m.ui} cardUi={cardUiOf(m)} locale={locale} flat quickTags={quickTags} scope={{ category }} iconKeys={[...tools.slice(0, FEATURED).flatMap((t) => featuredIconKeys(t.slug, category)), ...CATEGORIES.filter((x) => x !== category).flatMap((x) => categoryArtKeys(x)), ...categoryArtKeys(category, "xl")]} />
      </section>

      <section className="pt-14" aria-labelledby="more-cats">
        <h2 id="more-cats" className="mb-3 text-base font-semibold text-text-primary">
          {m.ui.otherCategories}
        </h2>
        <div className="stagger grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CATEGORIES.filter((x) => x !== category).map((x) => (
            <CategoryCard key={x} href={`/${locale}/c/${x}/`} category={x} name={m.categories[x].name} desc={m.categories[x].desc} count={m.ui.toolsCount.replace("{count}", String(toolsIn(x).length))} sprite />
          ))}
        </div>
      </section>
    </>
  );
}
