"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Controls, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Diagram, Plot, SERIES_COLORS, type Series, fmtEng } from "./eng-plot";
import { NumIn, Working } from "./_eng-structures/ui";
import { plane, principal3, rotate, vonMises3 } from "./_eng-structures/stress";

const DEG = Math.PI / 180;
const circle = (cx: number, r: number, n = 180): [number, number][] => Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n)]);

export default function MohrsCircle({ t }: ToolProps) {
  const [mode, setMode] = useState<"2d" | "3d">("2d");
  const [unit, setUnit] = useState("MPa");
  const [sx, setSx] = useState(-20);
  const [sy, setSy] = useState(90);
  const [sz, setSz] = useState(0);
  const [txy, setTxy] = useState(60);
  const [tyz, setTyz] = useState(0);
  const [tzx, setTzx] = useState(0);
  const [th, setTh] = useState(30);

  const p = useMemo(() => plane(sx, sy, txy), [sx, sy, txy]);
  const r = useMemo(() => rotate(sx, sy, txy, th * DEG), [sx, sy, txy, th]);
  const p3 = useMemo(() => (mode === "3d" ? principal3(sx, sy, sz, txy, tyz, tzx) : principal3(sx, sy, 0, txy, 0, 0)), [mode, sx, sy, sz, txy, tyz, tzx]);
  const [s1, s2, s3] = p3.s;
  const tauAbs = (s1 - s3) / 2;
  const vm = vonMises3(s1, s2, s3);
  const u = unit;

  // Plot: tau plotted positive downward so a counterclockwise element rotation is counterclockwise on the circle.
  const series: Series[] =
    mode === "2d"
      ? [{ points: circle(p.c, p.R), color: SERIES_COLORS[0], width: 2 }]
      : [
          { points: circle((s1 + s3) / 2, (s1 - s3) / 2), color: SERIES_COLORS[0], label: "σ1 - σ3" },
          { points: circle((s1 + s2) / 2, (s1 - s2) / 2), color: SERIES_COLORS[1], label: "σ1 - σ2" },
          { points: circle((s2 + s3) / 2, (s2 - s3) / 2), color: SERIES_COLORS[2], label: "σ2 - σ3" },
        ];
  if (mode === "2d") {
    series.push({ points: [[sx, -txy], [sy, txy]], color: "var(--color-text-secondary)", width: 1.4 });
    series.push({ points: [[r.sx, -r.txy], [r.sy, r.txy]], color: "#f59e0b", width: 1.6, dashed: true });
  }
  const markers =
    mode === "2d"
      ? [
          { x: sx, y: -txy, label: "X", color: "var(--color-text-primary)" },
          { x: sy, y: txy, label: "Y", color: "var(--color-text-primary)" },
          { x: r.sx, y: -r.txy, label: "X'", color: "#f59e0b" },
          { x: p.s1, y: 0, label: "σ1", color: "#2563eb" },
          { x: p.s2, y: 0, label: "σ2", color: "#2563eb" },
          { x: p.c, y: -p.R, label: "τmax", color: "#a855f7" },
        ]
      : [
          { x: s1, y: 0, label: "σ1", color: "#2563eb" },
          { x: s2, y: 0, label: "σ2", color: "#2563eb" },
          { x: s3, y: 0, label: "σ3", color: "#2563eb" },
          { x: (s1 + s3) / 2, y: -tauAbs, label: "τmax", color: "#a855f7" },
        ];
  const lo = Math.min(mode === "2d" ? p.c - p.R : s3, 0), hi = Math.max(mode === "2d" ? p.c + p.R : s1, 0);
  const rr = Math.max((hi - lo) / 2, 1e-9);
  const xDomain: [number, number] = [lo - rr * 0.15, hi + rr * 0.15];
  const yDomain: [number, number] = [-rr * 1.15, rr * 1.15];

  const lines: (string | [string, string])[] =
    mode === "2d"
      ? [
          "# " + t.stepCentre,
          `C = (σx + σy)/2 = (${fmtEng(sx)} + ${fmtEng(sy)})/2 = ${fmtEng(p.c)} ${u}`,
          `R = √[((σx - σy)/2)² + τxy²] = √[(${fmtEng(p.a)})² + (${fmtEng(txy)})²] = ${fmtEng(p.R)} ${u}`,
          "# " + t.stepPrincipal,
          `σ1 = C + R = ${fmtEng(p.s1)} ${u},   σ2 = C - R = ${fmtEng(p.s2)} ${u}`,
          `tan 2θp = 2τxy/(σx - σy) = ${fmtEng(2 * txy)}/${fmtEng(sx - sy)}  ->  θp = ${fmtEng(p.thetaP / DEG)}°  (${t.thetaPHint})`,
          `τmax = R = ${fmtEng(p.R)} ${u},  θs = θp - 45° = ${fmtEng(p.thetaS / DEG)}°,  σavg = C = ${fmtEng(p.c)} ${u}`,
          "# " + fmt(t.stepRotated, { th }),
          `σx' = C + (σx - σy)/2·cos2θ + τxy·sin2θ = ${fmtEng(r.sx)} ${u}`,
          `σy' = C - (σx - σy)/2·cos2θ - τxy·sin2θ = ${fmtEng(r.sy)} ${u}`,
          `τx'y' = -(σx - σy)/2·sin2θ + τxy·cos2θ = ${fmtEng(r.txy)} ${u}`,
          "# " + t.stepAbs,
          `σ3 = σz = 0  ->  τabs,max = (σmax - σmin)/2 = ${fmtEng(tauAbs)} ${u}`,
          `σvm = √(σ1² - σ1σ2 + σ2²) = ${fmtEng(vm)} ${u}`,
        ]
      : [
          "# " + t.stepInvariants,
          `I1 = σx + σy + σz = ${fmtEng(p3.I1)}`,
          `I2 = σxσy + σyσz + σzσx - τxy² - τyz² - τzx² = ${fmtEng(p3.I2)}`,
          `I3 = det[σ] = ${fmtEng(p3.I3)}`,
          `σ³ - I1·σ² + I2·σ - I3 = 0  ->  σ1 = ${fmtEng(s1)}, σ2 = ${fmtEng(s2)}, σ3 = ${fmtEng(s3)} ${u}`,
          "# " + t.stepAbs,
          `τmax = (σ1 - σ3)/2 = ${fmtEng(tauAbs)} ${u}`,
          `σvm = √{[(σ1-σ2)² + (σ2-σ3)² + (σ3-σ1)²]/2} = ${fmtEng(vm)} ${u}`,
        ];

  // Stress element at angle theta.
  const el = (() => {
    const S = 260, c0 = S / 2, h = 46;
    const a = th * DEG;
    const R = (x: number, y: number) => [c0 + x * Math.cos(a) - y * Math.sin(a), c0 - (x * Math.sin(a) + y * Math.cos(a))];
    const sq = [R(-h, -h), R(h, -h), R(h, h), R(-h, h)];
    const maxS = Math.max(Math.abs(r.sx), Math.abs(r.sy), Math.abs(r.txy), 1e-12);
    const arrow = (x1: number, y1: number, x2: number, y2: number, color: string, k: string) => {
      const [ax, ay] = R(x1, y1), [bx, by] = R(x2, y2);
      return <line key={k} x1={ax} y1={ay} x2={bx} y2={by} stroke={color} strokeWidth={2} markerEnd={`url(#mc-${color === "#2563eb" ? "n" : "s"})`} />;
    };
    const items = [];
    const nlen = (v: number) => 12 + (40 * Math.abs(v)) / maxS;
    // normal stresses on x' faces (+x and -x) and y' faces
    for (const sgn of [1, -1]) {
      const lx = nlen(r.sx), ly = nlen(r.sy);
      if (Math.abs(r.sx) > maxS * 1e-6) items.push(r.sx > 0 ? arrow(sgn * (h + 4), 0, sgn * (h + 4 + lx), 0, "#2563eb", "nx" + sgn) : arrow(sgn * (h + 4 + lx), 0, sgn * (h + 4), 0, "#2563eb", "nx" + sgn));
      if (Math.abs(r.sy) > maxS * 1e-6) items.push(r.sy > 0 ? arrow(0, sgn * (h + 4), 0, sgn * (h + 4 + ly), "#2563eb", "ny" + sgn) : arrow(0, sgn * (h + 4 + ly), 0, sgn * (h + 4), "#2563eb", "ny" + sgn));
      // shear: positive tau acts +y' on +x' face, +x' on +y' face
      if (Math.abs(r.txy) > maxS * 1e-6) {
        const d = Math.sign(r.txy) * sgn;
        const sl = Math.min(h - 6, 10 + (30 * Math.abs(r.txy)) / maxS);
        items.push(arrow(sgn * (h + 8), -d * sl, sgn * (h + 8), d * sl, "#a855f7", "sx" + sgn));
        items.push(arrow(-d * sl, sgn * (h + 8), d * sl, sgn * (h + 8), "#a855f7", "sy" + sgn));
      }
    }
    const [lx, ly] = R(h + 20, -h - 16);
    return (
      <Diagram width={S} height={S} ariaLabel={t.element} exportName="stress-element">
        <defs>
          <marker id="mc-n" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0,0 L10,5 L0,10 z" fill="#2563eb" />
          </marker>
          <marker id="mc-s" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0,0 L10,5 L0,10 z" fill="#a855f7" />
          </marker>
        </defs>
        <line x1={c0} y1={c0} x2={c0 + 120} y2={c0} stroke="var(--color-border)" strokeDasharray="4 4" />
        <line x1={c0} y1={c0} x2={c0} y2={c0 - 120} stroke="var(--color-border)" strokeDasharray="4 4" />
        <text x={c0 + 112} y={c0 + 14} fontSize="11" fill="var(--color-text-tertiary)">
          x
        </text>
        <text x={c0 + 6} y={c0 - 110} fontSize="11" fill="var(--color-text-tertiary)">
          y
        </text>
        <polygon points={sq.map((q) => q.join(",")).join(" ")} fill="var(--color-surface-section)" stroke="var(--color-text-primary)" strokeWidth={1.5} />
        {items}
        <text x={lx} y={ly} fontSize="11" fill="var(--color-text-secondary)">
          θ = {th}°
        </text>
      </Diagram>
    );
  })();

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: "2d" as const, label: t.plane },
            { value: "3d" as const, label: t.threeD },
          ]}
          label={t.mode}
          showLabel
        />
        <div className="w-32">
          <Select label={t.unit} value={unit} onChange={setUnit} options={["MPa", "kPa", "GPa", "psi", "ksi"].map((v) => ({ value: v, label: v }))} />
        </div>
      </Controls>
      <Panel className="space-y-3">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <NumIn label="σx" value={sx} onChange={setSx} unit={u} />
          <NumIn label="σy" value={sy} onChange={setSy} unit={u} />
          <NumIn label="τxy" value={txy} onChange={setTxy} unit={u} />
          {mode === "3d" && (
            <>
              <NumIn label="σz" value={sz} onChange={setSz} unit={u} />
              <NumIn label="τyz" value={tyz} onChange={setTyz} unit={u} />
              <NumIn label="τzx" value={tzx} onChange={setTzx} unit={u} />
            </>
          )}
        </div>
        <p className="text-xs text-text-tertiary">{t.signHint}</p>
      </Panel>

      {mode === "2d" ? (
        <Stats>
          <Stat label="σ1" value={`${fmtEng(p.s1)} ${u}`} />
          <Stat label="σ2" value={`${fmtEng(p.s2)} ${u}`} />
          <Stat label={t.tauInPlane} value={`${fmtEng(p.R)} ${u}`} />
          <Stat label="θp" value={`${fmtEng(p.thetaP / DEG)}°`} hint={t.thetaPHint} />
          <Stat label="θs" value={`${fmtEng(p.thetaS / DEG)}°`} />
          <Stat label={t.centre} value={`${fmtEng(p.c)} ${u}`} />
          <Stat label={t.tauAbs} value={`${fmtEng(tauAbs)} ${u}`} />
          <Stat label={t.vonMises} value={`${fmtEng(vm)} ${u}`} />
        </Stats>
      ) : (
        <Stats>
          <Stat label="σ1" value={`${fmtEng(s1)} ${u}`} />
          <Stat label="σ2" value={`${fmtEng(s2)} ${u}`} />
          <Stat label="σ3" value={`${fmtEng(s3)} ${u}`} />
          <Stat label={t.tauAbs} value={`${fmtEng(tauAbs)} ${u}`} />
          <Stat label={t.vonMises} value={`${fmtEng(vm)} ${u}`} />
          <Stat label={t.hydro} value={`${fmtEng(p3.I1 / 3)} ${u}`} />
        </Stats>
      )}

      <div className={mode === "2d" ? "grid gap-4 lg:grid-cols-[1fr_18rem]" : ""}>
        <Panel>
          <Plot
            series={series}
            markers={markers}
            equalAspect
            xDomain={xDomain}
            yDomain={yDomain}
            height={420}
            xLabel={`σ (${u})`}
            yLabel={`τ (${u}), ${t.positiveDown}`}
            yTickFormat={(v) => fmtEng(-v)}
            exportName="mohrs-circle"
          />
        </Panel>
        {mode === "2d" && (
          <Panel className="space-y-3">
            <Slider label={t.angle} min={-90} max={90} step={1} value={th} onChange={setTh} formatValue={(v) => `${v}°`} />
            {el}
            <div className="grid grid-cols-3 gap-2 text-xs tabular-nums" dir="ltr">
              <div>
                <p className="text-text-tertiary">σx&apos;</p>
                <p className="font-medium text-text-primary">{fmtEng(r.sx)}</p>
              </div>
              <div>
                <p className="text-text-tertiary">σy&apos;</p>
                <p className="font-medium text-text-primary">{fmtEng(r.sy)}</p>
              </div>
              <div>
                <p className="text-text-tertiary">τx&apos;y&apos;</p>
                <p className="font-medium text-text-primary">{fmtEng(r.txy)}</p>
              </div>
            </div>
          </Panel>
        )}
      </div>
      <Working title={t.working} lines={lines} />
      <p className="text-xs text-text-tertiary">{mode === "2d" ? t.note2d : t.note3d}</p>
    </div>
  );
}
