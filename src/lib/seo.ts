import type { Metadata } from "next";
import { LOCALE_CODES, type Locale } from "./i18n";
import { SITE } from "./site";

/** Social preview image for a page path (built by scripts/gen-og.mjs into public/og/). */
export function ogImage(path: string) {
  const p = path.replace(/\/$/, "");
  const name = !p ? "home" : p.startsWith("c/") ? `c-${p.slice(2)}` : p.startsWith("t/") ? `t-${p.slice(2)}` : p;
  return `${SITE.url}/og/${name}.jpg`;
}

// path is everything after the locale, e.g. "" or "merge-pdf/".
export function seo(locale: Locale, path: string, title: string, description: string): Metadata {
  const languages: Record<string, string> = {};
  for (const l of LOCALE_CODES) languages[l] = `${SITE.url}/${l}/${path}`;
  languages["x-default"] = `${SITE.url}/en/${path}`;
  return {
    title,
    description,
    metadataBase: new URL(SITE.url),
    alternates: { canonical: `${SITE.url}/${locale}/${path}`, languages },
    openGraph: { title, description, siteName: SITE.name, locale, type: "website", url: `${SITE.url}/${locale}/${path}`, images: [{ url: ogImage(path), width: 1200, height: 630, alt: title }] },
    twitter: { card: "summary_large_image", title, description, images: [ogImage(path)] },
  };
}
