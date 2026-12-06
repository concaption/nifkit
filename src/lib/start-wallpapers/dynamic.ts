// Dynamic wallpapers: they change with the user's local time (time-of-day sky, optionally from sunrise and sunset
// at a location the user chose to share), with the site theme (light/dark pairs), with today's moon phase, and with
// the date (festive and seasonal packs). Also the entries for live (animated) and photo wallpapers, whose pictures
// come from ./live renderers and ./photos sources at run time. Pure: the page passes in what it knows through
// setWpContext (time, theme, sun times, photo URLs); nothing here touches the DOM, storage or the network.
import { FESTIVE } from "./festive";
import { glow, i, rng, scene, smooth, vgrad } from "./svg";
import type { Wallpaper } from "./types";

export type WpContext = {
  /** Defaults to the current time. */
  now?: Date;
  /** The site theme the light/dark pairs follow. */
  theme?: "light" | "dark";
  /** Sunrise and sunset in minutes after local midnight, when the user shared a location. */
  sun?: { rise: number; set: number };
  /** Latitude (southern hemisphere flips the seasons). */
  lat?: number;
  /** Current picture for each photo source id: CSS-safe URL. */
  photos?: Record<string, string | undefined>;
};
let CTX: WpContext = {};
export function setWpContext(c: Partial<WpContext>) {
  CTX = { ...CTX, ...c };
}
export const getWpContext = () => CTX;
const now = () => CTX.now ?? new Date();

/* ---------- time of day ---------- */

type Phase = { key: string; sky: [string, string, string]; sun: string; land: [string, string]; sea: string; city: string; dark: boolean; star: number };
const PHASES: Record<string, Phase> = {
  night: { key: "night", sky: ["#070b1d", "#111a3a", "#1d2a52"], sun: "#f4f1e3", land: ["#0d1530", "#070c1e"], sea: "#0a1430", city: "#0b1024", dark: true, star: 1 },
  dawn: { key: "dawn", sky: ["#2b3a6b", "#a46a8f", "#f6b48f"], sun: "#ffd9a8", land: ["#4a4468", "#2e2c4a"], sea: "#3d3c66", city: "#2b2846", dark: true, star: 0.3 },
  morning: { key: "morning", sky: ["#8ec5f2", "#c3e1f7", "#f6e7d3"], sun: "#fff1c4", land: ["#9cc49a", "#6f9f78"], sea: "#5d9ccc", city: "#8aa3bf", dark: false, star: 0 },
  noon: { key: "noon", sky: ["#5aa8ec", "#9fcff5", "#dceffc"], sun: "#fffbe6", land: ["#8cc08a", "#5d9468"], sea: "#3f8fd0", city: "#7d97b6", dark: false, star: 0 },
  afternoon: { key: "afternoon", sky: ["#6fa9df", "#b5d3ef", "#f3e2c7"], sun: "#fff0bf", land: ["#9ab889", "#6a8f68"], sea: "#4f8fc4", city: "#8a9bb3", dark: false, star: 0 },
  golden: { key: "golden", sky: ["#4f6fb3", "#e59a7c", "#ffd08a"], sun: "#ffe2a0", land: ["#8a5d63", "#5b3e52"], sea: "#5a4a72", city: "#4a3655", dark: true, star: 0 },
  dusk: { key: "dusk", sky: ["#1b2350", "#5b3d78", "#c76c7c"], sun: "#ffb48a", land: ["#2c2548", "#1a1633"], sea: "#221d42", city: "#1b1632", dark: true, star: 0.6 },
};

/** Minutes after midnight for sunrise and sunset (the shared location's, else 06:30 and 18:30). */
const sunTimes = () => CTX.sun ?? { rise: 390, set: 1110 };

/** The sky phase for a time, and how far the sun is across its day (0 at sunrise, 1 at sunset; <0 or >1 at night). */
export function skyPhase(d = now()): { phase: Phase; t: number } {
  const m = d.getHours() * 60 + d.getMinutes();
  const { rise, set } = sunTimes();
  const t = (m - rise) / Math.max(60, set - rise);
  const day = set - rise;
  let key = "night";
  if (m >= rise - 50 && m < rise + 35) key = "dawn";
  else if (m >= rise + 35 && m < rise + day * 0.35) key = "morning";
  else if (m >= rise + day * 0.35 && m < rise + day * 0.65) key = "noon";
  else if (m >= rise + day * 0.65 && m < set - 70) key = "afternoon";
  else if (m >= set - 70 && m < set + 10) key = "golden";
  else if (m >= set + 10 && m < set + 60) key = "dusk";
  return { phase: PHASES[key], t };
}

function stars(seed: number, n: number, maxY: number, o: number) {
  const r = rng(seed);
  let d = "";
  for (let k = 0; k < n; k++) d += `M${i(r() * 1600)} ${i(r() * r() * maxY)}h0`;
  return `<path d='${d}' stroke='#fff' stroke-opacity='${o.toFixed(2)}' stroke-width='2.4' stroke-linecap='round'/>`;
}
function hills(seed: number, y: number, amp: number, c: string) {
  const r = rng(seed);
  const pts: [number, number][] = [];
  for (let k = 0; k <= 8; k++) pts.push([k * 200, y + (r() - 0.5) * amp]);
  return `<path d='${smooth(pts)}L1600 1000L0 1000Z' fill='${c}'/>`;
}
/** The sun (or moon at night) on an arc high above the centre, so it never sits behind the clock. */
function body(p: Phase, t: number) {
  const night = p.key === "night";
  // Night: the moon runs its own arc (sunset to sunrise mapped to 0..1); day: the sun rises low at the start edge.
  const { rise, set } = sunTimes();
  const nl = (1440 - Math.max(60, set - rise)) / Math.max(60, set - rise);
  const tt = Math.max(0.03, Math.min(0.97, night ? (t > 1 ? (t - 1) / nl : (t + nl) / nl) : t));
  const x = 180 + tt * 1240;
  // Rises fast so it is already high by the time it is over the clock.
  const y = 720 - Math.sqrt(Math.sin(tt * Math.PI)) * 580;
  const c = night ? PHASES.night.sun : p.sun;
  return `<circle cx='${i(x)}' cy='${i(y)}' r='150' fill='url(#g)'/><circle cx='${i(x)}' cy='${i(y)}' r='${night ? 34 : 46}' fill='${c}'/>`;
}
function timeScene(kind: "land" | "sea" | "city"): string {
  const { phase: p, t } = skyPhase();
  const defs = vgrad("s", [[0, p.sky[0]], [0.6, p.sky[1]], [1, p.sky[2]]]) + glow("g", p.sun, 0.55);
  let b = `<rect width='1600' height='1000' fill='url(#s)'/>` + (p.star ? stars(7, 140, 620, 0.7 * p.star) : "") + body(p, t);
  if (kind === "land") b += hills(3, 800, 120, p.land[0]) + hills(9, 880, 80, p.land[1]);
  else if (kind === "sea") {
    b += `<rect y='790' width='1600' height='210' fill='${p.sea}'/>`;
    const r = rng(11);
    let d = "";
    for (let k = 0; k < 26; k++) d += `M${i(r() * 1500)} ${i(810 + r() * 180)}h${i(30 + r() * 90)}`;
    b += `<path d='${d}' stroke='${p.sun}' stroke-opacity='.35' stroke-width='3' stroke-linecap='round'/>`;
  } else {
    const r = rng(5);
    let towers = "";
    let lit = "";
    let x = 0;
    while (x < 1600) {
      const w = 60 + r() * 90;
      const h = 120 + r() * r() * 300;
      towers += `M${i(x)} 1000V${i(1000 - h)}h${i(w)}V1000z`;
      if (p.dark) for (let k = 0; k < 6; k++) lit += `M${i(x + 10 + r() * (w - 24))} ${i(1000 - h + 16 + r() * (h - 30))}h8`;
      x += w + 4;
    }
    b += `<path d='${towers}' fill='${p.city}'/>` + (lit ? `<path d='${lit}' stroke='#ffd98a' stroke-opacity='.8' stroke-width='6'/>` : "");
  }
  return scene(defs, b, p.sky[2]);
}

/* ---------- moon ---------- */

/** Today's moon: phase 0..1 (0 new, 0.5 full) and illuminated fraction, from the mean synodic month. */
export function moonPhase(d = now()): { phase: number; lit: number } {
  const ref = Date.UTC(2000, 0, 6, 18, 14); // a known new moon
  const syn = 29.530588853;
  const days = (d.getTime() - ref) / 86400000;
  const phase = (((days / syn) % 1) + 1) % 1;
  return { phase, lit: (1 - Math.cos(phase * 2 * Math.PI)) / 2 };
}
function moonScene(): string {
  const { phase } = moonPhase();
  const cx = 1180;
  const cy = 300;
  const R = 130;
  const south = (CTX.lat ?? 1) < 0;
  const waxing = phase < 0.5;
  const rx = Math.abs(Math.cos(phase * 2 * Math.PI)) * R;
  // Lit limb on the right while waxing (northern hemisphere); the terminator is a half ellipse.
  const right = waxing !== south;
  const s1 = right ? 1 : 0;
  const gib = phase > 0.25 && phase < 0.75;
  const s2 = right ? (gib ? 1 : 0) : gib ? 0 : 1;
  const lit = `M${cx} ${cy - R}A${R} ${R} 0 0 ${s1} ${cx} ${cy + R}A${i(rx)} ${R} 0 0 ${s2} ${cx} ${cy - R}Z`;
  const defs = vgrad("s", [[0, "#050816"], [1, "#16203f"]]) + glow("g", "#dfe6ff", 0.35);
  const body = `<rect width='1600' height='1000' fill='url(#s)'/>${stars(21, 170, 1000, 0.75)}<circle cx='${cx}' cy='${cy}' r='330' fill='url(#g)'/><circle cx='${cx}' cy='${cy}' r='${R}' fill='#2a3150'/><path d='${lit}' fill='#eef0f6'/><g fill='#000' fill-opacity='.07'><circle cx='${cx - 40}' cy='${cy - 30}' r='26'/><circle cx='${cx + 34}' cy='${cy + 40}' r='18'/><circle cx='${cx + 10}' cy='${cy - 70}' r='12'/></g>${hills(4, 900, 70, "#0a1022")}`;
  return scene(defs, body, "#0a1022");
}

/* ---------- festive calendar ---------- */

export type Festival = { id: string; wps: string[]; on: (y: number, md: number) => boolean };
/** Month-day as a number (1203 = 3 Dec). */
const md = (d: Date) => (d.getMonth() + 1) * 100 + d.getDate();
const fixed = (a: number, b: number) => (_y: number, x: number) => (a <= b ? x >= a && x <= b : x >= a || x <= b);
/** Dates that move with the lunar calendars: per year, the first day (MMDD) and length in days. */
function moving(table: Record<number, number>, days: number, before = 0) {
  return (y: number, x: number) => {
    for (const yy of [y, y - 1]) {
      const s = table[yy];
      if (!s) continue;
      const start = Date.UTC(yy, Math.floor(s / 100) - 1, s % 100) - before * 86400000;
      const t = Date.UTC(y, Math.floor(x / 100) - 1, x % 100);
      if (t >= start && t < start + days * 86400000) return true;
    }
    return false;
  };
}
/**
 * Festivals and seasons (approximate dates, 2026 to 2030; a lunar date can differ by a day by region). Several
 * can be on at once; festivalToday() takes turns between them day by day.
 */
export const FESTIVALS: Festival[] = [
  { id: "new-year", wps: ["new-year-fireworks"], on: fixed(1231, 102) },
  { id: "christmas", wps: ["christmas-pines", "christmas-baubles"], on: fixed(1215, 1226) },
  { id: "hanukkah", wps: ["hanukkah-candles", "hanukkah-stars"], on: moving({ 2026: 1204, 2027: 1224, 2028: 1212, 2029: 1201, 2030: 1220 }, 9) },
  { id: "lunar-new-year", wps: ["lunar-lanterns", "lunar-blossom"], on: moving({ 2026: 217, 2027: 206, 2028: 126, 2029: 213, 2030: 203 }, 15, 2) },
  { id: "ramadan", wps: ["ramadan-lanterns", "ramadan-night"], on: moving({ 2026: 218, 2027: 208, 2028: 128, 2029: 116, 2030: 105 }, 30) },
  { id: "eid-al-fitr", wps: ["eid-crescent", "eid-geometric"], on: moving({ 2026: 320, 2027: 310, 2028: 227, 2029: 215, 2030: 205 }, 3) },
  { id: "eid-al-adha", wps: ["eid-geometric", "eid-crescent"], on: moving({ 2026: 527, 2027: 517, 2028: 505, 2029: 424, 2030: 413 }, 4) },
  { id: "holi", wps: ["holi-colours", "holi-splash"], on: moving({ 2026: 304, 2027: 322, 2028: 311, 2029: 301, 2030: 320 }, 3, 1) },
  { id: "nowruz", wps: ["nowruz-blossom", "nowruz-sprouts"], on: fixed(319, 402) },
  { id: "diwali", wps: ["diwali-diyas", "diwali-rangoli"], on: moving({ 2026: 1108, 2027: 1029, 2028: 1017, 2029: 1105, 2030: 1026 }, 5, 2) },
  { id: "harvest", wps: ["autumn-harvest"], on: fixed(1020, 1101) },
];
const SEASONS: Record<string, string[]> = {
  winter: ["winter-snow", "winter-pines"],
  spring: ["spring-blossom", "spring-meadow"],
  summer: ["summer-sun"],
  autumn: ["autumn-leaves", "autumn-harvest"],
};
/** Today's festive wallpaper: an active festival (taking turns by day), else the season's (by hemisphere). */
export function festivalToday(d = now()): { festival: string; wp: string } {
  const y = d.getFullYear();
  const x = md(d);
  const dayNo = Math.floor(Date.UTC(y, d.getMonth(), d.getDate()) / 86400000);
  const on = FESTIVALS.filter((f) => f.on(y, x));
  if (on.length) {
    const f = on[dayNo % on.length];
    return { festival: f.id, wp: f.wps[Math.floor(dayNo / on.length) % f.wps.length] };
  }
  let m = d.getMonth();
  if ((CTX.lat ?? 1) < 0) m = (m + 6) % 12;
  const season = m === 11 || m < 2 ? "winter" : m < 5 ? "spring" : m < 8 ? "summer" : "autumn";
  const wps = SEASONS[season];
  return { festival: season, wp: wps[dayNo % wps.length] };
}
const FEST = new Map(FESTIVE.map((e) => [e[0], e]));
const festCss = (id: string) => {
  const e = FEST.get(id);
  return e ? (typeof e[2] === "string" ? e[2] : e[2]()) : "";
};

/* ---------- light/dark pairs ---------- */

function pairDunes(dark: boolean) {
  const c = dark ? ["#0e1430", "#1c2350", "#2c2a5a", "#3a2f63", "#4a3a6a"] : ["#fbe9d3", "#f3cfa6", "#e9b886", "#dc9f6c", "#c98557"];
  let b = `<rect width='1600' height='1000' fill='${c[0]}'/>`;
  if (dark) b += stars(31, 120, 520, 0.7);
  for (let k = 1; k < 5; k++) b += hills(40 + k, 560 + k * 100, 90, c[k]);
  return scene("", b, c[4]);
}
const pairMesh = (dark: boolean) =>
  dark
    ? "radial-gradient(60% 60% at 15% 20%, rgb(99 102 241 / 0.45), transparent 70%), radial-gradient(60% 60% at 85% 80%, rgb(236 72 153 / 0.3), transparent 70%), radial-gradient(50% 50% at 85% 10%, rgb(20 184 166 / 0.3), transparent 70%), #0b0d1a"
    : "radial-gradient(60% 60% at 15% 20%, #dfe4ff, transparent 70%), radial-gradient(60% 60% at 85% 80%, #ffdbe9, transparent 70%), radial-gradient(50% 50% at 85% 10%, #d3f5ee, transparent 70%), #fbfaff";
function pairWaves(dark: boolean) {
  const c = dark ? ["#06141f", "#0b2534", "#0f3346", "#13435a"] : ["#eef8fb", "#cfeaf2", "#a9d8e6", "#83c3d8"];
  let b = `<rect width='1600' height='1000' fill='${c[0]}'/>`;
  for (let k = 1; k < 4; k++) {
    const y = 620 + k * 110;
    b += `<path d='M0 ${y}Q200 ${y - 50} 400 ${y}T800 ${y}T1200 ${y}T1600 ${y}V1000H0Z' fill='${c[k]}'/>`;
  }
  return scene("", b, c[3]);
}

/* ---------- entries ---------- */

/** A wallpaper whose picture and darkness are worked out when read, cached per `key` (e.g. the sky phase). */
function dyn(id: string, cat: Wallpaper["cat"], key: () => string, make: () => { css: string; dark: boolean }, tags: string): Wallpaper {
  let memo: { k: string; css: string; dark: boolean } | null = null;
  const get = () => {
    const k = key();
    if (!memo || memo.k !== k) memo = { k, ...make() };
    return memo;
  };
  return {
    id,
    cat,
    dynamic: true,
    tags: tags.split(" "),
    get dark() {
      return get().dark;
    },
    bg: () => get().css,
  };
}
const isDark = () => CTX.theme === "dark";
const dayKey = () => {
  const d = now();
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};
const timeKey = () => skyPhase().phase.key + Math.round(skyPhase().t * 8) + (CTX.sun ? "s" : "");

export const DYNAMIC: Wallpaper[] = [
  dyn("sky-now", "dynamic", timeKey, () => ({ css: timeScene("land"), dark: skyPhase().phase.dark }), "time of day sky sun moon hills changes live clock"),
  dyn("sea-now", "dynamic", timeKey, () => ({ css: timeScene("sea"), dark: skyPhase().phase.dark }), "time of day sea ocean sky sun moon changes"),
  dyn("city-now", "dynamic", timeKey, () => ({ css: timeScene("city"), dark: skyPhase().phase.dark }), "time of day city skyline lights changes"),
  dyn("moon-today", "dynamic", dayKey, () => ({ css: moonScene(), dark: true }), "moon phase today night stars lunar"),
  dyn("season-today", "dynamic", dayKey, () => {
    const id = festivalToday().wp;
    const e = FEST.get(id);
    return { css: festCss(id) || pairMesh(false), dark: !!e?.[1] };
  }, "season festive holiday today automatic calendar"),
  dyn("pair-dunes", "dynamic", () => String(isDark()), () => ({ css: pairDunes(isDark()), dark: isDark() }), "theme light dark pair dunes desert"),
  dyn("pair-mesh", "dynamic", () => String(isDark()), () => ({ css: pairMesh(isDark()), dark: isDark() }), "theme light dark pair mesh soft"),
  dyn("pair-waves", "dynamic", () => String(isDark()), () => ({ css: pairWaves(isDark()), dark: isDark() }), "theme light dark pair waves sea"),
];

/** Live wallpapers: `bg` is the still image shown under reduced motion, before the renderer starts, and first paint. */
const live = (id: string, dark: boolean, css: string, tags: string): Wallpaper => ({ id, cat: "live", dark, live: id.slice(5), bg: () => css, tags: tags.split(" ") });
export const LIVE_WPS: Wallpaper[] = [
  live("live-flow", false, "radial-gradient(60% 60% at 20% 25%, #ffd6e7, transparent 70%), radial-gradient(60% 60% at 80% 30%, #cfe3ff, transparent 70%), radial-gradient(60% 60% at 50% 90%, #d8f5e4, transparent 70%), #fdf8ff", "animated flowing gradient pastel soft"),
  live("live-aurora", true, "radial-gradient(70% 40% at 30% 30%, rgb(45 212 191 / 0.45), transparent 70%), radial-gradient(60% 40% at 70% 25%, rgb(129 140 248 / 0.4), transparent 70%), linear-gradient(#030b16, #0a1a2b)", "animated aurora northern lights night"),
  live("live-waves", true, "linear-gradient(180deg, #0b3a5a, #0e5a7c 55%, #138aa3), #0b3a5a", "animated waves ocean sea calm"),
  live("live-stars", true, "radial-gradient(80% 70% at 50% 40%, #121a3d, #04060f), #04060f", "animated starfield space drift night"),
  live("live-lava", true, "radial-gradient(30% 25% at 30% 70%, #ff7a45, transparent 70%), radial-gradient(25% 22% at 70% 35%, #ff4d6d, transparent 70%), radial-gradient(20% 18% at 55% 80%, #ffb347, transparent 70%), #2a0f2e", "animated lava lamp blobs retro warm"),
  live("live-rain", true, "linear-gradient(180deg, #1c2a3a, #2d3f52 60%, #3a4d5e), #1c2a3a", "animated rain glass window drops moody"),
];

/** Photo sources: the picture comes from ./photos at run time (only after the user picks the source). */
const photo = (id: string, fallback: string, tags: string): Wallpaper => ({
  id,
  cat: "photos",
  dark: true,
  dynamic: true,
  tags: tags.split(" "),
  bg: () => {
    const u = CTX.photos?.[id];
    // A light scrim keeps the clock readable on bright photos.
    return u ? `linear-gradient(rgb(0 0 0 / 0.18), rgb(0 0 0 / 0.18)), url("${u}") center / cover no-repeat, #1a1d24` : fallback;
  },
});
export const PHOTO_WPS: Wallpaper[] = [
  photo("photo-wikimedia", "linear-gradient(160deg, #24313f, #3c4b5c), #24313f", "photo picture of the day wikimedia commons free licence"),
  photo("photo-unsplash", "linear-gradient(160deg, #1f2a24, #3d4a3f), #1f2a24", "photo unsplash own key"),
  photo("photo-pexels", "linear-gradient(160deg, #2a2420, #4a3f37), #2a2420", "photo pexels own key"),
  photo("my-photos", "linear-gradient(160deg, #2b2533, #48405a), #2b2533", "my photos own pictures upload rotate"),
];

/**
 * Sunrise and sunset (minutes after local midnight of `d`) at a place, from the standard sunrise equation (about a
 * minute or two off, plenty for a sky colour). Undefined during polar day or night.
 */
export function sunTimesAt(lat: number, lon: number, d = now()): { rise: number; set: number } | undefined {
  const rad = Math.PI / 180;
  const start = Date.UTC(d.getFullYear(), 0, 0);
  const n = Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - start) / 86400000);
  const decl = -23.44 * Math.cos(((2 * Math.PI) / 365) * (n + 10));
  const B = (2 * Math.PI * (n - 81)) / 364;
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
  const c = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(decl * rad)) / (Math.cos(lat * rad) * Math.cos(decl * rad));
  if (c < -1 || c > 1) return undefined;
  const w = Math.acos(c) / rad;
  const noonUtc = 720 - 4 * lon - eot;
  const off = -d.getTimezoneOffset();
  const wrap = (m: number) => ((Math.round(m + off) % 1440) + 1440) % 1440;
  return { rise: wrap(noonUtc - 4 * w), set: wrap(noonUtc + 4 * w) };
}
