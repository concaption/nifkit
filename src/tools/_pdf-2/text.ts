// Text extraction with pdf.js, kept with enough layout info for word counts and HTML.
import { openPdfjs, yieldToUi } from "./util";

export type TextItem = { str: string; x: number; y: number; w: number; size: number; font: string; bold: boolean; italic: boolean; eol: boolean };
export type PageText = { n: number; width: number; height: number; items: TextItem[]; text: string };

/** `fonts` also loads each page's fonts so bold/italic can be detected (slower). */
export async function extractText(bytes: Uint8Array, onPage?: (n: number, total: number) => void, fonts = false): Promise<PageText[]> {
  const doc = await openPdfjs(bytes);
  const out: PageText[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    onPage?.(n, doc.numPages);
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    if (fonts) await page.getOperatorList();
    const tc = await page.getTextContent();
    const styles = tc.styles as Record<string, { fontFamily?: string }>;
    const items: TextItem[] = [];
    for (const it of tc.items) {
      if (!("str" in it)) continue;
      const [a, b, , , e, f] = it.transform as number[];
      const size = Math.hypot(a, b) || it.height || 0;
      // pdf.js font names are internal ids; the real name sits in the loaded font object.
      let font = styles[it.fontName]?.fontFamily ?? "";
      try {
        const obj = page.commonObjs.has(it.fontName) ? (page.commonObjs.get(it.fontName) as { name?: string }) : null;
        if (obj?.name) font = obj.name;
      } catch {
        /* not loaded */
      }
      items.push({ str: it.str, x: e, y: vp.height - f, w: it.width, size, font, bold: /bold|black|heavy|semibold/i.test(font), italic: /italic|oblique/i.test(font), eol: it.hasEOL });
    }
    const text = items.map((i) => i.str + (i.eol ? "\n" : "")).join("");
    out.push({ n, width: vp.width, height: vp.height, items, text });
    page.cleanup();
    if (n % 10 === 0) await yieldToUi();
  }
  await doc.destroy();
  return out;
}

const seg = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "word" }) : null;

/** Words in any script (Intl.Segmenter handles Chinese, Japanese, Thai). */
export function words(text: string): string[] {
  if (seg) {
    const out: string[] = [];
    for (const s of seg.segment(text)) if (s.isWordLike) out.push(s.segment);
    return out;
  }
  return text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? [];
}

export function sentences(text: string) {
  return (text.match(/[^.!?。！？]+[.!?。！？]+/g) ?? []).length + (/[^.!?。！？\s]\s*$/.test(text) ? 1 : 0);
}
