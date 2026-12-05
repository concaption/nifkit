// In-app 404 for a notFound() raised under /[locale]/ (rare: every dynamic segment has dynamicParams = false, so
// unknown URLs never reach the app and the host serves out/404.html from src/app/global-not-found.tsx instead).
// Same experience as that page, inside the normal header and footer. not-found files get no params, so the strings
// start in English and NotFound switches to the URL's locale in the browser.
import NotFound from "@/components/NotFound";
import { getMessages, toolMsg } from "@/lib/messages";
import { NOT_FOUND_UI, type NotFoundUi } from "@/lib/not-found";
import { SITE } from "@/lib/site";
import { CATEGORIES, toolsIn } from "@/lib/tools";

const POPULAR = [...CATEGORIES]
  .sort((a, b) => toolsIn(b).length - toolsIn(a).length)
  .slice(0, 8)
  .map((c) => toolsIn(c)[0])
  .filter(Boolean);

export default async function LocaleNotFound() {
  const m = await getMessages("en");
  const ui = m.ui as unknown as Record<string, string>;
  const en = Object.fromEntries(NOT_FOUND_UI.map((k) => [k, ui[k] ?? ""])) as NotFoundUi;
  const popular = POPULAR.map((t) => ({ slug: t.slug, category: t.category, name: toolMsg(m, t.slug).name }));
  const categories = CATEGORIES.map((c) => ({ id: c, name: m.categories[c].name, count: toolsIn(c).length }));
  return <NotFound en={en} popular={popular} categories={categories} siteName={SITE.name} />;
}
