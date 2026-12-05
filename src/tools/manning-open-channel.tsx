"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Diagram, Plot } from "./eng-plot";
import { Controls, ErrorText, fmt, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { solve } from "./_eng-thermofluids/if97";
import { fmtEng, NumField, QtyField, showQ, SysToggle, useNum, useQty, Working } from "./_eng-thermofluids/ui";
import type { Sys } from "./_eng-thermofluids/units";

type Shape = "rect" | "trap" | "tri" | "circ";
const G = 9.80665;
const NPRE: { id: string; n: number }[] = [
  { id: "pvc", n: 0.009 },
  { id: "concreteFinished", n: 0.012 },
  { id: "castIron", n: 0.013 },
  { id: "concrete", n: 0.014 },
  { id: "brick", n: 0.015 },
  { id: "earthClean", n: 0.022 },
  { id: "corrugated", n: 0.024 },
  { id: "gravel", n: 0.025 },
  { id: "earthWeeds", n: 0.03 },
  { id: "stream", n: 0.035 },
  { id: "mountain", n: 0.045 },
  { id: "floodplain", n: 0.07 },
  { id: "custom", n: NaN },
];

type Geo = { A: number; P: number; T: number };
function geom(shape: Shape, y: number, b: number, z: number, D: number): Geo {
  if (shape === "rect") return { A: b * y, P: b + 2 * y, T: b };
  if (shape === "trap") return { A: (b + z * y) * y, P: b + 2 * y * Math.sqrt(1 + z * z), T: b + 2 * z * y };
  if (shape === "tri") return { A: z * y * y, P: 2 * y * Math.sqrt(1 + z * z), T: 2 * z * y };
  const yy = Math.min(Math.max(y, 0), D);
  const th = 2 * Math.acos(1 - (2 * yy) / D);
  return { A: (D * D * (th - Math.sin(th))) / 8, P: (D * th) / 2, T: D * Math.sin(th / 2) };
}

export default function ManningOpenChannel({ t }: ToolProps) {
  const [sys, setSys] = useState<Sys>("si");
  const [shape, setShape] = useState<Shape>("trap");
  const [solveFor, setSolveFor] = useState<"Q" | "y">("Q");
  const b = useQty("L", 2, sys);
  const D = useQty("L", 1, sys);
  const z = useNum(1.5);
  const S = useQty("slope", 0.001, sys);
  const y = useQty("L", 0.8, sys);
  const Qin = useQty("Q", 2, sys, ["m³/s", "ft³/s"]);
  const [preset, setPreset] = useState("earthClean");
  const nC = useNum(0.022);
  const n = preset === "custom" ? nC.v : NPRE.find((p) => p.id === preset)!.n;

  const r = useMemo(() => {
    const bb = b.si, dd = D.si, zz = z.v, s = S.si;
    const needB = shape === "rect" || shape === "trap", needZ = shape === "trap" || shape === "tri";
    if (!(n > 0) || !(s > 0) || (needB && !(bb > 0)) || (needZ && !(zz >= 0)) || (shape === "tri" && !(zz > 0)) || (shape === "circ" && !(dd > 0))) return { err: t.errInput };
    const Qof = (yy: number) => {
      const g = geom(shape, yy, bb, zz, dd);
      return (g.A * (g.A / g.P) ** (2 / 3) * Math.sqrt(s)) / n;
    };
    const ymax = shape === "circ" ? dd : Math.max(y.si * 3, 10 * Math.max(bb || 0, 1));
    let depth = y.si;
    if (solveFor === "y") {
      const q = Qin.si;
      if (!(q > 0)) return { err: t.errInput };
      if (shape === "circ" && q > Qof(0.938 * dd) * 1.0000001) return { err: fmt(t.errFull, { q: showQ("Q", Qof(0.938 * dd), sys, ["m³/s", "ft³/s"]) }) };
      depth = solve((yy) => Qof(yy) - q, 1e-9, shape === "circ" ? 0.938 * dd : ymax * 10, { n: 200 });
      if (!Number.isFinite(depth)) return { err: t.errSolve };
    } else if (!(depth > 0) || (shape === "circ" && depth > dd)) return { err: shape === "circ" ? t.errDepthCirc : t.errInput };
    const g = geom(shape, depth, bb, zz, dd);
    const R = g.A / g.P;
    const V = (R ** (2 / 3) * Math.sqrt(s)) / n;
    const Q = V * g.A;
    const Dh = g.A / g.T;
    const Fr = V / Math.sqrt(G * Dh);
    const E = depth + (V * V) / (2 * G);
    const critF = (yy: number) => {
      const gg = geom(shape, yy, bb, zz, dd);
      return (Q * Q * gg.T) / (G * gg.A ** 3) - 1;
    };
    const yc = solve(critF, 1e-6 * (dd || bb || 1), shape === "circ" ? dd * 0.9999 : ymax * 10, { n: 200, fromEnd: false });
    let Sc = NaN;
    if (Number.isFinite(yc)) {
      const gc = geom(shape, yc, bb, zz, dd);
      const Vc = Q / gc.A;
      Sc = ((n * Vc) / (gc.A / gc.P) ** (2 / 3)) ** 2;
    }
    const tau = 1000 * G * R * s;
    // Rating curve
    const top = shape === "circ" ? dd : Math.max(depth * 2, yc * 1.5 || 0);
    const curve: [number, number][] = [];
    for (let i = 1; i <= 80; i++) {
      const yy = (top * i) / 80;
      curve.push([yy, Qof(yy)]);
    }
    return { depth, ...g, R, V, Q, Dh, Fr, E, yc, Sc, tau, curve, top };
  }, [shape, solveFor, b.si, D.si, z.v, S.si, y.si, Qin.si, n, sys, t]);

  const ok = r && !("err" in r) ? r : null;
  const Lu = sys === "si" ? "m" : "ft";
  const Qu = sys === "si" ? "m³/s" : "ft³/s";
  const toL = (v: number) => (sys === "si" ? v : v / 0.3048);
  const toQ = (v: number) => (sys === "si" ? v : v / 0.3048 ** 3);

  // Cross-section drawing
  const drawing = (() => {
    if (!ok) return null;
    const Wd = 640, Hd = 240, pad = 30;
    const bb = b.si, zz = z.v, dd = D.si;
    const H = shape === "circ" ? dd : Math.max(ok.depth, ok.yc || 0) * 1.35;
    const half = shape === "circ" ? dd / 2 : shape === "rect" ? bb / 2 : (shape === "tri" ? 0 : bb / 2) + zz * H;
    const sc = Math.min((Wd - 2 * pad) / (2 * half), (Hd - 2 * pad) / H);
    const cx = Wd / 2, by = Hd - pad;
    const X = (x: number) => cx + x * sc, Y = (yy: number) => by - yy * sc;
    let outline = "", water = "";
    const yw = ok.depth;
    if (shape === "circ") {
      const r0 = (dd / 2) * sc;
      outline = `M ${cx - r0} ${Y(dd / 2)} a ${r0} ${r0} 0 1 0 ${2 * r0} 0 a ${r0} ${r0} 0 1 0 ${-2 * r0} 0`;
      const pts: string[] = [];
      const th = Math.acos(1 - (2 * yw) / dd);
      for (let i = 0; i <= 40; i++) {
        const a = -th + (2 * th * i) / 40;
        pts.push(`${X((dd / 2) * Math.sin(a))},${Y(dd / 2 - (dd / 2) * Math.cos(a))}`);
      }
      water = `M ${pts.join(" L ")} Z`;
    } else {
      const hb = shape === "tri" ? 0 : bb / 2;
      const zz2 = shape === "rect" ? 0 : zz;
      outline = `M ${X(-hb - zz2 * H)} ${Y(H)} L ${X(-hb)} ${Y(0)} L ${X(hb)} ${Y(0)} L ${X(hb + zz2 * H)} ${Y(H)}`;
      water = `M ${X(-hb - zz2 * yw)} ${Y(yw)} L ${X(-hb)} ${Y(0)} L ${X(hb)} ${Y(0)} L ${X(hb + zz2 * yw)} ${Y(yw)} Z`;
    }
    return (
      <Diagram width={Wd} height={Hd} ariaLabel={t.section} exportName="channel-section">
        <path d={water} fill="#0ea5e9" opacity={0.3} />
        <path d={outline} fill="none" stroke="var(--color-text-primary)" strokeWidth={2.5} />
        <line x1={X(-ok.T / 2)} x2={X(ok.T / 2)} y1={Y(yw)} y2={Y(yw)} stroke="#0ea5e9" strokeWidth={2} />
        <text x={X(ok.T / 2) + 6} y={Y(yw) + 4} fontSize="12" fill="var(--color-text-primary)">
          y = {fmtEng(toL(yw), 3)} {Lu}
        </text>
        {Number.isFinite(ok.yc) && ok.yc < (shape === "circ" ? dd : Infinity) && (
          <g>
            <line x1={pad} x2={Wd - pad} y1={Y(ok.yc)} y2={Y(ok.yc)} stroke="#ef4444" strokeDasharray="5 4" />
            <text x={pad} y={Y(ok.yc) - 4} fontSize="11" fill="#ef4444">
              yc = {fmtEng(toL(ok.yc), 3)} {Lu}
            </text>
          </g>
        )}
      </Diagram>
    );
  })();

  return (
    <div className="space-y-4">
      <Controls>
        <SysToggle sys={sys} set={setSys} t={t} />
        <Segmented value={shape} onChange={setShape} label={t.shape} showLabel options={(["rect", "trap", "tri", "circ"] as Shape[]).map((s) => ({ value: s, label: t["shape_" + s] }))} />
        <Segmented
          value={solveFor}
          onChange={setSolveFor}
          label={t.solveFor}
          showLabel
          options={[
            { value: "Q", label: t.solveQ },
            { value: "y", label: t.solveY },
          ]}
        />
      </Controls>
      <Controls>
        {(shape === "rect" || shape === "trap") && <QtyField q={b} label={t.bottomWidth} />}
        {(shape === "trap" || shape === "tri") && <NumField n={z} label={t.sideSlope} hint={t.sideSlopeHint} />}
        {shape === "circ" && <QtyField q={D} label={t.diameter} />}
        {solveFor === "Q" ? <QtyField q={y} label={t.depth} /> : <QtyField q={Qin} label={t.discharge} />}
        <QtyField q={S} label={t.slope} />
        <Select label={t.roughness} value={preset} onChange={setPreset} options={NPRE.map((p) => ({ value: p.id, label: p.id === "custom" ? t.n_custom : `${t["n_" + p.id]} (${p.n})` }))} containerClassName="w-full sm:w-72" />
        {preset === "custom" && <NumField n={nC} label={t.manningN} />}
      </Controls>

      {r && "err" in r && <ErrorText msg={r.err} />}
      {ok && (
        <>
          <Stats>
            <Stat label={t.discharge} value={showQ("Q", ok.Q, sys, ["m³/s", "ft³/s"])} live />
            <Stat label={t.normalDepth} value={showQ("L", ok.depth, sys)} />
            <Stat label={t.velocity} value={showQ("V", ok.V, sys)} />
            <Stat label={t.froude} value={fmtEng(ok.Fr)} hint={ok.Fr < 0.98 ? t.subcritical : ok.Fr > 1.02 ? t.supercritical : t.critical} />
            <Stat label={t.area} value={showQ("A", ok.A, sys)} />
            <Stat label={t.wetted} value={showQ("L", ok.P, sys)} />
            <Stat label={t.hydRadius} value={showQ("L", ok.R, sys)} />
            <Stat label={t.topWidth} value={showQ("L", ok.T, sys)} />
            <Stat label={t.critDepth} value={Number.isFinite(ok.yc) ? showQ("L", ok.yc, sys) : "-"} />
            <Stat label={t.critSlope} value={Number.isFinite(ok.Sc) ? fmtEng(ok.Sc) : "-"} />
            <Stat label={t.specEnergy} value={showQ("L", ok.E, sys)} />
            <Stat label={t.shear} value={showQ("P", ok.tau, sys, ["Pa", "psf"])} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel>
              <h2 className="mb-2 text-sm font-semibold text-text-primary">{t.section}</h2>
              {drawing}
            </Panel>
            <Panel>
              <h2 className="mb-2 text-sm font-semibold text-text-primary">{t.rating}</h2>
              <Plot
                series={[{ points: ok.curve.map(([yy, q]) => [toQ(q), toL(yy)] as [number, number]) }]}
                markers={[{ x: toQ(ok.Q), y: toL(ok.depth), label: t.yourPoint }]}
                hLines={Number.isFinite(ok.yc) ? [{ value: toL(ok.yc), label: "yc", color: "#ef4444" }] : []}
                xLabel={`Q (${Qu})`}
                yLabel={`y (${Lu})`}
                exportName="manning-rating-curve"
                height={300}
              />
            </Panel>
          </div>
          <Working
            title={t.working}
            lines={[
              { eq: `A = ${fmtEng(ok.A)} m²,  P = ${fmtEng(ok.P)} m,  R = A/P = ${fmtEng(ok.R)} m` },
              { eq: `V = (1/n)·R^(2/3)·S^(1/2) = (1/${n})·${fmtEng(ok.R)}^(2/3)·${fmtEng(S.si)}^(1/2) = ${fmtEng(ok.V)} m/s` },
              { eq: `Q = V·A = ${fmtEng(ok.V)}·${fmtEng(ok.A)} = ${fmtEng(ok.Q)} m³/s` },
              { eq: `Fr = V/√(g·A/T) = ${fmtEng(ok.V)}/√(9.80665·${fmtEng(ok.Dh)}) = ${fmtEng(ok.Fr)}` },
              { eq: `Critical depth: Q²·T/(g·A³) = 1  →  yc = ${fmtEng(ok.yc)} m` },
              t.usForm,
            ]}
          />
        </>
      )}
    </div>
  );
}
