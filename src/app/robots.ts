import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

export const dynamic = "force-static";

// Everything public is crawlable. The offline shell and the per-language tool string packs are
// app plumbing (the shell is also noindex), so keep crawlers off them. The sitemap is an index of per-language files.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/*/offline/", "/*/strings/", "/offline.json"] },
    sitemap: `${SITE.url}/sitemap.xml`,
    host: SITE.url,
  };
}
