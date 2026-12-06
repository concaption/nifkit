import { intlLocale } from "@/lib/i18n";
// HTML sitemap (/<locale>/sitemap/): every category with its count and every tool under it (localized names, A to Z),
// every tag, the site pages and the XML sitemap. Indexable, so crawlers and people reach every tool in two clicks.
// Kept light: names only, no descriptions, and the list markup carries almost no classes (styled from the parent).
import { LOCALE_CODES, type Locale } from "@/lib/i18n";
import { getMessages, toolMsg } from "@/lib/messages";
import { breadcrumbNode, jsonLd, metaDescription, ogImage, orgNode, pageUrl, seo, websiteNode } from "@/lib/seo";
import { CATEGORIES, TOOLS, toolsIn } from "@/lib/tools";
import { CATEGORY_STYLE } from "@/lib/categories";
import { POPULAR_TAGS, TAGS, tagCount, tagName } from "@/lib/tags";
import SitemapFilter from "@/components/SitemapFilter";
import { ChevronRight } from "@/components/icons";
import { pairsIn } from "@/lib/unit-pairs";
import { pairText } from "@/lib/unit-pair-text";

type P = { params: Promise<{ locale: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return LOCALE_CODES.map((locale) => ({ locale }));
}

const describe = (ui: Record<string, string>, locale: string) =>
  ui.sitemapDesc.replace("{count}", new Intl.NumberFormat(intlLocale(locale)).format(TOOLS.length)).replace("{cats}", new Intl.NumberFormat(intlLocale(locale)).format(CATEGORIES.length));

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  const m = await getMessages(locale as Locale);
  const ui = m.ui as unknown as Record<string, string>;
  const meta = seo(locale as Locale, "sitemap/", ui.sitemapTitle, metaDescription(describe(ui, locale), [m.ui.perkNoSignup]));
  // gen-og.mjs draws no image for this page: share the home card instead of a missing /og/sitemap.jpg.
  const img = ogImage("");
  return { ...meta, openGraph: { ...meta.openGraph, images: [{ url: img, width: 1200, height: 630, alt: ui.sitemapTitle }] }, twitter: { ...meta.twitter, images: [img] } };
}

// Plain classes on the list containers; the 1,200+ <li>/<a> elements inherit their look from these.
const LIST = "columns-1 gap-x-8 text-[13px] leading-6 sm:columns-2 lg:columns-3 xl:columns-4 [&_li]:break-inside-avoid [&_a]:text-text-secondary [&_a]:rounded-sm [&_a:hover]:text-text-primary [&_a:hover]:underline [&_a:focus-visible]:shadow-focus [&_a:focus-visible]:outline-none";
const H2 = "flex items-baseline gap-2 text-[17px] font-semibold text-text-primary";
const SECTION = "scroll-mt-24 border-t border-border pt-6";

export default async function SitemapPage({ params }: P) {
  const { locale } = await params;
  const m = await getMessages(locale as Locale);
  const ui = m.ui as unknown as Record<string, string>;
  const nf = new Intl.NumberFormat(intlLocale(locale));
  const collator = new Intl.Collator(intlLocale(locale));
  const href = (p: string) => `/${locale}/${p}`;
  const count = (n: number) => ui.toolsCount.replace("{count}", nf.format(n));

  const pages: [string, string][] = [
    [href(""), ui.allTools],
    [href("start/"), ui.startLink],
    [href("bookmarks/"), ui.bmTitle],
    [href("settings/"), ui.settings],
    [href("privacy/"), ui.privacy],
    [href("contact/"), ui.contact],
    [href("sponsor/"), ui.becomeSponsor],
    ["/sitemap.xml", ui.sitemapXml],
  ];
  const tags = [...POPULAR_TAGS, ...TAGS.filter((t) => !POPULAR_TAGS.includes(t))].filter((t) => tagCount(t) > 0);
  // Unit-pair pages built in this language (converter presets, not tools: not in any category count).
  const pairs = (await Promise.all(pairsIn(locale).map(async (p) => [p.slug, (await pairText(m, locale as Locale, p)).name] as const))).sort((a, b) => collator.compare(a[1], b[1]));
  const pairsTitle = locale === "en" ? m.pairs.sitemap : toolMsg(m, "unit-converter").name;

  const ld = jsonLd(
    breadcrumbNode([
      [ui.allTools, pageUrl(locale, "")],
      [ui.sitemap, pageUrl(locale, "sitemap/")],
    ]),
    websiteNode(locale),
    orgNode(),
  );

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ld }} />
      <nav className="flex items-center gap-1.5 pt-6 text-[13px] text-text-secondary" aria-label={ui.allTools}>
        <a href={href("")} className="hover:text-text-primary">
          {ui.allTools}
        </a>
        <ChevronRight size={14} className="text-text-muted rtl:rotate-180" aria-hidden="true" />
        <span className="text-text-primary" aria-current="page">
          {ui.sitemap}
        </span>
      </nav>

      <header className="pb-6 pt-6 sm:pt-8">
        <h1 className="text-[30px] font-semibold leading-9 tracking-tight text-text-primary sm:text-[36px] sm:leading-[44px]">{ui.sitemapTitle}</h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-7 text-text-secondary">{describe(ui, locale)}</p>
      </header>

      <nav aria-label={ui.sitemapJump} className="rounded-2xl border border-border bg-surface-card p-4 shadow-xs">
        <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-text-tertiary">{ui.sitemapJump}</h2>
        <ul className="flex flex-wrap gap-1.5 text-[13px] [&_a]:inline-flex [&_a]:items-center [&_a]:gap-1.5 [&_a]:rounded-full [&_a]:border [&_a]:border-border [&_a]:px-2.5 [&_a]:py-1 [&_a]:text-text-secondary [&_a:hover]:border-border-hover [&_a:hover]:text-text-primary [&_a:focus-visible]:shadow-focus [&_a:focus-visible]:outline-none">
          {CATEGORIES.map((c) => (
            <li key={c}>
              <a href={`#c-${c}`}>
                <span className="size-2 rounded-full" style={{ background: CATEGORY_STYLE[c].color }} aria-hidden="true" />
                {m.categories[c].name}
                <span className="text-[11px] tabular-nums text-text-tertiary">{nf.format(toolsIn(c).length)}</span>
              </a>
            </li>
          ))}
          {pairs.length > 0 && (
            <li>
              <a href="#pairs">
                {pairsTitle}
                <span className="text-[11px] tabular-nums text-text-tertiary">{nf.format(pairs.length)}</span>
              </a>
            </li>
          )}
          <li>
            <a href="#tags">{ui.tags}</a>
          </li>
          <li>
            <a href="#pages">{ui.sitemapPages}</a>
          </li>
        </ul>
        <div className="mt-4">
          <SitemapFilter root="sitemap-list" label={ui.sitemapFilter} none={ui.sitemapNone} shown={ui.sitemapShown} locale={locale} />
        </div>
      </nav>

      <div id="sitemap-list" className="mt-8 space-y-8">
        <section id="pages" data-fs="" className={SECTION} aria-labelledby="h-pages">
          <h2 id="h-pages" className={H2}>
            {ui.sitemapPages}
          </h2>
          <ul className={`mt-3 ${LIST}`}>
            {pages.map(([u, label]) => (
              <li key={u} data-f="">
                <a href={u}>{label}</a>
              </li>
            ))}
          </ul>
        </section>

        {CATEGORIES.map((c) => {
          const tools = toolsIn(c)
            .map((t) => [t.slug, toolMsg(m, t.slug).name] as const)
            .sort((a, b) => collator.compare(a[1], b[1]));
          return (
            <section key={c} id={`c-${c}`} data-fs="" className={SECTION} aria-labelledby={`h-${c}`}>
              <h2 id={`h-${c}`} className={H2}>
                <span className="size-2.5 shrink-0 self-center rounded-full" style={{ background: CATEGORY_STYLE[c].color }} aria-hidden="true" />
                <a href={href(`c/${c}/`)} className="hover:underline">
                  {m.categories[c].name}
                </a>
                <span className="text-[13px] font-normal tabular-nums text-text-tertiary">{count(tools.length)}</span>
              </h2>
              <ul className={`mt-3 ${LIST}`}>
                {tools.map(([slug, name]) => (
                  <li key={slug} data-f="">
                    <a href={href(`${slug}/`)}>{name}</a>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}

        {pairs.length > 0 && (
          <section id="pairs" data-fs="" className={SECTION} aria-labelledby="h-pairs">
            <h2 id="h-pairs" className={H2}>
              {pairsTitle}
              <span className="text-[13px] font-normal tabular-nums text-text-tertiary">{nf.format(pairs.length)}</span>
            </h2>
            <ul className={`mt-3 ${LIST}`}>
              {pairs.map(([slug, name]) => (
                <li key={slug} data-f="">
                  <a href={href(`${slug}/`)}>{name}</a>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section id="tags" data-fs="" className={SECTION} aria-labelledby="h-tags">
          <h2 id="h-tags" className={H2}>
            {ui.tags}
          </h2>
          <ul className={`mt-3 ${LIST}`}>
            {tags.map((t) => (
              <li key={t} data-f="">
                <a href={href(`t/${t}/`)}>#{tagName(m, t)}</a> <span className="text-[11px] tabular-nums text-text-tertiary">{nf.format(tagCount(t))}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
