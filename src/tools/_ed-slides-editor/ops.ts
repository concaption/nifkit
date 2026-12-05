// Pure deck operations used by the editor (no React).
import { bounds, cloneObj, cloneSlide, fitGroup, groupOf, tableSize, ungroup, unionBox, type Box, type Deck, type Obj, type Slide } from "./model";
import { applyRunAll, type RunStyle } from "./richtext";

export function updSlide(d: Deck, i: number, fn: (s: Slide) => Slide): Deck {
  const s = d.slides[i];
  if (!s) return d;
  const n = fn(s);
  if (n === s) return d;
  const slides = d.slides.slice();
  slides[i] = n;
  return { ...d, slides };
}

export function updObjs(d: Deck, i: number, ids: string[], fn: (o: Obj) => Obj): Deck {
  const set = new Set(ids);
  return updSlide(d, i, (s) => ({ ...s, objs: s.objs.map((o) => (set.has(o.id) ? fn(o) : o)) }));
}

export function moveObj(o: Obj, dx: number, dy: number): Obj {
  if (o.kind === "group") return fitGroup(o, { x: o.x + dx, y: o.y + dy, w: o.w, h: o.h });
  return { ...o, x: o.x + dx, y: o.y + dy };
}

/** Set an object's box, scaling children / table tracks as needed. */
export function setBox(o: Obj, b: Box): Obj {
  if (o.kind === "group") return fitGroup(o, b);
  if (o.kind === "table") {
    const sx = o.w ? b.w / o.w : 1,
      sy = o.h ? b.h / o.h : 1;
    return tableSize({ ...o, x: b.x, y: b.y, colW: o.colW.map((c) => c * sx), rowH: o.rowH.map((r) => r * sy) });
  }
  return { ...o, ...b };
}

export type AlignHow = "left" | "hcenter" | "right" | "top" | "vmiddle" | "bottom";

export function alignObjs(objs: Obj[], ids: string[], how: AlignHow, slide: Box): Obj[] {
  const sel = objs.filter((o) => ids.includes(o.id));
  const ref = sel.length > 1 ? unionBox(sel.map(bounds))! : slide;
  return objs.map((o) => {
    if (!ids.includes(o.id)) return o;
    const b = bounds(o);
    let dx = 0,
      dy = 0;
    if (how === "left") dx = ref.x - b.x;
    if (how === "hcenter") dx = ref.x + ref.w / 2 - (b.x + b.w / 2);
    if (how === "right") dx = ref.x + ref.w - (b.x + b.w);
    if (how === "top") dy = ref.y - b.y;
    if (how === "vmiddle") dy = ref.y + ref.h / 2 - (b.y + b.h / 2);
    if (how === "bottom") dy = ref.y + ref.h - (b.y + b.h);
    return moveObj(o, dx, dy);
  });
}

export function distributeObjs(objs: Obj[], ids: string[], axis: "h" | "v"): Obj[] {
  const sel = objs.filter((o) => ids.includes(o.id)).map((o) => ({ o, b: bounds(o) }));
  if (sel.length < 3) return objs;
  sel.sort((a, b) => (axis === "h" ? a.b.x - b.b.x : a.b.y - b.b.y));
  const first = sel[0].b,
    last = sel[sel.length - 1].b;
  const span = axis === "h" ? last.x + last.w - first.x : last.y + last.h - first.y;
  const used = sel.reduce((a, s) => a + (axis === "h" ? s.b.w : s.b.h), 0);
  const gap = (span - used) / (sel.length - 1);
  let pos = axis === "h" ? first.x : first.y;
  const moved = new Map<string, Obj>();
  for (const s of sel) {
    const d = pos - (axis === "h" ? s.b.x : s.b.y);
    moved.set(s.o.id, moveObj(s.o, axis === "h" ? d : 0, axis === "v" ? d : 0));
    pos += (axis === "h" ? s.b.w : s.b.h) + gap;
  }
  return objs.map((o) => moved.get(o.id) ?? o);
}

export type ZHow = "front" | "back" | "forward" | "backward";

export function zOrder(objs: Obj[], ids: string[], how: ZHow): Obj[] {
  const set = new Set(ids);
  const sel = objs.filter((o) => set.has(o.id));
  const rest = objs.filter((o) => !set.has(o.id));
  if (how === "front") return [...rest, ...sel];
  if (how === "back") return [...sel, ...rest];
  const arr = objs.slice();
  if (how === "forward") {
    for (let i = arr.length - 2; i >= 0; i--) if (set.has(arr[i].id) && !set.has(arr[i + 1].id)) [arr[i], arr[i + 1]] = [arr[i + 1], arr[i]];
  } else {
    for (let i = 1; i < arr.length; i++) if (set.has(arr[i].id) && !set.has(arr[i - 1].id)) [arr[i], arr[i - 1]] = [arr[i - 1], arr[i]];
  }
  return arr;
}

export function groupSel(objs: Obj[], ids: string[]): { objs: Obj[]; id: string | null } {
  const set = new Set(ids);
  const sel = objs.filter((o) => set.has(o.id));
  if (sel.length < 2) return { objs, id: null };
  const g = groupOf(sel);
  const idx = Math.max(...sel.map((o) => objs.indexOf(o)));
  const out: Obj[] = [];
  objs.forEach((o, i) => {
    if (i === idx) out.push(g);
    if (!set.has(o.id)) out.push(o);
  });
  return { objs: out, id: g.id };
}

export function ungroupSel(objs: Obj[], ids: string[]): { objs: Obj[]; ids: string[] } {
  const out: Obj[] = [];
  const newIds: string[] = [];
  for (const o of objs) {
    if (ids.includes(o.id) && o.kind === "group") {
      const kids = ungroup(o);
      out.push(...kids);
      newIds.push(...kids.map((k) => k.id));
    } else out.push(o);
  }
  return { objs: out, ids: newIds };
}

export function duplicateSlide(d: Deck, i: number): Deck {
  const slides = d.slides.slice();
  slides.splice(i + 1, 0, cloneSlide(d.slides[i]));
  return { ...d, slides };
}

export function pasteObjs(objs: Obj[], clip: Obj[], offset: number): { objs: Obj[]; ids: string[] } {
  const copies = clip.map((o) => cloneObj(o, offset, offset));
  return { objs: [...objs, ...copies], ids: copies.map((c) => c.id) };
}

/** Apply a run style patch to every text in the object (shape text, all table cells, group children). */
export function styleObj(o: Obj, patch: Partial<RunStyle>): Obj {
  if (o.kind === "shape" && o.text) return { ...o, text: applyRunAll(o.text, patch) };
  if (o.kind === "table") return { ...o, cells: o.cells.map((r) => r.map((c) => ({ ...c, text: applyRunAll(c.text, patch) }))) };
  if (o.kind === "group") return { ...o, children: o.children.map((c) => styleObj(c, patch)) };
  return o;
}

export function findText(o: Obj) {
  if (o.kind === "shape") return o.text;
  if (o.kind === "table") return o.cells[0]?.[0]?.text;
  return undefined;
}

/** Re-theme a deck: swap theme colours and fonts on text and shapes that use the old theme's values. */
export function applyTheme(d: Deck, th: Deck["theme"]): Deck {
  const old = d.theme;
  const cmap: Record<string, string> = { [old.bg]: th.bg, [old.fg]: th.fg, [old.muted]: th.muted, [old.accent]: th.accent, [old.accent2]: th.accent2 };
  const fmap: Record<string, string> = { [old.head]: th.head, [old.body]: th.body };
  const c = (v: string | null | undefined) => (v && cmap[v] ? cmap[v] : v);
  const f = (v: string | undefined) => (v && fmap[v] ? fmap[v] : v);
  const run = <T extends RunStyle>(r: T): T => ({ ...r, color: c(r.color) ?? r.color, font: f(r.font) });
  const tb = <T extends { paras: { runs: RunStyle[]; end?: RunStyle }[] }>(t: T | undefined): T | undefined => t && { ...t, paras: t.paras.map((p) => ({ ...p, runs: p.runs.map(run), end: p.end && run(p.end) })) };
  const obj = (o: Obj): Obj => {
    switch (o.kind) {
      case "shape":
        return { ...o, fill: c(o.fill) ?? null, stroke: c(o.stroke) ?? null, text: tb(o.text) };
      case "line":
        return { ...o, stroke: c(o.stroke) ?? o.stroke };
      case "table":
        return { ...o, border: c(o.border) ?? o.border, cells: o.cells.map((r) => r.map((x) => ({ ...x, fill: c(x.fill) ?? null, text: tb(x.text)! }))) };
      case "group":
        return { ...o, children: o.children.map(obj) };
      default:
        return o;
    }
  };
  return { ...d, theme: th, slides: d.slides.map((s) => ({ ...s, bg: { ...s.bg, color: c(s.bg.color) ?? s.bg.color }, objs: s.objs.map(obj) })) };
}
