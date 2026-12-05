// Tool strings for one pack in one language (/<locale>/strings/<pack>.json), merged over English.
// Only the offline shell reads these: it renders a tool whose page was never saved, so it needs the text separately.
import { LOCALE_CODES, type Locale } from "@/lib/i18n";
import { getMessages } from "@/lib/messages";
import { PACKS } from "@/lib/tools";

export const dynamic = "force-static";
export const dynamicParams = false;
export function generateStaticParams() {
  return LOCALE_CODES.flatMap((locale) => PACKS.map(({ pack }) => ({ locale, file: `${pack}.json` })));
}

export async function GET(_: Request, { params }: { params: Promise<{ locale: string; file: string }> }) {
  const { locale, file } = await params;
  const m = await getMessages(locale as Locale);
  const pack = PACKS.find((p) => `${p.pack}.json` === file);
  const out: Record<string, unknown> = {};
  for (const slug of pack?.tools ?? []) if (m.tools[slug]) out[slug] = m.tools[slug];
  return Response.json(out);
}
