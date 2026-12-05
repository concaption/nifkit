"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, ErrorText, Panel, Stat, Stats, type ToolProps } from "./kit";
import { fmtEng } from "./eng-plot";
import { CodeNote, NumIn, Working } from "./_eng-structures/ui";
import { type Part, composite, plasticModulusRects } from "./_eng-structures/sections";
import { SectionDrawing } from "./_eng-structures/SectionDrawing";

type Shape = "i" | "t" | "c" | "l" | "box" | "pipe" | "rect" | "circle";
type Dims = Record<string, number>;

const DEFAULTS: Record<Shape, Dims> = {
  i: { d: 300, bf: 150, tf: 10.7, tw: 7.1 },
  t: { d: 150, bf: 150, tf: 12, tw: 10 },
  c: { d: 200, bf: 75, tf: 11.5, tw: 8.5 },
  l: { h: 100, b: 75, t: 10 },
  box: { H: 200, B: 100, t: 8 },
  pipe: { D: 168.3, t: 7.1 },
  rect: { h: 300, b: 150 },
  circle: { d: 100 },
};
const FIELDS: Record<Shape, string[]> = {
  i: ["d", "bf", "tf", "tw"],
  t: ["d", "bf", "tf", "tw"],
  c: ["d", "bf", "tf", "tw"],
  l: ["h", "b", "t"],
  box: ["H", "B", "t"],
  pipe: ["D", "t"],
  rect: ["h", "b"],
  circle: ["d"],
};

type Rect = { x: number; y: number; b: number; h: number; s: number };
function build(shape: Shape, g: Dims): { rects: Rect[]; parts: Part[]; valid: boolean } {
  const rects: Rect[] = [];
  const r = (x: number, y: number, b: number, h: number, s = 1) => rects.push({ x, y, b, h, s });
  let valid = Object.values(g).every((v) => v > 0);
  let parts: Part[] = [];
  switch (shape) {
    case "i":
      valid &&= g.d > 2 * g.tf && g.bf > g.tw;
      r(0, 0, g.bf, g.tf);
      r((g.bf - g.tw) / 2, g.tf, g.tw, g.d - 2 * g.tf);
      r(0, g.d - g.tf, g.bf, g.tf);
      break;
    case "t":
      valid &&= g.d > g.tf && g.bf > g.tw;
      r((g.bf - g.tw) / 2, 0, g.tw, g.d - g.tf);
      r(0, g.d - g.tf, g.bf, g.tf);
      break;
    case "c":
      valid &&= g.d > 2 * g.tf && g.bf > g.tw;
      r(0, 0, g.bf, g.tf);
      r(0, g.tf, g.tw, g.d - 2 * g.tf);
      r(0, g.d - g.tf, g.bf, g.tf);
      break;
    case "l":
      valid &&= g.h > g.t && g.b > g.t;
      r(0, 0, g.t, g.h);
      r(g.t, 0, g.b - g.t, g.t);
      break;
    case "box":
      valid &&= g.H > 2 * g.t && g.B > 2 * g.t;
      r(0, 0, g.B, g.H);
      r(g.t, g.t, g.B - 2 * g.t, g.H - 2 * g.t, -1);
      break;
    case "rect":
      r(0, 0, g.b, g.h);
      break;
    case "pipe":
      valid &&= g.D > 2 * g.t;
      parts = [
        { kind: "circle", cx: g.D / 2, cy: g.D / 2, d: g.D },
        { kind: "circle", cx: g.D / 2, cy: g.D / 2, d: g.D - 2 * g.t, hole: true },
      ];
      break;
    case "circle":
      parts = [{ kind: "circle", cx: g.d / 2, cy: g.d / 2, d: g.d }];
      break;
  }
  if (rects.length) parts = rects.map((q) => ({ kind: "rect", x: q.x, y: q.y, b: q.b, h: q.h, hole: q.s < 0 }));
  return { rects, parts, valid };
}

/** Saint-Venant torsion constant: exact for circles, Bredt for the thin box, sum of b·t³/3 (with the rectangle correction) for open shapes. */
function torsion(shape: Shape, g: Dims): { J: number; approx: boolean } {
  const rectJ = (a: number, b: number) => {
    const [l, s] = a >= b ? [a, b] : [b, a];
    return l * s ** 3 * (1 / 3 - 0.21 * (s / l) * (1 - s ** 4 / (12 * l ** 4)));
  };
  switch (shape) {
    case "circle":
      return { J: (Math.PI * g.d ** 4) / 32, approx: false };
    case "pipe":
      return { J: (Math.PI * (g.D ** 4 - (g.D - 2 * g.t) ** 4)) / 32, approx: false };
    case "rect":
      return { J: rectJ(g.b, g.h), approx: true };
    case "box": {
      const am = (g.B - g.t) * (g.H - g.t), pm = 2 * (g.B - g.t + g.H - g.t);
      return { J: (4 * am * am * g.t) / pm, approx: true };
    }
    case "i":
      return { J: (2 * g.bf * g.tf ** 3 + (g.d - g.tf) * g.tw ** 3) / 3, approx: true };
    case "c":
      return { J: (2 * g.bf * g.tf ** 3 + (g.d - g.tf) * g.tw ** 3) / 3, approx: true };
    case "t":
      return { J: (g.bf * g.tf ** 3 + (g.d - g.tf / 2) * g.tw ** 3) / 3, approx: true };
    case "l":
      return { J: ((g.h - g.t / 2) * g.t ** 3 + (g.b - g.t / 2) * g.t ** 3) / 3, approx: true };
  }
}

export default function SectionPropertiesCalculator({ t }: ToolProps) {
  const [shape, setShape] = useState<Shape>("i");
  const [unit, setUnit] = useState("mm");
  const [dims, setDims] = useState<Record<Shape, Dims>>(DEFAULTS);
  const g = dims[shape];
  const u = unit;
  const out = useMemo(() => {
    const { rects, parts, valid } = build(shape, g);
    if (!valid) return null;
    const c = composite(parts);
    if (!c) return null;
    let Zx: number, Zy: number, pnaY: number;
    if (shape === "circle") {
      Zx = Zy = g.d ** 3 / 6;
      pnaY = c.cy;
    } else if (shape === "pipe") {
      Zx = Zy = (g.D ** 3 - (g.D - 2 * g.t) ** 3) / 6;
      pnaY = c.cy;
    } else {
      const zx = plasticModulusRects(rects, "x");
      Zx = zx.Z;
      pnaY = zx.pna;
      Zy = plasticModulusRects(rects, "y").Z;
    }
    const tor = torsion(shape, g);
    return { c, parts, Zx, Zy, pnaY, ...tor };
  }, [shape, g]);

  const shapeOpts = (Object.keys(DEFAULTS) as Shape[]).map((s) => ({ value: s, label: t["shape_" + s] }));
  const lines: (string | [string, string])[] = [];
  if (out) {
    const { c } = out;
    lines.push("# " + t.stepParts);
    c.parts.forEach((p, i) =>
      lines.push(`${i + 1}: A = ${p.s < 0 ? "-" : ""}${fmtEng(p.A)},  y = ${fmtEng(p.cy)},  Ixc = ${fmtEng(p.Ixc)},  A·dy² = ${fmtEng(p.A * p.dy * p.dy)}`),
    );
    lines.push(`ȳ = Σ A·y / Σ A = ${fmtEng(c.cy)} ${u},   x̄ = ${fmtEng(c.cx)} ${u}`);
    lines.push(`Ix = Σ ±(Ixc + A·dy²) = ${fmtEng(c.Ix)} ${u}⁴`);
    lines.push(`Iy = Σ ±(Iyc + A·dx²) = ${fmtEng(c.Iy)} ${u}⁴`);
    lines.push("# " + t.stepModulus);
    lines.push(`Sx,top = Ix / (y_top - ȳ) = ${fmtEng(c.Ix)} / ${fmtEng(c.ymax - c.cy)} = ${fmtEng(c.Ix / (c.ymax - c.cy))} ${u}³`);
    lines.push(`Sx,bot = Ix / (ȳ - y_bot) = ${fmtEng(c.Ix)} / ${fmtEng(c.cy - c.ymin)} = ${fmtEng(c.Ix / (c.cy - c.ymin))} ${u}³`);
    lines.push(`rx = √(Ix/A) = √(${fmtEng(c.Ix)} / ${fmtEng(c.A)}) = ${fmtEng(Math.sqrt(c.Ix / c.A))} ${u}`);
    lines.push(`Zx = Σ |A·y| (${t.pnaAt} y = ${fmtEng(out.pnaY)} ${u}) = ${fmtEng(out.Zx)} ${u}³,  Zx/Sx = ${fmtEng(out.Zx / Math.min(c.Ix / (c.ymax - c.cy), c.Ix / (c.cy - c.ymin)))}`);
  }

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-48 flex-1">
          <Select label={t.shape} value={shape} onChange={(v) => setShape(v as Shape)} options={shapeOpts} />
        </div>
        <div className="w-28">
          <Select label={t.unit} value={unit} onChange={setUnit} options={["mm", "cm", "m", "in"].map((v) => ({ value: v, label: v }))} />
        </div>
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <Panel className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            {FIELDS[shape].map((k) => (
              <NumIn key={shape + k} label={t["dim_" + k] ?? k} value={g[k]} onChange={(v) => setDims((d) => ({ ...d, [shape]: { ...d[shape], [k]: v } }))} unit={u} min={0} />
            ))}
          </div>
          {!out && <ErrorText msg={t.errDims} />}
          <p className="text-xs text-text-tertiary">{t.dimsHint}</p>
        </Panel>
        <Panel>{out && <SectionDrawing parts={out.parts} cx={out.c.cx} cy={out.c.cy} thetaP={shape === "l" ? out.c.thetaP : undefined} pnaY={out.pnaY} ariaLabel={t.drawing} exportName={`section-${shape}`} dims />}</Panel>
      </div>
      {out && (
        <>
          <Stats>
            <Stat label={t.area} value={`${fmtEng(out.c.A)} ${u}²`} />
            <Stat label={t.centroid} value={`${fmtEng(out.c.cx)}, ${fmtEng(out.c.cy)} ${u}`} hint={t.fromBottomLeft} />
            <Stat label="Ix" value={`${fmtEng(out.c.Ix)} ${u}⁴`} />
            <Stat label="Iy" value={`${fmtEng(out.c.Iy)} ${u}⁴`} />
            <Stat label="Sx (top / bottom)" value={`${fmtEng(out.c.Ix / (out.c.ymax - out.c.cy))} / ${fmtEng(out.c.Ix / (out.c.cy - out.c.ymin))}`} hint={`${u}³`} />
            <Stat label="Sy (min)" value={`${fmtEng(out.c.Iy / Math.max(out.c.xmax - out.c.cx, out.c.cx - out.c.xmin))} ${u}³`} />
            <Stat label="Zx / Zy" value={`${fmtEng(out.Zx)} / ${fmtEng(out.Zy)}`} hint={`${u}³ · ${t.plastic}`} />
            <Stat label="rx / ry" value={`${fmtEng(Math.sqrt(out.c.Ix / out.c.A))} / ${fmtEng(Math.sqrt(out.c.Iy / out.c.A))} ${u}`} />
            <Stat label={t.polar} value={`${fmtEng(out.c.Ix + out.c.Iy)} ${u}⁴`} hint="Ip = Ix + Iy" />
            <Stat label={t.torsion} value={`${fmtEng(out.J)} ${u}⁴`} hint={out.approx ? t.approx : t.exact} />
            {shape === "l" && <Stat label="I1 / I2" value={`${fmtEng(out.c.I1)} / ${fmtEng(out.c.I2)}`} hint={`θp = ${fmtEng((out.c.thetaP * 180) / Math.PI)}°, rmin = ${fmtEng(Math.sqrt(out.c.I2 / out.c.A))} ${u}`} />}
            {shape === "l" && <Stat label="Ixy" value={`${fmtEng(out.c.Ixy)} ${u}⁴`} />}
          </Stats>
          <Working title={t.working} lines={lines} />
        </>
      )}
      <CodeNote>{t.note}</CodeNote>
    </div>
  );
}
