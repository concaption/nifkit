import Link from "next/link";
import { LOCALE_CODES, type Locale } from "@/lib/i18n";
import { getMessages, toolAreaAttrs, toolMsg } from "@/lib/messages";
import { breadcrumbNode, faqNode, jsonLd, metaDescription, orgNode, pageUrl, seo, toolNode, websiteNode } from "@/lib/seo";
import { TOOLS, toolBySlug, toolsIn } from "@/lib/tools";
import ToolLoader from "@/tools/ToolLoader";
import HandoffReceiver from "@/components/HandoffReceiver";
import ToolCard from "@/components/ToolCard";
import ToolIcon from "@/components/ToolIcon";
import ShareBar, { ShareButton } from "@/components/ShareBar";
import { howtoSteps } from "@/lib/howto";
import RememberVisit from "@/components/RememberVisit";
import { SITE, toolSourceUrl } from "@/lib/site";
import { BROAD_TAGS, tagName, tagsOf } from "@/lib/tags";
import { needsNetwork, pricingOf, runtimeOf, webNoteOf } from "@/lib/tool-meta";
import { deviceOf } from "@/lib/device-meta";
import DeviceNotice from "@/components/DeviceNotice";
import OfflineNotice from "@/components/OfflineNotice";
import Faq from "@/components/Faq";
import FavouriteButton from "@/components/FavouriteButton";
import { ZenBar, ZenToggle } from "@/components/Zen";
import Feedback from "@/components/Feedback";
import SponsorCard, { sponsorUi } from "@/components/SponsorCard";
import { sponsorForTool } from "@/lib/sponsors";
import { feedbackUi } from "@/lib/feedback-ui";
import TagChip from "@/components/TagChip";
import { Badge, badgeClass } from "@/components/ui/Badge";
import { TONE } from "@/components/ui/tones";
import { ATTR_VARIANT, type AttrKind } from "@/components/attr-badge";
import { cn } from "@/lib/utils";
import { ChevronRight, Cloud, CreditCard, Gift, Github, Globe, Help, Lock, Monitor } from "@/components/icons";
import MARK from "@/lib/brand-mark.json";
import { UNIT_PAIRS, pairBySlug } from "@/lib/unit-pairs";
import { pairText } from "@/lib/unit-pair-text";
import UnitPairPage from "@/components/UnitPairPage";
import TOOL_HEIGHTS from "@/lib/tool-heights.json";

type P = { params: Promise<{ locale: string; tool: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  // Tools in every locale, plus the unit-pair pages (converter presets) only in the locales they are built for.
  return [...LOCALE_CODES.flatMap((locale) => TOOLS.map((t) => ({ locale, tool: t.slug }))), ...UNIT_PAIRS.flatMap((p) => p.locales.map((locale) => ({ locale, tool: p.slug })))];
}

export async function generateMetadata({ params }: P) {
  const { locale, tool } = await params;
  const m = await getMessages(locale as Locale);
  const pair = pairBySlug(tool);
  if (pair) {
    const tx = await pairText(m, locale as Locale, pair);
    const desc = metaDescription(tx.desc, [m.ui.metaPrivate, m.ui.perkNoSignup]);
    return seo(locale as Locale, `${tool}/`, tx.title, desc, { locales: pair.locales, ogPath: `${pair.base}/` });
  }
  const tm = toolMsg(m, tool);
  // 120-160 wide for search results: long copy is cut at a sentence end, short copy gets true generic lines
  // (the privacy line only for tools that really keep everything on the device; "free" only for free tools).
  const local = runtimeOf(tool) === "local";
  const free = pricingOf(tool) === "free";
  const desc = metaDescription(tm.desc, [local && free ? m.ui.metaPrivate : free ? m.ui.perkFree : "", m.ui.perkNoSignup]);
  return seo(locale as Locale, `${tool}/`, tm.name, desc);
}

export default async function ToolPage({ params }: P) {
  const { locale, tool } = await params;
  const m = await getMessages(locale as Locale);
  const pair = pairBySlug(tool);
  if (pair) return <UnitPairPage m={m} locale={locale as Locale} pair={pair} />;
  const meta = toolBySlug(tool)!;
  // Full editors open as a focused workspace: no site header, footer, related tools or zen controls (they have their
  // own full screen). The chrome is still in the HTML for search engines, hidden by [data-workspace] in globals.css.
  const workspace = meta.category === "editors" || tool === "pdf-editor";
  const tm = toolMsg(m, tool);
  const runtime = runtimeOf(tool);
  // What a web tool sends (user input, test traffic, a rate request, an IP probe), so the notice is accurate.
  const webKind = webNoteOf(tool);
  const webNote = webKind === "input" ? m.ui.webNote : m.ui[`webNote_${webKind}`];
  const faqWebA = webKind === "input" ? m.ui.faqWebA : m.ui[`faqWebA_${webKind}`];
  const pricing = pricingOf(tool);
  const device = deviceOf(tool);
  const deviceWhy = device ? (m.ui as unknown as Record<string, string>)[`deviceWhy_${device.why}`] : "";
  // In ar/ur, a tool whose strings fell back to English renders as an English LTR island (see toolAreaAttrs).
  const toolArea = await toolAreaAttrs(locale as Locale, tool);
  const f = (x: string) => x.replace(/\{tool\}/g, tm.name);
  // "How to use": the tool's own steps when this locale has them (an English fallback would sit under a translated
  // heading, so translated pages without their own steps get the generic, translated ones instead).
  const enHowto = locale === "en" ? tm.howto : toolMsg(await getMessages("en"), tool).howto;
  const ownHowto = locale === "en" || JSON.stringify(tm.howto) !== JSON.stringify(enHowto) ? tm.howto : undefined;
  const steps = howtoSteps(m, tool, ownHowto, runtime === "local");
  const zenUi = { zenMode: m.ui.zenMode, zenModeTip: m.ui.zenModeTip, zenExit: m.ui.zenExit, zenFullscreen: m.ui.zenFullscreen, zenExitFullscreen: m.ui.zenExitFullscreen };
  const faq = [
    { q: f(m.ui.faqFreeQ), a: f(pricing === "free" ? m.ui.faqFreeA : m.ui.faqPaidA) },
    { q: f(m.ui.faqPrivacyQ), a: f(runtime === "local" ? m.ui.faqPrivacyA : runtime === "web" ? faqWebA : m.ui.faqCloudA) },
    { q: f(m.ui.faqOfflineQ), a: f(runtime === "local" ? m.ui.faqOfflineA : runtime === "web" ? m.ui.faqOfflineWebA : m.ui.faqOfflineCloudA) },
    { q: f(m.ui.faqDevicesQ), a: f(!device ? m.ui.faqDevicesA : (device.d === "only" ? m.ui.faqDevicesOnlyA : m.ui.faqDevicesBestA).replace("{why}", deviceWhy)) },
    { q: f(m.ui.faqAccountQ), a: f(m.ui.faqAccountA) },
  ];
  // Related: tools sharing the most tags first (across categories), then the rest of the category.
  const mine = new Set(tagsOf(tool));
  const shared = (s: string) => tagsOf(s).filter((x) => mine.has(x) && !BROAD_TAGS.has(x)).length;
  const related = [...TOOLS.filter((t) => t.slug !== tool && shared(t.slug) > 0).sort((a, b) => shared(b.slug) - shared(a.slug) || (a.category === meta.category ? -1 : 0) - (b.category === meta.category ? -1 : 0)), ...toolsIn(meta.category)]
    .filter((t, i, a) => t.slug !== tool && a.findIndex((x) => x.slug === t.slug) === i)
    .slice(0, 6);
  const ld = jsonLd(
    toolNode({ locale, slug: tool, name: tm.name, description: tm.desc, category: meta.category, free: pricing === "free" }),
    breadcrumbNode([
      [m.ui.allTools, pageUrl(locale, "")],
      [m.categories[meta.category].name, pageUrl(locale, `c/${meta.category}/`)],
      [tm.name, pageUrl(locale, `${tool}/`)],
    ]),
    faqNode(faq),
    websiteNode(locale),
    orgNode(),
  );

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ld }} />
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
      <nav aria-label={m.ui.breadcrumb} className="zen-hide pt-6 text-[13px] text-text-secondary">
        <ol className="flex min-w-0 items-center gap-1.5">
          <li className="shrink-0">
            <Link href={`/${locale}/`} prefetch={false} className="rounded hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none">
              {m.ui.allTools}
            </Link>
          </li>
          <li aria-hidden="true" className="shrink-0">
            <ChevronRight size={14} className="text-text-muted rtl:rotate-180" />
          </li>
          <li className="min-w-0 shrink truncate">
            <Link href={`/${locale}/c/${meta.category}/`} prefetch={false} className="rounded hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none">
              {m.categories[meta.category].name}
            </Link>
          </li>
          <li aria-hidden="true" className="shrink-0">
            <ChevronRight size={14} className="text-text-muted rtl:rotate-180" />
          </li>
          <li aria-current="page" className="min-w-0 flex-1 truncate text-text-primary">
            {tm.name}
          </li>
        </ol>
      </nav>
      <section className="zen-hide flex items-start gap-4 pb-6 pt-4">
        <ToolIcon slug={tool} category={meta.category} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h1 className="min-w-0 flex-[1_1_12rem] text-[24px] font-semibold leading-8 tracking-tight text-text-primary [overflow-wrap:anywhere] [hyphens:auto] sm:text-[28px] sm:leading-9">{tm.name}</h1>
            <div className="flex shrink-0 items-center gap-2">
              {!workspace && <ZenToggle slug={tool} ui={zenUi} />}
              <FavouriteButton slug={tool} name={tm.name} variant="page" />
              <ShareButton url={`${SITE.url}/${locale}/${tool}/`} title={tm.name} label={f(m.ui.toolShareTip)} />
              <a href="#how-to" aria-label={f(m.ui.toolHelpTip)} title={f(m.ui.toolHelpTip)} className={ICON_BTN}>
                <Help size={18} aria-hidden="true" />
              </a>
            </div>
          </div>
          <p className="mt-1 max-w-2xl text-[15px] leading-6 text-text-secondary">{tm.desc}</p>
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={m.ui.tags}>
            <li>
              <AttrLink href={`/${locale}/t/${pricing}/`} kind={pricing} icon={pricing === "free" ? Gift : CreditCard}>
                {tagName(m, pricing)}
              </AttrLink>
            </li>
            <li>
              <AttrLink href={`/${locale}/t/${runtime}/`} kind={runtime} icon={runtime === "local" ? Lock : runtime === "web" ? Globe : Cloud}>
                {tagName(m, runtime)}
              </AttrLink>
            </li>
            <li>
              <a
                href={toolSourceUrl(tool)}
                target="_blank"
                rel="noopener"
                title={m.ui.toolSourceTip}
                className={cn(badgeClass({ variant: "default", size: "md", bordered: true }), "transition-opacity hover:opacity-80 focus-visible:shadow-focus focus-visible:outline-none")}
              >
                <Github size={13} aria-hidden="true" />
                {m.ui.perkOpenSource}
              </a>
            </li>
            {device && (
              <li>
                <Badge title={deviceWhy} variant={ATTR_VARIANT[device.d === "only" ? "deviceOnly" : "deviceBest"]} size="md" bordered icon={<Monitor size={13} aria-hidden="true" />}>
                  {device.d === "only" ? m.ui.deviceOnly : m.ui.deviceBest}
                </Badge>
              </li>
            )}
            {tagsOf(tool).slice(0, 6).map((id) => (
              <li key={id}>
                <TagChip href={`/${locale}/t/${id}/`} name={tagName(m, id)} />
              </li>
            ))}
          </ul>
        </div>
      </section>
      {needsNetwork(tool) && <OfflineNotice text={m.ui.offlineNeedsNetwork} />}
      {runtime === "web" && (
        <p className={cn("zen-hide mb-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-[13px] leading-5", TONE.warning.border, TONE.warning.soft, TONE.warning.softText)}>
          <Globe size={15} aria-hidden="true" className={cn("mt-0.5 shrink-0", TONE.warning.icon)} />
          {webNote}
        </p>
      )}
      {device && (
        <DeviceNotice
          d={device.d}
          why={device.why}
          workspace={workspace}
          ui={{ title: device.d === "only" ? m.ui.deviceOnlyTitle : m.ui.deviceBestTitle, why: deviceWhy, onPhone: device.d === "only" ? m.ui.deviceOnPhone : m.ui.deviceOnPhoneBest, copy: m.ui.deviceCopyLink, copied: m.ui.deviceCopied }}
        />
      )}
      <div data-tool-panel className="contents" style={reserve(tool)} {...toolArea}>
        <ToolLoader slug={tool} t={tm.t ?? {}} c={m.common} />
      </div>
      <HandoffReceiver slug={tool} />
      <div className="zen-hide mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <a href={`/${locale}/privacy/`} className="flex items-center gap-2 text-[12px] text-text-secondary underline-offset-2 hover:text-text-primary hover:underline">
          {runtime === "local" ? <Lock size={14} aria-hidden="true" /> : runtime === "web" ? <Globe size={14} aria-hidden="true" /> : <Cloud size={14} aria-hidden="true" />}
          {runtime === "local" ? m.ui.privacyNote : runtime === "web" ? webNote : m.ui.cloudNote}
        </a>
        <a href={toolSourceUrl(tool)} target="_blank" rel="noopener" className="flex items-center gap-2 text-[12px] text-text-secondary underline-offset-2 hover:text-text-primary hover:underline">
          <Github size={14} aria-hidden="true" />
          {m.ui.toolSourceLink}
        </a>
        </div>
        <Feedback variant="tool" locale={locale} tool={{ slug: tool, name: tm.name }} ui={feedbackUi(m.ui as unknown as Record<string, string>)} />
      </div>
      <RememberVisit slug={tool} />
      <div className="zen-hide">
      <section id="how-to" className="scroll-mt-20 pt-10" aria-labelledby="how-to-title">
        <h2 id="how-to-title" className="mb-4 text-lg font-semibold text-text-primary">
          {f(m.ui.howtoTitle)}
        </h2>
        <ol className="grid gap-3 sm:grid-cols-2">
          {steps.map((s, i) => (
            <li key={i} className="flex items-start gap-3 rounded-2xl border border-border bg-surface-card p-4">
              <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-primary-light text-[13px] font-semibold tabular-nums text-brand-primary">
                {i + 1}
              </span>
              <p className="min-w-0 pt-0.5 text-[14px] leading-6 text-text-secondary">{s}</p>
            </li>
          ))}
        </ol>
      </section>
      <ShareBar
        id="share"
        className="mt-8 border-t border-border pt-5"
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
          <h2 className="mb-3 text-base font-semibold text-text-primary">{m.ui.related}</h2>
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

const ICON_BTN =
  "grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-border bg-surface-card text-text-muted shadow-xs transition-[color,border-color,transform] duration-150 hover:border-border-hover hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none active:scale-90";

/** A Free / Paid / Runs locally / Uses the web / Cloud badge that links to its attribute tag page. */
function AttrLink({ href, kind, icon: Icon, children }: { href: string; kind: AttrKind; icon: typeof Globe; children: React.ReactNode }) {
  return (
    <Link href={href} prefetch={false} className={cn(badgeClass({ variant: ATTR_VARIANT[kind], size: "md", bordered: true }), "transition-opacity hover:opacity-80 focus-visible:shadow-focus focus-visible:outline-none")}>
      <Icon size={13} aria-hidden="true" />
      {children}
    </Link>
  );
}

// Space the loading skeleton keeps for the tool, so the content under it does not jump when the tool appears
// (src/lib/tool-heights.json: each tool's first-screen height on a phone and on desktop, measured on the live site by
// scripts/measure-tool-heights.mjs). Read by the skeletons in src/tools/ToolLoader.tsx. Server-only data.
function reserve(slug: string): React.CSSProperties | undefined {
  const h = (TOOL_HEIGHTS as Record<string, number[]>)[slug];
  return h ? ({ "--tool-h": `${h[0]}px`, "--tool-h-lg": `${h[1]}px` } as React.CSSProperties) : undefined;
}
