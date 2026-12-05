import { LOCALE_CODES, type Locale } from "@/lib/i18n";
import { getMessages } from "@/lib/messages";
import { seo } from "@/lib/seo";
import { SITE } from "@/lib/site";
import { Bug, Lightbulb, Heart, Mail } from "@/components/icons";
import { mailLink } from "@/lib/mail";

type P = { params: Promise<{ locale: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return LOCALE_CODES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  const m = await getMessages(locale as Locale);
  return seo(locale as Locale, "contact/", m.ui.contactTitle, m.ui.contactDesc);
}


export default async function ContactPage({ params }: P) {
  const { locale } = await params;
  const m = await getMessages(locale as Locale);
  const u = m.ui;
  const cards = [
    { icon: Bug, title: u.contactBug, desc: u.contactBugDesc, body: u.contactBugBody, tint: "text-semantic-error-muted-foreground bg-semantic-error-muted" },
    { icon: Lightbulb, title: u.contactTool, desc: u.contactToolDesc, body: u.contactToolBody, tint: "text-brand-primary bg-brand-primary/10" },
    { icon: Heart, title: u.contactHi, desc: u.contactHiDesc, body: u.contactHiBody, tint: "bg-semantic-success-muted text-semantic-success-muted-foreground" },
  ];
  const [before, after] = u.contactDirect.split("{email}");
  return (
    <div className="mx-auto max-w-4xl">
      <section className="pb-8 pt-12 sm:pt-16">
        <h1 className="text-[30px] font-semibold leading-9 tracking-tight text-text-primary sm:text-[36px] sm:leading-[44px]">{u.contactTitle}</h1>
        <p className="mt-3 max-w-2xl text-[16px] leading-7 text-text-secondary">{u.contactDesc}</p>
      </section>

      <ul className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {cards.map(({ icon: Icon, title, desc, body, tint }) => (
          <li key={title}>
            <a
              {...mailLink(locale, `${SITE.name}: ${title}`, body ? body + "\n" : "")}
              className="group flex h-full flex-col rounded-2xl border border-border bg-surface-card p-5 shadow-xs transition-colors hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none"
            >
              <span className={`grid h-10 w-10 place-items-center rounded-xl ${tint}`}>
                <Icon size={20} aria-hidden="true" />
              </span>
              <h2 className="mt-4 text-[16px] font-semibold text-text-primary">{title}</h2>
              <p className="mt-1.5 flex-1 text-[14px] leading-6 text-text-secondary">{desc}</p>
              <span className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand-primary-ink group-hover:underline">
                <Mail size={15} aria-hidden="true" />
                {u.contactWrite}
              </span>
            </a>
          </li>
        ))}
      </ul>

      <div className="mt-8 space-y-1.5 text-[13px] text-text-secondary">
        <p>
          {before}
          <a {...mailLink(locale)} aria-label={u.emailMe} title={u.emailMe} className="mx-0.5 inline-flex h-6 w-6 translate-y-[3px] items-center justify-center rounded-md border border-border bg-surface-card text-text-primary hover:border-brand-primary/60 hover:text-brand-primary">
            <Mail size={13} aria-hidden="true" />
          </a>
          {after}
        </p>
        <p>{u.contactNoEmail}</p>
      </div>
    </div>
  );
}
