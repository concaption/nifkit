// PDF text layer to Markdown. Pure: it takes positioned text runs (from pdf.js) and returns Markdown, so it
// is tested in node. Layout is guessed from geometry and fonts: bigger text becomes headings, bullet and
// number markers become lists, monospace lines become code blocks, aligned columns become tables, and lines
// that repeat at the top or bottom of most pages (running headers, page numbers) are dropped.

export type Run = {
  str: string;
  /** Baseline start, PDF units, y up. */
  x: number;
  y: number;
  w: number;
  /** Font size. */
  size: number;
  bold?: boolean;
  italic?: boolean;
  mono?: boolean;
};
export type LinkBox = { x0: number; y0: number; x1: number; y1: number; url: string };
export type PageIn = { runs: Run[]; links?: LinkBox[]; height?: number };

export type MdOptions = {
  /** Drop running headers/footers and page numbers. */
  stripRepeats?: boolean;
  /** Put a horizontal rule between pages. */
  pageBreaks?: boolean;
  /** Detect tables from aligned columns. */
  tables?: boolean;
  /** Turn short bold body-size lines into headings. */
  boldHeadings?: boolean;
};

type Seg = { text: string; x: number; x1: number; bold: boolean; italic: boolean; mono: boolean; size: number; url?: string };
export type Line = { segs: Seg[]; text: string; x: number; x1: number; y: number; size: number; page: number; bold: boolean; mono: boolean; cells: Seg[][] };

const BULLET = /^([•●▪◦‣∙·○■□➢►▸\-*–])\s+/;
const NUMBERED = /^(\(?(\d{1,3}|[a-z]|[ivx]{1,4})[.)])\s+/i;

/** Group runs into lines by baseline, sorted top to bottom, then left to right. */
export function toLines(page: PageIn, pageNo = 0): Line[] {
  const runs = page.runs.filter((r) => r.str);
  const rows: { y: number; size: number; runs: Run[] }[] = [];
  for (const r of runs) {
    if (!r.str) continue;
    let row = rows.find((q) => Math.abs(q.y - r.y) < Math.min(q.size, r.size) * 0.45);
    if (!row) rows.push((row = { y: r.y, size: r.size, runs: [] }));
    row.runs.push(r);
    row.size = Math.max(row.size, r.size);
  }
  rows.sort((a, b) => b.y - a.y);
  const out: Line[] = [];
  for (const row of rows) {
    row.runs.sort((a, b) => a.x - b.x);
    // Merge runs into segments of the same style; a wide gap starts a new cell.
    const cells: Seg[][] = [[]];
    let end = -Infinity;
    let pendingSpace = false;
    for (const r of splitAtLinks(row.runs, page.links)) {
      // Whitespace runs (pdf.js inserts them for gaps) only mark a space; their width would hide column gaps.
      if (!r.str.trim()) {
        pendingSpace = true;
        continue;
      }
      const gap = r.x - end;
      const cell = cells[cells.length - 1];
      if (cell.length && gap > row.size * 1.8) cells.push([]);
      const cur = cells[cells.length - 1];
      const last = cur[cur.length - 1];
      const space = last && (gap > r.size * 0.18 || pendingSpace) && !last.text.endsWith(" ") && !r.str.startsWith(" ") ? " " : "";
      pendingSpace = false;
      const url = linkAt(page.links, r);
      if (last && last.bold === !!r.bold && last.italic === !!r.italic && last.mono === !!r.mono && last.url === url) {
        last.text += space + r.str;
        last.x1 = r.x + r.w;
      } else {
        if (last && space) last.text += " ";
        cur.push({ text: r.str, x: r.x, x1: r.x + r.w, bold: !!r.bold, italic: !!r.italic, mono: !!r.mono, size: r.size, url });
      }
      end = Math.max(end, r.x + r.w);
    }
    const segs = cells.flat().filter((s) => s.text.trim());
    if (!segs.length) continue;
    const text = cells.map((c) => c.map((s) => s.text).join("").trim()).filter(Boolean).join("  ");
    const chars = (f: (s: Seg) => boolean) => segs.filter(f).reduce((n, s) => n + s.text.trim().length, 0);
    const all = chars(() => true);
    out.push({
      segs,
      text,
      x: segs[0].x,
      x1: Math.max(...segs.map((s) => s.x1)),
      y: row.y,
      size: Math.round(row.size * 2) / 2,
      page: pageNo,
      bold: chars((s) => s.bold) >= all * 0.9,
      mono: chars((s) => s.mono) >= all * 0.9,
      cells: cells.map((c) => c.filter((s) => s.text.trim())).filter((c) => c.length),
    });
  }
  return out;
}

/** Split runs where a link box starts or ends, assuming equal-width characters inside a run. */
function splitAtLinks(runs: Run[], links: LinkBox[] | undefined): Run[] {
  if (!links?.length) return runs;
  const out: Run[] = [];
  for (const r of runs) {
    const n = r.str.length;
    const hit = links.filter((l) => r.y + r.size * 0.3 >= l.y0 - 1 && r.y + r.size * 0.3 <= l.y1 + 1 && l.x1 > r.x && l.x0 < r.x + r.w);
    if (!hit.length || n < 2 || !r.w) {
      out.push(r);
      continue;
    }
    const cw = r.w / n;
    const cuts = new Set<number>([0, n]);
    for (const l of hit) {
      for (const edge of [l.x0, l.x1]) {
        let k = Math.round((edge - r.x) / cw);
        if (k <= 0 || k >= n) continue;
        // Snap to the nearest word boundary so words are not split by rounding.
        const back = r.str.lastIndexOf(" ", k),
          fwd = r.str.indexOf(" ", k);
        const cand = [back, back + 1, fwd, fwd + 1].filter((c) => c > 0 && c < n);
        if (cand.length) k = cand.reduce((a, b) => (Math.abs(b - k) < Math.abs(a - k) ? b : a));
        cuts.add(k);
      }
    }
    const ks = [...cuts].sort((a, b) => a - b);
    for (let i = 0; i + 1 < ks.length; i++) {
      const str = r.str.slice(ks[i], ks[i + 1]);
      if (str) out.push({ ...r, str, x: r.x + ks[i] * cw, w: str.length * cw });
    }
  }
  return out;
}

function linkAt(links: LinkBox[] | undefined, r: Run) {
  if (!links?.length) return undefined;
  const cx = r.x + r.w / 2,
    cy = r.y + r.size * 0.3;
  return links.find((l) => cx >= l.x0 && cx <= l.x1 && cy >= l.y0 - 1 && cy <= l.y1 + 1)?.url;
}

/** Body font size: the size carrying the most characters. */
export function bodySize(lines: Line[]) {
  const m = new Map<number, number>();
  for (const l of lines) m.set(l.size, (m.get(l.size) ?? 0) + l.text.length);
  let best = 10,
    n = -1;
  for (const [s, c] of m)
    if (c > n) {
      n = c;
      best = s;
    }
  return best;
}

const norm = (s: string) => s.replace(/\d+/g, "#").replace(/\s+/g, " ").trim().toLowerCase();

/** Lines that repeat near the top or bottom of most pages (or bare page numbers there). */
export function repeatedLines(pages: Line[][], heights: (number | undefined)[] = []) {
  const drop = new Set<Line>();
  // The first and last two lines, limited to the top and bottom 12% of the page when its height is known.
  const edge = (ls: Line[], i: number) => {
    const h = heights[i];
    return [...ls.slice(0, 2), ...ls.slice(-2)].filter((l) => !h || l.y > h * 0.88 || l.y < h * 0.12);
  };
  const count = new Map<string, number>();
  pages.forEach((ls, i) => {
    for (const k of new Set(edge(ls, i).map((l) => norm(l.text)))) count.set(k, (count.get(k) ?? 0) + 1);
  });
  // Two-page files need the line on both pages; longer ones on at least half of them.
  const need = pages.length < 3 ? 2 : Math.ceil(pages.length * 0.5);
  pages.forEach((ls, i) => {
    for (const l of edge(ls, i)) {
      const k = norm(l.text);
      const pageNum = /^(page\s*)?#(\s*(of|\/)\s*#)?$|^[-–]\s*#\s*[-–]$/i.test(k);
      if ((pages.length >= 2 && (count.get(k) ?? 0) >= need) || pageNum) drop.add(l);
    }
  });
  return drop;
}

/** Escape characters that would change meaning in Markdown. */
export function esc(s: string) {
  return s.replace(/([\\`*_[\]<>|])/g, "\\$1");
}
function escStart(s: string) {
  return s.replace(/^(\s*)([#>+]|-(?=\s)|\d+(?=[.)]\s))/, "$1\\$2");
}

/** Inline Markdown for a line's segments (bold, italic, code, links). */
function inline(segs: Seg[], allMono = false) {
  let out = "";
  for (const s of segs) {
    const raw = s.text;
    const lead = raw.match(/^\s*/)![0],
      trail = raw.match(/\s*$/)![0];
    const core = raw.trim();
    if (!core) {
      out += raw;
      continue;
    }
    let md = s.mono && !allMono ? "`" + core.replace(/`/g, "'") + "`" : esc(core);
    if (!s.mono || allMono) {
      if (s.bold && s.italic) md = `***${md}***`;
      else if (s.bold) md = `**${md}**`;
      else if (s.italic) md = `*${md}*`;
    }
    if (s.url && /^(https?:|mailto:)/i.test(s.url)) md = /^https?:\/\/|^mailto:/i.test(s.url) && core === s.url ? `<${s.url}>` : `[${md}](${s.url.replace(/\)/g, "%29")})`;
    out += lead + md + trail;
  }
  // Merge adjacent markers left by split runs (**a** **b** -> **a b**).
  return out.replace(/\*\*(\s*)\*\*/g, "$1").trim();
}

function joinText(a: string, b: string) {
  // Undo end-of-line hyphenation: "infor-" + "mation" -> "information".
  if (/[A-Za-zÀ-ÿ]-$/.test(a) && /^[a-zà-ÿ]/.test(b)) return a.slice(0, -1) + b;
  return a + " " + b;
}

type Block = { kind: "h"; level: number; text: string } | { kind: "p"; text: string } | { kind: "li"; ordered: boolean; marker: string; depth: number; text: string } | { kind: "code"; text: string } | { kind: "table"; rows: string[][] } | { kind: "hr" };

/** Convert pages of runs to Markdown. */
export function toMarkdown(pages: PageIn[], o: MdOptions = {}): string {
  const opt = { stripRepeats: true, pageBreaks: false, tables: true, boldHeadings: true, ...o };
  const pl = pages.map((p, i) => toLines(p, i));
  const all = pl.flat();
  if (!all.length) return "";
  const body = bodySize(all);
  const dropped = opt.stripRepeats ? repeatedLines(pl, pages.map((p) => p.height)) : new Set<Line>();
  // Heading sizes: noticeably bigger than the body, biggest first.
  const bigger = [...new Set(all.filter((l) => l.size >= body * 1.15 && l.text.length < 200).map((l) => l.size))].sort((a, b) => b - a);
  const levelOf = (s: number) => Math.min(6, bigger.indexOf(s) + 1);
  const leftMargin = mode(all.filter((l) => l.size === body).map((l) => Math.round(l.x)));
  const blocks: Block[] = [];
  for (let pi = 0; pi < pl.length; pi++) {
    const lines = pl[pi].filter((l) => !dropped.has(l));
    if (opt.pageBreaks && pi > 0 && blocks.length) blocks.push({ kind: "hr" });
    let prev: Line | null = null;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const gap = prev ? prev.y - l.y : Infinity;
      const lh = Math.max(l.size, prev?.size ?? 0) * 1.6;
      const near = gap <= lh;
      const last = blocks[blocks.length - 1];

      // Code: consecutive monospace lines, indentation kept from x offsets.
      if (l.mono) {
        const cw = l.size * 0.6;
        const ind = " ".repeat(Math.max(0, Math.round((l.x - codeLeft(lines, i)) / cw)));
        const text = ind + l.segs.map((s) => s.text).join("").trimEnd();
        if (last?.kind === "code" && near) last.text += "\n" + text;
        else blocks.push({ kind: "code", text });
        prev = l;
        continue;
      }

      // Tables: two or more consecutive rows with the same number (2+) of separated cells.
      if (opt.tables && l.cells.length >= 2) {
        const run = [l];
        for (let j = i + 1; j < lines.length && lines[j].cells.length === l.cells.length && !lines[j].mono && run[run.length - 1].y - lines[j].y <= lines[j].size * 2.6; j++) run.push(lines[j]);
        if (run.length >= 2) {
          blocks.push({ kind: "table", rows: run.map((r) => r.cells.map((c) => inline(c).replace(/\|/g, "\\|"))) });
          i += run.length - 1;
          prev = run[run.length - 1];
          continue;
        }
      }

      const h = bigger.includes(l.size) ? levelOf(l.size) : 0;
      if (h) {
        // Multi-line headings of the same size merge.
        if (last?.kind === "h" && last.level === h && prev && prev.size === l.size && near) last.text = joinText(last.text, inline(l.segs));
        else blocks.push({ kind: "h", level: h, text: inline(l.segs.map((s) => ({ ...s, bold: false }))) });
        prev = l;
        continue;
      }
      const raw = l.text;
      const b = BULLET.exec(raw) ?? NUMBERED.exec(raw);
      if (b) {
        const ordered = !BULLET.test(raw);
        const depth = Math.max(0, Math.round((l.x - leftMargin) / (body * 1.5)));
        const segs = stripMarker(l.segs, b[0].length);
        const num = ordered ? b[1].replace(/[().]/g, "").replace(/\)$/, "") : "";
        blocks.push({ kind: "li", ordered, marker: /^\d+$/.test(num) ? `${num}.` : ordered ? "1." : "-", depth: Math.min(depth, 3), text: inline(segs) });
        prev = l;
        continue;
      }
      if (opt.boldHeadings && l.bold && raw.length < 90 && !/[.:,;]$/.test(raw) && (!prev || gap > lh) && !(i + 1 < lines.length && lines[i + 1].bold && lines[i].y - lines[i + 1].y <= lh)) {
        blocks.push({ kind: "h", level: Math.min(6, bigger.length + 1), text: inline(l.segs.map((s) => ({ ...s, bold: false }))) });
        prev = l;
        continue;
      }
      const text = inline(l.segs);
      // Continuation of a list item: indented to the item's text and close below it.
      if (last?.kind === "li" && near && l.x > leftMargin + body * 0.5) last.text = joinText(last.text, text);
      else if (last?.kind === "p" && near && prev && !prev.mono && Math.abs(prev.size - l.size) < 0.6) last.text = joinText(last.text, text);
      else blocks.push({ kind: "p", text });
      prev = l;
    }
  }
  return render(blocks);
}

function codeLeft(lines: Line[], i: number) {
  let a = i,
    b = i;
  while (a > 0 && lines[a - 1].mono) a--;
  while (b < lines.length - 1 && lines[b + 1].mono) b++;
  return Math.min(...lines.slice(a, b + 1).map((l) => l.x));
}

function stripMarker(segs: Seg[], n: number): Seg[] {
  const out = segs.map((s) => ({ ...s }));
  let left = n;
  while (left > 0 && out.length) {
    const s = out[0];
    const t = s.text.replace(/^\s+/, "");
    const lead = s.text.length - t.length;
    if (lead + t.length <= left) {
      left -= s.text.length;
      out.shift();
    } else {
      s.text = s.text.slice(left);
      left = 0;
    }
  }
  if (out[0]) out[0].text = out[0].text.replace(/^\s+/, "");
  return out;
}

function mode(a: number[]) {
  const m = new Map<number, number>();
  let best = 0,
    n = -1;
  for (const x of a) m.set(x, (m.get(x) ?? 0) + 1);
  for (const [k, c] of m)
    if (c > n) {
      n = c;
      best = k;
    }
  return best;
}

function render(blocks: Block[]) {
  const out: string[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const prev = blocks[i - 1];
    // Lists stay tight; everything else is separated by a blank line.
    if (out.length && !(b.kind === "li" && prev?.kind === "li")) out.push("");
    if (b.kind === "h") out.push(`${"#".repeat(b.level)} ${b.text}`);
    else if (b.kind === "p") out.push(escStart(b.text));
    else if (b.kind === "li") out.push(`${"   ".repeat(b.depth)}${b.marker} ${b.text}`);
    else if (b.kind === "code") out.push("```", b.text, "```");
    else if (b.kind === "hr") out.push("---");
    else {
      const w = Math.max(...b.rows.map((r) => r.length));
      const row = (r: string[]) => `| ${Array.from({ length: w }, (_, k) => r[k] ?? "").join(" | ")} |`;
      out.push(row(b.rows[0]), `| ${Array(w).fill("---").join(" | ")} |`, ...b.rows.slice(1).map(row));
    }
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

/** Font flags from a PDF font name such as "ABCDEF+Helvetica-BoldOblique". */
export function fontFlags(name: string | undefined, family?: string) {
  const n = (name ?? "").replace(/^[A-Z]{6}\+/, "");
  return {
    bold: /bold|black|heavy|semibold|demi/i.test(n),
    italic: /italic|oblique/i.test(n),
    mono: /courier|mono|consol|menlo|code|inconsolata/i.test(n) || family === "monospace",
  };
}
