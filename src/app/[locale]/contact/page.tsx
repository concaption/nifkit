import { LOCALE_CODES, type Locale } from "@/lib/i18n";
import { getMessages } from "@/lib/messages";
import { seo } from "@/lib/seo";
import { Bug, Lightbulb, Heart, MessageSquareText } from "@/components/icons";
import Feedback, { type Kind } from "@/components/Feedback";
import { feedbackUi } from "@/lib/feedback-ui";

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
    { icon: Bug, title: u.contactBug, desc: u.contactBugDesc, kind: "bug" as Kind, tint: "text-semantic-error-muted-foreground bg-semantic-error-muted" },
    { icon: Lightbulb, title: u.contactTool, desc: u.contactToolDesc, kind: "idea" as Kind, tint: "text-brand-primary bg-brand-primary/10" },
    { icon: Heart, title: u.contactHi, desc: u.contactHiDesc, kind: "praise" as Kind, tint: "bg-semantic-success-muted text-semantic-success-muted-foreground" },
  ];
  const fb = feedbackUi(u as unknown as Record<string, string>);
  return (
    <div className="mx-auto max-w-4xl">
      <section className="pb-8 pt-12 sm:pt-16">
        <h1 className="text-[30px] font-semibold leading-9 tracking-tight text-text-primary sm:text-[36px] sm:leading-[44px]">{u.contactTitle}</h1>
        <p className="mt-3 max-w-2xl text-[16px] leading-7 text-text-secondary">{u.contactDesc}</p>
      </section>

      <ul className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {cards.map(({ icon: Icon, title, desc, kind, tint }) => (
          <li key={title}>
            <Feedback
              variant="link"
              locale={locale}
              ui={fb}
              kind={kind}
              className="group flex h-full w-full flex-col items-start text-start rounded-2xl border border-border bg-surface-card p-5 shadow-xs transition-colors hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none"
            >
              <span className={`grid h-10 w-10 place-items-center rounded-xl ${tint}`}>
                <Icon size={20} aria-hidden="true" />
              </span>
              <span className="mt-4 text-[16px] font-semibold text-text-primary">{title}</span>
              <span className="mt-1.5 flex-1 text-[14px] leading-6 text-text-secondary">{desc}</span>
              <span className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand-primary-ink group-hover:underline">
                <MessageSquareText size={15} aria-hidden="true" />
                {u.contactWrite}
              </span>
            </Feedback>
          </li>
        ))}
      </ul>

      <p className="mt-8 text-[13px] text-text-secondary">{u.contactNoEmail}</p>
    </div>
  );
}
