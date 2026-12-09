import { intlLocale } from "@/lib/i18n";
import type { IconComponent } from "@/components/icons";
import * as Icons from "@/components/icons";
import AppInstall from "@/components/AppInstall";
import Feedback from "@/components/Feedback";
import { CATEGORY_STYLE } from "@/lib/categories";
import { feedbackUi } from "@/lib/feedback-ui";
import type { Locale } from "@/lib/i18n";
import { mailLink } from "@/lib/mail";
import { toolMsg, type Messages } from "@/lib/messages";
import { SITE } from "@/lib/site";
import { CATEGORIES, TOOLS, toolsIn, type Category } from "@/lib/tools";
import MARK from "@/lib/brand-mark.json";

/** Most-searched tools, linked from every page (helps people and search engines find them). */
const POPULAR_TOOLS = ["merge-pdf", "pdf-compress", "pdf-to-word", "jpg-to-pdf", "image-compressor", "remove-background", "qr-code-generator", "word-counter", "prayer-times", "quran"];
const REPO = "https://github.com/concaption/nifkit";

/**
 * Site footer: brand and promise on the start side, every category (with its colour and tool count),
 * popular tools and site pages, then a thin bar with the year, total tool count, open source link and socials.
 * Four columns from lg, brand on its own row above three link columns at md, stacked on phones.
 */
function CatIcon({ c }: { c: Category }) {
  // From the cached category sprite (scripts/gen-cat-sprite.mjs), not inline paths: the footer is on every page.
  // Muted until hover, then the category's own colour.
  return (
    <svg width="14" height="14" className="shrink-0 text-text-tertiary transition-colors group-hover:text-[var(--cat)]" style={{ ["--cat" as string]: CATEGORY_STYLE[c].color }} aria-hidden="true">
      <use href={`/icons/categories.svg#${c}`} />
    </svg>
  );
}

export default function SiteFooter({ locale, m }: { locale: Locale; m: Messages }) {
  const ui = m.ui;
  const fb = feedbackUi(ui as unknown as Record<string, string>);
  const nf = new Intl.NumberFormat(intlLocale(locale));
  const pages = [
    { href: `/${locale}/start/`, label: ui.startLink },
    { href: `/${locale}/bookmarks/`, label: ui.bmTitle },
    { href: `/${locale}/settings/`, label: ui.settings },
    { href: `/${locale}/contact/`, label: ui.contact },
    { href: `/${locale}/privacy/`, label: ui.privacy },
    { href: `/${locale}/sponsor/`, label: ui.becomeSponsor },
    { href: `/${locale}/sitemap/`, label: ui.sitemap },
  ];
  const link = "rounded-md py-1 text-[13px] text-text-secondary transition-colors hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none touch:py-2";
  const iconBtn = "grid h-9 w-9 place-items-center rounded-lg text-text-secondary transition-colors hover:bg-surface-card hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none";
  return (
    <footer className="zen-hide border-t border-border bg-surface-section/60">
      <div className="mx-auto max-w-6xl px-4 pt-10 pb-6 sm:px-6">
        <div className="grid gap-10 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)] md:gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,2.1fr)_minmax(0,0.9fr)_minmax(0,0.8fr)]">
          {/* brand */}
          <div className="space-y-4 md:col-span-3 lg:col-span-1">
            <a href={`/${locale}/`} className="inline-flex items-center gap-2 rounded-md text-base font-semibold tracking-tight text-text-primary focus-visible:shadow-focus focus-visible:outline-none">
              <svg width="24" height="24" viewBox={MARK.viewBox} aria-hidden="true">
                <path d={MARK.stem} className="fill-text-primary" />
                <path d={MARK.shoulder} className="fill-brand-primary" />
                <path d={MARK.leg} className="fill-text-primary" />
              </svg>
              {SITE.name}
            </a>
            <p className="max-w-xs text-sm leading-relaxed text-text-secondary">{ui.tagline}</p>
            <p className="flex max-w-xs items-start gap-1.5 text-xs leading-relaxed text-text-tertiary">
              <Icons.ShieldCheck size={14} className="mt-px shrink-0 text-brand-primary" aria-hidden="true" />
              {ui.privacyNote}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={REPO}
                target="_blank"
                rel="noopener"
                title={ui.footerOpenSourceTip}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-surface-card px-2.5 text-xs font-medium text-text-primary shadow-xs transition-colors hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none"
              >
                <Icons.Github size={14} aria-hidden="true" />
                {ui.footerGithub}
              </a>
              <AppInstall label={ui.installApp} />
              <Feedback locale={locale} ui={fb} />
            </div>
          </div>

          {/* categories */}
          <nav aria-label={ui.browseCategories}>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">{ui.browseCategories}</h2>
            <ul className="mt-3 grid grid-cols-2 gap-x-5 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3">
              {CATEGORIES.map((c) => (
                <li key={c}>
                  <a href={`/${locale}/c/${c}/`} className={`group flex items-center gap-2 ${link}`}>
                    <CatIcon c={c} />
                    <span className="min-w-0 leading-snug">{m.categories[c]?.name ?? c}</span>
                    <span className="ms-auto shrink-0 text-[11px] tabular-nums text-text-tertiary">{nf.format(toolsIn(c).length)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          {/* popular tools */}
          <nav aria-label={ui.footerPopular}>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">{ui.footerPopular}</h2>
            <ul className="mt-3 grid grid-cols-2 gap-x-5 md:grid-cols-1">
              {POPULAR_TOOLS.filter((s) => TOOLS.some((t) => t.slug === s)).map((s) => (
                <li key={s}>
                  <a href={`/${locale}/${s}/`} className={`inline-block ${link}`}>
                    {toolMsg(m, s).name}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          {/* site pages */}
          <nav aria-label={SITE.name}>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">{SITE.name}</h2>
            <ul className="mt-3 grid grid-cols-2 gap-x-6 md:grid-cols-1">
              {pages.map((p) => (
                <li key={p.href}>
                  <a href={p.href} className={`inline-block ${link}`}>
                    {p.label}
                  </a>
                </li>
              ))}
              <li>
                <a href={SITE.chromeExtension} target="_blank" rel="noopener noreferrer" className={`inline-block ${link}`}>
                  {ui.chromeExtension}
                </a>
              </li>
              {/* Open the feedback dialog on the right type; on a tool page it is filed against that tool. */}
              <li>
                <Feedback variant="link" kind="bug" label={ui.contactBug} className={`inline-block text-start ${link}`} locale={locale} ui={fb} />
              </li>
              <li>
                <Feedback variant="link" kind="idea" label={ui.contactTool} className={`inline-block text-start ${link}`} locale={locale} ui={fb} />
              </li>
            </ul>
          </nav>
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
          <p className="text-xs text-text-tertiary">
            © {new Date().getFullYear()} {SITE.name}
            <span aria-hidden="true"> · </span>
            <a href={`/${locale}/`} className="hover:text-text-primary hover:underline">
              {ui.toolsCount.replace("{count}", nf.format(TOOLS.length))}
            </a>
            <span aria-hidden="true"> · </span>
            <a href={REPO} target="_blank" rel="noopener noreferrer" title={ui.footerOpenSourceTip} className="hover:text-text-primary hover:underline">
              {ui.footerOpenSource}
            </a>
          </p>
          <nav className="flex items-center gap-1" aria-label="Social">
            {SITE.social.map((s) => {
              const Icon = (Icons as unknown as Record<string, IconComponent>)[s.icon];
              return (
                <a key={s.href} href={s.href} target="_blank" rel="noopener noreferrer me" aria-label={s.name} title={s.name} className={iconBtn}>
                  <Icon size={16} aria-hidden="true" />
                </a>
              );
            })}
            <a {...mailLink(locale)} aria-label={ui.emailMe} title={ui.emailMe} className={iconBtn}>
              <Icons.Mail size={16} aria-hidden="true" />
            </a>
          </nav>
        </div>
      </div>
    </footer>
  );
}
