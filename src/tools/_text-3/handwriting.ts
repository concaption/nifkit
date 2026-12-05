// Draw text as handwriting on lined paper. Canvas only; fonts are loaded by the tool.

export type Paper = "lined" | "college" | "grid" | "plain" | "dotted";
export type HwOpts = {
  font: string; // CSS family name
  size: number; // px at page scale
  ink: string;
  paper: Paper;
  paperColor: string;
  lineGap: number; // px between ruled lines
  jitter: number; // 0..1
  wordSpace: number; // extra px between words
  margin: boolean; // red margin line
  seed: number;
};

export const PAGE_W = 1240; // A4 at 150 dpi
export const PAGE_H = 1754;
const TOP = 170;
const BOTTOM = 110;
const LEFT = 170;
const RIGHT = 90;

function rng(seed: number) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) / 4294967296) * 2 - 1; // -1..1
  };
}

/** Split text into page-sized arrays of lines, wrapping on words with the given measurer. */
export function wrapPages(text: string, measure: (s: string) => number, o: HwOpts): string[][] {
  const width = PAGE_W - LEFT - RIGHT;
  const perPage = Math.max(1, Math.floor((PAGE_H - TOP - BOTTOM) / o.lineGap) + 1);
  const lines: string[] = [];
  const space = measure(" ") + o.wordSpace;
  for (const para of text.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n")) {
    if (!para.trim()) {
      lines.push("");
      continue;
    }
    let cur = "";
    let w = 0;
    for (const word of para.split(/ +/)) {
      if (!word) continue;
      let ww = measure(word);
      // Break a word longer than the line.
      let rest = word;
      while (ww > width) {
        let k = rest.length - 1;
        while (k > 1 && measure(rest.slice(0, k)) > width) k--;
        if (cur) lines.push(cur), (cur = ""), (w = 0);
        lines.push(rest.slice(0, k));
        rest = rest.slice(k);
        ww = measure(rest);
      }
      const add = cur ? space + ww : ww;
      if (cur && w + add > width) {
        lines.push(cur);
        cur = rest;
        w = ww;
      } else {
        cur = cur ? cur + " " + rest : rest;
        w += add;
      }
    }
    lines.push(cur);
  }
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += perPage) pages.push(lines.slice(i, i + perPage));
  return pages.length ? pages : [[]];
}

function drawPaper(ctx: CanvasRenderingContext2D, o: HwOpts) {
  ctx.fillStyle = o.paperColor;
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  const rule = "rgba(70, 120, 200, 0.35)";
  if (o.paper === "lined" || o.paper === "college") {
    ctx.strokeStyle = rule;
    ctx.lineWidth = 2;
    for (let y = TOP; y < PAGE_H - BOTTOM + o.lineGap; y += o.lineGap) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(PAGE_W, y + 0.5);
      ctx.stroke();
    }
    if (o.paper === "college") {
      ctx.strokeStyle = "rgba(70, 120, 200, 0.5)";
      ctx.beginPath();
      ctx.moveTo(0, TOP - o.lineGap * 1.5);
      ctx.lineTo(PAGE_W, TOP - o.lineGap * 1.5);
      ctx.stroke();
    }
  } else if (o.paper === "grid") {
    ctx.strokeStyle = "rgba(70, 120, 200, 0.22)";
    ctx.lineWidth = 1.5;
    const g = o.lineGap / 2;
    for (let x = 0; x < PAGE_W; x += g) (ctx.beginPath(), ctx.moveTo(x + 0.5, 0), ctx.lineTo(x + 0.5, PAGE_H), ctx.stroke());
    for (let y = TOP % g; y < PAGE_H; y += g) (ctx.beginPath(), ctx.moveTo(0, y + 0.5), ctx.lineTo(PAGE_W, y + 0.5), ctx.stroke());
  } else if (o.paper === "dotted") {
    ctx.fillStyle = "rgba(70, 90, 120, 0.35)";
    const g = o.lineGap / 2;
    for (let y = TOP % g; y < PAGE_H; y += g) for (let x = g; x < PAGE_W; x += g) ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
  }
  if (o.margin) {
    ctx.strokeStyle = "rgba(220, 60, 60, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(LEFT - 30, 0);
    ctx.lineTo(LEFT - 30, PAGE_H);
    ctx.stroke();
  }
}

/** Draw one page of lines. */
export function drawPage(ctx: CanvasRenderingContext2D, lines: string[], o: HwOpts, pageIndex: number) {
  drawPaper(ctx, o);
  const rand = rng(o.seed * 7919 + pageIndex * 104729 + 1);
  const font = (px: number) => `${px}px "${o.font}", cursive`;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = o.ink;
  lines.forEach((line, li) => {
    const base = TOP + li * o.lineGap - Math.max(4, o.lineGap * 0.14);
    // Each line drifts a little, like a real hand.
    const drift = rand() * o.jitter * 4;
    const slope = rand() * o.jitter * 0.004;
    let x = LEFT + rand() * o.jitter * 6;
    if (!o.jitter) {
      ctx.font = font(o.size);
      for (const word of line.split(" ")) {
        ctx.fillText(word, x, base);
        x += ctx.measureText(word + " ").width + o.wordSpace;
      }
      return;
    }
    for (const ch of Array.from(line)) {
      const px = o.size * (1 + rand() * o.jitter * 0.06);
      ctx.font = font(px);
      const w = ctx.measureText(ch).width;
      if (ch === " ") {
        x += w + o.wordSpace + rand() * o.jitter * 3;
        continue;
      }
      ctx.save();
      ctx.translate(x, base + drift + (x - LEFT) * slope + rand() * o.jitter * 2.2);
      ctx.rotate(rand() * o.jitter * 0.06);
      ctx.globalAlpha = 0.86 + (rand() + 1) * 0.07;
      ctx.fillText(ch, 0, 0);
      ctx.restore();
      x += w + rand() * o.jitter * 0.8;
    }
  });
}
