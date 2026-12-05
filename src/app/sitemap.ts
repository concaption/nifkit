import type { MetadataRoute } from "next";
import { LOCALE_CODES } from "@/lib/i18n";
import { SITE } from "@/lib/site";
import { CATEGORIES, TOOLS } from "@/lib/tools";
import { TAGS } from "@/lib/tags";

export const dynamic = "force-static";

/**
 * Every indexable page in every language. Each entry lists all its language versions plus x-default (English),
 * as Google asks for hreflang in sitemaps. About 5,300 URLs, well under the 50,000 / 50 MB limit.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ["", "start/", "bookmarks/", "sponsor/", "contact/", "privacy/", ...CATEGORIES.map((c) => `c/${c}/`), ...TAGS.map((t) => `t/${t}/`), ...TOOLS.map((t) => `${t.slug}/`)];
  const lastModified = new Date();
  return paths.flatMap((p) => {
    const languages: Record<string, string> = Object.fromEntries(LOCALE_CODES.map((l) => [l, `${SITE.url}/${l}/${p}`]));
    languages["x-default"] = `${SITE.url}/en/${p}`;
    return LOCALE_CODES.map((l) => ({
      url: `${SITE.url}/${l}/${p}`,
      lastModified,
      changeFrequency: p ? ("monthly" as const) : ("weekly" as const),
      priority: !p ? 1 : p.startsWith("c/") ? 0.8 : p.startsWith("t/") ? 0.5 : ["start/", "bookmarks/", "sponsor/", "contact/", "privacy/"].includes(p) ? 0.3 : 0.7,
      alternates: { languages },
    }));
  });
}
