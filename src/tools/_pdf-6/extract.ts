// Collect positioned, styled text runs and link boxes from a pdf.js page (works in the browser and in node).
import { fontFlags, type LinkBox, type PageIn, type Run } from "./markdown";

type AnyPage = {
  getTextContent(): Promise<{ items: unknown[]; styles: Record<string, { fontFamily?: string }> }>;
  getOperatorList(): Promise<unknown>;
  getAnnotations(): Promise<{ subtype?: string; url?: string; rect?: number[] }[]>;
  commonObjs: { has(id: string): boolean; get(id: string): unknown };
  getViewport(o: { scale: number }): { viewBox: number[] };
};
type Item = { str: string; transform: number[]; width: number; fontName: string };

export async function pageInput(page: AnyPage): Promise<PageIn> {
  const tc = await page.getTextContent();
  // Real font names (for bold/italic/monospace) are only known after the fonts are loaded.
  const names = new Map<string, string>();
  try {
    await page.getOperatorList();
    for (const id of new Set((tc.items as Item[]).map((i) => i.fontName))) {
      if (id && page.commonObjs.has(id)) {
        const f = page.commonObjs.get(id) as { name?: string; loadedName?: string } | null;
        if (f?.name) names.set(id, f.name);
      }
    }
  } catch {
    /* style detection is optional */
  }
  const runs: Run[] = [];
  for (const it of tc.items as Item[]) {
    if (typeof it.str !== "string" || !it.transform) continue;
    const [a, b, , d, e, f] = it.transform;
    // Skip rotated or vertical text: it is rarely body content.
    if (Math.abs(b) > Math.abs(a) * 0.2 && it.str.trim()) continue;
    const size = Math.round(Math.hypot(a, b) * 10) / 10 || Math.abs(d) || 10;
    const fl = fontFlags(names.get(it.fontName), tc.styles[it.fontName]?.fontFamily);
    runs.push({ str: it.str, x: e, y: f, w: it.width, size, ...fl });
  }
  const links: LinkBox[] = [];
  try {
    for (const an of await page.getAnnotations()) {
      if (an.subtype === "Link" && an.url && an.rect) links.push({ x0: an.rect[0], y0: an.rect[1], x1: an.rect[2], y1: an.rect[3], url: an.url });
    }
  } catch {
    /* no annotations */
  }
  const vb = page.getViewport({ scale: 1 }).viewBox;
  return { runs, links, height: vb[3] - vb[1] };
}
