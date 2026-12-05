// Child sitemaps (/sitemaps/<locale>.xml): one language's indexable pages with hreflang alternates and git lastmod.
import { XML_HEADERS, childSitemaps } from "@/lib/sitemap";

export const dynamic = "force-static";
export const dynamicParams = false;
export function generateStaticParams() {
  return childSitemaps().map((c) => ({ file: c.name }));
}

export async function GET(_: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const child = childSitemaps().find((c) => c.name === file);
  if (!child) return new Response("Not found", { status: 404 });
  return new Response(child.xml, { headers: XML_HEADERS });
}
