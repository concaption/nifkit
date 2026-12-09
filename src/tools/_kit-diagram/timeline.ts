// Timeline renderer: events, ranges and eras in, one SVG string out. Horizontal or vertical, spaced by date or
// evenly, cards placed in lanes so they never overlap. Pure, so it runs under node --test.
import { looseValue, monthLabel, monthTicks, yearLabel } from "./dates";
import { esc, niceTicks, truncate, wrapText } from "./format";
import { glyph } from "./glyphs";
import { inkOn, mix, seriesColor, type DiagramTheme } from "./theme";

export type EventKind = "event" | "range" | "era";
export type TEvent = { id: string; kind: EventKind; start: string; end: string; title: string; text: string; color: string; icon: string };
export type TimelineDoc = {
  events: TEvent[];
  orient: "h" | "v";
  spacing: "scaled" | "even";
  alternate: boolean;
  title: string;
  subtitle: string;
  cardWidth: number;
  showText: boolean;
};

export type TimelineLabels = { bc: string; months?: string[] };

const n2 = (v: number) => (Math.round(v * 100) / 100).toString();

function txt(x: number, y: number, s: string, size: number, fill: string, o: { anchor?: string; weight?: number; baseline?: string } = {}) {
  return `<text x="${n2(x)}" y="${n2(y)}" font-size="${size}" fill="${fill}"${o.anchor ? ` text-anchor="${o.anchor}"` : ""}${o.weight ? ` font-weight="${o.weight}"` : ""}${o.baseline ? ` dominant-baseline="${o.baseline}"` : ""}>${esc(s)}</text>`;
}

/** True when every event (and era) has a parseable start date. */
export function allDated(events: TEvent[]): boolean {
  return events.length > 0 && events.every((e) => looseValue(e.start) != null);
}

type Item = { e: TEvent; i: number; color: string; v: number | null; ve: number | null; lines: string[]; textLines: string[]; dateText: string; h: number };

/** Ticks along a date axis: years (any span) or months (spans under ~3 years). */
function dateTicks(a: number, b: number, len: number, labels: TimelineLabels): { v: number; label: string }[] {
  const span = b - a;
  const target = Math.max(2, Math.round(len / 110));
  if (span < 3) {
    const months = span * 12;
    const step = [1, 2, 3, 6].find((s) => months / s <= target) ?? 12;
    return monthTicks(a, b, step).map((v) => ({ v, label: monthLabel(v, labels.months) }));
  }
  const nt = niceTicks(a, b, target);
  const step = Math.max(1, nt.step);
  const out: { v: number; label: string }[] = [];
  for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push({ v, label: yearLabel(v, labels.bc) });
  return out;
}

export function renderTimeline(doc: TimelineDoc, th: DiagramTheme, labels: TimelineLabels = { bc: "BC" }, selected?: string | null): { svg: string; width: number; height: number } {
  const pad = 32;
  const cw = Math.max(120, Math.min(320, doc.cardWidth));
  const fsT = 14,
    fsD = 12,
    fsX = 12.5;
  const scaled = doc.spacing === "scaled" && allDated(doc.events);
  const eras = doc.events.filter((e) => e.kind === "era");
  let items: Item[] = doc.events
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e.kind !== "era")
    .map(({ e, i }) => {
      const color = e.color || seriesColor(th.palette, i, th.dark);
      const v = looseValue(e.start);
      const ve = e.kind === "range" && e.end ? looseValue(e.end, true) : null;
      const inner = cw - 24;
      const lines = wrapText(e.title || " ", fsT, inner, 2, true);
      const textLines = doc.showText && e.text ? wrapText(e.text, fsX, inner, 4) : [];
      const dateText = e.kind === "range" && e.end ? `${e.start} - ${e.end}` : e.start;
      const h = 12 + (dateText ? fsD + 6 : 0) + lines.length * (fsT + 4) + (textLines.length ? 4 + textLines.length * (fsX + 4) : 0) + 8;
      return { e, i, color, v, ve, lines, textLines, dateText, h };
    });
  if (scaled) items = [...items].sort((a, b) => a.v! - b.v! || a.i - b.i);

  // Value range (events, range ends, eras).
  let lo = Infinity,
    hi = -Infinity;
  if (scaled) {
    for (const it of items) {
      lo = Math.min(lo, it.v!);
      hi = Math.max(hi, it.ve ?? it.v!);
    }
    for (const e of eras) {
      const a = looseValue(e.start),
        b = e.end ? looseValue(e.end, true) : null;
      if (a != null) (lo = Math.min(lo, a)), (hi = Math.max(hi, b ?? a));
    }
    if (!Number.isFinite(lo)) (lo = 0), (hi = 1);
    if (hi - lo < 1e-6) (lo -= 0.5), (hi += 0.5);
    const m = (hi - lo) * 0.03;
    lo -= m;
    hi += m;
  }

  const out: string[] = [];
  const head: string[] = [];
  let top = pad;
  if (doc.title) {
    head.push(txt(pad, top + 20, doc.title, 22, th.fg, { weight: 700 }));
    top += 30;
  }
  if (doc.subtitle) {
    head.push(txt(pad, top + 14, doc.subtitle, 14, th.sub));
    top += 22;
  }
  if (doc.title || doc.subtitle) top += 14;

  const card = (it: Item, x: number, y: number) => {
    const sel = selected === it.e.id;
    const parts: string[] = [];
    parts.push(`<g data-ev="${esc(it.e.id)}" style="cursor:pointer">`);
    parts.push(`<rect x="${n2(x)}" y="${n2(y)}" width="${cw}" height="${n2(it.h)}" rx="10" fill="${th.card}" stroke="${sel ? th.accent : mix(it.color, th.card, 0.45)}" stroke-width="${sel ? 2.5 : 1.2}"/>`);
    parts.push(`<rect x="${n2(x)}" y="${n2(y + 10)}" width="4" height="${n2(it.h - 20)}" rx="2" fill="${it.color}"/>`);
    let cy = y + 12;
    if (it.dateText) {
      cy += fsD;
      parts.push(txt(x + 14, cy, truncate(it.dateText, fsD, cw - 24), fsD, it.color, { weight: 600 }));
      cy += 6;
    }
    for (const l of it.lines) {
      cy += fsT + 2;
      parts.push(txt(x + 14, cy, l, fsT, th.fg, { weight: 650 }));
      cy += 2;
    }
    if (it.textLines.length) cy += 4;
    for (const l of it.textLines) {
      cy += fsX + 2;
      parts.push(txt(x + 14, cy, l, fsX, th.sub));
      cy += 2;
    }
    parts.push(`<title>${esc(`${it.dateText ? it.dateText + ": " : ""}${it.e.title}${it.e.text ? "\n" + it.e.text : ""}`)}</title></g>`);
    return parts.join("");
  };
  const marker = (it: Item, x: number, y: number) => {
    if (it.e.icon) {
      return `<g data-ev="${esc(it.e.id)}" style="cursor:pointer"><circle cx="${n2(x)}" cy="${n2(y)}" r="13" fill="${it.color}" stroke="${th.bg ?? th.card}" stroke-width="3"/>${glyph(it.e.icon, x, y, 15, inkOn(it.color), 2)}</g>`;
    }
    return `<circle data-ev="${esc(it.e.id)}" cx="${n2(x)}" cy="${n2(y)}" r="6.5" fill="${it.color}" stroke="${th.bg ?? th.card}" stroke-width="3" style="cursor:pointer"/>`;
  };

  let W: number, H: number;
  if (doc.orient === "h") {
    // Main axis positions.
    const n = items.length;
    const step = doc.alternate ? cw * 0.62 : cw + 16;
    const L = scaled ? Math.max(720, n * (doc.alternate ? cw * 0.55 : cw * 0.9)) : Math.max(1, n - 1) * step;
    const x0 = pad + cw / 2;
    const X = (v: number) => x0 + ((v - lo) / (hi - lo)) * L;
    const xs = items.map((it, k) => (scaled ? X(it.v!) : x0 + k * step));
    W = x0 + L + cw / 2 + pad;

    // Lanes: [side][lane] = right edge used.
    const lanes: number[][] = [[], []];
    const place: { side: number; lane: number; left: number }[] = [];
    items.forEach((it, k) => {
      const left = Math.max(pad, Math.min(W - pad - cw, xs[k] - cw / 2));
      const pref = doc.alternate ? k % 2 : 0;
      const order = doc.alternate ? [pref, 1 - pref] : [0];
      let chosen: { side: number; lane: number } | null = null;
      for (let lane = 0; lane < 40 && !chosen; lane++)
        for (const side of order) {
          if ((lanes[side][lane] ?? -Infinity) + 10 <= left) {
            chosen = { side, lane };
            break;
          }
        }
      chosen ??= { side: order[0], lane: lanes[order[0]].length };
      lanes[chosen.side][chosen.lane] = left + cw;
      place.push({ ...chosen, left });
    });
    const hSide = [0, 1].map((s) => Math.max(0, ...items.filter((_, k) => place[k].side === s).map((it) => it.h)));
    const nLanes = [0, 1].map((s) => lanes[s].length);
    const gap = 26;
    const above = nLanes[0] ? nLanes[0] * (hSide[0] + 14) + gap : 30;

    // Range bars under the axis (scaled only), packed in rows.
    const ranges = scaled ? items.filter((it) => it.ve != null) : [];
    const rRows: number[] = [];
    const rRow = new Map<string, number>();
    for (const it of ranges) {
      const a = X(it.v!),
        b = X(it.ve!);
      let r = rRows.findIndex((end) => end + 6 <= a);
      if (r < 0) r = rRows.push(-Infinity) - 1;
      rRows[r] = b;
      rRow.set(it.e.id, r);
    }
    const tickH = scaled ? 28 : 8;
    const strip = rRows.length ? rRows.length * 26 + 8 : 0;
    const axisY = top + above;
    const belowStart = axisY + tickH + strip + gap;
    H = belowStart + (nLanes[1] ? nLanes[1] * (hSide[1] + 14) : 0) + pad - (nLanes[1] ? 0 : gap - 10);

    // Eras behind everything.
    if (scaled)
      for (const e of eras) {
        const a = looseValue(e.start),
          b = e.end ? looseValue(e.end, true) : null;
        if (a == null) continue;
        const c = e.color || seriesColor(th.palette, doc.events.indexOf(e), th.dark);
        const xa = X(a),
          xb = X(b ?? a + (hi - lo) * 0.02);
        out.push(`<g data-ev="${esc(e.id)}" style="cursor:pointer"><rect x="${n2(xa)}" y="${n2(top - 6)}" width="${n2(Math.max(2, xb - xa))}" height="${n2(H - top - pad + 12)}" rx="8" fill="${c}" fill-opacity="${th.dark ? 0.16 : 0.1}" stroke="${selected === e.id ? th.accent : "none"}" stroke-width="2"/>`);
        out.push(txt(xa + 8, top + 10, truncate(e.title, 12, Math.max(40, xb - xa - 12), true), 12, th.dark ? mix(c, "#ffffff", 0.3) : mix(c, "#000000", 0.25), { weight: 700 }));
        out.push(`<title>${esc(`${e.start}${e.end ? " - " + e.end : ""}: ${e.title}`)}</title></g>`);
      }

    // Axis.
    out.push(`<path d="M${n2(pad)} ${n2(axisY)}H${n2(W - pad)}" stroke="${th.axis}" stroke-width="2" stroke-linecap="round"/>`);
    if (scaled)
      for (const tk of dateTicks(lo, hi, L, labels)) {
        const x = X(tk.v);
        out.push(`<path d="M${n2(x)} ${n2(axisY - 4)}V${n2(axisY + 4)}" stroke="${th.axis}" stroke-width="1.5"/>`);
        out.push(txt(x, axisY + 22, tk.label, 11.5, th.muted, { anchor: "middle" }));
      }
    for (const it of ranges) {
      const r = rRow.get(it.e.id)!;
      const a = X(it.v!),
        b = X(it.ve!);
      const y = axisY + tickH + 6 + r * 26;
      const w = Math.max(6, b - a);
      out.push(`<g data-ev="${esc(it.e.id)}" style="cursor:pointer"><rect x="${n2(a)}" y="${n2(y)}" width="${n2(w)}" height="20" rx="6" fill="${it.color}" stroke="${selected === it.e.id ? th.accent : "none"}" stroke-width="2"/>`);
      const lab = truncate(it.e.title, 11.5, w - 12, true);
      if (w > 30) out.push(txt(a + 6, y + 14, lab, 11.5, inkOn(it.color), { weight: 600 }));
      out.push(`<title>${esc(`${it.dateText}: ${it.e.title}`)}</title></g>`);
    }

    // Stems, cards, markers.
    items.forEach((it, k) => {
      const p = place[k];
      const x = xs[k];
      const cx = Math.max(p.left + 14, Math.min(p.left + cw - 14, x));
      if (p.side === 0) {
        const y = axisY - gap - p.lane * (hSide[0] + 14) - it.h;
        out.push(`<path d="M${n2(x)} ${n2(axisY)}V${n2(y + it.h)}${Math.abs(cx - x) > 1 ? `M${n2(x)} ${n2(y + it.h)}` : ""}" stroke="${mix(it.color, th.bg ?? th.card, 0.35)}" stroke-width="1.5"/>`);
        out.push(card(it, p.left, y));
      } else {
        const y = belowStart + p.lane * (hSide[1] + 14);
        out.push(`<path d="M${n2(x)} ${n2(axisY)}V${n2(y)}" stroke="${mix(it.color, th.bg ?? th.card, 0.35)}" stroke-width="1.5"/>`);
        out.push(card(it, p.left, y));
      }
      out.push(marker(it, x, axisY));
    });
  } else {
    // Vertical: axis down the middle (alternate) or near the start edge.
    const axisX = doc.alternate ? pad + cw + 40 : pad + 20;
    W = doc.alternate ? axisX * 2 : axisX + 34 + cw + pad;
    const n = items.length;
    const avgH = n ? items.reduce((a, it) => a + it.h, 0) / n : 80;
    const L = scaled ? Math.max(480, n * (doc.alternate ? avgH * 0.7 : avgH + 14)) : 0;
    const Y = (v: number) => top + 20 + ((v - lo) / (hi - lo)) * L;
    const lastBottom = [-Infinity, -Infinity];
    const pos = items.map((it, k) => {
      const side = doc.alternate ? k % 2 : 1;
      const want = scaled ? Y(it.v!) : 0;
      let y: number;
      if (scaled) y = Math.max(want - 16, lastBottom[side] + 12);
      else y = Math.max(top + 10, lastBottom[side] + 12, doc.alternate ? lastBottom[1 - side] - it.h / 2 + 30 : -Infinity);
      lastBottom[side] = y + it.h;
      return { side, y, my: scaled ? want : y + 16 };
    });
    H = Math.max(top + 20 + L, ...pos.map((p, k) => p.y + items[k].h)) + pad + 10;

    if (scaled)
      for (const e of eras) {
        const a = looseValue(e.start),
          b = e.end ? looseValue(e.end, true) : null;
        if (a == null) continue;
        const c = e.color || seriesColor(th.palette, doc.events.indexOf(e), th.dark);
        const ya = Y(a),
          yb = Y(b ?? a + (hi - lo) * 0.02);
        out.push(`<g data-ev="${esc(e.id)}" style="cursor:pointer"><rect x="${n2(pad - 10)}" y="${n2(ya)}" width="${n2(W - pad * 2 + 20)}" height="${n2(Math.max(2, yb - ya))}" rx="8" fill="${c}" fill-opacity="${th.dark ? 0.16 : 0.1}" stroke="${selected === e.id ? th.accent : "none"}" stroke-width="2"/>`);
        out.push(txt(W - pad, ya + 16, truncate(e.title, 12, cw, true), 12, th.dark ? mix(c, "#ffffff", 0.3) : mix(c, "#000000", 0.25), { anchor: "end", weight: 700 }));
        out.push(`<title>${esc(`${e.start}${e.end ? " - " + e.end : ""}: ${e.title}`)}</title></g>`);
      }

    const yEnd = scaled ? top + 20 + L : Math.max(...pos.map((p) => p.my), top + 40);
    out.push(`<path d="M${n2(axisX)} ${n2(top)}V${n2(Math.max(yEnd + 10, H - pad))}" stroke="${th.axis}" stroke-width="2" stroke-linecap="round"/>`);
    if (scaled && !doc.alternate)
      for (const tk of dateTicks(lo, hi, L, labels)) {
        const y = Y(tk.v);
        out.push(`<path d="M${n2(axisX - 4)} ${n2(y)}H${n2(axisX + 4)}" stroke="${th.axis}" stroke-width="1.5"/>`);
      }
    // Ranges: bars along the axis, offset per overlap.
    if (scaled) {
      const rRows: number[] = [];
      for (const it of items) {
        if (it.ve == null) continue;
        const a = Y(it.v!),
          b = Y(it.ve);
        let r = rRows.findIndex((end) => end + 4 <= a);
        if (r < 0) r = rRows.push(-Infinity) - 1;
        rRows[r] = b;
        const x = axisX - 16 - r * 12;
        out.push(`<rect data-ev="${esc(it.e.id)}" x="${n2(x)}" y="${n2(a)}" width="8" height="${n2(Math.max(6, b - a))}" rx="4" fill="${it.color}"><title>${esc(`${it.dateText}: ${it.e.title}`)}</title></rect>`);
      }
    }
    items.forEach((it, k) => {
      const p = pos[k];
      const left = p.side === 1 ? axisX + 34 : axisX - 34 - cw;
      const edge = p.side === 1 ? left : left + cw;
      const cyCard = Math.min(p.y + it.h - 12, Math.max(p.y + 12, p.my));
      out.push(`<path d="M${n2(axisX)} ${n2(p.my)}L${n2(p.side === 1 ? axisX + 18 : axisX - 18)} ${n2(cyCard)}H${n2(edge)}" fill="none" stroke="${mix(it.color, th.bg ?? th.card, 0.35)}" stroke-width="1.5"/>`);
      out.push(card(it, left, p.y));
      out.push(marker(it, axisX, p.my));
    });
  }

  W = Math.round(Math.max(W, 320));
  H = Math.round(Math.max(H, 200));
  const bg = th.bg ? `<rect width="${W}" height="${H}" fill="${th.bg}"/>` : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" font-family="${esc(th.font)}"><title>${esc(doc.title || "Timeline")}</title>${bg}${head.join("")}${out.join("")}</svg>`;
  return { svg, width: W, height: H };
}

/* ---------------------------------------------------------------- CSV */

export const TIMELINE_COLS = ["start", "end", "title", "text", "type", "color", "icon"] as const;

/** Events to table rows (header + rows) for the DataGrid and CSV export. */
export function eventsToTable(events: TEvent[], header: string[]): { cols: string[]; rows: string[][] } {
  return { cols: header, rows: events.map((e) => [e.start, e.end, e.title, e.text, e.kind, e.color, e.icon]) };
}

/** Table back to events. Column order follows the header names when they match, else the default order. */
export function tableToEvents(t: { cols: string[]; rows: string[][] }, prev: TEvent[] = [], newId: () => string): TEvent[] {
  const lc = t.cols.map((c) => c.trim().toLowerCase());
  const find = (names: string[], fallback: number) => {
    const i = lc.findIndex((c) => names.includes(c));
    return i >= 0 ? i : fallback < t.cols.length ? fallback : -1;
  };
  const ci = {
    start: find(["start", "date", "when", "from", "year"], 0),
    end: find(["end", "to", "until", "end date"], 1),
    title: find(["title", "event", "name", "what"], 2),
    text: find(["text", "description", "details", "notes", "note"], 3),
    kind: find(["type", "kind"], 4),
    color: find(["color", "colour"], 5),
    icon: find(["icon"], 6),
  };
  const g = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
  return t.rows
    .filter((r) => r.some((c) => c.trim()))
    .map((r, k) => {
      const kindRaw = g(r, ci.kind).toLowerCase();
      const end = g(r, ci.end);
      const kind: EventKind = kindRaw === "era" ? "era" : kindRaw === "range" || (end && kindRaw !== "event") ? "range" : "event";
      const color = g(r, ci.color);
      return {
        id: prev[k]?.id ?? newId(),
        kind,
        start: g(r, ci.start),
        end,
        title: g(r, ci.title),
        text: g(r, ci.text),
        color: /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(color) ? color : "",
        icon: g(r, ci.icon),
      };
    });
}
