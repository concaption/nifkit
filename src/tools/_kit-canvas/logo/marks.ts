// Logo marks: containers (the shape behind a mark), abstract shape marks, and the site's own line icons as logo
// symbols. Everything is drawn in a 100 x 100 box as SVG markup; compose.ts places and scales it. All shapes here are
// our own geometry.
import type { IconComponent, IconGlyph } from "@/components/icons";
import {
  Activity, Award, BarChart, Bell, BookOpen, Bot, Box, Braces, Briefcase, Building, Calendar, Camera, Clock, Cloud, Code, Coins, Compass, Cookie, Cpu, Crown, Database,
  Eye, Factory, Flag, Flame, Flask, Gauge, Gift, GitBranch, Globe, GraduationCap, Handshake, Headphones, Heart, Hourglass, Infinity as InfinityIcon, Key, Landmark, Layers,
  LifeBuoy, Lightbulb, LineChart, Link, Lock, Mail, Map, MapPin, Megaphone, MessageCircle, Mic, Monitor, Moon, Network, Package, Palette, PenTool, PieChart, Play, Plug,
  Puzzle, Radar, Rocket, Scale, Send, Server, Shield, ShieldCheck, ShoppingBag, Smartphone, Smile, Snowflake, Sparkles, Star, Store, Sun, Tag, Target, Terminal, TrendingUp,
  Trophy, Users, Wallet, Wand, Webhook, Wifi, Workflow, Wrench, Zap,
} from "@/components/icons";

/* ------------------------------------------------------------------ icons */

const ICON_LIST: [string, IconComponent][] = [
  ["zap", Zap], ["rocket", Rocket], ["star", Star], ["heart", Heart], ["sparkles", Sparkles], ["flame", Flame], ["lightbulb", Lightbulb], ["globe", Globe],
  ["compass", Compass], ["target", Target], ["crown", Crown], ["trophy", Trophy], ["award", Award], ["shield", Shield], ["shield-check", ShieldCheck], ["lock", Lock],
  ["key", Key], ["code", Code], ["braces", Braces], ["terminal", Terminal], ["cpu", Cpu], ["cloud", Cloud], ["bot", Bot], ["network", Network], ["workflow", Workflow],
  ["database", Database], ["server", Server], ["webhook", Webhook], ["git-branch", GitBranch], ["plug", Plug], ["wifi", Wifi], ["radar", Radar], ["layers", Layers],
  ["puzzle", Puzzle], ["box", Box], ["package", Package], ["gift", Gift], ["palette", Palette], ["pen-tool", PenTool], ["wand", Wand], ["flask", Flask], ["wrench", Wrench],
  ["camera", Camera], ["play", Play], ["mic", Mic], ["headphones", Headphones], ["monitor", Monitor], ["smartphone", Smartphone], ["briefcase", Briefcase],
  ["building", Building], ["store", Store], ["shopping-bag", ShoppingBag], ["factory", Factory], ["landmark", Landmark], ["scale", Scale], ["coins", Coins],
  ["wallet", Wallet], ["trending-up", TrendingUp], ["line-chart", LineChart], ["bar-chart", BarChart], ["pie-chart", PieChart], ["gauge", Gauge], ["activity", Activity],
  ["book-open", BookOpen], ["graduation-cap", GraduationCap], ["lifebuoy", LifeBuoy], ["handshake", Handshake], ["users", Users], ["smile", Smile], ["message", MessageCircle],
  ["mail", Mail], ["send", Send], ["megaphone", Megaphone], ["bell", Bell], ["calendar", Calendar], ["clock", Clock], ["hourglass", Hourglass], ["map", Map],
  ["map-pin", MapPin], ["flag", Flag], ["tag", Tag], ["link", Link], ["eye", Eye], ["sun", Sun], ["moon", Moon], ["snowflake", Snowflake], ["cookie", Cookie],
  ["infinity", InfinityIcon],
];

export type IconEntry = { id: string; Icon: IconComponent; glyph: IconGlyph };

/** Icons usable as logo marks: outline glyphs only (array or masked form). */
export const LOGO_ICONS: IconEntry[] = ICON_LIST.flatMap(([id, Icon]) => {
  const glyph = Icon.glyph;
  if (!glyph) return [];
  if (Array.isArray(glyph) || ("p" in glyph && Array.isArray((glyph as { p: unknown }).p))) return [{ id, Icon, glyph }];
  return [];
});

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);

let maskSeq = 0;
/** An icon as SVG markup in a 100 x 100 box (the 24-unit glyph scaled by 100/24), stroked in `color`. */
export function iconSvg(id: string, color: string, strokeWidth: number): string {
  const e = LOGO_ICONS.find((x) => x.id === id) ?? LOGO_ICONS[0];
  const g = e.glyph as readonly string[] | { p: readonly string[]; b: readonly string[]; cut?: readonly number[]; cutLine?: readonly number[] };
  const attrs = `fill="none" stroke="${esc(color)}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"`;
  const paths = (ds: readonly string[]) => ds.map((d) => `<path d="${esc(d)}"/>`).join("");
  if (Array.isArray(g)) return `<g transform="scale(${100 / 24})" ${attrs}>${paths(g as readonly string[])}</g>`;
  const o = g as { p: readonly string[]; b: readonly string[]; cut?: readonly number[]; cutLine?: readonly number[] };
  const mid = `kcm${++maskSeq}`;
  const hole = o.cut
    ? `<circle cx="${o.cut[0]}" cy="${o.cut[1]}" r="${o.cut[2]}" fill="#000"/>`
    : o.cutLine
      ? `<line x1="${o.cutLine[0]}" y1="${o.cutLine[1]}" x2="${o.cutLine[2]}" y2="${o.cutLine[3]}" stroke="#000" stroke-width="${o.cutLine[4]}" stroke-linecap="round"/>`
      : "";
  const mask = hole ? `<mask id="${mid}" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff"/>${hole}</mask>` : "";
  return `<g transform="scale(${100 / 24})" ${attrs}>${mask}<g${hole ? ` mask="url(#${mid})"` : ""}>${paths(o.p)}</g>${paths(o.b ?? [])}</g>`;
}

/* ------------------------------------------------------------------ containers */

export type ContainerId = "none" | "circle" | "rounded" | "squircle" | "hexagon" | "shield" | "ring" | "diamond";
export const CONTAINERS: ContainerId[] = ["none", "circle", "rounded", "squircle", "hexagon", "shield", "diamond", "ring"];

function polygon(n: number, r: number, rot = -Math.PI / 2, cx = 50, cy = 50) {
  return (
    Array.from({ length: n }, (_, i) => {
      const a = rot + (i * 2 * Math.PI) / n;
      return `${i ? "L" : "M"}${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
    }).join("") + "Z"
  );
}

/** Path data of a container in the 100 box. */
export function containerPath(id: ContainerId): string {
  switch (id) {
    case "circle":
    case "ring":
      return "M50 2A48 48 0 1 1 49.99 2Z";
    case "rounded":
      return "M24 2H76A22 22 0 0 1 98 24V76A22 22 0 0 1 76 98H24A22 22 0 0 1 2 76V24A22 22 0 0 1 24 2Z";
    case "squircle":
      return "M50 2C88 2 98 12 98 50C98 88 88 98 50 98C12 98 2 88 2 50C2 12 12 2 50 2Z";
    case "hexagon":
      return polygon(6, 49, 0);
    case "diamond":
      return "M50 2L98 50L50 98L2 50Z";
    case "shield":
      return "M50 2L92 14V46C92 72 74 90 50 98C26 90 8 72 8 46V14Z";
    default:
      return "";
  }
}

/** How much of the container the inner mark may fill (keeps it inside the shape's safe area). */
export function containerInset(id: ContainerId): number {
  return id === "none" ? 1 : id === "diamond" ? 0.46 : id === "shield" ? 0.5 : id === "ring" ? 0.5 : 0.56;
}

/** Vertical nudge of the inner mark (shields are top-heavy). */
export const containerNudge = (id: ContainerId) => (id === "shield" ? -3 : 0);

/* ------------------------------------------------------------------ shape marks */

export type ShapeId = "orbit" | "spark" | "petals" | "stack" | "wave" | "leaf" | "drop" | "split" | "chevrons" | "rings" | "burst" | "blocks";
export const SHAPES: ShapeId[] = ["orbit", "spark", "petals", "stack", "wave", "leaf", "drop", "split", "chevrons", "rings", "burst", "blocks"];

/** A filled abstract mark in the 100 box, as SVG markup in `color`. */
export function shapeSvg(id: ShapeId, color: string): string {
  const c = esc(color);
  const f = (d: string, extra = "") => `<path d="${d}" fill="${c}"${extra}/>`;
  switch (id) {
    case "orbit":
      return `<circle cx="50" cy="50" r="22" fill="${c}"/><ellipse cx="50" cy="50" rx="46" ry="18" fill="none" stroke="${c}" stroke-width="7" transform="rotate(-30 50 50)"/>`;
    case "spark":
      return f("M50 4C54 34 66 46 96 50C66 54 54 66 50 96C46 66 34 54 4 50C34 46 46 34 50 4Z");
    case "petals":
      return [0, 90, 180, 270].map((r) => f("M50 50C36 38 34 12 50 4C66 12 64 38 50 50Z", ` transform="rotate(${r} 50 50)"`)).join("");
    case "stack":
      return f("M50 6L94 28L50 50L6 28Z") + f("M6 48L50 70L94 48V58L50 80L6 58Z", ' opacity="0.75"') + f("M6 68L50 90L94 68V76L50 98L6 76Z", ' opacity="0.5"');
    case "wave":
      return f("M4 58C18 40 32 40 46 58S74 76 96 50V96H4Z") + f("M4 38C18 20 32 20 46 38S74 56 96 30V44C74 70 60 70 46 52S18 34 4 52Z", ' opacity="0.6"');
    case "leaf":
      return f("M14 86C14 40 40 12 90 10C60 30 36 56 14 86Z") + f("M14 86C36 56 60 30 90 10C88 60 60 86 14 86Z", ' opacity="0.6"');
    case "drop":
      return f("M50 4C64 26 84 44 84 64A34 34 0 0 1 16 64C16 44 36 26 50 4Z");
    case "split":
      return f("M50 4A46 46 0 0 0 50 96Z") + f("M56 4A46 46 0 0 1 56 96Z", ' opacity="0.55"');
    case "chevrons":
      return f("M8 20L36 20L64 50L36 80L8 80L36 50Z") + f("M44 20L72 20L100 50L72 80L44 80L72 50Z", ' opacity="0.6"');
    case "rings":
      return `<g fill="none" stroke="${c}" stroke-width="8"><circle cx="36" cy="50" r="28"/><circle cx="64" cy="50" r="28" stroke-opacity="0.6"/></g>`;
    case "burst":
      return starPath(12, 48, 30, c);
    case "blocks":
      return f("M6 6H46V46H6Z") + f("M54 6H94V46H54Z", ' opacity="0.55"') + f("M6 54H46V94H6Z", ' opacity="0.55"') + `<circle cx="74" cy="74" r="20" fill="${c}"/>`;
    default:
      return "";
  }
}

function starPath(n: number, ro: number, ri: number, color: string) {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? ri : ro;
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    pts.push(`${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`);
  }
  return `<path d="M${pts.join("L")}Z" fill="${color}"/>`;
}

/** Initials for a monogram: first letters of the first two words (or the first two letters of one word). */
export function initialsOf(name: string, max = 2): string {
  const words = name.trim().split(/[\s\-_&.]+/).filter(Boolean);
  if (!words.length) return "";
  if (words.length === 1) return [...words[0]].slice(0, Math.min(max, 2)).join("").toUpperCase();
  return words
    .slice(0, max)
    .map((w) => [...w][0])
    .join("")
    .toUpperCase();
}

/** Black or white, whichever reads better on `hex`. */
export function onColor(hex: string): string {
  const h = hex.replace("#", "");
  if (h.length < 6) return "#ffffff";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return L > 0.42 ? "#111111" : "#ffffff";
}

/** Relative luminance 0-1. */
export function luminance(hex: string): number {
  const h = hex.replace("#", "");
  if (h.length < 6) return 1;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
