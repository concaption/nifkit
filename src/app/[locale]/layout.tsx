import Analytics from "@/components/Analytics";
import "../globals.css";
import { Inter } from "next/font/google";
import { notFound } from "next/navigation";
import { LOCALE_CODES, isLocale, localeDir } from "@/lib/i18n";
import { getMessages } from "@/lib/messages";
import { SITE } from "@/lib/site";
import * as Icons from "@/components/icons";
import type { IconComponent } from "@/components/icons";
import Header from "@/components/Header";
import NavMemory from "@/components/NavMemory";
import { UiProvider } from "@/components/UiProvider";
import { PickerUiProvider } from "@/components/ui/picker-ui";
import AppInstall from "@/components/AppInstall";
import MailHandler from "@/components/MailHandler";
import { mailLink } from "@/lib/mail";
import Feedback from "@/components/Feedback";
import { feedbackUi } from "@/lib/feedback-ui";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter", display: "swap" });

export const metadata = {
  title: { template: `%s | ${SITE.name}`, default: SITE.name },
  appleWebApp: { capable: true, title: SITE.name, statusBarStyle: "default" as const },
};
export const viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export const dynamicParams = false;
export function generateStaticParams() {
  return LOCALE_CODES.map((locale) => ({ locale }));
}

// Runs before paint so the saved theme never flashes.
const themeScript = `try{var t=localStorage.getItem("theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark");var p=localStorage.getItem("palette");if(p&&p!=="orange")document.documentElement.dataset.palette=p;var y=localStorage.getItem("nifkit:style"),f=localStorage.getItem("nifkit:font");if(y)document.documentElement.dataset.style=y;if(f)document.documentElement.dataset.font=f;var z=JSON.parse(localStorage.getItem("nifkit:zen")||"[]"),s=location.pathname.split("/")[2];if(s&&z.indexOf(s)>-1)document.documentElement.dataset.zen=""}catch(e){}`;

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const m = await getMessages(locale);
  return (
    <html lang={locale} dir={localeDir(locale)} className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh">
        <UiProvider ui={{ addFavourite: m.ui.addFavourite, removeFavourite: m.ui.removeFavourite, web: m.tags.web, cloud: m.tags.cloud, paid: m.tags.paid }}>
        <PickerUiProvider locale={locale} strings={m.ui.picker}>
        <Header locale={locale} ui={m.ui} />
        <NavMemory locale={locale} />
        <div className="zen-main mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">{children}</div>
        <footer className="zen-hide border-t border-border">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-6 text-[12px] text-text-secondary sm:px-6">
            <div className="flex flex-wrap items-center gap-x-4">
              <span>© {new Date().getFullYear()} {SITE.name}</span>
              <a href={`/${locale}/privacy/`} className="inline-block py-1.5 hover:text-text-primary hover:underline">
                {m.ui.privacy}
              </a>
              <a href={`/${locale}/contact/`} className="inline-block py-1.5 hover:text-text-primary hover:underline">
                {m.ui.contact}
              </a>
              <a href={`/${locale}/start/`} className="inline-block py-1.5 hover:text-text-primary hover:underline">
                {m.ui.startLink}
              </a>
              <a href={`/${locale}/bookmarks/`} className="inline-block py-1.5 hover:text-text-primary hover:underline">
                {m.ui.bmTitle}
              </a>
              <a href={`/${locale}/settings/`} className="inline-block py-1.5 hover:text-text-primary hover:underline">
                {m.ui.settings}
              </a>
              <a href={`/${locale}/sponsor/`} className="inline-block py-1.5 hover:text-text-primary hover:underline">
                {m.ui.becomeSponsor}
              </a>
            </div>
            <div className="flex items-center gap-2">
            <AppInstall label={m.ui.installApp} />
            <Feedback locale={locale} ui={feedbackUi(m.ui as unknown as Record<string, string>)} />
            <nav className="flex items-center gap-1" aria-label="Social">
              {SITE.social.map((s) => {
                const Icon = (Icons as unknown as Record<string, IconComponent>)[s.icon];
                return (
                  <a key={s.href} href={s.href} target="_blank" rel="noopener noreferrer me" aria-label={s.name} title={s.name} className="grid h-8 w-8 place-items-center rounded-lg text-text-secondary transition-colors hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none">
                    <Icon size={16} aria-hidden="true" />
                  </a>
                );
              })}
              <a {...mailLink(locale)} aria-label={m.ui.emailMe} title={m.ui.emailMe} className="grid h-8 w-8 place-items-center rounded-lg text-text-secondary transition-colors hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none">
                <Icons.Mail size={16} aria-hidden="true" />
              </a>
            </nav>
            </div>
          </div>
        </footer>
        <MailHandler />
        <Analytics locale={locale} />
        </PickerUiProvider>
        </UiProvider>
      </body>
    </html>
  );
}
