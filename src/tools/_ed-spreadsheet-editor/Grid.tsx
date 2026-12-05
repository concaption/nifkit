"use client";
// Canvas-rendered, virtualised spreadsheet grid. Only visible cells are drawn, so 100k+ rows scroll smoothly.
// A transparent native scroll layer sits above the canvas; all pointer input is hit-tested here and reported up.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { colName, inRect, type Rect } from "./addr";
import type { Book, Sheet } from "./engine";
import { colAxis, rowAxis, type Axis } from "./layout";

export type HitTarget = { kind: "cell"; r: number; c: number } | { kind: "col"; c: number } | { kind: "row"; r: number } | { kind: "corner" };

export type GridHandlers = {
  onCellDown(r: number, c: number, e: { shift: boolean; ctrl: boolean }): void;
  onCellDrag(r: number, c: number): void;
  onCellUp(): void;
  onCellDouble(r: number, c: number): void;
  onHeaderDown(kind: "col" | "row", i: number, shift: boolean): void;
  onHeaderDrag(kind: "col" | "row", i: number): void;
  onCorner(): void;
  onResize(kind: "col" | "row", i: number, size: number): void;
  onAutoFit(kind: "col" | "row", i: number): void;
  onFill(target: Rect): void;
  onFillDouble(): void;
  onFilterButton(c: number, x: number, y: number): void;
  onContext(target: HitTarget, x: number, y: number): void;
};

export type GridApi = {
  focus(): void;
  scrollTo(r: number, c: number): void;
  pageRows(): number;
  cellBox(r: number, c: number): { x: number; y: number; w: number; h: number } | null;
};

type Theme = { bg: string; grid: string; head: string; headText: string; headSel: string; headSelText: string; text: string; brand: string; brandFill: string; muted: string; font: string };

type Props = {
  book: Book;
  sheet: Sheet;
  version: number;
  zoom: number;
  sel: Rect;
  active: { r: number; c: number };
  copyRect: Rect | null;
  refs: { rect: Rect; color: string }[];
  gridlines: boolean;
  handlers: GridHandlers;
  /** In-cell editor (rendered over the active cell when present). */
  editor: ReactNode | null;
  sink: ReactNode;
  label: string;
};

const HEAD_H = 24;
const FILTER_W = 16;

function readTheme(probe: HTMLElement | null): Theme {
  const get = (sel: string, prop: "color" | "backgroundColor" | "borderTopColor") => (probe?.querySelector(sel) ? getComputedStyle(probe.querySelector(sel) as Element)[prop] : "");
  const brand = get(".p-brand", "backgroundColor") || "rgb(37, 99, 235)";
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(brand);
  const fill = m ? `rgba(${m[1]}, ${m[2]}, ${m[3]}, 0.12)` : "rgba(37,99,235,0.12)";
  return {
    bg: get(".p-card", "backgroundColor") || "#fff",
    grid: get(".p-border", "borderTopColor") || "#e5e7eb",
    head: get(".p-section", "backgroundColor") || "#f8fafc",
    headText: get(".p-secondary", "color") || "#475569",
    headSel: get(".p-brand-light", "backgroundColor") || "#e0e7ff",
    headSelText: get(".p-brand-text", "color") || brand,
    text: get(".p-primary", "color") || "#0f172a",
    muted: get(".p-tertiary", "color") || "#94a3b8",
    brand,
    brandFill: fill,
    font: (probe && getComputedStyle(probe).fontFamily) || "system-ui, sans-serif",
  };
}

function luminance(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

const widthCache = new Map<string, number>();
function measure(ctx: CanvasRenderingContext2D, font: string, text: string) {
  const k = font + "|" + text;
  let w = widthCache.get(k);
  if (w === undefined) {
    w = ctx.measureText(text).width;
    if (widthCache.size > 20000) widthCache.clear();
    widthCache.set(k, w);
  }
  return w;
}

function wrapLines(ctx: CanvasRenderingContext2D, font: string, text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/(\s+)/);
    let line = "";
    for (const w of words) {
      const next = line + w;
      if (line && measure(ctx, font, next.trimEnd()) > width) {
        out.push(line.trimEnd());
        line = w.trimStart();
      } else line = next;
      while (line && measure(ctx, font, line) > width && line.length > 1) {
        let k = line.length - 1;
        while (k > 1 && measure(ctx, font, line.slice(0, k)) > width) k--;
        out.push(line.slice(0, k));
        line = line.slice(k);
      }
    }
    out.push(line);
  }
  return out;
}

export const Grid = forwardRef<GridApi, Props>(function Grid(props, ref) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLDivElement>(null);
  const sinkBox = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [scroll, setScroll] = useState({ x: 0, y: 0 });
  const theme = useRef<Theme | null>(null);
  const [themeV, setThemeV] = useState(0);
  const P = useRef(props);
  P.current = props;
  const { sheet, zoom, version } = props;
  const drag = useRef<null | { kind: "cell" | "col" | "row" | "fill" | "resize"; axis?: "col" | "row"; i?: number; start?: number; startSize?: number; fill?: Rect | null; lastX: number; lastY: number }>(null);
  const [resizeGuide, setResizeGuide] = useState<{ axis: "col" | "row"; pos: number } | null>(null);
  const [fillPreview, setFillPreview] = useState<Rect | null>(null);
  const [cursor, setCursor] = useState("cell");

  const rows = useMemo(() => rowAxis(sheet, zoom), [sheet, zoom, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols = useMemo(() => colAxis(sheet, zoom), [sheet, zoom, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const headW = useMemo(() => Math.max(40, String(sheet.rows).length * 8 + 16) * Math.max(0.8, Math.min(zoom, 1.4)), [sheet.rows, zoom]);
  const headH = HEAD_H * Math.max(0.8, Math.min(zoom, 1.4));

  const geo = useRef({ rows, cols, headW, headH, sx: 0, sy: 0, w: 0, h: 0 });
  geo.current = { rows, cols, headW, headH, sx: scroll.x, sy: scroll.y, w: size.w, h: size.h };

  // theme probe
  useEffect(() => {
    theme.current = readTheme(probe.current);
    setThemeV((v) => v + 1);
    const mo = new MutationObserver(() => {
      theme.current = readTheme(probe.current);
      widthCache.clear();
      setThemeV((v) => v + 1);
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const onMq = () => {
      theme.current = readTheme(probe.current);
      setThemeV((v) => v + 1);
    };
    mq?.addEventListener?.("change", onMq);
    return () => {
      mo.disconnect();
      mq?.removeEventListener?.("change", onMq);
    };
  }, []);

  // size
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // reset scroll when the sheet changes
  useEffect(() => {
    const el = scroller.current;
    if (el) {
      el.scrollTop = 0;
      el.scrollLeft = 0;
    }
    setScroll({ x: 0, y: 0 });
  }, [sheet.id]);

  const frozen = useCallback(() => {
    const { rows, cols } = geo.current;
    const s = P.current.sheet;
    return { fr: s.freezeR, fc: s.freezeC, fh: rows.pos(s.freezeR), fw: cols.pos(s.freezeC) };
  }, []);

  /** Screen box of a cell (CSS px relative to the grid), using the region it lives in. */
  const box = useCallback(
    (r: number, c: number, r2 = r, c2 = c) => {
      const { rows, cols, headW, headH, sx, sy } = geo.current;
      const { fr, fc } = frozen();
      const x = headW + cols.pos(c) - (c >= fc ? sx : 0);
      const y = headH + rows.pos(r) - (r >= fr ? sy : 0);
      const x2 = headW + cols.pos(c2 + 1) - (c2 >= fc ? sx : 0);
      const y2 = headH + rows.pos(r2 + 1) - (r2 >= fr ? sy : 0);
      return { x, y, w: x2 - x, h: y2 - y };
    },
    [frozen],
  );

  // ---------- drawing ----------
  const raf = useRef(0);
  const draw = useCallback(() => {
    raf.current = 0;
    const cv = canvas.current;
    const th = theme.current;
    if (!cv || !th) return;
    const { rows, cols, headW, headH, sx, sy, w: W, h: H } = geo.current;
    if (!W || !H) return;
    const p = P.current;
    const s = p.sheet;
    const book = p.book;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      cv.style.width = W + "px";
      cv.style.height = H + "px";
    }
    const ctx = cv.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = th.bg;
    ctx.fillRect(0, 0, W, H);
    const { fr, fc, fh, fw } = frozen();
    const fontPx = 13 * zoom;
    const baseFont = `${fontPx}px ${th.font}`;
    const lineH = fontPx * 1.3;
    const pad = 4 * zoom;
    const visRows = (oy: number, top: number, bottom: number, lo: number, hi: number) => {
      const a = Math.max(lo, rows.index(top - headH + oy));
      const b = Math.min(hi, rows.index(bottom - headH + oy));
      return [a, b] as const;
    };
    const visCols = (ox: number, left: number, right: number, lo: number, hi: number) => {
      const a = Math.max(lo, cols.index(left - headW + ox));
      const b = Math.min(hi, cols.index(right - headW + ox));
      return [a, b] as const;
    };
    type Region = { x: number; y: number; w: number; h: number; ox: number; oy: number; r0: number; r1: number; c0: number; c1: number };
    const regions: Region[] = [];
    const addRegion = (x: number, y: number, w: number, h: number, ox: number, oy: number, rLo: number, rHi: number, cLo: number, cHi: number) => {
      if (w <= 0 || h <= 0 || rHi < rLo || cHi < cLo) return;
      const [r0, r1] = visRows(oy, y, y + h, rLo, rHi);
      const [c0, c1] = visCols(ox, x, x + w, cLo, cHi);
      regions.push({ x, y, w, h, ox, oy, r0, r1, c0, c1 });
    };
    const mainX = headW + fw;
    const mainY = headH + fh;
    addRegion(mainX, mainY, W - mainX, H - mainY, sx, sy, fr, s.rows - 1, fc, s.cols - 1);
    if (fr) addRegion(mainX, headH, W - mainX, fh, sx, 0, 0, fr - 1, fc, s.cols - 1);
    if (fc) addRegion(headW, mainY, fw, H - mainY, 0, sy, fr, s.rows - 1, 0, fc - 1);
    if (fr && fc) addRegion(headW, headH, fw, fh, 0, 0, 0, fr - 1, 0, fc - 1);

    const merges = s.merges;
    const mergeAt = (r: number, c: number) => {
      for (const m of merges) if (r >= m.r1 && r <= m.r2 && c >= m.c1 && c <= m.c2) return m;
      return null;
    };

    for (const g of regions) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(g.x, g.y, g.w, g.h);
      ctx.clip();
      const X = (c: number) => headW + cols.pos(c) - g.ox;
      const Y = (r: number) => headH + rows.pos(r) - g.oy;
      // gridlines
      if (p.gridlines) {
        ctx.strokeStyle = th.grid;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let c = g.c0; c <= g.c1 + 1; c++) {
          const x = Math.round(X(c)) - 0.5;
          ctx.moveTo(x, g.y);
          ctx.lineTo(x, g.y + g.h);
        }
        for (let r = g.r0; r <= g.r1 + 1; r++) {
          if (s.hidden.has(r)) continue;
          const y = Math.round(Y(r)) - 0.5;
          ctx.moveTo(g.x, y);
          ctx.lineTo(g.x + g.w, y);
        }
        ctx.stroke();
      }
      // merged areas and fills
      for (const m of merges) {
        if (m.r2 < g.r0 || m.r1 > g.r1 || m.c2 < g.c0 || m.c1 > g.c1) continue;
        const st = book.get(s.id, m.r1, m.c1)?.s;
        ctx.fillStyle = st?.fill ?? th.bg;
        ctx.fillRect(X(m.c1), Y(m.r1), X(m.c2 + 1) - X(m.c1) - 1, Y(m.r2 + 1) - Y(m.r1) - 1);
      }
      const borders: [number, number, number, number, string][] = [];
      for (let r = g.r0; r <= g.r1; r++) {
        if (s.hidden.has(r)) continue;
        for (let c = g.c0; c <= g.c1; c++) {
          const cell = book.get(s.id, r, c);
          const st = cell?.s;
          if (!st) continue;
          if (st.fill && !mergeAt(r, c)) {
            ctx.fillStyle = st.fill;
            ctx.fillRect(X(c) - 1, Y(r) - 1, X(c + 1) - X(c) + 1, Y(r + 1) - Y(r) + 1);
          }
          if (st.bt || st.br || st.bb || st.bl) {
            const x1 = Math.round(X(c)) - 0.5;
            const y1 = Math.round(Y(r)) - 0.5;
            const x2 = Math.round(X(c + 1)) - 0.5;
            const y2 = Math.round(Y(r + 1)) - 0.5;
            if (st.bt) borders.push([x1, y1, x2, y1, st.bt]);
            if (st.bb) borders.push([x1, y2, x2, y2, st.bb]);
            if (st.bl) borders.push([x1, y1, x1, y2, st.bl]);
            if (st.br) borders.push([x2, y1, x2, y2, st.br]);
          }
        }
      }
      ctx.lineWidth = 1;
      for (const [x1, y1, x2, y2, col] of borders) {
        ctx.strokeStyle = col;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      // text (start a few columns early so overflow from the left still shows)
      ctx.textBaseline = "middle";
      const cStart = Math.max(g === regions[0] ? fc : 0, g.c0 - 8);
      for (let r = g.r0; r <= g.r1; r++) {
        if (s.hidden.has(r)) continue;
        for (let c = cStart; c <= g.c1; c++) {
          const m = mergeAt(r, c);
          if (m && (m.r1 !== r || m.c1 !== c)) {
            // draw a merge once, when its top-left is off-screen but the merge is visible
            if (!(m.r1 < g.r0 && r === g.r0 && c === Math.max(m.c1, cStart)) && !(m.c1 < cStart && c === cStart && r === Math.max(m.r1, g.r0))) continue;
          }
          const ar = m ? m.r1 : r;
          const ac = m ? m.c1 : c;
          const cell = book.get(s.id, ar, ac);
          if (!cell) continue;
          const d = book.display(s.id, ar, ac);
          let text = d.text;
          const st = cell.s;
          const filterBtn = s.filter && ar === s.filter.r && ac >= s.filter.c1 && ac <= s.filter.c2;
          if (!text) continue;
          const font = `${st?.i ? "italic " : ""}${st?.b ? "bold " : ""}${baseFont}`;
          ctx.font = font;
          const x = X(ac);
          const y = Y(ar);
          const cw = (m ? X(m.c2 + 1) : X(ac + 1)) - x;
          const ch = (m ? Y(m.r2 + 1) : Y(ar + 1)) - y;
          const avail = cw - pad * 2 - (filterBtn ? FILTER_W * zoom : 0);
          let color = d.color ?? st?.color;
          if (!color && st?.fill) color = luminance(st.fill) > 0.55 ? "#111827" : "#F9FAFB";
          ctx.fillStyle = color ?? th.text;
          const va = st?.va ?? "bottom";
          if (st?.wrap) {
            const lines = wrapLines(ctx, font, text, Math.max(4, avail));
            const total = lines.length * lineH;
            let ty = va === "top" ? y + pad + lineH / 2 : va === "middle" ? y + ch / 2 - total / 2 + lineH / 2 : y + ch - pad - total + lineH / 2;
            ctx.save();
            ctx.beginPath();
            ctx.rect(x, y, cw, ch);
            ctx.clip();
            for (const ln of lines) {
              const lw = measure(ctx, font, ln);
              const tx = d.align === "right" ? x + cw - pad - lw : d.align === "center" ? x + cw / 2 - lw / 2 : x + pad;
              ctx.fillText(ln, tx, ty);
              if (st?.u || st?.s) {
                ctx.fillRect(tx, st.u ? ty + fontPx * 0.45 : ty, lw, Math.max(1, zoom));
              }
              ty += lineH;
            }
            ctx.restore();
            continue;
          }
          const single = text.includes("\n") ? text.split("\n")[0] : text;
          text = single;
          let tw = measure(ctx, font, text);
          if (typeof d.value === "number" && tw > avail && !st?.wrap) {
            // numbers that do not fit show #### like Excel
            text = "#".repeat(Math.max(1, Math.floor(avail / Math.max(1, measure(ctx, font, "#")))));
            tw = measure(ctx, font, text);
          }
          const ty = va === "top" ? y + pad + fontPx / 2 + 1 : va === "middle" ? y + ch / 2 : y + ch - pad - fontPx / 2 + 1;
          let clipW = cw;
          let tx = d.align === "right" ? x + cw - pad - tw - (filterBtn ? FILTER_W * zoom : 0) : d.align === "center" ? x + cw / 2 - tw / 2 : x + pad;
          let clipX = x;
          if (tw > avail && !m) {
            if (d.align === "left") {
              let cc = ac + 1;
              while (tw > clipW - pad * 2 && cc < s.cols && cc <= g.c1 + 1 && !book.get(s.id, ar, cc)?.f && book.value(s.id, ar, cc) === null && !mergeAt(ar, cc)) {
                clipW += X(cc + 1) - X(cc);
                cc++;
              }
            } else if (d.align === "center") {
              clipX = x - (tw - cw) / 2;
              clipW = tw + pad * 2;
              tx = x + cw / 2 - tw / 2;
            }
          }
          ctx.save();
          ctx.beginPath();
          ctx.rect(clipX, y, clipW, ch);
          ctx.clip();
          ctx.fillText(text, tx, ty);
          if (st?.u) ctx.fillRect(tx, ty + fontPx * 0.45, tw, Math.max(1, zoom));
          if (st?.s) ctx.fillRect(tx, ty, tw, Math.max(1, zoom));
          ctx.restore();
        }
      }
      // filter buttons
      if (s.filter && s.filter.r >= g.r0 && s.filter.r <= g.r1) {
        const f = s.filter;
        for (let c = Math.max(f.c1, g.c0); c <= Math.min(f.c2, g.c1); c++) {
          const bw = FILTER_W * zoom;
          const x = X(c + 1) - bw - 2;
          const y = Y(f.r) + (rows.size(f.r) - bw) / 2;
          const on = !!f.crit[c];
          ctx.fillStyle = on ? th.brand : th.head;
          ctx.strokeStyle = on ? th.brand : th.grid;
          ctx.beginPath();
          ctx.roundRect(x, y, bw, bw, 3);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = on ? "#fff" : th.headText;
          ctx.beginPath();
          const cx = x + bw / 2;
          const cy = y + bw / 2 + 1;
          ctx.moveTo(cx - 3.5 * zoom, cy - 2 * zoom);
          ctx.lineTo(cx + 3.5 * zoom, cy - 2 * zoom);
          ctx.lineTo(cx, cy + 2.5 * zoom);
          ctx.closePath();
          ctx.fill();
        }
      }
      // formula reference highlights
      for (const ref of p.refs) {
        const rr = ref.rect;
        if (rr.r2 < g.r0 || rr.r1 > g.r1 || rr.c2 < g.c0 || rr.c1 > g.c1) continue;
        const x = X(rr.c1);
        const y = Y(rr.r1);
        ctx.fillStyle = ref.color + "1f";
        ctx.fillRect(x, y, X(Math.min(rr.c2, s.cols - 1) + 1) - x, Y(Math.min(rr.r2, s.rows - 1) + 1) - y);
        ctx.strokeStyle = ref.color;
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, y + 1, X(Math.min(rr.c2, s.cols - 1) + 1) - x - 2, Y(Math.min(rr.r2, s.rows - 1) + 1) - y - 2);
      }
      // selection
      const sr = p.sel;
      const x1 = X(sr.c1);
      const y1 = Y(sr.r1);
      const x2 = X(Math.min(sr.c2, s.cols - 1) + 1);
      const y2 = Y(Math.min(sr.r2, s.rows - 1) + 1);
      const single = sr.r1 === sr.r2 && sr.c1 === sr.c2;
      if (!single) {
        const am = mergeAt(p.active.r, p.active.c);
        const ax1 = X(am ? am.c1 : p.active.c);
        const ay1 = Y(am ? am.r1 : p.active.r);
        const ax2 = X((am ? am.c2 : p.active.c) + 1);
        const ay2 = Y((am ? am.r2 : p.active.r) + 1);
        ctx.fillStyle = th.brandFill;
        ctx.beginPath();
        ctx.rect(x1, y1, x2 - x1, y2 - y1);
        ctx.rect(ax1, ay1, ax2 - ax1, ay2 - ay1);
        ctx.fill("evenodd");
      }
      ctx.strokeStyle = th.brand;
      ctx.lineWidth = 2;
      ctx.strokeRect(x1, y1, x2 - x1 - 1, y2 - y1 - 1);
      // fill handle
      if (!p.editor) {
        ctx.fillStyle = th.brand;
        const hs = 6;
        ctx.fillRect(x2 - hs / 2 - 1, y2 - hs / 2 - 1, hs, hs);
        ctx.strokeStyle = th.bg;
        ctx.lineWidth = 1;
        ctx.strokeRect(x2 - hs / 2 - 1.5, y2 - hs / 2 - 1.5, hs + 1, hs + 1);
      }
      // copy marquee
      if (p.copyRect) {
        const cr = p.copyRect;
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = th.brand;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(X(cr.c1) + 1, Y(cr.r1) + 1, X(cr.c2 + 1) - X(cr.c1) - 2, Y(cr.r2 + 1) - Y(cr.r1) - 2);
        ctx.setLineDash([]);
      }
      // fill drag preview
      if (fillPreviewRef.current) {
        const fp = fillPreviewRef.current;
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = th.headText;
        ctx.lineWidth = 1;
        ctx.strokeRect(X(fp.c1) + 0.5, Y(fp.r1) + 0.5, X(fp.c2 + 1) - X(fp.c1) - 1, Y(fp.r2 + 1) - Y(fp.r1) - 1);
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    // freeze lines
    ctx.fillStyle = th.muted;
    if (fr) ctx.fillRect(headW, headH + fh - 1, W - headW, 2);
    if (fc) ctx.fillRect(headW + fw - 1, headH, 2, H - headH);

    // headers
    const sel = p.sel;
    const headFont = `${Math.round(11.5 * Math.max(0.8, Math.min(zoom, 1.4)))}px ${th.font}`;
    ctx.font = headFont;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    const drawColHeads = (x0: number, w: number, ox: number, lo: number, hi: number) => {
      if (w <= 0 || hi < lo) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, 0, w, headH);
      ctx.clip();
      ctx.fillStyle = th.head;
      ctx.fillRect(x0, 0, w, headH);
      const [a, b] = visCols(ox, x0, x0 + w, lo, hi);
      for (let c = a; c <= b; c++) {
        const x = headW + cols.pos(c) - ox;
        const cw = cols.size(c);
        const on = c >= sel.c1 && c <= sel.c2;
        if (on) {
          ctx.fillStyle = th.headSel;
          ctx.fillRect(x, 0, cw, headH);
        }
        ctx.fillStyle = on ? th.headSelText : th.headText;
        ctx.fillText(colName(c), x + cw / 2, headH / 2 + 0.5);
        ctx.fillStyle = th.grid;
        ctx.fillRect(Math.round(x + cw) - 1, 0, 1, headH);
      }
      ctx.restore();
    };
    const drawRowHeads = (y0: number, h: number, oy: number, lo: number, hi: number) => {
      if (h <= 0 || hi < lo) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, y0, headW, h);
      ctx.clip();
      ctx.fillStyle = th.head;
      ctx.fillRect(0, y0, headW, h);
      const [a, b] = visRows(oy, y0, y0 + h, lo, hi);
      for (let r = a; r <= b; r++) {
        const rh = rows.size(r);
        if (!rh) continue;
        const y = headH + rows.pos(r) - oy;
        const on = r >= sel.r1 && r <= sel.r2;
        if (on) {
          ctx.fillStyle = th.headSel;
          ctx.fillRect(0, y, headW, rh);
        }
        ctx.fillStyle = on ? th.headSelText : s.hidden.size && s.filter && r > s.filter.r && r <= s.filter.r2 ? th.brand : th.headText;
        ctx.fillText(String(r + 1), headW / 2, y + rh / 2 + 0.5);
        ctx.fillStyle = th.grid;
        ctx.fillRect(0, Math.round(y + rh) - 1, headW, 1);
      }
      ctx.restore();
    };
    drawColHeads(headW + fw, W - headW - fw, sx, fc, s.cols - 1);
    if (fc) drawColHeads(headW, fw, 0, 0, fc - 1);
    drawRowHeads(headH + fh, H - headH - fh, sy, fr, s.rows - 1);
    if (fr) drawRowHeads(headH, fh, 0, 0, fr - 1);
    ctx.fillStyle = th.head;
    ctx.fillRect(0, 0, headW, headH);
    ctx.fillStyle = th.grid;
    ctx.fillRect(0, headH - 1, W, 1);
    ctx.fillRect(headW - 1, 0, 1, H);
    // corner triangle
    ctx.fillStyle = th.muted;
    ctx.beginPath();
    ctx.moveTo(headW - 4, headH - 12);
    ctx.lineTo(headW - 4, headH - 4);
    ctx.lineTo(headW - 12, headH - 4);
    ctx.closePath();
    ctx.fill();
    ctx.textAlign = "start";
  }, [frozen, zoom]);

  const fillPreviewRef = useRef<Rect | null>(null);
  fillPreviewRef.current = fillPreview;

  const schedule = useCallback(() => {
    if (!raf.current) raf.current = requestAnimationFrame(draw);
  }, [draw]);
  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    },
    [],
  );
  // redraw on any prop/state change
  useEffect(() => {
    schedule();
  });
  void themeV;

  // ---------- hit testing ----------
  const hit = useCallback(
    (x: number, y: number): HitTarget => {
      const { rows, cols, headW, headH, sx, sy } = geo.current;
      const { fh, fw } = frozen();
      if (x < headW && y < headH) return { kind: "corner" };
      const cx = x - headW;
      const cy = y - headH;
      const c = cx < fw ? cols.index(cx) : cols.index(cx + sx);
      const r = cy < fh ? rows.index(cy) : rows.index(cy + sy);
      if (y < headH) return { kind: "col", c };
      if (x < headW) return { kind: "row", r };
      return { kind: "cell", r, c };
    },
    [frozen],
  );

  /** Near a column/row border in the header? Returns the index to resize. */
  const resizeHit = useCallback(
    (x: number, y: number): { axis: "col" | "row"; i: number } | null => {
      const { rows, cols, headW, headH } = geo.current;
      const t = hit(x, y);
      if (t.kind === "col") {
        const b = box(0, t.c);
        if (Math.abs(x - (b.x + b.w)) <= 4) return { axis: "col", i: t.c };
        if (Math.abs(x - b.x) <= 4 && t.c > 0 && b.x > headW + 2) return { axis: "col", i: t.c - 1 };
      }
      if (t.kind === "row") {
        const b = box(t.r, 0);
        if (Math.abs(y - (b.y + b.h)) <= 3) return { axis: "row", i: t.r };
        if (Math.abs(y - b.y) <= 3 && t.r > 0 && b.y > headH + 2) {
          let i = t.r - 1;
          while (i > 0 && rows.size(i) === 0) i--;
          return { axis: "row", i };
        }
      }
      void cols;
      return null;
    },
    [hit, box],
  );

  const onFillHandle = useCallback(
    (x: number, y: number) => {
      const sr = P.current.sel;
      const s = P.current.sheet;
      const b = box(sr.r1, sr.c1, Math.min(sr.r2, s.rows - 1), Math.min(sr.c2, s.cols - 1));
      return Math.abs(x - (b.x + b.w)) <= 6 && Math.abs(y - (b.y + b.h)) <= 6;
    },
    [box],
  );

  const local = (e: { clientX: number; clientY: number }) => {
    const r = scroller.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  // auto-scroll while dragging near the edges
  const autoRaf = useRef(0);
  const autoScroll = useCallback(() => {
    autoRaf.current = 0;
    const d = drag.current;
    const el = scroller.current;
    if (!d || !el || d.kind === "resize") return;
    const { w, h, headW, headH } = geo.current;
    let dx = 0;
    let dy = 0;
    if (d.lastX > w - 12) dx = Math.min(40, d.lastX - (w - 12));
    else if (d.lastX < headW + 4 && d.kind !== "row") dx = -Math.min(40, headW + 4 - d.lastX);
    if (d.lastY > h - 12) dy = Math.min(40, d.lastY - (h - 12));
    else if (d.lastY < headH + 4 && d.kind !== "col") dy = -Math.min(40, headH + 4 - d.lastY);
    if (dx || dy) {
      el.scrollLeft += dx;
      el.scrollTop += dy;
      moveDrag(d.lastX, d.lastY);
      autoRaf.current = requestAnimationFrame(autoScroll);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function moveDrag(x: number, y: number) {
    const d = drag.current;
    if (!d) return;
    d.lastX = x;
    d.lastY = y;
    const h = P.current.handlers;
    if (d.kind === "resize") {
      const pos = d.axis === "col" ? x : y;
      const size = Math.max(d.axis === "col" ? 16 : 10, d.startSize! + (pos - d.start!));
      const b = d.axis === "col" ? box(0, d.i!) : box(d.i!, 0);
      setResizeGuide({ axis: d.axis!, pos: (d.axis === "col" ? b.x : b.y) + size });
      return;
    }
    const t = hit(Math.max(geo.current.headW + 1, x), Math.max(geo.current.headH + 1, y));
    if (t.kind !== "cell") return;
    if (d.kind === "cell") h.onCellDrag(t.r, t.c);
    else if (d.kind === "col") h.onHeaderDrag("col", t.c);
    else if (d.kind === "row") h.onHeaderDrag("row", t.r);
    else if (d.kind === "fill") {
      const sr = P.current.sel;
      const down = t.r - sr.r2;
      const up = sr.r1 - t.r;
      const right = t.c - sr.c2;
      const left = sr.c1 - t.c;
      const m = Math.max(down, up, right, left);
      let f: Rect | null = null;
      if (m > 0) {
        if (m === down) f = { ...sr, r2: t.r };
        else if (m === up) f = { ...sr, r1: t.r };
        else if (m === right) f = { ...sr, c2: t.c };
        else f = { ...sr, c1: t.c };
      }
      d.fill = f;
      setFillPreview(f);
    }
    if (!autoRaf.current) autoRaf.current = requestAnimationFrame(autoScroll);
  }

  const lastDown = useRef({ t: 0, x: 0, y: 0 });

  function onPointerDown(e: React.PointerEvent) {
    const el = scroller.current!;
    const { x, y } = local(e);
    if (x >= el.clientWidth || y >= el.clientHeight) return; // scrollbars
    const h = P.current.handlers;
    const now = Date.now();
    const dbl = now - lastDown.current.t < 400 && Math.abs(x - lastDown.current.x) < 5 && Math.abs(y - lastDown.current.y) < 5;
    lastDown.current = { t: now, x, y };
    const touch = e.pointerType === "touch";
    if (e.button === 2) return;
    const rz = resizeHit(x, y);
    if (rz) {
      e.preventDefault();
      if (dbl) {
        h.onAutoFit(rz.axis, rz.i);
        return;
      }
      const { rows, cols } = geo.current;
      drag.current = { kind: "resize", axis: rz.axis, i: rz.i, start: rz.axis === "col" ? x : y, startSize: rz.axis === "col" ? cols.size(rz.i) : rows.size(rz.i), lastX: x, lastY: y };
      el.setPointerCapture(e.pointerId);
      moveDrag(x, y);
      return;
    }
    if (!P.current.editor && onFillHandle(x, y)) {
      e.preventDefault();
      if (dbl) {
        h.onFillDouble();
        return;
      }
      drag.current = { kind: "fill", lastX: x, lastY: y, fill: null };
      el.setPointerCapture(e.pointerId);
      return;
    }
    const t = hit(x, y);
    if (t.kind === "corner") {
      h.onCorner();
      return;
    }
    if (t.kind === "col" || t.kind === "row") {
      e.preventDefault();
      h.onHeaderDown(t.kind, t.kind === "col" ? t.c : t.r, e.shiftKey);
      if (!touch) {
        drag.current = { kind: t.kind, lastX: x, lastY: y };
        el.setPointerCapture(e.pointerId);
      }
      return;
    }
    // filter button
    const s = P.current.sheet;
    if (s.filter && t.r === s.filter.r && t.c >= s.filter.c1 && t.c <= s.filter.c2) {
      const b = box(t.r, t.c);
      if (x >= b.x + b.w - FILTER_W * zoom - 4) {
        e.preventDefault();
        const r = scroller.current!.getBoundingClientRect();
        h.onFilterButton(t.c, r.left + b.x + b.w, r.top + b.y + b.h);
        return;
      }
    }
    if (dbl) {
      e.preventDefault();
      h.onCellDouble(t.r, t.c);
      return;
    }
    if (!touch) e.preventDefault();
    h.onCellDown(t.r, t.c, { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey });
    if (!touch) {
      drag.current = { kind: "cell", lastX: x, lastY: y };
      el.setPointerCapture(e.pointerId);
    }
  }

  function onPointerMove(e: React.PointerEvent) {
    const { x, y } = local(e);
    if (drag.current) {
      moveDrag(x, y);
      return;
    }
    if (e.pointerType !== "mouse") return;
    const rz = resizeHit(x, y);
    const c = rz ? (rz.axis === "col" ? "col-resize" : "row-resize") : !P.current.editor && onFillHandle(x, y) ? "crosshair" : "cell";
    if (c !== cursor) setCursor(c);
  }

  function onPointerUp(e: React.PointerEvent) {
    const d = drag.current;
    drag.current = null;
    cancelAnimationFrame(autoRaf.current);
    autoRaf.current = 0;
    try {
      scroller.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* not captured */
    }
    if (!d) return;
    const h = P.current.handlers;
    if (d.kind === "resize") {
      setResizeGuide(null);
      const { x, y } = local(e);
      const pos = d.axis === "col" ? x : y;
      const size = Math.max(d.axis === "col" ? 16 : 10, d.startSize! + (pos - d.start!));
      if (Math.abs(pos - d.start!) > 1) h.onResize(d.axis!, d.i!, Math.round(size / zoom));
      return;
    }
    if (d.kind === "fill") {
      setFillPreview(null);
      if (d.fill) h.onFill(d.fill);
      return;
    }
    if (d.kind === "cell") h.onCellUp();
  }

  function onContext(e: React.MouseEvent) {
    e.preventDefault();
    const { x, y } = local(e);
    P.current.handlers.onContext(hit(x, y), e.clientX, e.clientY);
  }

  function onScroll() {
    const el = scroller.current!;
    setScroll({ x: el.scrollLeft, y: el.scrollTop });
    const { rows, cols, headH, headW } = geo.current;
    const s = P.current.sheet;
    if (el.scrollTop + el.clientHeight > headH + rows.total - 400) P.current.book.grow(s.id, s.rows + 1000, s.cols);
    if (el.scrollLeft + el.clientWidth > headW + cols.total - 300) P.current.book.grow(s.id, s.rows, s.cols + 10);
  }

  // ---------- imperative API ----------
  useImperativeHandle(
    ref,
    () => ({
      focus() {
        const el = sinkBox.current?.querySelector("textarea");
        el?.focus({ preventScroll: true });
      },
      scrollTo(r: number, c: number) {
        const el = scroller.current;
        if (!el) return;
        const { rows, cols, headW, headH } = geo.current;
        const { fr, fc, fh, fw } = frozen();
        const vw = el.clientWidth - headW - fw;
        const vh = el.clientHeight - headH - fh;
        if (r >= fr) {
          const top = rows.pos(r) - fh;
          const bot = rows.pos(r + 1) - fh;
          if (top < el.scrollTop) el.scrollTop = top;
          else if (bot > el.scrollTop + vh) el.scrollTop = bot - vh;
        }
        if (c >= fc) {
          const left = cols.pos(c) - fw;
          const right = cols.pos(c + 1) - fw;
          if (left < el.scrollLeft) el.scrollLeft = left;
          else if (right > el.scrollLeft + vw) el.scrollLeft = Math.min(left, right - vw);
        }
        setScroll({ x: el.scrollLeft, y: el.scrollTop });
      },
      pageRows() {
        const { h, headH } = geo.current;
        return Math.max(1, Math.floor((h - headH) / (24 * zoom)) - 1);
      },
      cellBox(r: number, c: number) {
        return box(r, c);
      },
    }),
    [box, frozen, zoom],
  );

  const spacerW = headW + cols.total + 40;
  const spacerH = headH + rows.total + 40;

  // editor position
  const ed = props.editor;
  const am = sheet.merges.find((m) => inRect(m, props.active.r, props.active.c));
  const ab = box(am ? am.r1 : props.active.r, am ? am.c1 : props.active.c, am ? am.r2 : props.active.r, am ? am.c2 : props.active.c);
  const eb = ed ? ab : null;

  return (
    <div ref={wrap} className="relative h-full min-h-0 w-full overflow-hidden bg-surface-card" dir="ltr">
      <div ref={probe} aria-hidden="true" className="pointer-events-none invisible absolute -z-10 h-0 w-0 overflow-hidden">
        <span className="p-card bg-surface-card" />
        <span className="p-section bg-surface-section" />
        <span className="p-border border border-border" />
        <span className="p-primary text-text-primary" />
        <span className="p-secondary text-text-secondary" />
        <span className="p-tertiary text-text-tertiary" />
        <span className="p-brand bg-brand-primary" />
        <span className="p-brand-light bg-brand-primary-light" />
        <span className="p-brand-text text-brand-primary" />
      </div>
      <canvas ref={canvas} className="pointer-events-none absolute start-0 top-0" />
      <div
        ref={scroller}
        role="grid"
        aria-label={props.label}
        aria-rowcount={sheet.rows}
        aria-colcount={sheet.cols}
        className="absolute inset-0 overflow-auto overscroll-contain"
        style={{ cursor }}
        onScroll={onScroll}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={onContext}
      >
        <div style={{ width: spacerW, height: spacerH }} />
      </div>
      {resizeGuide && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bg-brand-primary"
          style={resizeGuide.axis === "col" ? { left: resizeGuide.pos - 1, top: 0, width: 2, height: "100%" } : { top: resizeGuide.pos - 1, left: 0, height: 2, width: "100%" }}
        />
      )}
      {ed && eb && (
        <div className="absolute z-10" style={{ left: Math.max(headW, eb.x), top: Math.max(headH, eb.y), minWidth: eb.w, minHeight: eb.h, maxWidth: Math.max(eb.w, size.w - Math.max(headW, eb.x) - 4) }}>
          {ed}
        </div>
      )}
      <div ref={sinkBox} className="pointer-events-none absolute h-px w-px overflow-hidden opacity-0" style={{ left: Math.min(Math.max(0, ab.x), Math.max(0, size.w - 2)), top: Math.min(Math.max(0, ab.y), Math.max(0, size.h - 2)) }}>
        {props.sink}
      </div>
    </div>
  );
});
