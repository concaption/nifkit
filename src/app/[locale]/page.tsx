import Link from "next/link";
import { isLocale, type Locale } from "@/lib/i18n";
import { getMessages, toolMsg } from "@/lib/messages";
import { faqNode, jsonLd, orgNode, seo, websiteNode } from "@/lib/seo";
import { CATEGORIES, TOOLS, toolsIn } from "@/lib/tools";
import { SITE } from "@/lib/site";
import ToolDirectory from "@/components/ToolDirectory";
import { cardUiOf } from "@/components/StaticToolBits";
import TagChip from "@/components/TagChip";
import CategoryCard from "@/components/CategoryCard";
import { categoryArtKeys } from "@/components/CategoryArt";
import FeaturedToolCard, { featuredIconKeys } from "@/components/FeaturedToolCard";
import Faq from "@/components/Faq";
import SponsorCard, { sponsorUi } from "@/components/SponsorCard";
import { SPONSORS } from "@/lib/sponsors";
import HeroSearch from "@/components/home/HeroSearch";
import PasteAnything from "@/components/home/PasteAnything";
import HomeShelf from "@/components/home/HomeShelf";
import StartFromTask, { startTaskIconKeys } from "@/components/home/StartFromTask";
import { Gift, Github, Lock, UserX } from "@/components/icons";
import { POPULAR_TAGS, tagCount, tagName } from "@/lib/tags";
import { buildDirectory } from "@/lib/directory";

type P = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  const m = await getMessages(locale as Locale);
  const meta = seo(locale as Locale, "", `${SITE.name} - ${m.ui.tagline}`, m.ui.heroSub.replace("{count}", String(TOOLS.length)));
  return { ...meta, title: { absolute: `${SITE.name} - ${m.ui.tagline}` } };
}

/** The most popular tool of each category, biggest categories first. */
const POPULAR = [...CATEGORIES]
  .sort((a, b) => toolsIn(b).length - toolsIn(a).length)
  .slice(0, 8)
  .map((c) => toolsIn(c)[0])
  .filter(Boolean);

export default async function Home({ params }: P) {
  const { locale } = await params;
  if (!isLocale(locale)) return null;
  const m = await getMessages(locale);
  const { groups, tagNames } = await buildDirectory(m, locale);
  const count = String(TOOLS.length);
  const perks: { icon: typeof Gift; label: string; href?: string; title?: string }[] = [
    { icon: Gift, label: m.ui.perkFree },
    { icon: Lock, label: m.ui.perkPrivate },
    { icon: UserX, label: m.ui.perkNoSignup },
    { icon: Github, label: m.ui.perkOpenSource, href: SITE.repo, title: m.ui.footerOpenSourceTip },
  ];
  const ui = m.ui as unknown as Record<string, string>;
  const faq = [1, 2, 3, 4, 5].map((i) => ({ q: ui[`homeFaq${i}Q`], a: ui[`homeFaq${i}A`].replace("{count}", count) }));
  const ld = jsonLd(websiteNode(locale, { description: m.ui.heroSub.replace("{count}", count), search: true }), orgNode(true), faqNode(faq));

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ld }} />
      <section className="home-hero relative isolate -mx-4 overflow-hidden px-4 pb-10 pt-12 sm:-mx-6 sm:px-6 sm:pb-12 sm:pt-20">
        <div aria-hidden="true" className="home-hero-bg pointer-events-none absolute inset-0 -z-10" />
        <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-surface-card/80 px-3 py-1 text-xs font-medium text-text-secondary shadow-xs backdrop-blur">
            <span className="relative flex h-2 w-2" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-semantic-success opacity-60 motion-reduce:animate-none" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-semantic-success" />
            </span>
            {m.ui.toolsCount.replace("{count}", count)}
          </p>
          <h1 className="text-[34px] font-semibold leading-[42px] tracking-tight text-balance sm:text-[52px] sm:leading-[60px]">{m.ui.heroTitle}</h1>
          <p className="mt-4 max-w-xl text-[15px] leading-6 text-text-secondary text-pretty sm:text-base sm:leading-7">{m.ui.heroSub.replace("{count}", count)}</p>
          <div className="mt-7 flex w-full justify-center">
            <HeroSearch placeholder={m.ui.cmdPlaceholder.replace("{count}", count)} voiceLabel={m.ui.voiceSearch} />
          </div>
          <PasteAnything
            locale={locale}
            ui={{
              hint: m.ui.pasteHint,
              hintTouch: m.ui.pasteHintTouch,
              paste: m.ui.pasteButton,
              choose: m.ui.pasteChoose,
              drop: m.ui.pasteDrop,
              titleFile: m.ui.pasteTitleFile,
              titleFiles: m.ui.pasteTitleFiles,
              titleText: m.ui.pasteTitleText,
              looksLike: m.ui.pasteLooksLike,
              showAll: m.ui.pasteShowAll,
              anyFile: m.ui.pasteAnyFile,
              none: m.ui.pasteNone,
              pasteFailed: m.ui.pasteFailed,
              close: m.ui.close,
              kinds: m.ui.pasteKinds,
            }}
          />
          <ul className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-[13px] text-text-secondary">
            {perks.map(({ icon: Icon, label, href, title }) => (
              <li key={label} className="inline-flex items-center gap-1.5">
                <Icon size={15} aria-hidden="true" className="text-brand-primary" />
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
          <div className="mt-6 flex flex-wrap items-center justify-center gap-1.5">
            <span className="me-1 text-xs text-text-tertiary">{m.ui.popularTags}</span>
            {POPULAR_TAGS.slice(0, 10).map((id, i) => (
              <span key={id} className={i >= 6 ? "hidden sm:contents" : "contents"}>
                <TagChip href={`/${locale}/t/${id}/`} name={tagName(m, id)} count={tagCount(id)} />
              </span>
            ))}
          </div>
        </div>
      </section>

      <HomeShelf locale={locale} favouritesLabel={m.ui.favourites} recentLabel={m.ui.cmdRecent} filesLabel={m.ui.recentFiles} />

      <section aria-labelledby="popular">
        <h2 id="popular" className="mb-4 text-lg font-semibold text-text-primary">
          {m.ui.mostPopular}
        </h2>
        <div className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {POPULAR.map((t) => {
            const tm = toolMsg(m, t.slug);
            return <FeaturedToolCard key={t.slug} href={`/${locale}/${t.slug}/`} name={tm.name} desc={tm.desc} slug={t.slug} category={t.category} sprite />;
          })}
        </div>
      </section>

      <StartFromTask locale={locale} title={m.ui.startTaskTitle} sub={m.ui.startTaskSub} tasks={m.ui.tasks as Record<string, string>} toolName={(slug) => toolMsg(m, slug).name} />

      <section className="pt-14" aria-labelledby="sponsors">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <div>
            <h2 id="sponsors" className="text-lg font-semibold text-text-primary">
              {m.ui.sponsorsTitle}
            </h2>
            <p className="text-[13px] text-text-secondary">{m.ui.sponsorsIntro}</p>
          </div>
          <Link href={`/${locale}/sponsor/`} className="text-[13px] font-medium text-brand-primary-ink hover:underline">
            {m.ui.becomeSponsor}
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SPONSORS.map((s) => (
            <SponsorCard key={s.id} sponsor={s} ui={sponsorUi(m.ui as unknown as Record<string, string>)} placement="home" />
          ))}
          <SponsorCard sponsor={null} ui={sponsorUi(m.ui as unknown as Record<string, string>)} placement="home" />
        </div>
      </section>

      <section className="pt-14" aria-labelledby="browse-cats">
        <h2 id="browse-cats" className="mb-4 text-lg font-semibold text-text-primary">
          {m.ui.browseCategories}
        </h2>
        <div className="stagger grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CATEGORIES.map((c) => (
            <CategoryCard key={c} href={`/${locale}/c/${c}/`} category={c} name={m.categories[c].name} desc={m.categories[c].desc} count={m.ui.toolsCount.replace("{count}", String(toolsIn(c).length))} sprite />
          ))}
        </div>
      </section>

      <section className="pt-14" aria-labelledby="all-tools">
        <h2 id="all-tools" className="mb-1 text-lg font-semibold text-text-primary">
          {m.ui.allTools}
        </h2>
        <ToolDirectory groups={groups} tagNames={tagNames} ui={m.ui} cardUi={cardUiOf(m)} locale={locale} iconKeys={[...CATEGORIES.flatMap((c) => categoryArtKeys(c)), ...POPULAR.flatMap((t) => featuredIconKeys(t.slug, t.category)), ...startTaskIconKeys()]} />
      </section>

      <Faq title={m.ui.faqTitle} items={faq} id="home-faq" />
    </>
  );
}
