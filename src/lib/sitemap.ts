// Sitemaps: /sitemap.xml is an index; each language has one child per group (/sitemaps/<locale>-pages.xml for
// home, categories, tags and site pages; /sitemaps/<locale>-tools.xml for tool pages; /sitemaps/<locale>-pairs.xml
// for the unit-pair pages that exist in that language), split into ...-2.xml if a
// file would pass the 50,000 URL / 50 MB limits. Separate groups let Search Console report coverage per section.
// Every URL carries hreflang alternates for all languages plus x-default, a lastmod derived from git (lastmod.ts)
// and, for tools with a social preview in public/og/, an image entry. Plain XML, no stylesheet (see HEAD).
import { existsSync } from "node:fs";
import { join } from "node:path";
import { LOCALE_CODES } from "./i18n";
import { SITE } from "./site";
import { hreflangs, pageUrl } from "./seo";
import { CATEGORIES, PACKS, TOOLS, toolsIn } from "./tools";
import { TAGS, toolsTagged } from "./tags";
import { fileLastmod, newest, toolLastmod } from "./lastmod";
import { UNIT_PAIRS } from "./unit-pairs";

const MAX_URLS = 45_000; // headroom under the 50,000 limit
const MAX_BYTES = 45 * 1024 * 1024; // headroom under the 50 MB (uncompressed) limit

/** Child sitemap groups, in index order. Add a group here (and tag its pages) to give it its own files. */
export const SITEMAP_GROUPS = ["pages", "tools", "pairs"] as const;
export type SitemapGroup = (typeof SITEMAP_GROUPS)[number];

/** `locales`: the languages the page exists in (default all); only those get a URL and an hreflang alternate. */
type Page = { path: string; group: SitemapGroup; lastmod?: string; image?: string; locales?: readonly string[] };

const APP = "src/app/[locale]";
const registry = (pack: string) => fileLastmod(`src/lib/registry/${pack}.ts`);
const packsOf = (slugs: string[]) => [...new Set(TOOLS.filter((t) => slugs.includes(t.slug)).map((t) => t.pack))];
/** Social preview image URL for a tool, only when scripts/gen-og.mjs has drawn one. */
const toolImage = (slug: string) => (existsSync(join(process.cwd(), "public", "og", `${slug}.jpg`)) ? `${SITE.url}/og/${slug}.jpg` : undefined);

let pagesCache: Page[] | null = null;

/**
 * Every indexable page path (same for every language). Utility pages (settings, start, bookmarks, offline) are
 * noindex and left out. Hub pages change when their page template or the registry lists that feed them change.
 */
export function indexablePages(): Page[] {
  if (pagesCache) return pagesCache;
  const allRegistry = newest(...PACKS.map((p) => registry(p.pack)));
  const tagRules = fileLastmod("src/lib/tags.ts");
  pagesCache = [
    { path: "", group: "pages", lastmod: newest(fileLastmod(`${APP}/page.tsx`), allRegistry) },
    ...["sponsor", "contact", "privacy"].map((p): Page => ({ path: `${p}/`, group: "pages", lastmod: fileLastmod(`${APP}/${p}/page.tsx`) })),
    // HTML sitemap: changes with its template, any registry (tool list) or the tag rules.
    { path: "sitemap/", group: "pages", lastmod: newest(fileLastmod(`${APP}/sitemap/page.tsx`), allRegistry, tagRules, fileLastmod("src/lib/unit-pairs.ts")) },
    ...CATEGORIES.map((c): Page => ({ path: `c/${c}/`, group: "pages", lastmod: newest(fileLastmod(`${APP}/c/[category]/page.tsx`), ...packsOf(toolsIn(c).map((t) => t.slug)).map(registry)) })),
    ...TAGS.map((t): Page => ({ path: `t/${t}/`, group: "pages", lastmod: newest(fileLastmod(`${APP}/t/[tag]/page.tsx`), tagRules, ...packsOf(toolsTagged(t).map((x) => x.slug)).map(registry)) })),
    ...TOOLS.map((t): Page => ({ path: `${t.slug}/`, group: "tools", lastmod: toolLastmod(t.slug), image: toolImage(t.slug) })),
    // Unit-pair pages (presets of a converter): only in their locales; they change with the pair list, the page
    // template or the converter they preset. They share the converter's social image.
    ...UNIT_PAIRS.map((p): Page => ({
      path: `${p.slug}/`,
      group: "pairs",
      locales: p.locales,
      lastmod: newest(fileLastmod("src/lib/unit-pairs.ts"), fileLastmod("src/lib/unit-pair-text.ts"), fileLastmod("src/components/UnitPairPage.tsx"), toolLastmod(p.base)),
      image: toolImage(p.base),
    })),
  ];
  return pagesCache;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function urlXml(locale: string, p: Page) {
  const alt = Object.entries(hreflangs(p.path, p.locales))
    .map(([l, href]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${esc(href)}"/>`)
    .join("");
  const img = p.image ? `<image:image><image:loc>${esc(p.image)}</image:loc></image:image>` : "";
  return `<url><loc>${esc(pageUrl(locale, p.path))}</loc>${p.lastmod ? `<lastmod>${p.lastmod}</lastmod>` : ""}${alt}${img}</url>`;
}

// No <?xml-stylesheet?>: browsers are removing XSLT (Chrome warns and newer versions drop it), which leaves a
// broken page. Plain XML shows the standard tree in every browser; people use the HTML sitemap (/<locale>/sitemap/).
const HEAD = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n`;
const TAIL = `\n</urlset>\n`;

type Child = { name: string; xml: string; lastmod?: string; count: number; locale: string; group: SitemapGroup };
let childCache: Child[] | null = null;

/** All child sitemaps, built once per build. Names: "<locale>-<group>.xml", then "<locale>-<group>-2.xml"... */
export function childSitemaps(): Child[] {
  if (childCache) return childCache;
  const pages = indexablePages();
  const out: Child[] = [];
  for (const locale of LOCALE_CODES) {
    for (const group of SITEMAP_GROUPS) {
      const base = `${locale}-${group}`;
      let part: string[] = [];
      let bytes = HEAD.length + TAIL.length;
      let lastmod: string | undefined;
      let n = 0;
      const flush = () => {
        if (!part.length) return;
        n++;
        out.push({ name: n > 1 ? `${base}-${n}.xml` : `${base}.xml`, xml: HEAD + part.join("\n") + TAIL, lastmod, count: part.length, locale, group });
        part = [];
        bytes = HEAD.length + TAIL.length;
        lastmod = undefined;
      };
      for (const p of pages) {
        if (p.group !== group || (p.locales && !p.locales.includes(locale))) continue;
        const u = urlXml(locale, p);
        const size = Buffer.byteLength(u) + 1;
        if (part.length >= MAX_URLS || bytes + size > MAX_BYTES) flush();
        part.push(u);
        bytes += size;
        lastmod = newest(lastmod, p.lastmod);
      }
      flush();
    }
  }
  childCache = out;
  return out;
}

export const sitemapUrl = (name: string) => `${SITE.url}/sitemaps/${name}`;

export function sitemapIndexXml() {
  const items = childSitemaps()
    .map((c) => `<sitemap><loc>${esc(sitemapUrl(c.name))}</loc>${c.lastmod ? `<lastmod>${c.lastmod}</lastmod>` : ""}</sitemap>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}\n</sitemapindex>\n`;
}

export const XML_HEADERS = { "Content-Type": "application/xml; charset=utf-8" };
