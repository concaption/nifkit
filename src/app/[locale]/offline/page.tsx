// The offline shell (see components/OfflineShell). Never indexed and not in the sitemap: the service worker
// serves it in place of pages that were not saved for offline use.
import { LOCALE_CODES, type Locale } from "@/lib/i18n";
import { getMessages } from "@/lib/messages";
import OfflineShell from "@/components/OfflineShell";

type P = { params: Promise<{ locale: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return LOCALE_CODES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  const m = await getMessages(locale as Locale);
  return { title: m.ui.offlineTitle, robots: { index: false, follow: false } };
}

export default async function OfflinePage({ params }: P) {
  const { locale } = await params;
  const m = await getMessages(locale as Locale);
  const ui = m.ui as unknown as Record<string, string>;
  const pick = ["offlineTitle", "offlineNotSaved", "offlineRetry", "offlineTurnOn", "offlineNeedsNetwork", "allTools"];
  return <OfflineShell locale={locale} ui={Object.fromEntries(pick.map((k) => [k, ui[k]]))} common={m.common} />;
}
