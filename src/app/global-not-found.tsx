// The site-wide 404 (Next 15.5 `experimental.globalNotFound`). There is no top-level app/layout.tsx (the root
// layouts are (root)/layout.tsx and [locale]/layout.tsx), so this file renders its own <html>/<body>. The static
// export writes it to out/404.html, which the host serves with status 404 for any missing path.
// It is one file for every language: the HTML holds English, and NotFound (client) switches to the URL's locale.
import type { Metadata } from "next";
import "./globals.css";
import { Inter } from "next/font/google";
import NotFound from "@/components/NotFound";
import { LOCALES } from "@/lib/i18n";
import { getMessages, toolMsg } from "@/lib/messages";
import { NOT_FOUND_UI, type NotFoundUi } from "@/lib/not-found";
import { SITE } from "@/lib/site";
import { themeScript } from "@/lib/theme-script";
import { CATEGORIES, toolsIn } from "@/lib/tools";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: `Page not found | ${SITE.name}`,
  description: `This page does not exist. Search the free browser tools on ${SITE.name} instead.`,
  robots: { index: false, follow: true },
};

// Set <html lang dir> before paint: the URL's locale, else the browser's languages, else English.
const langScript = `(function(){try{var L=${JSON.stringify(LOCALES.map((l) => l.code))},R=${JSON.stringify(LOCALES.filter((l) => l.dir === "rtl").map((l) => l.code))},s=(location.pathname.split("/")[1]||"").toLowerCase(),l=L.indexOf(s)>-1?s:"";if(!l){var n=navigator.languages||[navigator.language];for(var i=0;i<n.length&&!l;i++){var c=String(n[i]||"").toLowerCase().split("-")[0];if(L.indexOf(c)>-1)l=c}}l=l||"en";var d=document.documentElement;d.lang=l;d.dir=R.indexOf(l)>-1?"rtl":"ltr"}catch(e){}})()`;

/** The most popular tool of each of the biggest categories (same pick as the home page). */
const POPULAR = [...CATEGORIES]
  .sort((a, b) => toolsIn(b).length - toolsIn(a).length)
  .slice(0, 8)
  .map((c) => toolsIn(c)[0])
  .filter(Boolean);

export default async function GlobalNotFound() {
  const m = await getMessages("en");
  const ui = m.ui as unknown as Record<string, string>;
  const en = Object.fromEntries(NOT_FOUND_UI.map((k) => [k, ui[k] ?? ""])) as NotFoundUi;
  const popular = POPULAR.map((t) => ({ slug: t.slug, category: t.category, name: toolMsg(m, t.slug).name }));
  const categories = CATEGORIES.map((c) => ({ id: c, name: m.categories[c].name, count: toolsIn(c).length }));
  return (
    <html lang="en" dir="ltr" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript + ";" + langScript }} />
      </head>
      <body className="min-h-dvh">
        <NotFound en={en} popular={popular} categories={categories} siteName={SITE.name} standalone />
      </body>
    </html>
  );
}
