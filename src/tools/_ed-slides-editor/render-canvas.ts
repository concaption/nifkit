// Draw a slide onto a 2D canvas (for PDF / PNG / JPG export). Mirrors the DOM view: same shape paths,
// same paragraph indents and line spacing, word wrapping per run.
import { fontStack, type Deck, type ImageObj, type Obj, type Para, type Run, type ShapeObj, type Slide, type TableObj, type TextBody } from "./model";
import { LINE, bulletLabels, dashArray, linePaths, paraIndent, paraSize, shapeD } from "./geometry";

const imgCache = new Map<string, Promise<HTMLImageElement | null>>();
export function loadImage(src: string): Promise<HTMLImageElement | null> {
  let p = imgCache.get(src);
  if (!p) {
    p = new Promise((res) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => res(null);
      im.src = src;
    });
    imgCache.set(src, p);
    if (imgCache.size > 200) imgCache.delete(imgCache.keys().next().value as string);
  }
  return p;
}

function collectImages(objs: Obj[], out: string[]) {
  for (const o of objs) {
    if (o.kind === "image") out.push(o.src);
    if (o.kind === "group") collectImages(o.children, out);
  }
  return out;
}

const fontOf = (r: Run) => `${r.i ? "italic " : ""}${r.b ? "700 " : "400 "}${r.size ?? 18}px ${fontStack(r.font)}`;

type Frag = { text: string; run: Run; w: number };
type Line = { frags: Frag[]; w: number; h: number; asc: number };

function layoutPara(g: CanvasRenderingContext2D, p: Para, width: number): Line[] {
  const lines: Line[] = [];
  const lh = LINE * (p.lineHeight ?? 1);
  let cur: Line = { frags: [], w: 0, h: 0, asc: 0 };
  const push = () => {
    if (!cur.frags.length) {
      const s = paraSize(p);
      cur.h = s * lh;
      cur.asc = s;
    }
    lines.push(cur);
    cur = { frags: [], w: 0, h: 0, asc: 0 };
  };
  const add = (text: string, run: Run) => {
    g.font = fontOf(run);
    const w = g.measureText(text).width;
    const s = run.size ?? 18;
    cur.frags.push({ text, run, w });
    cur.w += w;
    cur.h = Math.max(cur.h, s * lh);
    cur.asc = Math.max(cur.asc, s);
  };
  for (const run of p.runs) {
    const parts = run.text.split("\n");
    parts.forEach((part, pi) => {
      if (pi > 0) push();
      const tokens = part.match(/\S+\s*|\s+/g) ?? [];
      g.font = fontOf(run);
      for (const tok of tokens) {
        const w = g.measureText(tok.trimEnd()).width;
        if (cur.w + w > width && cur.frags.length) push();
        if (w > width) {
          // break a very long word by characters
          let chunk = "";
          for (const ch of tok) {
            if (g.measureText(chunk + ch).width > width && chunk) {
              add(chunk, run);
              push();
              g.font = fontOf(run);
              chunk = "";
            }
            chunk += ch;
          }
          if (chunk) add(chunk, run);
        } else add(tok, run);
      }
    });
  }
  push();
  return lines;
}

/** Lay out and draw a text body inside a box (local coordinates, box at 0,0). */
export function drawText(g: CanvasRenderingContext2D, tb: TextBody, w: number, h: number) {
  const ix = tb.inset,
    iy = tb.insetY ?? tb.inset;
  const labels = bulletLabels(tb.paras);
  const blocks = tb.paras.map((p) => {
    const ind = paraIndent(p);
    return { p, ind, lines: layoutPara(g, p, Math.max(4, w - 2 * ix - ind.text)) };
  });
  const total = blocks.reduce((a, b) => a + b.lines.reduce((s, l) => s + l.h, 0), 0);
  let y = tb.anchor === "middle" ? (h - total) / 2 : tb.anchor === "bottom" ? h - iy - total : iy;
  if (tb.anchor === "middle") y = Math.max(y, iy - (total > h ? (total - h + 2 * iy) / 2 : 0));
  g.textBaseline = "alphabetic";
  blocks.forEach(({ p, ind, lines }, i) => {
    const avail = w - 2 * ix - ind.text;
    lines.forEach((ln, li) => {
      const lineW = ln.frags.reduce((a, f, k) => a + (k === ln.frags.length - 1 ? measureTrim(g, f) : f.w), 0);
      let x = ix + ind.text;
      if (p.align === "center") x += (avail - lineW) / 2;
      else if (p.align === "right") x += avail - lineW;
      const base = y + (ln.h - ln.asc) / 2 + ln.asc * 0.86;
      if (li === 0 && labels[i]) {
        const first = p.runs.find((r) => r.text) ?? p.runs[0] ?? (p.end as Run);
        g.font = fontOf({ ...first, b: false, i: false, text: "" });
        g.fillStyle = first?.color ?? "#000";
        g.fillText(labels[i], ix + ind.bullet, base);
      }
      // justify: spread extra space over spaces (not on the last line)
      const justify = p.align === "justify" && li < lines.length - 1;
      const spaces = justify ? ln.frags.reduce((a, f) => a + (f.text.match(/ /g)?.length ?? 0), 0) : 0;
      const extra = justify && spaces ? (avail - lineW) / spaces : 0;
      for (const f of ln.frags) {
        const r = f.run;
        g.font = fontOf(r);
        g.fillStyle = r.color ?? "#000000";
        if (extra) {
          for (const part of f.text.split(/( )/)) {
            if (!part) continue;
            g.fillText(part, x, base);
            const pw = g.measureText(part).width + (part === " " ? extra : 0);
            decorate(g, r, x, base, pw);
            x += pw;
          }
        } else {
          g.fillText(f.text, x, base);
          decorate(g, r, x, base, measureTrim(g, f));
          x += f.w;
        }
      }
      y += ln.h;
    });
  });
}

function measureTrim(g: CanvasRenderingContext2D, f: Frag) {
  g.font = fontOf(f.run);
  return g.measureText(f.text.trimEnd()).width;
}

function decorate(g: CanvasRenderingContext2D, r: Run, x: number, base: number, w: number) {
  if (!r.u && !r.s) return;
  const s = r.size ?? 18;
  g.fillStyle = r.color ?? "#000";
  const t = Math.max(1, s / 16);
  if (r.u) g.fillRect(x, base + s * 0.12, w, t);
  if (r.s) g.fillRect(x, base - s * 0.3, w, t);
}

function applyShadow(g: CanvasRenderingContext2D, o: Obj) {
  if (!o.shadow) return;
  g.shadowColor = `${o.shadow.color}66`;
  g.shadowBlur = o.shadow.blur;
  g.shadowOffsetX = o.shadow.dist * 0.707;
  g.shadowOffsetY = o.shadow.dist * 0.707;
}
function clearShadow(g: CanvasRenderingContext2D) {
  g.shadowColor = "transparent";
  g.shadowBlur = 0;
  g.shadowOffsetX = 0;
  g.shadowOffsetY = 0;
}

async function drawObj(g: CanvasRenderingContext2D, o: Obj) {
  g.save();
  g.translate(o.x + o.w / 2, o.y + o.h / 2);
  if (o.rot) g.rotate((o.rot * Math.PI) / 180);
  g.translate(-o.w / 2, -o.h / 2);
  g.globalAlpha *= o.opacity;
  if (o.kind === "group") {
    for (const c of o.children) await drawObj(g, { ...c, x: c.x - o.x, y: c.y - o.y } as Obj);
  } else if (o.kind === "shape") drawShape(g, o);
  else if (o.kind === "line") {
    const { line, heads } = linePaths(o);
    applyShadow(g, o);
    g.strokeStyle = o.stroke;
    g.lineWidth = o.strokeW;
    g.lineCap = "round";
    const da = dashArray(o.dash, o.strokeW);
    g.setLineDash(da ? da.split(" ").map(Number) : []);
    g.stroke(new Path2D(line));
    g.fillStyle = o.stroke;
    for (const hd of heads) g.fill(new Path2D(hd));
  } else if (o.kind === "image") await drawImage(g, o);
  else if (o.kind === "table") drawTable(g, o);
  g.restore();
}

function drawShape(g: CanvasRenderingContext2D, o: ShapeObj) {
  const path = new Path2D(shapeD(o));
  g.save();
  if (o.flipH || o.flipV) {
    g.translate(o.flipH ? o.w : 0, o.flipV ? o.h : 0);
    g.scale(o.flipH ? -1 : 1, o.flipV ? -1 : 1);
  }
  applyShadow(g, o);
  if (o.fill) {
    g.fillStyle = o.fill;
    g.fill(path);
    clearShadow(g);
  }
  if (o.stroke && o.strokeW > 0) {
    g.strokeStyle = o.stroke;
    g.lineWidth = o.strokeW;
    g.lineJoin = "round";
    const da = dashArray(o.dash, o.strokeW);
    g.setLineDash(da ? da.split(" ").map(Number) : []);
    g.stroke(path);
  }
  g.restore();
  if (o.text) drawText(g, o.text, o.w, o.h);
}

async function drawImage(g: CanvasRenderingContext2D, o: ImageObj) {
  const im = await loadImage(o.src);
  if (!im) return;
  const c = o.crop ?? { l: 0, t: 0, r: 0, b: 0 };
  const sw = im.naturalWidth,
    sh = im.naturalHeight;
  const sx = c.l * sw,
    sy = c.t * sh;
  const cw = Math.max(1, sw * (1 - c.l - c.r)),
    ch = Math.max(1, sh * (1 - c.t - c.b));
  g.save();
  applyShadow(g, o);
  if (o.flipH || o.flipV) {
    g.translate(o.flipH ? o.w : 0, o.flipV ? o.h : 0);
    g.scale(o.flipH ? -1 : 1, o.flipV ? -1 : 1);
  }
  g.drawImage(im, sx, sy, cw, ch, 0, 0, o.w, o.h);
  g.restore();
  if (o.stroke && o.strokeW) {
    g.strokeStyle = o.stroke;
    g.lineWidth = o.strokeW;
    g.strokeRect(0, 0, o.w, o.h);
  }
}

function drawTable(g: CanvasRenderingContext2D, t: TableObj) {
  let y = 0;
  t.cells.forEach((row, ri) => {
    const rh = t.rowH[ri] ?? 24;
    let x = 0;
    row.forEach((cell, ci) => {
      const span = cell.span ?? 1;
      const cw = t.colW.slice(ci, ci + span).reduce((a, b) => a + b, 0) || t.colW[ci] || 40;
      const rs = cell.rowSpan ?? 1;
      const ch = t.rowH.slice(ri, ri + rs).reduce((a, b) => a + b, 0) || rh;
      if (!cell.merged) {
        if (cell.fill) {
          g.fillStyle = cell.fill;
          g.fillRect(x, y, cw, ch);
        }
        g.save();
        g.translate(x, y);
        g.beginPath();
        g.rect(0, 0, cw, ch);
        g.clip();
        drawText(g, cell.text, cw, ch);
        g.restore();
        if (t.borderW > 0) {
          g.strokeStyle = t.border;
          g.lineWidth = t.borderW;
          g.strokeRect(x, y, cw, ch);
        }
      }
      x += t.colW[ci] ?? 0;
    });
    y += rh;
  });
}

export async function renderSlide(slide: Slide, deck: Pick<Deck, "w" | "h">, scale: number, canvas?: HTMLCanvasElement): Promise<HTMLCanvasElement> {
  const cv = canvas ?? document.createElement("canvas");
  cv.width = Math.round(deck.w * scale);
  cv.height = Math.round(deck.h * scale);
  const g = cv.getContext("2d")!;
  const srcs = collectImages(slide.objs, slide.bg.image ? [slide.bg.image] : []);
  await Promise.all(srcs.map(loadImage));
  try {
    await document.fonts?.ready;
  } catch {
    /* ignore */
  }
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.fillStyle = slide.bg.color || "#ffffff";
  g.fillRect(0, 0, deck.w, deck.h);
  if (slide.bg.image) {
    const im = await loadImage(slide.bg.image);
    if (im) {
      // cover
      const s = Math.max(deck.w / im.naturalWidth, deck.h / im.naturalHeight);
      const w = im.naturalWidth * s,
        h = im.naturalHeight * s;
      g.drawImage(im, (deck.w - w) / 2, (deck.h - h) / 2, w, h);
    }
  }
  for (const o of slide.objs) await drawObj(g, o);
  return cv;
}

export function canvasBlob(cv: HTMLCanvasElement, type: string, q?: number): Promise<Blob> {
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), type, q));
}
