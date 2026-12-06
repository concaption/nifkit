import Analytics from "@/components/Analytics";
import KeyPageBoundary from "@/components/KeyPageBoundary";
import IconStyleSync from "@/components/IconStyleSync";
import FavDelegate from "@/components/FavDelegate";
import "../globals.css";
import { Inter } from "next/font/google";
import { notFound } from "next/navigation";
import { LOCALE_CODES, isLocale, localeDir } from "@/lib/i18n";
import { getMessages } from "@/lib/messages";
import { SITE } from "@/lib/site";
import Header from "@/components/Header";
import NavMemory from "@/components/NavMemory";
import { UiProvider } from "@/components/UiProvider";
import { PickerUiProvider } from "@/components/ui/picker-ui";
import MailHandler from "@/components/MailHandler";
import SiteFooter from "@/components/SiteFooter";
import { themeScript } from "@/lib/theme-script";

// `subsets` only picks which files are preloaded; every Inter subset stays in the CSS with its unicode-range and loads
// when a page uses those characters. Preload just basic Latin (48 KB): latin-ext (85 KB) is only needed by Polish.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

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
        <UiProvider ui={{ addFavourite: m.ui.addFavourite, removeFavourite: m.ui.removeFavourite, web: m.tags.web, cloud: m.tags.cloud, paid: m.tags.paid, deviceOnly: m.ui.deviceOnly, deviceBest: m.ui.deviceBest }}>
        <PickerUiProvider locale={locale} strings={m.ui.picker}>
        <Header locale={locale} ui={m.ui} />
        <NavMemory locale={locale} />
        <div className="zen-main mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">{children}</div>
        <SiteFooter locale={locale} m={m} />
        <MailHandler />
        <KeyPageBoundary />
        <IconStyleSync />
        <FavDelegate />
        <Analytics locale={locale} />
        </PickerUiProvider>
        </UiProvider>
      </body>
    </html>
  );
}
