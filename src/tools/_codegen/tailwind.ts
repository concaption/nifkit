// Tailwind CSS (v4 naming and default theme) <-> plain CSS. Shared scales drive both directions:
// twToCss() turns one utility into declarations; cssToTw() turns one declaration into utilities.
// Covers layout, flex/grid, spacing, sizing, typography, color, borders, radius, shadows, effects,
// transforms, transitions, interactivity and the common variants (hover:, md:, dark:, ...).
import { HEX3, HEX4, OKLCH, SHADES } from "./twpalette";

export type Decl = [string, string];
export type TwOptions = { colors: "oklch" | "hex"; rem: number };

// ---- scales -----------------------------------------------------------------------------------------
const num = (s: string) => /^\d+(\.\d+)?$/.test(s);
const trim0 = (n: number) => String(Math.round(n * 10000) / 10000);
const spacingRem = (n: number) => (n === 0 ? "0" : `${trim0(n * 0.25)}rem`);

const FRACTIONS = ["1/2", "1/3", "2/3", "1/4", "2/4", "3/4", "1/5", "2/5", "3/5", "4/5", "1/6", "5/6", "1/12", "5/12", "7/12", "11/12"];
const pct = (f: string) => {
  const [a, b] = f.split("/").map(Number);
  return `${trim0((a / b) * 100)}%`;
};

export const TEXT: Record<string, [string, string]> = {
  xs: ["0.75rem", "1rem"],
  sm: ["0.875rem", "1.25rem"],
  base: ["1rem", "1.5rem"],
  lg: ["1.125rem", "1.75rem"],
  xl: ["1.25rem", "1.75rem"],
  "2xl": ["1.5rem", "2rem"],
  "3xl": ["1.875rem", "2.25rem"],
  "4xl": ["2.25rem", "2.5rem"],
  "5xl": ["3rem", "1"],
  "6xl": ["3.75rem", "1"],
  "7xl": ["4.5rem", "1"],
  "8xl": ["6rem", "1"],
  "9xl": ["8rem", "1"],
};
const WEIGHT: Record<string, string> = { thin: "100", extralight: "200", light: "300", normal: "400", medium: "500", semibold: "600", bold: "700", extrabold: "800", black: "900" };
const TRACKING: Record<string, string> = { tighter: "-0.05em", tight: "-0.025em", normal: "0em", wide: "0.025em", wider: "0.05em", widest: "0.1em" };
const LEADING: Record<string, string> = { none: "1", tight: "1.25", snug: "1.375", normal: "1.5", relaxed: "1.625", loose: "2" };
const RADIUS: Record<string, string> = { none: "0", xs: "0.125rem", sm: "0.25rem", "": "0.25rem", md: "0.375rem", lg: "0.5rem", xl: "0.75rem", "2xl": "1rem", "3xl": "1.5rem", "4xl": "2rem", full: "calc(infinity * 1px)" };
const SHADOW: Record<string, string> = {
  "2xs": "0 1px rgb(0 0 0 / 0.05)",
  xs: "0 1px 2px 0 rgb(0 0 0 / 0.05)",
  sm: "0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)",
  "": "0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)",
  md: "0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)",
  lg: "0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)",
  xl: "0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)",
  "2xl": "0 25px 50px -12px rgb(0 0 0 / 0.25)",
  none: "0 0 #0000",
};
const BLUR: Record<string, string> = { xs: "4px", sm: "8px", md: "12px", lg: "16px", xl: "24px", "2xl": "40px", "3xl": "64px", none: "0" };
const CONTAINER: Record<string, string> = { "3xs": "16rem", "2xs": "18rem", xs: "20rem", sm: "24rem", md: "28rem", lg: "32rem", xl: "36rem", "2xl": "42rem", "3xl": "48rem", "4xl": "56rem", "5xl": "64rem", "6xl": "72rem", "7xl": "80rem" };
const EASE: Record<string, string> = { linear: "linear", in: "cubic-bezier(0.4, 0, 1, 1)", out: "cubic-bezier(0, 0, 0.2, 1)", "in-out": "cubic-bezier(0.4, 0, 0.2, 1)" };
const FONT: Record<string, string> = {
  sans: 'ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"',
  serif: 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
};
export const BREAKPOINTS: Record<string, string> = { sm: "40rem", md: "48rem", lg: "64rem", xl: "80rem", "2xl": "96rem" };
const BP_PX: Record<string, number> = { sm: 640, md: 768, lg: 1024, xl: 1280, "2xl": 1536 };

const SIMPLE: Record<string, Decl[]> = {};
const simple = (cls: string, ...d: Decl[]) => (SIMPLE[cls] = d);
for (const v of ["block", "inline-block", "inline", "flex", "inline-flex", "grid", "inline-grid", "table", "table-row", "table-cell", "contents", "flow-root", "list-item"]) simple(v, ["display", v]);
simple("hidden", ["display", "none"]);
for (const v of ["static", "fixed", "absolute", "relative", "sticky"]) simple(v, ["position", v]);
simple("visible", ["visibility", "visible"]);
simple("invisible", ["visibility", "hidden"]);
simple("collapse", ["visibility", "collapse"]);
simple("flex-row", ["flex-direction", "row"]);
simple("flex-row-reverse", ["flex-direction", "row-reverse"]);
simple("flex-col", ["flex-direction", "column"]);
simple("flex-col-reverse", ["flex-direction", "column-reverse"]);
simple("flex-wrap", ["flex-wrap", "wrap"]);
simple("flex-wrap-reverse", ["flex-wrap", "wrap-reverse"]);
simple("flex-nowrap", ["flex-wrap", "nowrap"]);
simple("flex-1", ["flex", "1 1 0%"]);
simple("flex-auto", ["flex", "1 1 auto"]);
simple("flex-initial", ["flex", "0 1 auto"]);
simple("flex-none", ["flex", "none"]);
simple("grow", ["flex-grow", "1"]);
simple("grow-0", ["flex-grow", "0"]);
simple("shrink", ["flex-shrink", "1"]);
simple("shrink-0", ["flex-shrink", "0"]);
const JUSTIFY: Record<string, string> = { start: "flex-start", end: "flex-end", center: "center", between: "space-between", around: "space-around", evenly: "space-evenly", stretch: "stretch", normal: "normal", baseline: "baseline" };
for (const [k, v] of Object.entries(JUSTIFY)) simple(`justify-${k}`, ["justify-content", v]);
const ALIGN: Record<string, string> = { start: "flex-start", end: "flex-end", center: "center", baseline: "baseline", stretch: "stretch" };
for (const [k, v] of Object.entries(ALIGN)) simple(`items-${k}`, ["align-items", v]);
for (const [k, v] of Object.entries({ ...ALIGN, auto: "auto" })) simple(`self-${k}`, ["align-self", v]);
for (const [k, v] of Object.entries({ start: "flex-start", end: "flex-end", center: "center", between: "space-between", around: "space-around", evenly: "space-evenly", stretch: "stretch", baseline: "baseline", normal: "normal" })) simple(`content-${k}`, ["align-content", v]);
for (const k of ["start", "end", "center", "stretch"]) {
  simple(`justify-items-${k}`, ["justify-items", k]);
  simple(`justify-self-${k}`, ["justify-self", k]);
  simple(`place-items-${k}`, ["place-items", k]);
  simple(`place-self-${k}`, ["place-self", k]);
}
simple("justify-self-auto", ["justify-self", "auto"]);
simple("place-content-center", ["place-content", "center"]);
simple("grid-flow-row", ["grid-auto-flow", "row"]);
simple("grid-flow-col", ["grid-auto-flow", "column"]);
simple("grid-flow-dense", ["grid-auto-flow", "dense"]);
simple("grid-cols-none", ["grid-template-columns", "none"]);
simple("grid-rows-none", ["grid-template-rows", "none"]);
simple("col-span-full", ["grid-column", "1 / -1"]);
simple("row-span-full", ["grid-row", "1 / -1"]);
simple("col-auto", ["grid-column", "auto"]);
simple("italic", ["font-style", "italic"]);
simple("not-italic", ["font-style", "normal"]);
for (const v of ["left", "center", "right", "justify", "start", "end"]) simple(`text-${v}`, ["text-align", v]);
simple("uppercase", ["text-transform", "uppercase"]);
simple("lowercase", ["text-transform", "lowercase"]);
simple("capitalize", ["text-transform", "capitalize"]);
simple("normal-case", ["text-transform", "none"]);
simple("underline", ["text-decoration-line", "underline"]);
simple("overline", ["text-decoration-line", "overline"]);
simple("line-through", ["text-decoration-line", "line-through"]);
simple("no-underline", ["text-decoration-line", "none"]);
simple("truncate", ["overflow", "hidden"], ["text-overflow", "ellipsis"], ["white-space", "nowrap"]);
simple("text-ellipsis", ["text-overflow", "ellipsis"]);
simple("text-clip", ["text-overflow", "clip"]);
for (const v of ["normal", "nowrap", "pre", "pre-line", "pre-wrap", "break-spaces"]) simple(`whitespace-${v}`, ["white-space", v]);
simple("break-normal", ["overflow-wrap", "normal"], ["word-break", "normal"]);
simple("break-words", ["overflow-wrap", "break-word"]);
simple("break-all", ["word-break", "break-all"]);
simple("break-keep", ["word-break", "keep-all"]);
simple("wrap-anywhere", ["overflow-wrap", "anywhere"]);
simple("text-wrap", ["text-wrap", "wrap"]);
simple("text-nowrap", ["text-wrap", "nowrap"]);
simple("text-balance", ["text-wrap", "balance"]);
simple("text-pretty", ["text-wrap", "pretty"]);
simple("antialiased", ["-webkit-font-smoothing", "antialiased"], ["-moz-osx-font-smoothing", "grayscale"]);
for (const v of ["auto", "hidden", "clip", "visible", "scroll"]) {
  simple(`overflow-${v}`, ["overflow", v]);
  simple(`overflow-x-${v}`, ["overflow-x", v]);
  simple(`overflow-y-${v}`, ["overflow-y", v]);
}
for (const v of ["solid", "dashed", "dotted", "double", "hidden", "none"]) simple(`border-${v}`, ["border-style", v]);
for (const v of ["auto", "default", "pointer", "wait", "text", "move", "help", "not-allowed", "none", "progress", "cell", "crosshair", "grab", "grabbing", "zoom-in", "zoom-out", "col-resize", "row-resize", "copy"]) simple(`cursor-${v}`, ["cursor", v]);
simple("pointer-events-none", ["pointer-events", "none"]);
simple("pointer-events-auto", ["pointer-events", "auto"]);
for (const v of ["none", "text", "all", "auto"]) simple(`select-${v}`, ["user-select", v]);
simple("box-border", ["box-sizing", "border-box"]);
simple("box-content", ["box-sizing", "content-box"]);
for (const v of ["contain", "cover", "fill", "none", "scale-down"]) simple(`object-${v}`, ["object-fit", v]);
simple("object-center", ["object-position", "center"]);
simple("object-top", ["object-position", "top"]);
simple("object-bottom", ["object-position", "bottom"]);
for (const v of ["baseline", "top", "middle", "bottom", "text-top", "text-bottom", "sub", "super"]) simple(`align-${v}`, ["vertical-align", v]);
simple("list-none", ["list-style-type", "none"]);
simple("list-disc", ["list-style-type", "disc"]);
simple("list-decimal", ["list-style-type", "decimal"]);
simple("list-inside", ["list-style-position", "inside"]);
simple("list-outside", ["list-style-position", "outside"]);
simple("aspect-square", ["aspect-ratio", "1 / 1"]);
simple("aspect-video", ["aspect-ratio", "16 / 9"]);
simple("aspect-auto", ["aspect-ratio", "auto"]);
simple("outline-none", ["outline", "2px solid transparent"], ["outline-offset", "2px"]);
simple("outline-hidden", ["outline", "2px solid transparent"], ["outline-offset", "2px"]);
simple("transition", ["transition-property", "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from, --tw-gradient-via, --tw-gradient-to, opacity, box-shadow, transform, translate, scale, rotate, filter, -webkit-backdrop-filter, backdrop-filter"], ["transition-timing-function", EASE["in-out"]], ["transition-duration", "150ms"]);
simple("transition-all", ["transition-property", "all"], ["transition-timing-function", EASE["in-out"]], ["transition-duration", "150ms"]);
simple("transition-colors", ["transition-property", "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke"], ["transition-timing-function", EASE["in-out"]], ["transition-duration", "150ms"]);
simple("transition-opacity", ["transition-property", "opacity"], ["transition-timing-function", EASE["in-out"]], ["transition-duration", "150ms"]);
simple("transition-transform", ["transition-property", "transform, translate, scale, rotate"], ["transition-timing-function", EASE["in-out"]], ["transition-duration", "150ms"]);
simple("transition-none", ["transition-property", "none"]);
simple("sr-only", ["position", "absolute"], ["width", "1px"], ["height", "1px"], ["padding", "0"], ["margin", "-1px"], ["overflow", "hidden"], ["clip", "rect(0, 0, 0, 0)"], ["white-space", "nowrap"], ["border-width", "0"]);
simple("isolate", ["isolation", "isolate"]);
simple("resize", ["resize", "both"]);
simple("resize-none", ["resize", "none"]);
simple("resize-y", ["resize", "vertical"]);
simple("resize-x", ["resize", "horizontal"]);
simple("appearance-none", ["appearance", "none"]);
simple("container", ["width", "100%"]);
simple("mx-auto", ["margin-inline", "auto"]);
simple("bg-cover", ["background-size", "cover"]);
simple("bg-contain", ["background-size", "contain"]);
simple("bg-center", ["background-position", "center"]);
simple("bg-no-repeat", ["background-repeat", "no-repeat"]);
simple("bg-repeat", ["background-repeat", "repeat"]);
simple("bg-fixed", ["background-attachment", "fixed"]);
simple("underline-offset-2", ["text-underline-offset", "2px"]);
simple("underline-offset-4", ["text-underline-offset", "4px"]);
simple("will-change-transform", ["will-change", "transform"]);
simple("scroll-smooth", ["scroll-behavior", "smooth"]);
simple("snap-x", ["scroll-snap-type", "x var(--tw-scroll-snap-strictness)"]);
simple("snap-start", ["scroll-snap-align", "start"]);
simple("snap-center", ["scroll-snap-align", "center"]);
simple("table-auto", ["table-layout", "auto"]);
simple("table-fixed", ["table-layout", "fixed"]);
simple("border-collapse", ["border-collapse", "collapse"]);
simple("border-separate", ["border-collapse", "separate"]);
simple("float-left", ["float", "left"]);
simple("float-right", ["float", "right"]);
simple("float-none", ["float", "none"]);
simple("clear-both", ["clear", "both"]);

// ---- colors -----------------------------------------------------------------------------------------
const SPECIAL_COLORS: Record<string, string> = { black: "#000", white: "#fff", transparent: "transparent", current: "currentColor", inherit: "inherit" };

function colorValue(name: string, o: TwOptions): string | null {
  let alpha: string | null = null;
  let n = name;
  const a = /^(.*)\/(\d+|\[[^\]]+\])$/.exec(name);
  if (a) {
    n = a[1];
    alpha = a[2].startsWith("[") ? a[2].slice(1, -1) : `${a[2]}%`;
  }
  let v: string | null = null;
  if (SPECIAL_COLORS[n]) v = SPECIAL_COLORS[n];
  else if (n.startsWith("[") && n.endsWith("]")) v = n.slice(1, -1).replace(/_/g, " ");
  else {
    const m = /^([a-z]+)-(\d+)$/.exec(n);
    if (m && OKLCH[m[1]]) {
      const i = SHADES.indexOf(Number(m[2]));
      if (i >= 0) v = o.colors === "hex" ? "#" + HEX4[m[1]][i] : `oklch(${OKLCH[m[1]][i]})`;
    }
  }
  if (!v) return null;
  if (alpha && v !== "transparent" && v !== "currentColor" && v !== "inherit") {
    if (o.colors === "hex" && /^#[0-9a-f]{3,6}$/i.test(v)) {
      const full = v.length === 4 ? "#" + [...v.slice(1)].map((ch) => ch + ch).join("") : v;
      const p = alpha.endsWith("%") ? parseFloat(alpha) / 100 : parseFloat(alpha);
      return full + Math.round(p * 255).toString(16).padStart(2, "0");
    }
    return `color-mix(in oklab, ${v} ${alpha.endsWith("%") ? alpha : `${parseFloat(alpha) * 100}%`}, transparent)`;
  }
  return v;
}

// ---- value helpers ---------------------------------------------------------------------------------
const arbitrary = (v: string) => (v.startsWith("[") && v.endsWith("]") ? v.slice(1, -1).replace(/_/g, " ") : null);
const SIZE_KW: Record<string, string> = { auto: "auto", full: "100%", min: "min-content", max: "max-content", fit: "fit-content", px: "1px" };

function spacingVal(v: string, neg: boolean, extra: Record<string, string> = {}): string | null {
  let out: string | null = null;
  if (v === "px") out = "1px";
  else if (num(v)) out = spacingRem(Number(v));
  else if (extra[v]) out = extra[v];
  else if (FRACTIONS.includes(v)) out = pct(v);
  else out = arbitrary(v);
  if (out === null) return null;
  return neg ? (out === "0" ? "0" : out.startsWith("calc(") ? `calc(${out} * -1)` : `-${out}`) : out;
}

function sizeVal(v: string, axis: "w" | "h"): string | null {
  const extra: Record<string, string> = { ...SIZE_KW, screen: axis === "w" ? "100vw" : "100vh", dvh: "100dvh", svh: "100svh", lvh: "100lvh", dvw: "100dvw", lh: "1lh" };
  if (axis === "w") Object.assign(extra, Object.fromEntries(Object.entries(CONTAINER)));
  return spacingVal(v, false, extra);
}

const SIDES: Record<string, string[]> = { "": [""], x: ["-inline"], y: ["-block"], t: ["-top"], r: ["-right"], b: ["-bottom"], l: ["-left"], s: ["-inline-start"], e: ["-inline-end"] };

/** Declarations for one utility, without variants. Null when unknown. */
export function twToCss(util: string, o: TwOptions): Decl[] | null {
  if (SIMPLE[util]) return SIMPLE[util];
  let neg = false;
  let u = util;
  if (u.startsWith("-")) {
    neg = true;
    u = u.slice(1);
  }
  let m: RegExpExecArray | null;
  // Arbitrary property: [mask-type:luminance]
  if ((m = /^\[([a-z-]+):(.+)\]$/.exec(u))) return [[m[1], m[2].replace(/_/g, " ")]];
  // Padding / margin
  if ((m = /^([pm])([xytrblse]?)-(.+)$/.exec(u))) {
    const prop = m[1] === "p" ? "padding" : "margin";
    if (prop === "padding" && neg) return null;
    const v = spacingVal(m[3], neg, prop === "margin" ? { auto: "auto" } : {});
    if (v === null) return null;
    return SIDES[m[2]].map((s) => [prop + s, v] as Decl);
  }
  if ((m = /^space-([xy])-(.+)$/.exec(u))) {
    const v = spacingVal(m[2], neg);
    return v === null ? null : [[m[1] === "x" ? "margin-inline-start" : "margin-block-start", v]];
  }
  if ((m = /^gap(-[xy])?-(.+)$/.exec(u))) {
    const v = spacingVal(m[2], false);
    return v === null ? null : [[m[1] === "-x" ? "column-gap" : m[1] === "-y" ? "row-gap" : "gap", v]];
  }
  // Inset
  if ((m = /^(inset|inset-x|inset-y|top|right|bottom|left|start|end)-(.+)$/.exec(u))) {
    const v = spacingVal(m[2], neg, { auto: "auto", full: "100%" });
    if (v === null) return null;
    const map: Record<string, string[]> = { inset: ["inset"], "inset-x": ["inset-inline"], "inset-y": ["inset-block"], top: ["top"], right: ["right"], bottom: ["bottom"], left: ["left"], start: ["inset-inline-start"], end: ["inset-inline-end"] };
    return map[m[1]].map((p) => [p, v] as Decl);
  }
  // Sizing
  if ((m = /^(w|h|min-w|min-h|max-w|max-h|size)-(.+)$/.exec(u))) {
    const axis = m[1].endsWith("h") ? "h" : "w";
    const extra = m[1].startsWith("max") ? { none: "none" } : {};
    const v = (extra as Record<string, string>)[m[2]] ?? sizeVal(m[2], axis);
    if (v === null) return null;
    const p: Record<string, string[]> = { w: ["width"], h: ["height"], "min-w": ["min-width"], "min-h": ["min-height"], "max-w": ["max-width"], "max-h": ["max-height"], size: ["width", "height"] };
    return p[m[1]].map((x) => [x, v] as Decl);
  }
  if ((m = /^basis-(.+)$/.exec(u))) {
    const v = sizeVal(m[1], "w");
    return v === null ? null : [["flex-basis", v]];
  }
  if ((m = /^(grow|shrink)-(\d+)$/.exec(u))) return [[m[1] === "grow" ? "flex-grow" : "flex-shrink", m[2]]];
  if ((m = /^order-(\d+|first|last|none)$/.exec(u))) return [["order", m[1] === "first" ? "-9999" : m[1] === "last" ? "9999" : m[1] === "none" ? "0" : (neg ? "-" : "") + m[1]]];
  if ((m = /^z-(\d+|auto)$/.exec(u))) return [["z-index", (neg ? "-" : "") + m[1]]];
  // Grid
  if ((m = /^grid-(cols|rows)-(\d+)$/.exec(u))) return [[m[1] === "cols" ? "grid-template-columns" : "grid-template-rows", `repeat(${m[2]}, minmax(0, 1fr))`]];
  if ((m = /^(col|row)-span-(\d+)$/.exec(u))) return [[m[1] === "col" ? "grid-column" : "grid-row", `span ${m[2]} / span ${m[2]}`]];
  if ((m = /^(col|row)-(start|end)-(\d+|auto)$/.exec(u))) return [[`grid-${m[1] === "col" ? "column" : "row"}-${m[2]}`, m[3]]];
  if ((m = /^auto-(cols|rows)-(auto|min|max|fr)$/.exec(u))) return [[m[1] === "cols" ? "grid-auto-columns" : "grid-auto-rows", { auto: "auto", min: "min-content", max: "max-content", fr: "minmax(0, 1fr)" }[m[2]]!]];
  // Typography
  if ((m = /^text-(xs|sm|base|lg|xl|[2-9]xl)(?:\/(.+))?$/.exec(u))) {
    const [size, lh] = TEXT[m[1]];
    const line = m[2] ? (LEADING[m[2]] ?? spacingVal(m[2], false)) : lh;
    return [["font-size", size], ["line-height", line ?? lh]];
  }
  if ((m = /^font-(.+)$/.exec(u))) {
    if (WEIGHT[m[1]]) return [["font-weight", WEIGHT[m[1]]]];
    if (FONT[m[1]]) return [["font-family", FONT[m[1]]]];
    const a = arbitrary(m[1]);
    return a ? [[/^\d+$/.test(a) ? "font-weight" : "font-family", a]] : null;
  }
  if ((m = /^leading-(.+)$/.exec(u))) {
    const v = LEADING[m[1]] ?? spacingVal(m[1], false);
    return v === null ? null : [["line-height", v]];
  }
  if ((m = /^tracking-(.+)$/.exec(u))) {
    const v = TRACKING[m[1]] ?? arbitrary(m[1]);
    return v === null ? null : [["letter-spacing", neg ? `-${v}` : v]];
  }
  if ((m = /^line-clamp-(\d+|none)$/.exec(u))) return m[1] === "none" ? [["overflow", "visible"], ["display", "block"], ["-webkit-box-orient", "horizontal"], ["-webkit-line-clamp", "unset"]] : [["overflow", "hidden"], ["display", "-webkit-box"], ["-webkit-box-orient", "vertical"], ["-webkit-line-clamp", m[1]]];
  if ((m = /^indent-(.+)$/.exec(u))) {
    const v = spacingVal(m[1], neg);
    return v === null ? null : [["text-indent", v]];
  }
  if ((m = /^decoration-(\d+)$/.exec(u))) return [["text-decoration-thickness", `${m[1]}px`]];
  if ((m = /^underline-offset-(\d+)$/.exec(u))) return [["text-underline-offset", `${m[1]}px`]];
  // Colors
  if ((m = /^(text|bg|border|border-[xytrblse]|outline|ring|decoration|fill|stroke|accent|caret|placeholder|divide|from|via|to)-(.+)$/.exec(u))) {
    const c = colorValue(m[2], o);
    if (c) {
      const p: Record<string, string> = { text: "color", bg: "background-color", border: "border-color", outline: "outline-color", ring: "--tw-ring-color", decoration: "text-decoration-color", fill: "fill", stroke: "stroke", accent: "accent-color", caret: "caret-color", placeholder: "color", divide: "border-color", from: "--tw-gradient-from", via: "--tw-gradient-via", to: "--tw-gradient-to" };
      if (m[1].startsWith("border-")) return SIDES[m[1].slice(7)].map((s) => [`border${s}-color`, c] as Decl);
      return [[p[m[1]], c]];
    }
  }
  if ((m = /^bg-linear-to-(t|tr|r|br|b|bl|l|tl)$/.exec(u)) || (m = /^bg-gradient-to-(t|tr|r|br|b|bl|l|tl)$/.exec(u))) {
    const dir: Record<string, string> = { t: "top", tr: "top right", r: "right", br: "bottom right", b: "bottom", bl: "bottom left", l: "left", tl: "top left" };
    return [["background-image", `linear-gradient(to ${dir[m[1]]}, var(--tw-gradient-from), var(--tw-gradient-via, var(--tw-gradient-from)), var(--tw-gradient-to))`]];
  }
  if ((m = /^bg-(.+)$/.exec(u)) && arbitrary(m[1])?.startsWith("url(")) return [["background-image", arbitrary(m[1])!]];
  // Borders
  if ((m = /^border(-[xytrblse])?(?:-(\d+))?$/.exec(u))) {
    const w = m[2] !== undefined ? `${m[2]}px` : "1px";
    return SIDES[(m[1] ?? "").slice(1)].map((s) => [`border${s}-width`, w] as Decl);
  }
  if ((m = /^border(-[xytrblse])?-(\[.+\])$/.exec(u))) {
    const v = arbitrary(m[2])!;
    return SIDES[(m[1] ?? "").slice(1)].map((s) => [`border${s}-width`, v] as Decl);
  }
  if ((m = /^divide-([xy])(?:-(\d+))?$/.exec(u))) return [[m[1] === "x" ? "border-inline-start-width" : "border-top-width", `${m[2] ?? 1}px`]];
  if ((m = /^outline(?:-(\d+))?$/.exec(u))) return [["outline-style", "solid"], ["outline-width", `${m[1] ?? 1}px`]];
  if ((m = /^outline-offset-(\d+)$/.exec(u))) return [["outline-offset", `${neg ? "-" : ""}${m[1]}px`]];
  if ((m = /^ring(?:-(\d+))?$/.exec(u))) return [["box-shadow", `0 0 0 ${m[1] ?? 1}px var(--tw-ring-color, currentColor)`]];
  if ((m = /^rounded(?:-(t|r|b|l|tl|tr|br|bl|s|e|ss|se|es|ee))?(?:-(.+))?$/.exec(u))) {
    const v = RADIUS[m[2] ?? ""] ?? arbitrary(m[2] ?? "");
    if (v === null || v === undefined) return null;
    const corners: Record<string, string[]> = { "": ["border-radius"], t: ["border-top-left-radius", "border-top-right-radius"], r: ["border-top-right-radius", "border-bottom-right-radius"], b: ["border-bottom-right-radius", "border-bottom-left-radius"], l: ["border-top-left-radius", "border-bottom-left-radius"], tl: ["border-top-left-radius"], tr: ["border-top-right-radius"], br: ["border-bottom-right-radius"], bl: ["border-bottom-left-radius"], s: ["border-start-start-radius", "border-end-start-radius"], e: ["border-start-end-radius", "border-end-end-radius"], ss: ["border-start-start-radius"], se: ["border-start-end-radius"], es: ["border-end-start-radius"], ee: ["border-end-end-radius"] };
    return corners[m[1] ?? ""].map((p) => [p, v] as Decl);
  }
  // Effects
  if ((m = /^shadow(?:-(.+))?$/.exec(u))) {
    const v = SHADOW[m[1] ?? ""] ?? arbitrary(m[1] ?? "");
    if (v) return [["box-shadow", v]];
    const c = colorValue(m[1] ?? "", o);
    return c ? [["--tw-shadow-color", c]] : null;
  }
  if ((m = /^opacity-(\d+)$/.exec(u))) return [["opacity", trim0(Number(m[1]) / 100)]];
  if ((m = /^(blur|backdrop-blur)(?:-(.+))?$/.exec(u))) {
    const v = BLUR[m[2] ?? "sm"] ?? arbitrary(m[2] ?? "");
    return v ? [[m[1] === "blur" ? "filter" : "backdrop-filter", `blur(${v})`]] : null;
  }
  if ((m = /^(grayscale|invert|sepia)(?:-(\d+))?$/.exec(u))) return [["filter", `${m[1]}(${m[2] === undefined ? "100%" : m[2] + "%"})`]];
  if ((m = /^(brightness|contrast|saturate)-(\d+)$/.exec(u))) return [["filter", `${m[1]}(${m[2]}%)`]];
  // Transforms (v4 uses the individual properties)
  if ((m = /^scale(-[xy])?-(\d+)$/.exec(u))) {
    const v = `${neg ? "-" : ""}${m[2]}%`;
    return [["scale", m[1] === "-x" ? `${v} 100%` : m[1] === "-y" ? `100% ${v}` : `${v} ${v}`]];
  }
  if ((m = /^rotate-(\d+)$/.exec(u))) return [["rotate", `${neg ? "-" : ""}${m[1]}deg`]];
  if ((m = /^translate-([xy])-(.+)$/.exec(u))) {
    const v = spacingVal(m[2], neg, { full: "100%", px: "1px" });
    return v === null ? null : [["translate", m[1] === "x" ? `${v} 0` : `0 ${v}`]];
  }
  if ((m = /^skew-([xy])-(\d+)$/.exec(u))) return [["transform", `skew${m[1].toUpperCase()}(${neg ? "-" : ""}${m[2]}deg)`]];
  if ((m = /^origin-(.+)$/.exec(u))) return [["transform-origin", m[1].replace(/-/g, " ")]];
  // Transitions
  if ((m = /^duration-(\d+)$/.exec(u))) return [["transition-duration", `${m[1]}ms`]];
  if ((m = /^delay-(\d+)$/.exec(u))) return [["transition-delay", `${m[1]}ms`]];
  if ((m = /^ease-(linear|in|out|in-out)$/.exec(u))) return [["transition-timing-function", EASE[m[1]]]];
  if ((m = /^aspect-(\d+)\/(\d+)$/.exec(u))) return [["aspect-ratio", `${m[1]} / ${m[2]}`]];
  if ((m = /^aspect-(\[.+\])$/.exec(u))) return [["aspect-ratio", arbitrary(m[1])!]];
  if ((m = /^columns-(\d+)$/.exec(u))) return [["columns", m[1]]];
  if ((m = /^stroke-(\d+)$/.exec(u))) return [["stroke-width", m[1]]];
  if ((m = /^content-(\[.+\])$/.exec(u))) return [["content", arbitrary(m[1])!]];
  return null;
}

// ---- variants -----------------------------------------------------------------------------------------
export type Variant = { kind: "pseudo"; sel: string } | { kind: "media"; query: string } | { kind: "parent"; sel: string };
const PSEUDO: Record<string, string> = {
  hover: ":hover",
  focus: ":focus",
  "focus-visible": ":focus-visible",
  "focus-within": ":focus-within",
  active: ":active",
  visited: ":visited",
  disabled: ":disabled",
  enabled: ":enabled",
  checked: ":checked",
  required: ":required",
  invalid: ":invalid",
  valid: ":valid",
  "read-only": ":read-only",
  empty: ":empty",
  first: ":first-child",
  last: ":last-child",
  only: ":only-child",
  odd: ":nth-child(odd)",
  even: ":nth-child(even)",
  "first-of-type": ":first-of-type",
  "last-of-type": ":last-of-type",
  target: ":target",
  open: ":is([open], :popover-open)",
  before: "::before",
  after: "::after",
  placeholder: "::placeholder",
  selection: "::selection",
  marker: "::marker",
  "first-line": "::first-line",
  "first-letter": "::first-letter",
  file: "::file-selector-button",
  backdrop: "::backdrop",
};
export function variantOf(v: string): Variant | null {
  if (PSEUDO[v]) return { kind: "pseudo", sel: PSEUDO[v] };
  if (BREAKPOINTS[v]) return { kind: "media", query: `(width >= ${BREAKPOINTS[v]})` };
  if (v.startsWith("max-") && BREAKPOINTS[v.slice(4)]) return { kind: "media", query: `(width < ${BREAKPOINTS[v.slice(4)]})` };
  if (v === "dark") return { kind: "media", query: "(prefers-color-scheme: dark)" };
  if (v === "motion-safe") return { kind: "media", query: "(prefers-reduced-motion: no-preference)" };
  if (v === "motion-reduce") return { kind: "media", query: "(prefers-reduced-motion: reduce)" };
  if (v === "print") return { kind: "media", query: "print" };
  if (v === "portrait" || v === "landscape") return { kind: "media", query: `(orientation: ${v})` };
  if (v.startsWith("group-") && PSEUDO[v.slice(6)]) return { kind: "parent", sel: `.group${PSEUDO[v.slice(6)]}` };
  if (v.startsWith("peer-") && PSEUDO[v.slice(5)]) return { kind: "parent", sel: `.peer${PSEUDO[v.slice(5)]} ~` };
  if (v.startsWith("[") && v.endsWith("]")) {
    const a = v.slice(1, -1).replace(/_/g, " ");
    return a.startsWith("@") ? { kind: "media", query: a.replace(/^@media\s*/, "") } : { kind: "pseudo", sel: a.replace(/^&/, "") };
  }
  return null;
}

/** Split "md:hover:!bg-red-500" into variants, base utility and important flag. */
export function splitClass(cls: string): { variants: string[]; base: string; important: boolean } {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of cls) {
    if (ch === "[") depth++;
    if (ch === "]") depth--;
    if (ch === ":" && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += ch;
  }
  parts.push(cur);
  let base = parts.pop() ?? "";
  let important = false;
  if (base.startsWith("!")) (important = true), (base = base.slice(1));
  if (base.endsWith("!")) (important = true), (base = base.slice(0, -1));
  return { variants: parts, base, important };
}

// ---- CSS -> Tailwind --------------------------------------------------------------------------------
type Rgb = [number, number, number, number];
const NAMED: Record<string, string> = { black: "000000", white: "ffffff", red: "ff0000", green: "008000", blue: "0000ff", gray: "808080", grey: "808080", silver: "c0c0c0", yellow: "ffff00", orange: "ffa500", purple: "800080", navy: "000080", teal: "008080", maroon: "800000", olive: "808000", lime: "00ff00", aqua: "00ffff", fuchsia: "ff00ff" };
export function parseColor(raw: string): Rgb | null {
  const s = raw.trim().toLowerCase();
  if (NAMED[s]) return hexRgb(NAMED[s]);
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((ch) => ch + ch).join("");
    return hexRgb(h);
  }
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(s);
  if (m) return [+m[1], +m[2], +m[3], m[4] ? (m[4].endsWith("%") ? parseFloat(m[4]) / 100 : +m[4]) : 1];
  m = /^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(s);
  if (m) {
    const h = +m[1] / 360;
    const sat = +m[2] / 100;
    const l = +m[3] / 100;
    const f = (n: number) => {
      const k = (n + h * 12) % 12;
      const a = sat * Math.min(l, 1 - l);
      return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255);
    };
    return [f(0), f(8), f(4), m[4] ? (m[4].endsWith("%") ? parseFloat(m[4]) / 100 : +m[4]) : 1];
  }
  m = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(s);
  if (m) {
    const L = m[2] ? +m[1] / 100 : +m[1];
    const C = +m[3];
    const H = (+m[4] * Math.PI) / 180;
    const a = C * Math.cos(H);
    const b = C * Math.sin(H);
    const l3 = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m3 = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s3 = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const g = (x: number) => Math.round(Math.max(0, Math.min(1, x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)) * 255);
    return [g(4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3), g(-1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3), g(-0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3), m[5] ? (m[5].endsWith("%") ? parseFloat(m[5]) / 100 : +m[5]) : 1];
  }
  return null;
}
function hexRgb(h: string): Rgb {
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
}

/** Palette name for a CSS color: exact or within a small distance of a v4 or v3 palette entry. */
export function colorName(raw: string, tolerance: number): string | null {
  const v = raw.trim().toLowerCase();
  if (v === "transparent") return "transparent";
  if (v === "currentcolor") return "current";
  if (v === "inherit") return "inherit";
  const rgb = parseColor(v);
  if (!rgb) return null;
  let best: string | null = null;
  let bestD = Infinity;
  const tryHex = (name: string, h: string) => {
    const [r, g, b] = hexRgb(h);
    const d = Math.hypot(r - rgb[0], g - rgb[1], b - rgb[2]);
    if (d < bestD) (bestD = d), (best = name);
  };
  tryHex("black", "000000");
  tryHex("white", "ffffff");
  for (const fam of Object.keys(HEX4)) SHADES.forEach((s, i) => (tryHex(`${fam}-${s}`, HEX4[fam][i]), HEX3[fam] && tryHex(`${fam}-${s}`, HEX3[fam][i])));
  if (bestD > tolerance || !best) return null;
  if (rgb[3] < 1) return `${best}/${Math.round(rgb[3] * 100)}`;
  return best;
}

/** CSS length -> spacing step ("1rem" -> "4", "6px" -> "1.5"), or null. */
function spacingStep(v: string, rem: number): string | null {
  const s = v.trim();
  if (s === "0" || s === "0px" || s === "0rem") return "0";
  if (s === "1px") return "px";
  let r: number | null = null;
  const m = /^(-?[\d.]+)(px|rem|em)$/.exec(s);
  if (m) r = m[2] === "px" ? parseFloat(m[1]) / rem : parseFloat(m[1]);
  if (r === null) return null;
  const step = r / 0.25;
  if (Math.abs(step - Math.round(step * 4) / 4) > 1e-6) return null;
  return trim0(Math.round(step * 4) / 4);
}

const arb = (v: string) => `[${v.trim().replace(/\s+/g, "_")}]`;

function spacingClass(prefix: string, v: string, rem: number, allowArb: boolean, extra: Record<string, string> = {}): string | null {
  const val = v.trim();
  if (extra[val]) return `${prefix}-${extra[val]}`;
  const neg = val.startsWith("-");
  const step = spacingStep(neg ? val.slice(1) : val, rem);
  if (step !== null) return `${neg && step !== "0" ? "-" : ""}${prefix}-${step}`;
  const p = /^([\d.]+)%$/.exec(val);
  if (p) {
    const f = FRACTIONS.find((x) => Math.abs(parseFloat(pct(x)) - parseFloat(p[1])) < 0.01);
    if (f) return `${prefix}-${f}`;
    if (p[1] === "100") return `${prefix}-full`;
  }
  return allowArb ? `${prefix}-${arb(val)}` : null;
}

/** Expand margin/padding shorthand into sides. */
function boxSides(v: string): [string, string, string, string] {
  const p = v.trim().split(/\s+/);
  const [t, r = t, b = t, l = r] = p;
  return [t, r, b, l];
}

export type Match = { classes: string[]; unmatched: boolean };

/** Utilities for one declaration. `classes` may be empty when nothing matches and arbitrary values are off. */
export function declToTw(propRaw: string, valueRaw: string, o: { rem: number; arbitrary: boolean; tolerance: number }): Match {
  const prop = propRaw.trim().toLowerCase();
  let value = valueRaw.trim().replace(/\s*!important$/i, "");
  const imp = /!important$/i.test(valueRaw.trim()) ? "!" : "";
  const A = o.arbitrary;
  const out = (...c: (string | null)[]): Match => {
    const ok = c.filter(Boolean) as string[];
    if (ok.length === c.length && ok.length) return { classes: ok.map((x) => imp + x), unmatched: false };
    if (A) return { classes: [`${imp}[${prop}:${value.replace(/\s+/g, "_")}]`], unmatched: false };
    return { classes: [], unmatched: true };
  };
  // Exact reverse lookup in the simple table.
  for (const [cls, decls] of Object.entries(SIMPLE)) {
    if (cls === "container") continue;
    if (decls.length === 1 && decls[0][0] === prop && decls[0][1].toLowerCase() === value.toLowerCase()) return { classes: [imp + cls], unmatched: false };
  }
  const v = value.toLowerCase();
  switch (prop) {
    case "padding":
    case "margin": {
      const k = prop === "padding" ? "p" : "m";
      const extra: Record<string, string> = k === "m" ? { auto: "auto" } : {};
      const [t, r, b, l] = boxSides(value);
      if (t === r && r === b && b === l) return out(spacingClass(k, t, o.rem, A, extra));
      if (t === b && r === l) return out(spacingClass(k + "y", t, o.rem, A, extra), spacingClass(k + "x", r, o.rem, A, extra));
      return out(spacingClass(k + "t", t, o.rem, A, extra), spacingClass(k + "r", r, o.rem, A, extra), spacingClass(k + "b", b, o.rem, A, extra), spacingClass(k + "l", l, o.rem, A, extra));
    }
  }
  let m: RegExpExecArray | null;
  if ((m = /^(padding|margin)-(top|right|bottom|left|inline|block|inline-start|inline-end)$/.exec(prop))) {
    const side: Record<string, string> = { top: "t", right: "r", bottom: "b", left: "l", inline: "x", block: "y", "inline-start": "s", "inline-end": "e" };
    return out(spacingClass((m[1] === "padding" ? "p" : "m") + side[m[2]], value, o.rem, A, m[1] === "margin" ? { auto: "auto" } : ({} as Record<string, string>)));
  }
  if (prop === "gap" || prop === "row-gap" || prop === "column-gap" || prop === "grid-gap") {
    const parts = value.split(/\s+/);
    if (prop === "gap" && parts.length === 2) return out(spacingClass("gap-y", parts[0], o.rem, A), spacingClass("gap-x", parts[1], o.rem, A));
    return out(spacingClass(prop === "row-gap" ? "gap-y" : prop === "column-gap" ? "gap-x" : "gap", value, o.rem, A));
  }
  if (["top", "right", "bottom", "left", "inset"].includes(prop)) return out(spacingClass(prop, value, o.rem, A, { auto: "auto" }));
  if (["width", "height", "min-width", "min-height", "max-width", "max-height"].includes(prop)) {
    const pre = { width: "w", height: "h", "min-width": "min-w", "min-height": "min-h", "max-width": "max-w", "max-height": "max-h" }[prop]!;
    const h = prop.endsWith("height");
    const kw: Record<string, string> = { auto: "auto", "min-content": "min", "max-content": "max", "fit-content": "fit", none: "none", [h ? "100vh" : "100vw"]: "screen", "100dvh": "dvh", "100svh": "svh" };
    if (!h) for (const [k, x] of Object.entries(CONTAINER)) kw[x] = k;
    return out(spacingClass(pre, value, o.rem, A, kw));
  }
  if (prop === "flex-basis") return out(spacingClass("basis", value, o.rem, A, { auto: "auto" }));
  if (prop === "flex-grow") return out(v === "1" ? "grow" : `grow-${v}`);
  if (prop === "flex-shrink") return out(v === "1" ? "shrink" : `shrink-${v}`);
  if (prop === "flex") {
    const f: Record<string, string> = { "1": "flex-1", "1 1 0%": "flex-1", "1 1 0": "flex-1", auto: "flex-auto", "1 1 auto": "flex-auto", "0 1 auto": "flex-initial", initial: "flex-initial", none: "flex-none" };
    return out(f[v] ?? null);
  }
  if (prop === "order") return out(/^-?\d+$/.test(v) ? (v.startsWith("-") ? `-order-${v.slice(1)}` : `order-${v}`) : null);
  if (prop === "z-index") return out(/^-?\d+$/.test(v) ? (v.startsWith("-") ? `-z-${v.slice(1)}` : `z-${v}`) : v === "auto" ? "z-auto" : null);
  if (prop === "grid-template-columns" || prop === "grid-template-rows") {
    const g = /^repeat\((\d+),\s*(minmax\(0,\s*1fr\)|1fr)\)$/.exec(v);
    return out(g ? `grid-${prop.endsWith("columns") ? "cols" : "rows"}-${g[1]}` : null);
  }
  if (prop === "grid-column" || prop === "grid-row") {
    const g = /^span (\d+)(?: \/ span \1)?$/.exec(v);
    return out(g ? `${prop === "grid-column" ? "col" : "row"}-span-${g[1]}` : v === "1 / -1" ? `${prop === "grid-column" ? "col" : "row"}-span-full` : null);
  }
  if ((m = /^grid-(column|row)-(start|end)$/.exec(prop))) return out(/^\d+$|^auto$/.test(v) ? `${m[1] === "column" ? "col" : "row"}-${m[2]}-${v}` : null);
  if (prop === "font-size") {
    const px = /^([\d.]+)px$/.exec(v);
    const remV = px ? `${trim0(parseFloat(px[1]) / o.rem)}rem` : v;
    const hit = Object.entries(TEXT).find(([, [s]]) => s === remV);
    return out(hit ? `text-${hit[0]}` : A ? `text-${arb(value)}` : null);
  }
  if (prop === "font-weight") {
    const map: Record<string, string> = { normal: "400", bold: "700" };
    const w = map[v] ?? v;
    const hit = Object.entries(WEIGHT).find(([, x]) => x === w);
    return out(hit ? `font-${hit[0]}` : null);
  }
  if (prop === "font-family") {
    if (/monospace|mono|consolas|courier/i.test(v)) return out("font-mono");
    if (/serif/i.test(v) && !/sans-serif/i.test(v)) return out("font-serif");
    if (/sans-serif|system-ui|helvetica|arial|inter/i.test(v)) return out("font-sans");
    return out(A ? `font-${arb(value)}` : null);
  }
  if (prop === "line-height") {
    const hit = Object.entries(LEADING).find(([, x]) => x === v);
    if (hit) return out(`leading-${hit[0]}`);
    return out(spacingClass("leading", value, o.rem, A));
  }
  if (prop === "letter-spacing") {
    const hit = Object.entries(TRACKING).find(([, x]) => x === v || (v === "0" && x === "0em"));
    return out(hit ? `tracking-${hit[0]}` : A ? `tracking-${arb(value)}` : null);
  }
  if (prop === "text-decoration" || prop === "text-decoration-line") {
    const map: Record<string, string> = { underline: "underline", "line-through": "line-through", none: "no-underline", overline: "overline" };
    return out(map[v.split(/\s+/)[0]] ?? null);
  }
  if (prop === "color" || prop === "background-color" || prop === "border-color" || prop === "outline-color" || prop === "fill" || prop === "stroke" || prop === "caret-color" || prop === "accent-color" || prop === "text-decoration-color" || /^border-(top|right|bottom|left)-color$/.test(prop) || (prop === "background" && parseColor(v))) {
    const pre: Record<string, string> = { color: "text", "background-color": "bg", background: "bg", "border-color": "border", "outline-color": "outline", fill: "fill", stroke: "stroke", "caret-color": "caret", "accent-color": "accent", "text-decoration-color": "decoration", "border-top-color": "border-t", "border-right-color": "border-r", "border-bottom-color": "border-b", "border-left-color": "border-l" };
    const name = colorName(value, o.tolerance);
    return out(name ? `${pre[prop]}-${name}` : A ? `${pre[prop]}-${arb(value)}` : null);
  }
  if (prop === "opacity") {
    const n = parseFloat(v) * (v.endsWith("%") ? 1 : 100);
    return out(Number.isFinite(n) ? `opacity-${trim0(n)}` : null);
  }
  if (prop === "border-width" || /^border-(top|right|bottom|left)-width$/.test(prop)) {
    const side = /^border-(\w+)-width$/.exec(prop)?.[1];
    const pre = "border" + (side ? "-" + side[0] : "");
    const w = /^(\d+)px$/.exec(v);
    return out(w ? (w[1] === "1" ? pre : `${pre}-${w[1]}`) : v === "0" ? `${pre}-0` : A ? `${pre}-${arb(value)}` : null);
  }
  if (prop === "border" || /^border-(top|right|bottom|left)$/.test(prop)) {
    if (v === "none" || v === "0") return out("border-0");
    const side = /^border-(\w+)$/.exec(prop)?.[1];
    const pre = "border" + (side ? "-" + side[0] : "");
    const parts = value.split(/\s+(?![^(]*\))/);
    const cls: (string | null)[] = [];
    for (const p of parts) {
      const w = /^(\d+)px$/.exec(p);
      if (w) cls.push(w[1] === "1" ? pre : `${pre}-${w[1]}`);
      else if (["solid", "dashed", "dotted", "double", "none"].includes(p)) {
        if (p !== "solid") cls.push(`border-${p}`);
      } else {
        const c = colorName(p, o.tolerance);
        cls.push(c ? `${pre}-${c}` : A ? `${pre}-${arb(p)}` : null);
      }
    }
    return out(...cls);
  }
  if (prop === "border-radius" || /^border-(top|bottom)-(left|right)-radius$/.test(prop)) {
    const corner = /^border-(top|bottom)-(left|right)-radius$/.exec(prop);
    const pre = "rounded" + (corner ? `-${corner[1][0]}${corner[2][0]}` : "");
    const px = /^([\d.]+)px$/.exec(v);
    const r = px ? `${trim0(parseFloat(px[1]) / o.rem)}rem` : v;
    if (/^(9999px|50%|100%)$/.test(v)) return out(`${pre}-full`);
    if (r === "0" || r === "0rem") return out(`${pre}-none`);
    const hit = Object.entries(RADIUS).find(([k, x]) => x === r && k !== "");
    return out(hit ? `${pre}-${hit[0]}` : A ? `${pre}-${arb(value)}` : null);
  }
  if (prop === "box-shadow") {
    if (v === "none") return out("shadow-none");
    const norm = (s: string) => s.replace(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/g, "rgb($1 $2 $3 / $4)").replace(/\s+/g, " ").replace(/\b0px\b/g, "0");
    const hit = Object.entries(SHADOW).find(([k, x]) => k !== "" && norm(x) === norm(v));
    return out(hit ? `shadow-${hit[0]}` : A ? `shadow-${arb(value)}` : null);
  }
  if (prop === "transition-duration" || prop === "transition-delay") {
    const ms = /^([\d.]+)(ms|s)$/.exec(v);
    const n = ms ? (ms[2] === "s" ? parseFloat(ms[1]) * 1000 : parseFloat(ms[1])) : null;
    return out(n !== null ? `${prop === "transition-duration" ? "duration" : "delay"}-${trim0(n)}` : null);
  }
  if (prop === "transition-timing-function") {
    const hit = Object.entries(EASE).find(([, x]) => x === v || x.replace(/\s/g, "") === v.replace(/\s/g, ""));
    const kw: Record<string, string> = { "ease-in": "in", "ease-out": "out", "ease-in-out": "in-out", ease: "in-out" };
    return out(hit ? `ease-${hit[0]}` : kw[v] ? `ease-${kw[v]}` : null);
  }
  if (prop === "transform") {
    const parts = v.match(/\w+\([^)]*\)/g) ?? [];
    const cls = parts.map((p) => {
      let t: RegExpExecArray | null;
      if ((t = /^rotate\((-?[\d.]+)deg\)$/.exec(p))) return `${t[1].startsWith("-") ? "-" : ""}rotate-${t[1].replace("-", "")}`;
      if ((t = /^scale\(([\d.]+)\)$/.exec(p))) return `scale-${trim0(parseFloat(t[1]) * 100)}`;
      if ((t = /^translate([xy])\((.+)\)$/i.exec(p))) return spacingClass(`translate-${t[1].toLowerCase()}`, t[2], o.rem, A, { "100%": "full" });
      if ((t = /^translate\((.+),\s*(.+)\)$/.exec(p))) return [spacingClass("translate-x", t[1], o.rem, A), spacingClass("translate-y", t[2], o.rem, A)].filter(Boolean).join(" ") || null;
      return null;
    });
    return out(...(cls.length ? cls.flatMap((c) => (c ? c.split(" ") : [null])) : [null]));
  }
  if (prop === "filter" || prop === "backdrop-filter") {
    const b = /^blur\(([\d.]+px)\)$/.exec(v);
    const hit = b && Object.entries(BLUR).find(([, x]) => x === b[1]);
    return out(hit ? `${prop === "filter" ? "blur" : "backdrop-blur"}-${hit[0]}` : null);
  }
  if (prop === "aspect-ratio") {
    const r = /^(\d+)\s*\/\s*(\d+)$/.exec(v);
    return out(r ? (r[1] === r[2] ? "aspect-square" : r[1] === "16" && r[2] === "9" ? "aspect-video" : `aspect-${r[1]}/${r[2]}`) : null);
  }
  if (prop === "overflow") {
    const parts = v.split(/\s+/);
    if (parts.length === 2) return out(`overflow-x-${parts[0]}`, `overflow-y-${parts[1]}`);
  }
  if (prop === "text-align") return out(`text-${v}`);
  if (prop === "display") return out(v === "none" ? "hidden" : SIMPLE[v] ? v : null);
  if (prop === "align-items") {
    const hit = Object.entries(ALIGN).find(([, x]) => x === v || x === `flex-${v}`);
    return out(hit ? `items-${hit[0]}` : null);
  }
  if (prop === "justify-content") {
    const hit = Object.entries(JUSTIFY).find(([, x]) => x === v || x === `flex-${v}`);
    return out(hit ? `justify-${hit[0]}` : null);
  }
  return out(null);
}

/** Media query -> variant name ("(min-width: 768px)" -> "md"). */
export function mediaToVariant(q: string, rem: number): string | null {
  const s = q.toLowerCase().replace(/\s+/g, " ").trim();
  if (/prefers-color-scheme: ?dark/.test(s)) return "dark";
  if (/prefers-reduced-motion: ?reduce/.test(s)) return "motion-reduce";
  if (/^print$/.test(s)) return "print";
  const m = /\((min-width|max-width|width >=|width <) ?:? ?([\d.]+)(px|rem|em)\)/.exec(s);
  if (m) {
    const px = m[3] === "px" ? parseFloat(m[2]) : parseFloat(m[2]) * rem;
    const bp = Object.entries(BP_PX).find(([, x]) => x === px)?.[0];
    if (m[1] === "min-width" || m[1] === "width >=") return bp ?? `min-[${trim0(px)}px]`;
    return bp ? `max-${bp}` : `max-[${trim0(px)}px]`;
  }
  return null;
}

const PSEUDO_TO_VARIANT: Record<string, string> = Object.fromEntries(Object.entries(PSEUDO).map(([k, v]) => [v, k]));
export const pseudoToVariant = (p: string) => PSEUDO_TO_VARIANT[p] ?? null;
