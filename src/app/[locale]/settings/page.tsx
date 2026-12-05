import { LOCALE_CODES, type Locale } from "@/lib/i18n";
import { getMessages } from "@/lib/messages";
import { seo } from "@/lib/seo";
import SettingsPanel from "@/components/SettingsPanel";

type P = { params: Promise<{ locale: string }> };

export const dynamicParams = false;
export function generateStaticParams() {
  return LOCALE_CODES.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: P) {
  const { locale } = await params;
  const m = await getMessages(locale as Locale);
  return { ...seo(locale as Locale, "settings/", m.ui.settings, m.ui.settingsDesc), robots: { index: false } };
}

export default async function SettingsPage({ params }: P) {
  const { locale } = await params;
  const m = await getMessages(locale as Locale);
  return (
    <div className="mx-auto max-w-3xl">
      <div className="pt-10 sm:pt-14">
        <h1 className="text-[30px] font-semibold leading-9 tracking-tight text-text-primary">{m.ui.settings}</h1>
        <p className="mt-2 text-[15px] text-text-secondary">{m.ui.settingsDesc}</p>
      </div>
      <SettingsPanel clearLabel={m.common.clear} ui={m.ui as unknown as Record<string, string>} locale={locale as Locale} paletteNames={m.ui.palettes as unknown as Record<string, string>} />
    </div>
  );
}
