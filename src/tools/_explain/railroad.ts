// Railroad (syntax) diagram for a regex AST, drawn as a standalone SVG string.
import { showChar, type ClassItem, type Node } from "./regex";

type Box = { w: number; h: number; b: number; draw: (x: number, y: number) => string };
export type Labels = Record<string, string>;
export type Theme = { bg: string; line: string; text: string; muted: string; lit: [string, string]; cls: [string, string]; anc: [string, string]; ref: [string, string]; group: string };

export const LIGHT: Theme = { bg: "#ffffff", line: "#64748b", text: "#0f172a", muted: "#64748b", lit: ["#dbeafe", "#3b82f6"], cls: ["#dcfce7", "#16a34a"], anc: ["#fef3c7", "#d97706"], ref: ["#fce7f3", "#db2777"], group: "#94a3b8" };
export const DARK: Theme = { bg: "#0f172a", line: "#94a3b8", text: "#f1f5f9", muted: "#94a3b8", lit: ["#1e3a5f", "#60a5fa"], cls: ["#14532d", "#4ade80"], anc: ["#78350f", "#fbbf24"], ref: ["#831843", "#f472b6"], group: "#64748b" };

const R = 8;
const CW = 7.4; // monospace 12px char width
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmt = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

export function railroad(ast: Node, L: Labels, th: Theme, flags = ""): { svg: string; w: number; h: number } {
  const line = (d: string) => `<path d="${d}" fill="none" stroke="${th.line}" stroke-width="1.5"/>`;

  function term(text: string, [fill, stroke]: [string, string], round: boolean, sub?: string): Box {
    const tw = Math.max(text.length, sub ? sub.length * 0.85 : 0) * CW;
    const w = Math.ceil(tw + 20);
    const h = sub ? 36 : 26;
    const b = h / 2;
    return {
      w,
      h,
      b,
      draw: (x, y) =>
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${round ? 13 : 4}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>` +
        `<text x="${x + w / 2}" y="${y + (sub ? 15 : 17)}" text-anchor="middle" font-family="ui-monospace,Menlo,Consolas,monospace" font-size="12" fill="${th.text}" xml:space="preserve">${esc(text)}</text>` +
        (sub ? `<text x="${x + w / 2}" y="${y + 29}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10" fill="${th.muted}">${esc(sub)}</text>` : ""),
    };
  }

  function seq(items: Box[]): Box {
    if (items.length === 1) return items[0];
    const G = 14;
    const b = Math.max(...items.map((i) => i.b));
    const below = Math.max(...items.map((i) => i.h - i.b));
    const w = items.reduce((s, i) => s + i.w, 0) + G * (items.length - 1);
    return {
      w,
      h: b + below,
      b,
      draw: (x, y) => {
        let s = "";
        let cx = x;
        items.forEach((it, k) => {
          s += it.draw(cx, y + b - it.b);
          cx += it.w;
          if (k < items.length - 1) {
            s += line(`M${cx} ${y + b}H${cx + G}`);
            cx += G;
          }
        });
        return s;
      },
    };
  }

  function choice(items: Box[]): Box {
    if (items.length === 1) return items[0];
    const GAP = 10;
    const M = Math.max(...items.map((i) => i.w));
    const w = M + 4 * R + 8;
    const tops: number[] = [];
    let cy = 0;
    for (const it of items) {
      tops.push(cy);
      cy += it.h + GAP;
    }
    const h = cy - GAP;
    const b = items[0].b;
    return {
      w,
      h,
      b,
      draw: (x, y) => {
        let s = "";
        const B = y + b;
        const xr = x + w;
        items.forEach((it, k) => {
          const ix = x + 2 * R + 4 + (M - it.w) / 2;
          const iy = y + tops[k];
          const ib = iy + it.b;
          s += it.draw(ix, iy);
          if (k === 0) s += line(`M${x} ${B}H${ix}M${ix + it.w} ${B}H${xr}`);
          else {
            s += line(`M${x} ${B}Q${x + R} ${B} ${x + R} ${B + R}V${ib - R}Q${x + R} ${ib} ${x + 2 * R} ${ib}H${ix}`);
            s += line(`M${ix + it.w} ${ib}H${xr - 2 * R}Q${xr - R} ${ib} ${xr - R} ${ib - R}V${B + R}Q${xr - R} ${B} ${xr} ${B}`);
          }
        });
        return s;
      },
    };
  }

  function optional(it: Box): Box {
    const top = 4;
    const b = Math.max(top + 2 * R, it.b + 10);
    const w = it.w + 4 * R;
    return {
      w,
      h: b - it.b + it.h,
      b,
      draw: (x, y) => {
        const B = y + b,
          T = y + top,
          xr = x + w;
        return (
          line(`M${x} ${B}H${x + 2 * R}M${x + 2 * R + it.w} ${B}H${xr}`) +
          line(`M${x} ${B}Q${x + R} ${B} ${x + R} ${B - R}V${T + R}Q${x + R} ${T} ${x + 2 * R} ${T}H${xr - 2 * R}Q${xr - R} ${T} ${xr - R} ${T + R}V${B - R}Q${xr - R} ${B} ${xr} ${B}`) +
          it.draw(x + 2 * R, B - it.b)
        );
      },
    };
  }

  function loop(it: Box, label: string): Box {
    const lw = label.length * 6 + 8;
    const w = Math.max(it.w + 4 * R, lw + 4 * R);
    const ix = (w - it.w) / 2;
    const b = it.b;
    const ly = it.h + 8;
    return {
      w,
      h: ly + (label ? 16 : 4),
      b,
      draw: (x, y) => {
        const B = y + b,
          LY = y + ly,
          xr = x + w,
          sx = x + ix,
          ex = x + ix + it.w;
        return (
          line(`M${x} ${B}H${sx}M${ex} ${B}H${xr}`) +
          line(`M${ex} ${B}H${xr - 2 * R}Q${xr - R} ${B} ${xr - R} ${B + R}V${LY - R}Q${xr - R} ${LY} ${xr - 2 * R} ${LY}H${x + 2 * R}Q${x + R} ${LY} ${x + R} ${LY - R}V${B + R}Q${x + R} ${B} ${x + 2 * R} ${B}H${sx}`) +
          `<path d="M${x + w / 2 - 4} ${LY - 4}L${x + w / 2 - 9} ${LY}L${x + w / 2 - 4} ${LY + 4}" fill="none" stroke="${th.line}" stroke-width="1.5"/>` +
          it.draw(sx, B - it.b) +
          (label ? `<text x="${x + w / 2}" y="${LY + 13}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10" fill="${th.muted}">${esc(label)}</text>` : "")
        );
      },
    };
  }

  function group(it: Box, label: string, dashed: boolean): Box {
    const P = 10,
      LH = 16;
    const w = Math.max(it.w + 2 * P, label.length * 6 + 12);
    const b = LH + P + it.b;
    return {
      w,
      h: LH + P + it.h + P,
      b,
      draw: (x, y) => {
        const ix = x + (w - it.w) / 2;
        return (
          `<rect x="${x}" y="${y + LH}" width="${w}" height="${it.h + 2 * P}" rx="6" fill="none" stroke="${th.group}" stroke-width="1.2" ${dashed ? 'stroke-dasharray="4 3"' : ""}/>` +
          `<text x="${x + 4}" y="${y + 11}" font-family="system-ui,sans-serif" font-size="10" fill="${th.muted}">${esc(label)}</text>` +
          line(`M${x} ${y + b}H${ix}M${ix + it.w} ${y + b}H${x + w}`) +
          it.draw(ix, y + LH + P)
        );
      },
    };
  }

  const vis = (s: string) => [...s].map((ch) => (ch === " " ? "␣" : showChar(ch))).join("");
  const classItem = (x: ClassItem) => (x.t === "range" ? `${vis(x.from)}-${vis(x.to)}` : x.t === "char" ? vis(x.value) : x.t === "nested" ? x.raw : x.prop ? `\\${x.kind}{${x.prop}}` : `\\${x.kind}`);

  function build(n: Node): Box {
    switch (n.t) {
      case "lit":
        return term(`"${vis(n.text)}"`, th.lit, true);
      case "dot":
        return term(flags.includes("s") ? L.r_anyNl : L.r_any, th.cls, false);
      case "anchor":
        return term(n.kind === "^" ? L.r_start : n.kind === "$" ? L.r_end : n.kind === "b" ? L.r_b : L.r_B, th.anc, false);
      case "esc":
        return term(n.prop ? fmt(L["r_" + n.kind], { prop: n.prop }) : L["r_" + n.kind], th.cls, false);
      case "class": {
        const parts = n.items.map(classItem);
        return term(parts.join(" ") || "∅", th.cls, false, n.negate ? L.r_noneOf : L.r_oneOf);
      }
      case "backref":
        return term(typeof n.ref === "number" ? fmt(L.r_ref, { n: n.ref }) : fmt(L.r_ref, { n: n.ref }), th.ref, false);
      case "empty":
        return { w: 16, h: 2, b: 1, draw: (x, y) => line(`M${x} ${y + 1}H${x + 16}`) };
      case "seq":
        return seq(n.items.map(build));
      case "alt":
        return choice(n.alts.map(build));
      case "group": {
        const body = build(n.body);
        const label = n.kind === "cap" ? fmt(L.r_group, { n: n.index! }) : n.kind === "named" ? fmt(L.r_named, { n: n.index!, name: n.name! }) : n.kind === "mod" ? fmt(L.r_mod, { mods: n.mods! }) : L["r_" + n.kind];
        if (n.kind === "noncap") return body;
        return group(body, label, n.kind !== "cap" && n.kind !== "named");
      }
      case "quant": {
        let body = build(n.body);
        const { min, max } = n;
        const lazy = n.lazy ? ` ${L.r_lazy}` : "";
        if (max > 1) {
          const label = max === Infinity ? (min <= 1 ? "" : fmt(L.r_atLeast, { n: min })) : min === max ? fmt(L.r_times, { n: min }) : fmt(L.r_between, { min: Math.max(min, 1), max });
          body = loop(body, (label + lazy).trim());
        } else if (lazy) body = group(body, L.r_lazy, true);
        if (min === 0) body = optional(body);
        return body;
      }
    }
  }

  const PAD = 16;
  const main = build(ast);
  const cap = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="5" fill="${th.bg}" stroke="${th.line}" stroke-width="1.5"/>`;
  const w = main.w + 2 * PAD + 2 * 18;
  const h = main.h + 2 * PAD;
  const B = PAD + main.b;
  const body =
    `<rect width="100%" height="100%" fill="${th.bg}"/>` +
    cap(PAD + 5, B) +
    line(`M${PAD + 10} ${B}H${PAD + 18}`) +
    main.draw(PAD + 18, PAD) +
    line(`M${PAD + 18 + main.w} ${B}H${PAD + 26 + main.w}`) +
    cap(PAD + 31 + main.w, B);
  const W = Math.ceil(w + 10);
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${Math.ceil(h)}" viewBox="0 0 ${W} ${Math.ceil(h)}">${body}</svg>`, w: W, h: Math.ceil(h) };
}
