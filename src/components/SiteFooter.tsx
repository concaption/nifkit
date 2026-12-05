import type { IconComponent } from "@/components/icons";
import * as Icons from "@/components/icons";
import AppInstall from "@/components/AppInstall";
import Feedback from "@/components/Feedback";
import { CATEGORY_STYLE } from "@/lib/categories";
import { feedbackUi } from "@/lib/feedback-ui";
import type { Locale } from "@/lib/i18n";
import { mailLink } from "@/lib/mail";
import type { Messages } from "@/lib/messages";
import { SITE } from "@/lib/site";
import { CATEGORIES, TOOLS, toolsIn } from "@/lib/tools";
import MARK from "@/lib/brand-mark.json";

/**
 * Site footer: brand and promise on the start side, every category (with its colour and tool count) in the
 * middle, site pages on the end side, then a thin bar with the year, total tool count and social links.
 */
export default function SiteFooter({ locale, m }: { locale: Locale; m: Messages }) {
  const ui = m.ui;
  const nf = new Intl.NumberFormat(locale);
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
        <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,0.8fr)] md:gap-8">
          {/* brand */}
          <div className="space-y-4">
            <a href={`/${locale}/`} className="inline-flex items-center gap-2 rounded-md text-base font-semibold tracking-tight text-text-primary focus-visible:shadow-focus focus-visible:outline-none">
              <svg width="24" height="24" viewBox={MARK.viewBox} aria-hidden="true">
                <path d={MARK.stem} className="fill-text-primary" />
                <path d={MARK.shoulder} className="fill-brand-primary" />
                <path d={MARK.leg} className="fill-text-primary" />
              </svg>
              {SITE.name}
            </a>
            <p className="max-w-xs text-sm leading-relaxed text-text-secondary">{ui.tagline}</p>
            <p className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-card px-3 py-1.5 text-xs text-text-secondary">
              <Icons.ShieldCheck size={14} className="shrink-0 text-brand-primary" aria-hidden="true" />
              {ui.privacyNote}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <AppInstall label={ui.installApp} />
              <Feedback locale={locale} ui={feedbackUi(ui as unknown as Record<string, string>)} />
            </div>
          </div>

          {/* categories */}
          <nav aria-label={ui.browseCategories}>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">{ui.browseCategories}</h2>
            <ul className="mt-3 grid grid-cols-2 gap-x-6 sm:grid-cols-3">
              {CATEGORIES.map((c) => (
                <li key={c}>
                  <a href={`/${locale}/c/${c}/`} className={`group flex items-center gap-2 ${link}`}>
                    <span className="size-2 shrink-0 rounded-full transition-transform group-hover:scale-125" style={{ background: CATEGORY_STYLE[c].color }} aria-hidden="true" />
                    <span className="min-w-0 truncate">{m.categories[c]?.name ?? c}</span>
                    <span className="ms-auto shrink-0 text-[11px] tabular-nums text-text-tertiary">{nf.format(toolsIn(c).length)}</span>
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
