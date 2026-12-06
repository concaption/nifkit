import type { ReactNode } from "react";
import { LOCALE_CODES, type Locale } from "@/lib/i18n";
import { getMessages } from "@/lib/messages";
import { seo } from "@/lib/seo";
import { SITE } from "@/lib/site";
import { Mail, ShieldCheck } from "@/components/icons";
import { mailLink } from "@/lib/mail";
import { StorageStatus, OfflineStatus, BrowserCaps } from "@/components/PrivacyLive";

type P = { params: Promise<{ locale: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return LOCALE_CODES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  const m = await getMessages(locale as Locale);
  return seo(locale as Locale, "privacy/", m.ui.privTitle, m.ui.privDesc);
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="border-t border-border py-8">
      <h2 id={id} className="text-[18px] font-semibold text-text-primary">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

const P_ = ({ children }: { children: ReactNode }) => <p className="mt-3 max-w-2xl text-[15px] leading-7 text-text-secondary first:mt-0">{children}</p>;

/** "Label. Rest of sentence" -> bold label. Falls back to plain text when there is no short label. */
function Lead({ text }: { text: string }) {
  const m = /^(.{1,40}?[.。．।۔])\s*(.*)$/s.exec(text);
  if (!m) return <>{text}</>;
  return (
    <>
      <span className="font-semibold text-text-primary">{m[1]}</span> {m[2]}
    </>
  );
}

// Build-time switches, so these lines ship in the same release as the change they describe:
// NEXT_PUBLIC_CDN="cloudflare" when nifkit.com is served through Cloudflare's proxy (privCdn), and
// NEXT_PUBLIC_TURNSTILE_SITE_KEY when the Feedback form runs Cloudflare Turnstile (privTurnstile).
const CDN_CLOUDFLARE = process.env.NEXT_PUBLIC_CDN === "cloudflare";
const TURNSTILE_ON = !!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const NET_ITEMS = [
  "privNet1",
  ...(CDN_CLOUDFLARE ? ["privCdn"] : []),
  "privNet2",
  "privNet3",
  "privNet8",
  "privNet7",
  "privNet4",
  ...(TURNSTILE_ON ? ["privTurnstile"] : []),
  "privNet6",
  "privNet5",
];

export default async function PrivacyPage({ params }: P) {
  const { locale } = await params;
  const m = await getMessages(locale as Locale);
  const u = m.ui as unknown as Record<string, string>;
  const [qBefore, qAfter] = u.privQuestions.split("{email}");
  return (
    <div className="mx-auto max-w-3xl">
      <section className="pb-10 pt-12 sm:pt-16">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-semantic-success-muted text-semantic-success-muted-foreground">
          <ShieldCheck size={24} aria-hidden="true" />
        </span>
        <h1 className="mt-5 text-[30px] font-semibold leading-9 tracking-tight text-text-primary sm:text-[40px] sm:leading-[48px]">{u.privTitle}</h1>
        <p className="mt-4 max-w-2xl text-[16px] leading-7 text-text-secondary">{u.privDesc}</p>
      </section>

      <Section id="files" title={u.privFilesH}>
        <P_>{u.privFiles1}</P_>
        <P_>{u.privFiles2}</P_>
        <P_>{u.privFiles3}</P_>
      </Section>

      <Section id="network" title={u.privNetH}>
        <ul className="max-w-2xl space-y-3 text-[15px] leading-7 text-text-secondary">
          {NET_ITEMS.map((k) => (
            <li key={k} className="flex gap-3">
              <span className="mt-[11px] h-1.5 w-1.5 shrink-0 rounded-full bg-text-muted" aria-hidden="true" />
              <span>
                <Lead text={u[k]} />
              </span>
            </li>
          ))}
        </ul>
        <P_>{u.privNetNote}</P_>
      </Section>

      <Section id="storage" title={u.privStoreH}>
        <P_>{u.privStoreIntro}</P_>
        <ul className="mt-3 max-w-2xl space-y-1.5 text-[15px] leading-7 text-text-secondary">
          {["privStore1", "privStore2", "privStore3", "privStore4", "privStore5", "privStore6", "privStore7"].map((k) => (
            <li key={k} className="flex gap-3">
              <span className="mt-[11px] h-1.5 w-1.5 shrink-0 rounded-full bg-text-muted" aria-hidden="true" />
              <span>{u[k]}</span>
            </li>
          ))}
        </ul>
        <P_>{u.privStoreOutro}</P_>
        <StorageStatus ui={u} locale={locale} />
      </Section>

      <Section id="offline" title={u.privOfflineH}>
        <OfflineStatus ui={u} />
      </Section>

      <Section id="caps" title={u.privCapsH}>
        <P_>{u.privCapsDesc}</P_>
        <BrowserCaps ui={u} />
      </Section>

      <Section id="limits" title={u.privLimitsH}>
        <P_>{u.privLimits1}</P_>
        <P_>{u.privLimits2}</P_>
        <P_>{u.privLimits3}</P_>
      </Section>

      <p className="border-t border-border pt-6 text-[13px] text-text-secondary">
        {qBefore}
        <a {...mailLink(locale)} aria-label={u.emailMe} title={u.emailMe} className="mx-0.5 inline-flex h-6 w-6 translate-y-[3px] items-center justify-center rounded-md border border-border bg-surface-card text-text-primary hover:border-brand-primary/60 hover:text-brand-primary">
            <Mail size={13} aria-hidden="true" />
          </a>
        {qAfter}
      </p>
    </div>
  );
}
