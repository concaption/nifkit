// The Start page: a calm, customizable new-tab page (see memory/features/start-page-and-bookmarks.md).
import { LOCALE_CODES, type Locale } from "@/lib/i18n";
import { getMessages } from "@/lib/messages";
import { ogImage, noindex, seo } from "@/lib/seo";
import StartPage from "@/components/start/StartPage";
import "./start.css";

type P = { params: Promise<{ locale: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return LOCALE_CODES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  const m = await getMessages(locale as Locale);
  const meta = seo(locale as Locale, "start/", m.ui.startTitle, m.ui.startDesc);
  // No page-specific preview image: share the home one.
  const img = ogImage("");
  // A personal, browser-stored page: useful to share, but not a search result.
  return noindex({ ...meta, openGraph: { ...meta.openGraph, images: [{ url: img, width: 1200, height: 630 }] }, twitter: { ...meta.twitter, images: [img] } });
}

export default async function Start({ params }: P) {
  const { locale } = await params;
  const m = await getMessages(locale as Locale);
  return <StartPage locale={locale} ui={m.ui as unknown as Record<string, string>} common={m.common as unknown as Record<string, string>} />;
}
