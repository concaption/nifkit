import Link from "next/link";
import { LOCALE_CODES, type Locale } from "@/lib/i18n";
import { getMessages, toolMsg } from "@/lib/messages";
import { ogImage, seo } from "@/lib/seo";
import { TOOLS, toolBySlug, toolsIn } from "@/lib/tools";
import ToolLoader from "@/tools/ToolLoader";
import HandoffReceiver from "@/components/HandoffReceiver";
import ToolCard from "@/components/ToolCard";
import ToolIcon from "@/components/ToolIcon";
import ShareBar from "@/components/ShareBar";
import { RememberVisit } from "@/components/CommandPalette";
import { SITE } from "@/lib/site";
import { tagName, tagsOf } from "@/lib/tags";
import { needsNetwork, pricingOf, runtimeOf } from "@/lib/tool-meta";
import OfflineNotice from "@/components/OfflineNotice";
import Faq from "@/components/Faq";
import FavouriteButton from "@/components/FavouriteButton";
import { ZenBar, ZenToggle } from "@/components/Zen";
import Feedback from "@/components/Feedback";
import SponsorCard, { sponsorUi } from "@/components/SponsorCard";
import { sponsorForTool } from "@/lib/sponsors";
import { feedbackUi } from "@/lib/feedback-ui";
import TagChip from "@/components/TagChip";
import { ChevronRight, Cloud, CreditCard, Gift, Globe, Lock, Monitor } from "@/components/icons";
import MARK from "@/lib/brand-mark.json";

type P = { params: Promise<{ locale: string; tool: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return LOCALE_CODES.flatMap((locale) => TOOLS.map((t) => ({ locale, tool: t.slug })));
}

export async function generateMetadata({ params }: P) {
  const { locale, tool } = await params;
  const m = await getMessages(locale as Locale);
  const tm = toolMsg(m, tool);
  // Short descriptions get the privacy line too, while staying inside what search results show.
  const budget = ["en", "es", "fr"].includes(locale) ? 158 : 95;
  const desc = tm.desc.length + m.ui.metaPrivate.length + 1 <= budget ? `${tm.desc} ${m.ui.metaPrivate}` : tm.desc;
  return seo(locale as Locale, `${tool}/`, tm.name, desc);
}

export default async function ToolPage({ params }: P) {
  const { locale, tool } = await params;
  const m = await getMessages(locale as Locale);
  const meta = toolBySlug(tool)!;
  // Full editors open as a focused workspace: no site header, footer, related tools or zen controls (they have their
  // own full screen). The chrome is still in the HTML for search engines, hidden by [data-workspace] in globals.css.
  const workspace = meta.category === "editors" || tool === "pdf-editor";
  const tm = toolMsg(m, tool);
  const runtime = runtimeOf(tool);
  const pricing = pricingOf(tool);
  const f = (x: string) => x.replace(/\{tool\}/g, tm.name);
  const zenUi = { zenMode: m.ui.zenMode, zenModeTip: m.ui.zenModeTip, zenExit: m.ui.zenExit, zenFullscreen: m.ui.zenFullscreen, zenExitFullscreen: m.ui.zenExitFullscreen };
  const faq = [
    { q: f(m.ui.faqFreeQ), a: f(pricing === "free" ? m.ui.faqFreeA : m.ui.faqPaidA) },
    { q: f(m.ui.faqPrivacyQ), a: f(runtime === "local" ? m.ui.faqPrivacyA : runtime === "web" ? m.ui.faqWebA : m.ui.faqCloudA) },
    { q: f(m.ui.faqOfflineQ), a: f(runtime === "local" ? m.ui.faqOfflineA : runtime === "web" ? m.ui.faqOfflineWebA : m.ui.faqOfflineCloudA) },
    { q: f(m.ui.faqDevicesQ), a: f(m.ui.faqDevicesA) },
    { q: f(m.ui.faqAccountQ), a: f(m.ui.faqAccountA) },
  ];
  // Related: tools sharing the most tags first (across categories), then the rest of the category.
  const mine = new Set(tagsOf(tool));
  const shared = (s: string) => tagsOf(s).filter((x) => mine.has(x) && x !== "convert" && x !== "generate" && x !== "calculate").length;
  const related = [...TOOLS.filter((t) => t.slug !== tool && shared(t.slug) > 0).sort((a, b) => shared(b.slug) - shared(a.slug) || (a.category === meta.category ? -1 : 0) - (b.category === meta.category ? -1 : 0)), ...toolsIn(meta.category)]
    .filter((t, i, a) => t.slug !== tool && a.findIndex((x) => x.slug === t.slug) === i)
    .slice(0, 6);
  const url = `${SITE.url}/${locale}/${tool}/`;
  const appCategory: Record<string, string> = { developer: "DeveloperApplication", design: "DesignApplication", media: "MultimediaApplication", image: "MultimediaApplication", business: "BusinessApplication", security: "SecurityApplication" };
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: tm.name,
      description: tm.desc,
      url,
      image: ogImage(`${tool}/`),
      inLanguage: locale,
      applicationCategory: appCategory[meta.category] ?? "UtilitiesApplication",
      operatingSystem: "Any (runs in a web browser)",
      browserRequirements: "Requires JavaScript",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      publisher: { "@type": "Organization", name: SITE.name, url: SITE.url },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: m.ui.allTools, item: `${SITE.url}/${locale}/` },
        { "@type": "ListItem", position: 2, name: m.categories[meta.category].name, item: `${SITE.url}/${locale}/c/${meta.category}/` },
        { "@type": "ListItem", position: 3, name: tm.name, item: url },
      ],
    },
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      {workspace ? (
        <div data-workspace="" className="flex min-w-0 items-center gap-2.5 py-2.5">
          <Link href={`/${locale}/`} prefetch={false} aria-label={m.ui.allTools} title={m.ui.allTools} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg transition-colors hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none">
            <svg width="20" height="20" viewBox={MARK.viewBox} aria-hidden="true">
              <path d={MARK.stem} className="fill-text-primary" />
              <path d={MARK.shoulder} className="fill-brand-primary" />
              <path d={MARK.leg} className="fill-text-primary" />
            </svg>
          </Link>
          <span className="h-5 w-px shrink-0 bg-border" aria-hidden="true" />
          <h1 className="min-w-0 flex-1 truncate text-[15px] font-semibold text-text-primary">{tm.name}</h1>
          <FavouriteButton slug={tool} name={tm.name} variant="card" className="shrink-0 opacity-100" />
        </div>
      ) : (
        <ZenBar slug={tool} name={tm.name} ui={zenUi} />
      )}
      <nav className="zen-hide flex items-center gap-1.5 pt-6 text-[13px] text-text-secondary">
        <Link href={`/${locale}/`} prefetch={false} className="hover:text-text-primary">
          {m.ui.allTools}
        </Link>
        <ChevronRight size={14} className="text-text-muted rtl:rotate-180" aria-hidden="true" />
        <Link href={`/${locale}/c/${meta.category}/`} prefetch={false} className="hover:text-text-primary">
          {m.categories[meta.category].name}
        </Link>
      </nav>
      <section className="zen-hide flex items-start gap-4 pb-6 pt-4">
        <ToolIcon slug={tool} category={meta.category} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <h1 className="min-w-0 text-[24px] font-semibold leading-8 tracking-tight text-text-primary [overflow-wrap:anywhere] [hyphens:auto] sm:text-[28px] sm:leading-9">{tm.name}</h1>
            <div className="flex shrink-0 items-center gap-2">
              {!workspace && <ZenToggle slug={tool} ui={zenUi} />}
              <FavouriteButton slug={tool} name={tm.name} variant="page" />
            </div>
          </div>
          <p className="mt-1 max-w-2xl text-[15px] leading-6 text-text-secondary">{tm.desc}</p>
          {(
            <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={m.ui.tags}>
              <li>
                <Link href={`/${locale}/t/${pricing}/`} prefetch={false} className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[12.5px] font-medium transition-colors ${pricing === "free" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 hover:border-emerald-500/50 dark:text-emerald-400" : "border-amber-500/30 bg-amber-500/10 text-amber-700 hover:border-amber-500/50 dark:text-amber-400"}`}>
                  {pricing === "free" ? <Gift size={13} aria-hidden="true" /> : <CreditCard size={13} aria-hidden="true" />}
                  {tagName(m, pricing)}
                </Link>
              </li>
              <li>
                <Link href={`/${locale}/t/${runtime}/`} prefetch={false} className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[12.5px] font-medium transition-colors ${runtime === "local" ? "border-sky-500/30 bg-sky-500/10 text-sky-700 hover:border-sky-500/50 dark:text-sky-400" : runtime === "web" ? "border-orange-500/30 bg-orange-500/10 text-orange-700 hover:border-orange-500/50 dark:text-orange-400" : "border-violet-500/30 bg-violet-500/10 text-violet-700 hover:border-violet-500/50 dark:text-violet-400"}`}>
                  {runtime === "local" ? <Monitor size={13} aria-hidden="true" /> : runtime === "web" ? <Globe size={13} aria-hidden="true" /> : <Cloud size={13} aria-hidden="true" />}
                  {tagName(m, runtime)}
                </Link>
              </li>
              {tagsOf(tool).map((id) => (
                <li key={id}>
                  <TagChip href={`/${locale}/t/${id}/`} name={tagName(m, id)} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      {needsNetwork(tool) && <OfflineNotice text={m.ui.offlineNeedsNetwork} />}
      {runtime === "web" && (
        <p className="zen-hide mb-3 flex items-start gap-2 rounded-xl border border-orange-500/30 bg-orange-500/10 px-3 py-2 text-[13px] text-orange-800 dark:text-orange-300">
          <Globe size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
          {m.ui.webNote}
        </p>
      )}
      <div data-tool-panel className="contents">
        <ToolLoader slug={tool} t={tm.t ?? {}} c={m.common} />
      </div>
      <HandoffReceiver slug={tool} />
      <div className="zen-hide mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <a href={`/${locale}/privacy/`} className="flex items-center gap-2 text-[12px] text-text-secondary underline-offset-2 hover:text-text-primary hover:underline">
          {runtime === "local" ? <Lock size={14} aria-hidden="true" /> : runtime === "web" ? <Globe size={14} aria-hidden="true" /> : <Cloud size={14} aria-hidden="true" />}
          {runtime === "local" ? m.ui.privacyNote : runtime === "web" ? m.ui.webNote : m.ui.cloudNote}
        </a>
        <Feedback variant="tool" locale={locale} tool={{ slug: tool, name: tm.name }} ui={feedbackUi(m.ui as unknown as Record<string, string>)} />
      </div>
      <RememberVisit slug={tool} />
      <div className="zen-hide">
      <ShareBar
        className="mt-6 border-t border-border pt-5"
        url={`${SITE.url}/${locale}/${tool}/`}
        title={tm.name}
        labels={{ share: m.ui.share, shareOn: m.ui.shareOn, copyLink: m.ui.copyLink, linkCopied: m.ui.linkCopied, email: m.ui.email }}
      />
      <aside className="pt-6" aria-label={m.ui.sponsorsTitle}>
        <SponsorCard sponsor={sponsorForTool(tool, meta.category)} ui={sponsorUi(m.ui as unknown as Record<string, string>)} placement="tool" detail={tool} variant="wide" />
      </aside>
      <Faq title={m.ui.faqTitle} items={faq} />
      {related.length > 0 && (
        <section className="pt-12">
          <h2 className="mb-3 text-[16px] font-semibold">{m.ui.related}</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((r) => {
              const rm = toolMsg(m, r.slug);
              return <ToolCard key={r.slug} href={`/${locale}/${r.slug}/`} name={rm.name} desc={rm.desc} slug={r.slug} category={r.category} />;
            })}
          </div>
        </section>
      )}
      </div>
    </>
  );
}
