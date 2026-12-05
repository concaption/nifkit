import { LOCALE_CODES, type Locale } from "@/lib/i18n";
import { getMessages } from "@/lib/messages";
import { seo } from "@/lib/seo";
import { SITE } from "@/lib/site";
import { TOOLS } from "@/lib/tools";
import { SPONSORS, bidLink } from "@/lib/sponsors";
import { mailLink } from "@/lib/mail";
import SponsorCard, { sponsorUi } from "@/components/SponsorCard";
import { LayoutDashboard, LayoutGrid, Wrench, LayoutList, Mail } from "@/components/icons";

type P = { params: Promise<{ locale: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return LOCALE_CODES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  const m = await getMessages(locale as Locale);
  return seo(locale as Locale, "sponsor/", m.ui.sponsorPageTitle, m.ui.sponsorPageDesc.replace("{count}", String(TOOLS.length)));
}

export default async function SponsorPage({ params }: P) {
  const { locale } = await params;
  const m = await getMessages(locale as Locale);
  const ui = sponsorUi(m.ui as unknown as Record<string, string>);
  const slots = [
    { icon: LayoutDashboard, text: m.ui.slotHome },
    { icon: LayoutGrid, text: m.ui.slotCategory },
    { icon: Wrench, text: m.ui.slotTool },
  ];
  const [before, after] = m.ui.sponsorPageEmail.split("{email}");
  return (
    <div className="mx-auto max-w-3xl">
      <section className="pb-8 pt-12 sm:pt-16">
        <h1 className="text-[30px] font-semibold leading-9 tracking-tight text-text-primary sm:text-[36px] sm:leading-[44px]">{m.ui.sponsorPageTitle}</h1>
        <p className="mt-3 max-w-2xl text-[16px] leading-7 text-text-secondary">{m.ui.sponsorPageDesc.replace("{count}", String(TOOLS.length))}</p>
        <a
          {...bidLink(locale, "sponsor-page")}
          className="mt-6 inline-flex h-11 items-center gap-2 rounded-xl bg-brand-primary px-5 text-[14px] font-semibold text-white shadow-xs transition-opacity hover:opacity-90 focus-visible:shadow-focus focus-visible:outline-none"
        >
          <Mail size={16} aria-hidden="true" />
          {m.ui.sponsorPageCta}
        </a>
        <p className="mt-3 text-[13px] text-text-secondary">
          {before}
          <a {...mailLink(locale)} aria-label={m.ui.emailMe} title={m.ui.emailMe} className="mx-0.5 inline-flex h-6 w-6 translate-y-[3px] items-center justify-center rounded-md border border-border bg-surface-card text-text-primary hover:border-brand-primary/60 hover:text-brand-primary">
            <Mail size={13} aria-hidden="true" />
          </a>
          {after}
        </p>
      </section>

      <section className="pt-4" aria-labelledby="current">
        <h2 id="current" className="mb-3 text-base font-semibold text-text-primary">{m.ui.sponsorPageCurrent}</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {SPONSORS.map((s) => (
            <SponsorCard key={s.id} sponsor={s} ui={ui} placement="sponsor-page" />
          ))}
        </div>
      </section>

      <section className="pt-10" aria-labelledby="slots">
        <h2 id="slots" className="mb-3 text-base font-semibold text-text-primary">{m.ui.sponsorPageSlots}</h2>
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-card">
          {slots.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-3 px-4 py-3.5 text-[14px] text-text-primary">
              <Icon size={18} aria-hidden="true" className="shrink-0 text-text-secondary" />
              {text}
            </li>
          ))}
        </ul>
      </section>

      <section className="pt-10" aria-labelledby="how">
        <h2 id="how" className="mb-2 text-base font-semibold text-text-primary">{m.ui.sponsorPageHow}</h2>
        <p className="max-w-2xl text-[14px] leading-6 text-text-secondary">{m.ui.sponsorPageHowBody}</p>
      </section>
    </div>
  );
}
