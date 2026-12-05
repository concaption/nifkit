// A tiny document layout engine shared by the business-2 document tools (resume, cover letter, proposal).
// A document is a list of blocks; layout() turns it into absolutely positioned items per page, using a
// pluggable text measurer. The same items are drawn as SVG (preview + print) and as a real PDF (pdf-lib),
// so what you see is what you download. All units are PDF points (1/72 inch).

export type Font = "sans" | "serif";
export type Align = "start" | "center" | "end";
export type Run = { text: string; bold?: boolean; italic?: boolean; color?: string };
type Space = { mt?: number; mb?: number };

export type Block =
  | ({ k: "text"; runs: Run[]; size: number; color?: string; align?: Align; lh?: number; bold?: boolean; italic?: boolean; keep?: number } & Space)
  | ({ k: "row"; left: Run[]; right: Run[]; size: number; color?: string; rightColor?: string; bold?: boolean } & Space)
  | ({ k: "bullets"; items: Run[][]; size: number; color?: string; lh?: number; indent?: number } & Space)
  | ({ k: "rule"; color: string; w?: number } & Space)
  | { k: "space"; h: number }
  | { k: "break" }
  | ({ k: "table"; cols: { w: number; align?: Align }[]; head?: string[]; rows: string[][]; size: number; headBg?: string; headColor?: string; line?: string; strong?: number[]; color?: string } & Space)
  | ({ k: "sig"; labels: string[]; size: number; color?: string } & Space);

export type Region = { blocks: Block[]; bg?: string; pad?: number };
export type Doc = {
  paper: "a4" | "letter";
  font: Font;
  margin: number;
  /** Full-width band at the top of page 1 (for banner headers). */
  top?: Region;
  /** Optional side column on every page. */
  side?: Region & { width: number; at: "start" | "end" };
  main: Block[];
  /** Small page numbers at the bottom from page 2 on. */
  pageNumbers?: boolean;
};

export type TextItem = { t: "text"; x: number; y: number; text: string; size: number; bold: boolean; italic: boolean; color: string; font: Font };
export type Item = TextItem | { t: "rect"; x: number; y: number; w: number; h: number; fill: string } | { t: "line"; x1: number; y1: number; x2: number; y2: number; color: string; w: number };
export type Page = { w: number; h: number; items: Item[] };

export type Measure = (text: string, size: number, bold: boolean, italic: boolean, font: Font) => number;

export const PAPER = { a4: { w: 595.28, h: 841.89 }, letter: { w: 612, h: 792 } };

const INK = "#111827";

/** Canvas-based measurer. Arial and Times New Roman share Helvetica's and Times' metrics, so the PDF matches. */
export function canvasMeasure(): Measure {
  const cv = typeof document !== "undefined" ? document.createElement("canvas") : null;
  const x = cv?.getContext("2d") ?? null;
  const cache = new Map<string, number>();
  return (text, size, bold, italic, font) => {
    if (!x) return text.length * size * 0.5;
    const key = `${font}${bold ? 1 : 0}${italic ? 1 : 0}${text}`;
    let w = cache.get(key);
    if (w === undefined) {
      x.font = `${italic ? "italic " : ""}${bold ? "bold " : ""}100px ${font === "serif" ? FAMILY.serif : FAMILY.sans}`;
      w = x.measureText(text).width / 100;
      if (cache.size > 20000) cache.clear();
      cache.set(key, w);
    }
    return w * size;
  };
}

export const FAMILY = {
  sans: "Arial, Helvetica, 'Liberation Sans', 'Nimbus Sans', sans-serif",
  serif: "'Times New Roman', Times, 'Liberation Serif', 'Nimbus Roman', serif",
};

type Seg = { text: string; bold: boolean; italic: boolean; color: string; w: number };

export function layout(doc: Doc, measure: Measure): Page[] {
  const { w: W, h: H } = PAPER[doc.paper];
  const M = doc.margin;
  const pages: Page[] = [];
  const font = doc.font;

  const side = doc.side;
  const sideW = side ? side.width : 0;
  const sideX = side ? (side.at === "start" ? 0 : W - sideW) : 0;
  const mainX = side && side.at === "start" ? sideW + M * 0.8 : M;
  const mainW = side ? W - sideW - M * 0.8 - M : W - 2 * M;

  const newPage = () => {
    const p: Page = { w: W, h: H, items: [] };
    if (side?.bg) p.items.push({ t: "rect", x: sideX, y: 0, w: sideW, h: H, fill: side.bg });
    pages.push(p);
    return p;
  };
  newPage();

  /** Splits runs into words (keeping spaces attached) with their widths. */
  const words = (runs: Run[], size: number, base: { bold?: boolean; italic?: boolean; color?: string }) => {
    const out: Seg[] = [];
    for (const r of runs) {
      const bold = r.bold ?? base.bold ?? false;
      const italic = r.italic ?? base.italic ?? false;
      const color = r.color ?? base.color ?? INK;
      for (const part of r.text.replace(/\t/g, "    ").split(/(\n)/)) {
        if (part === "\n") {
          out.push({ text: "\n", bold, italic, color, w: 0 });
          continue;
        }
        for (const wd of part.match(/\S+\s*|\s+/g) ?? []) out.push({ text: wd, bold, italic, color, w: measure(wd, size, bold, italic, font) });
      }
    }
    return out;
  };

  /** Greedy line breaking. Long words are hard-broken. */
  const wrap = (segs: Seg[], max: number, size: number): Seg[][] => {
    const lines: Seg[][] = [];
    let cur: Seg[] = [];
    let cw = 0;
    const trimW = (s: Seg) => measure(s.text.trimEnd(), size, s.bold, s.italic, font);
    for (let s of segs) {
      if (s.text === "\n") {
        lines.push(cur);
        cur = [];
        cw = 0;
        continue;
      }
      if (cur.length && cw + trimW(s) > max) {
        lines.push(cur);
        cur = [];
        cw = 0;
        if (!s.text.trim()) continue;
      }
      while (trimW(s) > max && s.text.trim().length > 1) {
        // Hard-break a word wider than the line.
        let k = s.text.length - 1;
        while (k > 1 && measure(s.text.slice(0, k), size, s.bold, s.italic, font) > max) k--;
        const head = { ...s, text: s.text.slice(0, k) };
        head.w = measure(head.text, size, s.bold, s.italic, font);
        lines.push([head]);
        s = { ...s, text: s.text.slice(k) };
        s.w = measure(s.text, size, s.bold, s.italic, font);
      }
      cur.push(s);
      cw += s.w;
    }
    if (cur.length) lines.push(cur);
    return lines;
  };

  const lineWidth = (ln: Seg[], size: number) => {
    if (!ln.length) return 0;
    const last = ln[ln.length - 1];
    return ln.slice(0, -1).reduce((acc, x) => acc + x.w, 0) + measure(last.text.trimEnd(), size, last.bold, last.italic, font);
  };

  const flow = (blocks: Block[], x0: number, width: number, yStart: number, yTopNext: number, startPage: number) => {
    let pi = startPage;
    let y = yStart;
    const bottom = H - M;
    const page = () => {
      while (pages.length <= pi) newPage();
      return pages[pi];
    };
    const ensure = (h: number) => {
      if (y + h > bottom && y > yTopNext + 1) {
        pi++;
        y = yTopNext;
        page();
      }
    };
    const drawLine = (ln: Seg[], x: number, base: number, size: number, align: Align, max: number) => {
      const lw = lineWidth(ln, size);
      let cx = align === "center" ? x + (max - lw) / 2 : align === "end" ? x + max - lw : x;
      // Consecutive words with the same style become one text item (smaller output, better copy/paste).
      let run: TextItem | null = null;
      for (const s of ln) {
        if (run && run.bold === s.bold && run.italic === s.italic && run.color === s.color) run.text += s.text;
        else {
          if (run && run.text.trim()) page().items.push({ ...run, text: run.text.trimEnd() });
          run = { t: "text", x: cx, y: base, text: s.text, size, bold: s.bold, italic: s.italic, color: s.color, font };
        }
        cx += s.w;
      }
      if (run && run.text.trim()) page().items.push({ ...run, text: run.text.trimEnd() });
    };

    for (const b of blocks) {
      if (b.k === "space") {
        y += b.h;
        continue;
      }
      if (b.k === "break") {
        pi++;
        y = yTopNext;
        page();
        continue;
      }
      y += b.mt ?? 0;
      if (b.k === "rule") {
        ensure(4);
        const w = b.w ?? 0.75;
        page().items.push({ t: "line", x1: x0, y1: y, x2: x0 + width, y2: y, color: b.color, w });
        y += w + (b.mb ?? 0);
        continue;
      }
      if (b.k === "text") {
        const lh = b.size * (b.lh ?? 1.3);
        const lines = wrap(words(b.runs, b.size, b), width, b.size);
        if (b.keep) ensure(Math.min(b.keep + lh * lines.length, bottom - yTopNext));
        for (const ln of lines) {
          ensure(lh);
          drawLine(ln, x0, y + b.size * 0.95, b.size, b.align ?? "start", width);
          y += lh;
        }
        y += b.mb ?? 0;
        continue;
      }
      if (b.k === "row") {
        const lh = b.size * 1.3;
        const right = words(b.right, b.size, { color: b.rightColor ?? b.color });
        const rw = right.reduce((s, x) => s + x.w, 0);
        const left = wrap(words(b.left, b.size, b), Math.max(40, width - rw - 12), b.size);
        ensure(lh * Math.min(2, left.length) + 14);
        left.forEach((ln, i) => {
          ensure(lh);
          drawLine(ln, x0, y + b.size * 0.95, b.size, "start", width);
          if (i === 0 && right.length) drawLine(right, x0, y + b.size * 0.95, b.size, "end", width);
          y += lh;
        });
        if (!left.length && right.length) {
          drawLine(right, x0, y + b.size * 0.95, b.size, "end", width);
          y += lh;
        }
        y += b.mb ?? 0;
        continue;
      }
      if (b.k === "bullets") {
        const lh = b.size * (b.lh ?? 1.35);
        const ind = b.indent ?? b.size * 1.1;
        for (const it of b.items) {
          const lines = wrap(words(it, b.size, b), width - ind, b.size);
          lines.forEach((ln, i) => {
            ensure(lh);
            if (i === 0) page().items.push({ t: "text", x: x0 + ind * 0.15, y: y + b.size * 0.95, text: "•", size: b.size, bold: false, italic: false, color: b.color ?? INK, font });
            drawLine(ln, x0 + ind, y + b.size * 0.95, b.size, "start", width - ind);
            y += lh;
          });
          y += b.size * 0.15;
        }
        y += b.mb ?? 0;
        continue;
      }
      if (b.k === "table") {
        const lh = b.size * 1.3;
        const pad = 5;
        const total = b.cols.reduce((s, c) => s + c.w, 0);
        const cw = b.cols.map((c) => (c.w / total) * width);
        const drawRow = (cells: string[], head: boolean, strong: boolean) => {
          const color = head ? b.headColor ?? INK : b.color ?? INK;
          const wrapped = cells.map((txt, i) => wrap(words([{ text: txt }], b.size, { bold: head || strong, color }), cw[i] - 2 * pad, b.size));
          const rows = Math.max(1, ...wrapped.map((l) => l.length));
          const rh = rows * lh + 2 * pad;
          if (y + rh > bottom && y > yTopNext + 1) {
            pi++;
            y = yTopNext;
            page();
            // Repeat the header row at the top of the new page.
            if (!head && b.head) drawRow(b.head, true, false);
          }
          if (head && b.headBg) page().items.push({ t: "rect", x: x0, y, w: width, h: rh, fill: b.headBg });
          let cx = x0;
          wrapped.forEach((lines, i) => {
            lines.forEach((ln, j) => drawLine(ln, cx + pad, y + pad + j * lh + b.size * 0.95, b.size, b.cols[i].align ?? "start", cw[i] - 2 * pad));
            cx += cw[i];
          });
          y += rh;
          if (b.line) page().items.push({ t: "line", x1: x0, y1: y, x2: x0 + width, y2: y, color: b.line, w: head ? 1 : 0.5 });
        };
        if (b.head) drawRow(b.head, true, false);
        b.rows.forEach((r, i) => drawRow(r, false, !!b.strong?.includes(i)));
        y += b.mb ?? 0;
        continue;
      }
      if (b.k === "sig") {
        const n = b.labels.length;
        const gap = 28;
        const w = (width - gap * (n - 1)) / n;
        ensure(60);
        y += 34;
        b.labels.forEach((lb, i) => {
          const x = x0 + i * (w + gap);
          page().items.push({ t: "line", x1: x, y1: y, x2: x + w, y2: y, color: "#6b7280", w: 0.75 });
          for (const ln of wrap(words([{ text: lb }], b.size, { color: b.color ?? "#4b5563" }), w, b.size).slice(0, 2)) drawLine(ln, x, y + b.size * 1.5, b.size, "start", w);
        });
        y += b.size * 2.2 + (b.mb ?? 0);
        continue;
      }
    }
    return { pi, y };
  };

  let y0 = M;
  if (doc.top) {
    const pad = doc.top.pad ?? M * 0.7;
    // Lay out the band's blocks on a scratch page first to know its height.
    const startItems = pages[0].items.length;
    const res = flow(doc.top.blocks, M, W - 2 * M, pad, pad, 0);
    const bandH = res.y + pad;
    const moved = pages[0].items.splice(startItems);
    if (doc.top.bg) pages[0].items.push({ t: "rect", x: 0, y: 0, w: W, h: bandH, fill: doc.top.bg });
    pages[0].items.push(...moved);
    y0 = bandH + M * 0.6;
  }
  if (side) {
    const pad = side.pad ?? 22;
    flow(side.blocks, sideX + pad, sideW - 2 * pad, doc.top ? y0 : M, M, 0);
  }
  flow(doc.main, mainX, mainW, y0, M, 0);

  if (doc.pageNumbers && pages.length > 1) {
    pages.forEach((p, i) => {
      const s = `${i + 1} / ${pages.length}`;
      const w = measure(s, 8, false, false, font);
      p.items.push({ t: "text", x: (W - w) / 2, y: H - M / 2, text: s, size: 8, bold: false, italic: false, color: "#9ca3af", font });
    });
  }
  return pages;
}

/** Mixes a hex colour with white (amount 0..1 of white). */
export function tint(hex: string, amount: number) {
  const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  const ch = (v: number) => Math.round(v + (255 - v) * amount);
  return "#" + [ch((n >> 16) & 255), ch((n >> 8) & 255), ch(n & 255)].map((v) => v.toString(16).padStart(2, "0")).join("");
}

/** Plain runs from a string. */
export const R = (text: string, o: Omit<Run, "text"> = {}): Run[] => (text ? [{ text, ...o }] : []);
