"use client";
// Start page modes ("nifkit:start-modes"). A mode is a preset of layout + look + sound + timer + behaviours.
// Six built-ins (editable, resettable, not deletable) plus any number of custom modes (clone/rename/delete).
// An optional schedule switches modes by time of day and weekday; a manual switch lasts until the next slot.
import { useSyncExternalStore } from "react";
import { CLASSIC_ON, MODES_KEY, WIDGETS, cleanWidgets, getStart, hasSavedStart, type WidgetId, type WidgetSlot } from "@/lib/start";
import { PALETTES, type PaletteId } from "@/lib/palettes";
import { cleanLevels, type Levels } from "./sounds";
import { PROFILES, cleanProfile, type Profile } from "./pomodoro";
import { EFFECTS, WP_DEFAULT, WP_ID, WP_POOLS, WP_ROTATES, type Effect, type WpPool, type WpRotate } from "@/lib/start-wp";

export type Bg = "plain" | "gradient" | "image" | "aurora" | "night" | "mesh" | "dusk" | "dots" | "wallpaper";
export type ClockStyle = "digital" | "analog" | "flip";
/** Most columns the grid uses on a wide screen (fewer on smaller ones; always one on a phone). */
export type Cols = 1 | 2 | 3 | 4;
export type Cards = "solid" | "glass" | "outline" | "bare";
export type Radius = "sharp" | "rounded" | "round";
export type Accent = "site" | PaletteId;
export type StartFont = "site" | "sans" | "serif" | "mono" | "rounded";
export type Width = "auto" | "narrow" | "wide" | "full";
/**
 * How a mode arranges its widgets (2026-12-06): "grid" is the free column grid (sizes and order exactly as set);
 * the others are each built-in's own template, which places the visible widgets (in the user's order) into the
 * template's zones (hero, rail, columns, dock). Any mode can use any template.
 */
export type Layout = "grid" | BuiltinId;
export type BuiltinId = "minimal" | "focus" | "study" | "relax" | "night" | "dashboard";
export const BUILTINS: BuiltinId[] = ["minimal", "focus", "study", "relax", "night", "dashboard"];
export const LAYOUTS: Layout[] = ["grid", ...BUILTINS];

export type ModeData = {
  widgets: WidgetSlot[];
  /** Layout template (see Layout). */
  layout: Layout;
  bg: Bg;
  dim: number;
  density: "comfortable" | "compact";
  clockStyle: ClockStyle;
  /** Default ambient mix when switching to this mode (never autoplays). */
  sound: Levels;
  timer: Profile;
  /** Dark, warm, dimmed, no animation. */
  night: boolean;
  /** Countdown in the tab title while the timer runs. */
  titleCountdown: boolean;
  /** Layout: max columns, page width, vertical placement. */
  cols: Cols;
  width: Width;
  valign: "top" | "center";
  /** Look: card style, corners, accent colour (site = the site-wide choice), typeface and text scale (%). */
  cards: Cards;
  radius: Radius;
  accent: Accent;
  font: StartFont;
  scale: number;
  /** Wallpaper (bg "wallpaper"): library id or "gen:<seed>", the rotation pool, how often it changes, and the
   *  slot ("h2026-12-6-14" / "d2026-12-6") the hour/day pick was made for, so a manual pick sticks until the next one. */
  wallpaper: string;
  wpCat: WpPool;
  wpRotate: WpRotate;
  wpSlot?: string;
  /** Black overlay over the wallpaper, 0-80 %. */
  wpDim: number;
  /** Moving overlay (snow, rain, ...) over any background. */
  effect: Effect;
};
export type Mode = ModeData & { id: string; builtin?: BuiltinId; name?: string };
export type Rule = { id: string; mode: string; days: number[]; at: string };
export type ModesState = { v: 1; active: string; modes: Mode[]; schedule: { on: boolean; rules: Rule[] }; slot?: string };

const order = (on: WidgetId[], first: WidgetId[] = on) => {
  const seen = [...first, ...WIDGETS.filter((w) => !first.includes(w))];
  return seen.map((id) => ({ id, on: on.includes(id) }));
};

/** Layout and look defaults; also what a custom mode saved before they existed gets. */
export const LOOK_BASE = { cols: 1, width: "auto", valign: "top", cards: "solid", radius: "rounded", accent: "site", font: "site", scale: 100 } as const satisfies Pick<ModeData, "cols" | "width" | "valign" | "cards" | "radius" | "accent" | "font" | "scale">;
const WP_BASE = { wallpaper: WP_DEFAULT, wpCat: "all", wpRotate: "off", wpDim: 0, effect: "none" } as const satisfies Pick<ModeData, "wallpaper" | "wpCat" | "wpRotate" | "wpDim" | "effect">;
const base: Omit<ModeData, "widgets"> = { layout: "grid", bg: "plain", dim: 35, density: "comfortable", clockStyle: "digital", sound: {}, timer: PROFILES.focus, night: false, titleCountdown: true, ...LOOK_BASE, ...WP_BASE };

export const PRESET: Record<BuiltinId, ModeData> = {
  minimal: { ...base, layout: "minimal", widgets: order(["clock", "search"]), valign: "center" },
  focus: {
    ...base,
    layout: "focus",
    widgets: order(["clock", "onething", "pomodoro", "todo", "sounds", "stats"]),
    bg: "gradient",
    density: "compact",
    sound: { brown: 30, rain: 15 },
    cols: 2,
    width: "wide",
    cards: "glass",
  },
  study: {
    ...base,
    layout: "study",
    widgets: order(["clock", "pomodoro", "onething", "countdowns", "flashcards", "todo", "breathing", "note", "stats", "sounds"]),
    bg: "gradient",
    density: "compact",
    sound: { rain: 40, brown: 20 },
    timer: PROFILES.study,
    cols: 2,
    cards: "glass",
  },
  relax: { ...base, layout: "relax", widgets: order(["clock", "quote", "breathing", "search", "sounds"]), bg: "aurora", clockStyle: "flip", sound: { stream: 35, wind: 25 }, cards: "glass", valign: "center" },
  night: { ...base, layout: "night", widgets: order(["clock", "sounds"]), bg: "night", clockStyle: "analog", sound: { brown: 35, ocean: 20 }, night: true, titleCountdown: false, valign: "center", cards: "bare" },
  dashboard: { ...base, layout: "dashboard", widgets: order(["clock", "search", "shortcuts", "worldclocks", "todo", "countdowns", "habits", "news", "radio", "favourites", "recent", "dock"]), cols: 3, width: "wide" },
};

/**
 * Visible widgets of each built-in as first shipped (phase 1, 2026-12-05). A stored built-in whose visible
 * widgets still match exactly was never customized, so it is upgraded to the current preset's layout;
 * any customized built-in or custom mode keeps its layout and only gets new widgets appended, switched off.
 */
const V1_ON: Record<BuiltinId, WidgetId[]> = {
  minimal: ["clock", "search"],
  focus: ["clock", "onething", "pomodoro", "sounds", "todo", "shortcuts", "stats"],
  study: ["clock", "pomodoro", "countdowns", "onething", "sounds", "note", "todo", "stats"],
  relax: ["clock", "sounds", "search"],
  night: ["clock", "sounds"],
  dashboard: ["clock", "search", "worldclocks", "countdowns", "shortcuts", "favourites", "recent", "todo"],
};
/**
 * Visible widgets of each built-in in later shipped presets (phase 2 and the grid layout, 2026-12-05/06). A stored
 * built-in still showing exactly one of these (with no sizes or "show on" limits set) was never customized either.
 */
const SHIPPED_ON: Record<BuiltinId, string[]> = {
  minimal: [],
  focus: [],
  study: ["clock,pomodoro,flashcards,countdowns,onething,breathing,sounds,note,todo,stats"],
  relax: ["clock,quote,breathing,sounds,search", "clock,quote,search,breathing,sounds"],
  night: [],
  dashboard: ["clock,search,worldclocks,news,habits,countdowns,shortcuts,radio,favourites,recent,todo", "clock,search,shortcuts,worldclocks,news,todo,habits,countdowns,radio,favourites,recent"],
};
const onIds = (w: { id: WidgetId; on: boolean }[]) => w.filter((x) => x.on).map((x) => x.id);
/** Was this stored built-in left as shipped (any version)? */
function untouched(b: BuiltinId, widgets: ModeData["widgets"]) {
  if (widgets.some((w) => w.size || w.show || !(WIDGETS as string[]).includes(w.id))) return false;
  const cur = onIds(widgets).join();
  return cur === V1_ON[b].join() || SHIPPED_ON[b].includes(cur) || cur === onIds(PRESET[b].widgets).join();
}
function upgradeLayout(b: BuiltinId, widgets: ModeData["widgets"]): ModeData["widgets"] {
  return untouched(b, widgets) ? PRESET[b].widgets.map((w) => ({ ...w })) : widgets;
}

const BGS: Bg[] = ["plain", "gradient", "image", "aurora", "night", "mesh", "dusk", "dots", "wallpaper"];
const CLOCKS: ClockStyle[] = ["digital", "analog", "flip"];
const pickOne = <T,>(v: unknown, list: readonly T[], fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);
const ACCENTS: Accent[] = ["site", ...PALETTES.map((p) => p.id)];

function cleanData(v: Partial<ModeData> | undefined, fallback: ModeData): ModeData {
  return {
    layout: pickOne(v?.layout, LAYOUTS, fallback.layout ?? "grid"),
    widgets: v?.widgets ? cleanWidgets(v.widgets).map((w) => (v.widgets!.some((x) => x.id === w.id) ? w : { ...w, on: false })) : fallback.widgets,
    bg: BGS.includes(v?.bg as Bg) ? (v!.bg as Bg) : fallback.bg,
    dim: Number.isFinite(v?.dim) ? Math.max(0, Math.min(80, Number(v!.dim))) : fallback.dim,
    density: v?.density === "compact" || v?.density === "comfortable" ? v.density : fallback.density,
    clockStyle: CLOCKS.includes(v?.clockStyle as ClockStyle) ? (v!.clockStyle as ClockStyle) : fallback.clockStyle,
    sound: v?.sound ? cleanLevels(v.sound) : fallback.sound,
    timer: v?.timer ? cleanProfile(v.timer) : fallback.timer,
    night: typeof v?.night === "boolean" ? v.night : fallback.night,
    titleCountdown: typeof v?.titleCountdown === "boolean" ? v.titleCountdown : fallback.titleCountdown,
    cols: pickOne(v?.cols, [1, 2, 3, 4] as const, fallback.cols),
    width: pickOne(v?.width, ["auto", "narrow", "wide", "full"] as const, fallback.width),
    valign: pickOne(v?.valign, ["top", "center"] as const, fallback.valign),
    cards: pickOne(v?.cards, ["solid", "glass", "outline", "bare"] as const, fallback.cards),
    radius: pickOne(v?.radius, ["sharp", "rounded", "round"] as const, fallback.radius),
    accent: pickOne(v?.accent, ACCENTS, fallback.accent),
    font: pickOne(v?.font, ["site", "sans", "serif", "mono", "rounded"] as const, fallback.font),
    scale: Number.isFinite(v?.scale) ? Math.max(80, Math.min(140, Math.round(Number(v!.scale) / 5) * 5)) : fallback.scale,
    wallpaper: typeof v?.wallpaper === "string" && WP_ID.test(v.wallpaper) ? v.wallpaper : (fallback.wallpaper ?? WP_DEFAULT),
    wpCat: pickOne(v?.wpCat, WP_POOLS, fallback.wpCat ?? "all"),
    wpRotate: pickOne(v?.wpRotate, WP_ROTATES, fallback.wpRotate ?? "off"),
    ...(typeof v?.wpSlot === "string" && v.wpSlot.length <= 20 ? { wpSlot: v.wpSlot } : {}),
    wpDim: Number.isFinite(v?.wpDim) ? Math.max(0, Math.min(80, Math.round(Number(v!.wpDim)))) : (fallback.wpDim ?? 0),
    effect: pickOne(v?.effect, EFFECTS, fallback.effect ?? "none"),
  };
}

export const newModeId = () => "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

/** First run: the six built-ins, plus the existing Start layout as "My layout" (no data loss). */
function initial(): ModesState {
  const modes: Mode[] = BUILTINS.map((b) => ({ id: b, builtin: b, ...PRESET[b] }));
  let active: string = "dashboard";
  if (hasSavedStart()) {
    const p = getStart();
    const legacyBg = p.bg === "gradient" || p.bg === "image" ? p.bg : "plain";
    modes.unshift({ id: "mine", ...base, widgets: cleanWidgets(p.widgets).map((w) => (p.widgets.some((x) => x.id === w.id) || (CLASSIC_ON as string[]).includes(w.id) ? w : { ...w, on: false })), bg: legacyBg, dim: p.dim, density: p.density });
    active = "mine";
  }
  return { v: 1, active, modes, schedule: { on: false, rules: [] } };
}

function parse(raw: unknown): ModesState {
  const r = raw as Partial<ModesState>;
  const modes: Mode[] = [];
  if (Array.isArray(r.modes))
    for (const m of r.modes.slice(0, 40)) {
      if (!m || typeof m.id !== "string" || modes.some((x) => x.id === m.id)) continue;
      const b = BUILTINS.includes(m.builtin as BuiltinId) ? (m.builtin as BuiltinId) : undefined;
      // A custom mode saved before the grid existed keeps its one-column look.
      const data = cleanData(m, b ? PRESET[b] : { ...PRESET.dashboard, ...LOOK_BASE, layout: "grid" });
      if (b) {
        // Saved before templates existed: an untouched built-in gets its template (and the current preset);
        // a customized one keeps the free grid it was arranged in (Customize > Layout offers the template).
        const fresh = !(m as Partial<ModeData>).layout;
        if (fresh && !untouched(b, data.widgets)) data.layout = "grid";
        data.widgets = upgradeLayout(b, data.widgets);
      }
      modes.push({ id: m.id, ...(b ? { builtin: b } : {}), ...(typeof m.name === "string" ? { name: m.name.slice(0, 40) } : {}), ...data });
    }
  // A built-in added in a later version shows up without disturbing the user's modes.
  for (const b of BUILTINS) if (!modes.some((m) => m.builtin === b)) modes.push({ id: b, builtin: b, ...PRESET[b] });
  const rules = Array.isArray(r.schedule?.rules)
    ? r.schedule.rules
        .filter((x) => x && typeof x.mode === "string" && /^\d\d:\d\d$/.test(x.at) && Array.isArray(x.days))
        .slice(0, 30)
        .map((x) => ({ id: String(x.id), mode: x.mode, at: x.at, days: x.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) }))
    : [];
  const active = typeof r.active === "string" && modes.some((m) => m.id === r.active) ? r.active : modes[0].id;
  return { v: 1, active, modes, schedule: { on: !!r.schedule?.on, rules }, slot: typeof r.slot === "string" ? r.slot : undefined };
}

const EVENT = "nifkit:start-modes";
let cache: ModesState | null = null;
const SERVER: ModesState = { v: 1, active: "dashboard", modes: BUILTINS.map((b) => ({ id: b, builtin: b, ...PRESET[b] })), schedule: { on: false, rules: [] } };

export function getModes(): ModesState {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(MODES_KEY);
    if (raw) cache = parse(JSON.parse(raw));
    else {
      cache = initial();
      localStorage.setItem(MODES_KEY, JSON.stringify(cache));
    }
  } catch {
    cache ??= initial();
  }
  return cache!;
}
function save(next: ModesState) {
  try {
    localStorage.setItem(MODES_KEY, JSON.stringify(next));
  } catch {}
  cache = next;
  window.dispatchEvent(new Event(EVENT));
}
function subscribe(cb: () => void) {
  const on = (e: Event) => {
    if (e instanceof StorageEvent && e.key !== MODES_KEY) return;
    cache = null;
    cb();
  };
  window.addEventListener(EVENT, on);
  window.addEventListener("storage", on);
  return () => {
    window.removeEventListener(EVENT, on);
    window.removeEventListener("storage", on);
  };
}
export function useModes(): ModesState {
  return useSyncExternalStore(subscribe, getModes, () => SERVER);
}
export const activeMode = (s: ModesState) => s.modes.find((m) => m.id === s.active) ?? s.modes[0];

export function setActive(id: string) {
  const s = getModes();
  if (s.modes.some((m) => m.id === id) && s.active !== id) save({ ...s, active: id });
}
export function updateMode(id: string, patch: Partial<ModeData>) {
  const s = getModes();
  save({ ...s, modes: s.modes.map((m) => (m.id === id ? { ...m, ...patch } : m)) });
}
export function renameMode(id: string, name: string) {
  const s = getModes();
  save({ ...s, modes: s.modes.map((m) => (m.id === id && !m.builtin ? { ...m, name: name.slice(0, 40) } : m)) });
}
/** Copy a mode into a new custom mode and switch to it. */
export function cloneMode(id: string, name: string): string {
  const s = getModes();
  const src = s.modes.find((m) => m.id === id);
  if (!src) return s.active;
  const { builtin: _b, ...data } = src;
  void _b;
  const copy: Mode = { ...data, id: newModeId(), name: name.slice(0, 40), widgets: src.widgets.map((w) => ({ ...w })), sound: { ...src.sound }, timer: { ...src.timer } };
  const i = s.modes.indexOf(src);
  const modes = [...s.modes.slice(0, i + 1), copy, ...s.modes.slice(i + 1)];
  save({ ...s, modes, active: copy.id });
  return copy.id;
}
export function deleteMode(id: string) {
  const s = getModes();
  const m = s.modes.find((x) => x.id === id);
  if (!m || m.builtin) return;
  const modes = s.modes.filter((x) => x.id !== id);
  save({ ...s, modes, active: s.active === id ? (modes.find((x) => x.builtin === "dashboard")?.id ?? modes[0].id) : s.active, schedule: { ...s.schedule, rules: s.schedule.rules.filter((r) => r.mode !== id) } });
}
export function resetMode(id: string) {
  const s = getModes();
  save({ ...s, modes: s.modes.map((m) => (m.id === id && m.builtin ? { id: m.id, builtin: m.builtin, ...PRESET[m.builtin] } : m)) });
}
export function moveMode(id: string, dir: -1 | 1) {
  const s = getModes();
  const i = s.modes.findIndex((m) => m.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= s.modes.length) return;
  const modes = [...s.modes];
  [modes[i], modes[j]] = [modes[j], modes[i]];
  save({ ...s, modes });
}

export function setSchedule(patch: Partial<ModesState["schedule"]>) {
  const s = getModes();
  save({ ...s, schedule: { ...s.schedule, ...patch }, slot: undefined });
}

/** The rule in force at `now`: the latest start time today at or before now; else the latest from earlier days (up to a week back). */
export function currentRule(rules: Rule[], now = new Date()): { rule: Rule; slot: string } | null {
  const mins = now.getHours() * 60 + now.getMinutes();
  for (let back = 0; back < 7; back++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
    const day = d.getDay();
    let best: Rule | null = null;
    let bestAt = -1;
    for (const r of rules) {
      if (!r.days.includes(day)) continue;
      const [h, m] = r.at.split(":").map(Number);
      const at = h * 60 + m;
      if (back === 0 && at > mins) continue;
      if (at > bestAt) (best = r), (bestAt = at);
    }
    if (best) return { rule: best, slot: `${best.id}@${d.getFullYear()}-${d.getMonth()}-${d.getDate()}` };
  }
  return null;
}

/** Apply the schedule once: switches only when a new slot begins, so manual changes stick until then. */
export function applySchedule(now = new Date()) {
  const s = getModes();
  if (!s.schedule.on || !s.schedule.rules.length) return;
  const cur = currentRule(s.schedule.rules, now);
  if (!cur || cur.slot === s.slot) return;
  const ok = s.modes.some((m) => m.id === cur.rule.mode);
  save({ ...s, slot: cur.slot, active: ok ? cur.rule.mode : s.active });
}

/** A mode as a shareable JSON file (layout, look, sound and timer; nothing personal). */
export function exportMode(m: Mode): string {
  const { id: _id, builtin: _b, ...data } = m;
  void _id;
  void _b;
  return JSON.stringify({ nifkit: "start-mode", v: 1, ...data, name: m.name }, null, 2);
}
/** Read a file made by exportMode into a new custom mode and switch to it. Returns its id, or null if the file is not one. */
export function importMode(text: string, fallbackName: string): string | null {
  let raw: Partial<ModeData> & { nifkit?: string; name?: unknown };
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || raw.nifkit !== "start-mode" || !Array.isArray(raw.widgets)) return null;
  const s = getModes();
  const name = (typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : fallbackName).slice(0, 40);
  const m: Mode = { id: newModeId(), name, ...cleanData(raw, { ...PRESET.dashboard, ...LOOK_BASE, layout: "grid" }) };
  save({ ...s, modes: [...s.modes, m], active: m.id });
  return m.id;
}

/** A complete mode built from a partial preset (a home design or a shared link), cleaned like a stored mode. */
export function modeFromData(data: Partial<ModeData>): ModeData {
  return cleanData(data, { ...PRESET.dashboard, ...LOOK_BASE, layout: "grid" });
}
/** Add a mode built from `data` as a new custom mode and switch to it. Returns its id. */
export function addMode(data: Partial<ModeData>, name: string): string {
  const s = getModes();
  const m: Mode = { id: newModeId(), name: name.slice(0, 40), ...modeFromData(data) };
  save({ ...s, modes: [...s.modes, m], active: m.id });
  return m.id;
}

/**
 * Share links (2026-12-06): `/<locale>/start/#mode=<base64url JSON>`. Config only: no mode name, no folder names,
 * and nothing from the user's data (to-dos, notes, bookmarks live in other stores and are never included).
 */
export function shareConfig(m: Mode): string {
  const { id: _id, builtin: _b, name: _n, wpSlot: _s, ...data } = m;
  void _id, void _b, void _n, void _s;
  const widgets = data.widgets.map((w) => (w.name ? { ...w, name: "" } : w));
  const json = JSON.stringify({ nifkit: "start-mode", v: 1, ...data, widgets });
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
/** Read a share-link payload. Returns validated mode data, or null when it is not one (or too large). */
export function readShareConfig(code: string): ModeData | null {
  if (!code || code.length > 20000 || !/^[A-Za-z0-9_-]+$/.test(code)) return null;
  try {
    const bin = atob(code.replace(/-/g, "+").replace(/_/g, "/"));
    const raw = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    if (!raw || raw.nifkit !== "start-mode" || !Array.isArray(raw.widgets)) return null;
    return modeFromData(raw);
  } catch {
    return null;
  }
}
