import type { Metadata } from "next";
import { LOCALE_CODES, type Locale } from "./i18n";
import { SITE } from "./site";

/**
 * Site pages that scripts/gen-og.mjs does not draw a card for; they share the home card. gen-og draws only home,
 * categories (c-*), tags (t-*) and tools. Remove a page here once gen-og draws its own card.
 */
const OG_HOME_PAGES = new Set(["start", "settings", "sponsor", "privacy", "sitemap", "bookmarks", "contact", "offline"]);

/** Social preview image for a page path (built by scripts/gen-og.mjs into public/og/). */
export function ogImage(path: string) {
  const p = path.replace(/\/$/, "");
  const name = !p || OG_HOME_PAGES.has(p) ? "home" : p.startsWith("c/") ? `c-${p.slice(2)}` : p.startsWith("t/") ? `t-${p.slice(2)}` : p.includes("/") ? "home" : p;
  return `${SITE.url}/og/${name}.jpg`;
}

/** Absolute URL of a page: `path` is everything after the locale, e.g. "" or "merge-pdf/". */
export const pageUrl = (locale: string, path: string) => `${SITE.url}/${locale}/${path}`;

/**
 * hreflang map for a path: every locale (or only `locales`, for pages that exist in some languages, such as the
 * unit-pair pages) plus x-default (English). Shared by page metadata and the sitemaps.
 */
export function hreflangs(path: string, locales: readonly string[] = LOCALE_CODES): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const l of locales) languages[l] = pageUrl(l, path);
  languages["x-default"] = pageUrl("en", path);
  return languages;
}

// path is everything after the locale, e.g. "" or "merge-pdf/".
// opts.locales: the languages this page exists in (default all); opts.ogPath: borrow another page's social image.
export function seo(locale: Locale, path: string, title: string, description: string, opts: { locales?: readonly string[]; ogPath?: string } = {}): Metadata {
  const url = pageUrl(locale, path);
  const img = ogImage(opts.ogPath ?? path);
  return {
    title,
    description,
    metadataBase: new URL(SITE.url),
    alternates: { canonical: url, languages: hreflangs(path, opts.locales) },
    openGraph: { title, description, siteName: SITE.name, locale, type: "website", url, images: [{ url: img, width: 1200, height: 630, alt: title }] },
    twitter: { card: "summary_large_image", title, description, images: [img] },
  };
}

/**
 * Utility pages (settings, bookmarks, start, offline): keep them out of the index but let crawlers follow their
 * links. hreflang alternates are dropped too, since they would point search engines at pages we ask them to skip.
 */
export function noindex(meta: Metadata): Metadata {
  return { ...meta, alternates: undefined, robots: { index: false, follow: true } };
}

// ---------------------------------------------------------------------------------------------------------------
// Meta descriptions

/** Visible width of a string in "Latin character" units: CJK and Hangul glyphs are about twice as wide. */
export function textWidth(s: string) {
  let w = 0;
  for (const ch of s) w += /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/.test(ch) ? 2 : 1;
  return w;
}

export const META_MIN = 120;
export const META_MAX = 160;

const fullStop = (s: string) => (/[.!?。！？।]$/.test(s.trim()) ? s.trim() : `${s.trim()}${/[　-鿿＀-￯]$/.test(s.trim()) ? "。" : "."}`);
const joiner = (s: string) => (/[　-鿿＀-￯]$/.test(s) ? "" : " ");

/**
 * A search-result description in the 120-160 width band (CJK counted double, see textWidth).
 * - Too long: cut at the last sentence end that still leaves at least META_MIN, else at a word boundary with an ellipsis.
 * - Too short: append the given localized suffixes, in order, while each one still fits under META_MAX.
 * Suffixes must be true for the page (the caller picks them, e.g. the privacy line only for local tools).
 */
export function metaDescription(desc: string, suffixes: string[] = []) {
  let out = desc.trim();
  if (textWidth(out) > META_MAX) {
    const chars = [...out];
    let cut = "";
    let w = 0;
    for (const ch of chars) {
      if (w + textWidth(ch) > META_MAX - 1) break;
      w += textWidth(ch);
      cut += ch;
    }
    const sentence = Math.max(...[". ", "! ", "? ", "。", "！", "？", "। "].map((p) => cut.lastIndexOf(p)));
    if (sentence > 0 && textWidth(cut.slice(0, sentence + 1)) >= META_MIN) return cut.slice(0, sentence + 1).trim();
    const space = cut.lastIndexOf(" ");
    return `${(space > cut.length * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.\-]+$/, "")}…`;
  }
  for (const s of suffixes) {
    if (textWidth(out) >= META_MIN) break;
    if (!s) continue;
    const next = `${fullStop(out)}${joiner(fullStop(out))}${fullStop(s)}`;
    if (textWidth(next) <= META_MAX) out = next;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Structured data (JSON-LD). Each page emits ONE script holding an @graph; build it with jsonLd(...nodes).

type Node = Record<string, unknown>;
const ORG_ID = `${SITE.url}/#org`;
const siteId = (locale: string) => `${SITE.url}/${locale}/#website`;

/** The single JSON-LD payload for a page, escaped for safe inlining in a <script> tag. */
export function jsonLd(...nodes: (Node | null | undefined | false)[]) {
  return JSON.stringify({ "@context": "https://schema.org", "@graph": nodes.filter(Boolean) }).replace(/</g, "\\u003c");
}

/** Organization (full on the home page, a compact reference elsewhere). */
export function orgNode(full = false): Node {
  return full
    ? { "@type": "Organization", "@id": ORG_ID, name: SITE.name, url: SITE.url, logo: { "@type": "ImageObject", url: `${SITE.url}/icons/icon-512.png`, width: 512, height: 512 }, sameAs: SITE.social.map((s) => s.href) }
    : { "@type": "Organization", "@id": ORG_ID, name: SITE.name, url: SITE.url, logo: `${SITE.url}/icons/icon-512.png` };
}

/**
 * WebSite for a language. `search` adds a SearchAction: only pass it where /<locale>/?q= really filters
 * (the home page directory reads ?q on load, see ToolDirectory).
 */
export function websiteNode(locale: string, opts: { description?: string; search?: boolean } = {}): Node {
  return {
    "@type": "WebSite",
    "@id": siteId(locale),
    name: SITE.name,
    url: pageUrl(locale, ""),
    inLanguage: locale,
    ...(opts.description ? { description: opts.description } : {}),
    publisher: { "@id": ORG_ID },
    ...(opts.search ? { potentialAction: { "@type": "SearchAction", target: { "@type": "EntryPoint", urlTemplate: `${pageUrl(locale, "")}?q={search_term_string}` }, "query-input": "required name=search_term_string" } } : {}),
  };
}

/** BreadcrumbList from [name, absolute url] pairs, root first. */
export function breadcrumbNode(items: [string, string][]): Node {
  return { "@type": "BreadcrumbList", itemListElement: items.map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })) };
}

/** FAQPage. Only for questions and answers that are visible on the page. */
export function faqNode(items: { q: string; a: string }[]): Node {
  return { "@type": "FAQPage", mainEntity: items.map((x) => ({ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: x.a } })) };
}

const APP_CATEGORY: Record<string, string> = {
  developer: "DeveloperApplication",
  design: "DesignApplication",
  media: "MultimediaApplication",
  image: "MultimediaApplication",
  business: "BusinessApplication",
  security: "SecurityApplication",
  editors: "DesignApplication",
};

/** A tool page: a free web app that runs in any browser. */
export function toolNode(o: { locale: string; slug: string; name: string; description: string; category: string; free: boolean }): Node {
  const url = pageUrl(o.locale, `${o.slug}/`);
  return {
    "@type": "WebApplication",
    "@id": `${url}#app`,
    name: o.name,
    description: o.description,
    url,
    image: ogImage(`${o.slug}/`),
    inLanguage: o.locale,
    applicationCategory: APP_CATEGORY[o.category] ?? "UtilitiesApplication",
    operatingSystem: "Any",
    browserRequirements: "Requires JavaScript",
    isAccessibleForFree: o.free,
    ...(o.free ? { offers: { "@type": "Offer", price: "0", priceCurrency: "USD" } } : {}),
    isPartOf: { "@id": siteId(o.locale) },
    publisher: { "@id": ORG_ID },
  };
}

/** Cap on ItemList entries so pages like the "free" tag (every tool) keep their JSON-LD small. */
const MAX_LIST = 100;

/** A category or tag page: the tools it shows, in page order (first MAX_LIST; numberOfItems is the full count). */
export function collectionNode(o: { locale: string; path: string; name: string; description: string; items: { slug: string; name: string }[] }): Node {
  const url = pageUrl(o.locale, o.path);
  return {
    "@type": "CollectionPage",
    "@id": url,
    name: o.name,
    description: o.description,
    url,
    inLanguage: o.locale,
    isPartOf: { "@id": siteId(o.locale) },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: o.items.length,
      itemListElement: o.items.slice(0, MAX_LIST).map((t, i) => ({ "@type": "ListItem", position: i + 1, url: pageUrl(o.locale, `${t.slug}/`), name: t.name })),
    },
  };
}
