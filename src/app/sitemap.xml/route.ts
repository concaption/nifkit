// Sitemap index: points at one child sitemap per language (src/app/sitemaps/[file]). Built by src/lib/sitemap.ts.
import { XML_HEADERS, sitemapIndexXml } from "@/lib/sitemap";

export const dynamic = "force-static";

export function GET() {
  return new Response(sitemapIndexXml(), { headers: XML_HEADERS });
}
