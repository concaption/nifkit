"use client";
import { useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Diagram, Plot, type Pt } from "./eng-plot";
import { Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fmtNum, parseNum } from "./_eng-systems/num";
import { combinedKg, freeSurface, gzSmall, gzWallSided } from "./_eng-systems/sci";
import { Headline, Note, Qty, Table, Working, statFit } from "./_eng-systems/ui";
import { Txt } from "./_eng-systems/draw";

const n = parseNum;
const D2R = Math.PI / 180;
type Hull = "box" | "ship" | "hydro";
type WRow = { id: number; name: string; w: string; kg: string };
type TRow = { id: number; name: string; l: string; b: string; rho: string };

/** Area under a curve sampled in degrees, result in m·rad. */
function area(f: (deg: number) => number, a: number, b: number) {
  const N = 200;
  let s = 0;
  for (let i = 0; i < N; i++) {
    const x = a + ((b - a) * (i + 0.5)) / N;
    s += f(x);
  }
  return s * ((b - a) / N) * D2R;
}

export default function ShipStability({ t, c }: ToolProps) {
  const [hull, setHull] = useState<Hull>("box");
  const [L, setL] = useState("100");
  const [B, setB] = useState("20");
  const [T, setT] = useState("5");
  const [Dp, setDp] = useState("9");
  const [cb, setCb] = useState("0.7");
  const [cw, setCw] = useState("0.8");
  const [rho, setRho] = useState("1.025");
  const [kbIn, setKbIn] = useState("2.6");
  const [bmIn, setBmIn] = useState("6.4");
  const [dispIn, setDispIn] = useState("8000");
  const [kgMode, setKgMode] = useState<"direct" | "table">("direct");
  const [kgIn, setKgIn] = useState("7");
  const [weights, setWeights] = useState<WRow[]>([
    { id: 1, name: "Lightship", w: "3000", kg: "6.5" },
    { id: 2, name: "Cargo", w: "6500", kg: "7.2" },
    { id: 3, name: "Fuel", w: "750", kg: "2.0" },
  ]);
  const [tanks, setTanks] = useState<TRow[]>([{ id: 1, name: "Fuel tank", l: "12", b: "8", rho: "0.95" }]);

  const Lv = n(L),
    Bv = n(B),
    Tv = n(T),
    Dv = n(Dp),
    R = n(rho);
  let KB = NaN,
    BM = NaN,
    disp = NaN;
  if (hull === "box") {
    KB = Tv / 2;
    BM = (Bv * Bv) / (12 * Tv);
    disp = R * Lv * Bv * Tv;
  } else if (hull === "ship") {
    const Cb = n(cb),
      Cw = n(cw);
    KB = Tv * (5 / 6 - Cb / (3 * Cw)); // Morrish
    const kI = (Cw * Cw) / 12 * 1.0; // transverse inertia coefficient approx (I = k L B^3), Murray-type estimate
    BM = (kI * Lv * Bv ** 3) / (Cb * Lv * Bv * Tv);
    disp = R * Cb * Lv * Bv * Tv;
  } else {
    KB = n(kbIn);
    BM = n(bmIn);
    disp = n(dispIn);
  }
  const ws = weights.map((w) => ({ name: w.name, w: n(w.w), kg: n(w.kg) }));
  const comb = combinedKg(ws.filter((w) => Number.isFinite(w.w) && Number.isFinite(w.kg)));
  const KG = kgMode === "direct" ? n(kgIn) : comb.kg;
  const tk = tanks.map((k) => ({ name: k.name, l: n(k.l), b: n(k.b), rho: n(k.rho) })).filter((k) => k.l > 0 && k.b > 0 && k.rho > 0);
  const fsc = disp > 0 ? freeSurface(tk, disp) : 0;
  const KM = KB + BM;
  const GM0 = KM - KG;
  const GM = GM0 - fsc;
  const ok = [KB, BM, disp, KG].every((v) => Number.isFinite(v)) && BM > 0 && disp > 0 && (hull === "hydro" || (Lv > 0 && Bv > 0 && Tv > 0 && R > 0));
  const deckEdge = hull !== "hydro" && Dv > Tv ? Math.atan((Dv - Tv) / (Bv / 2)) / D2R : hull === "hydro" ? NaN : 0;

  const res = (() => {
    if (!ok) return null;
    const lim = Number.isFinite(deckEdge) && deckEdge > 0 ? deckEdge : 40;
    const ws_ = (d: number) => gzWallSided(GM, BM, d * D2R);
    const curveW: Pt[] = [],
      curveS: Pt[] = [];
    for (let d = 0; d <= 60; d += 0.5) {
      if (d <= Math.min(60, lim)) curveW.push([d, ws_(d)]);
      curveS.push([d, gzSmall(GM, d * D2R)]);
    }
    const loll = GM < 0 ? Math.atan(Math.sqrt((-2 * GM) / BM)) / D2R : NaN;
    // IMO 2008 IS Code general criteria evaluated on the wall-sided curve (only within its validity)
    const a30 = area(ws_, 0, 30),
      a40 = area(ws_, 0, Math.min(40, lim)),
      a3040 = area(ws_, 30, Math.min(40, lim));
    let gzMax = -Infinity,
      angMax = 0;
    for (const [d, g] of curveW)
      if (g > gzMax) {
        gzMax = g;
        angMax = d;
      }
    const gz30 = ws_(30);
    // IMO weather criterion roll period: T = 2 C B / sqrt(GM), C = 0.373 + 0.023 B/d - 0.043 L/100
    const C = hull !== "hydro" ? 0.373 + 0.023 * (Bv / Tv) - 0.043 * (Lv / 100) : 0.4;
    const roll = GM > 0 && Bv > 0 ? (2 * C * Bv) / Math.sqrt(GM) : NaN;
    return { curveW, curveS, loll, a30, a40, a3040, gzMax, angMax, gz30, roll, lim, C };
  })();

  const crit = res
    ? [
        [t.c_a30, "≥ 0.055 m·rad", fmtNum(res.a30, 3), res.a30 >= 0.055],
        [t.c_a40, "≥ 0.090 m·rad", fmtNum(res.a40, 3), res.a40 >= 0.09],
        [t.c_a3040, "≥ 0.030 m·rad", fmtNum(res.a3040, 3), res.a3040 >= 0.03],
        [t.c_gz30, "≥ 0.20 m", fmtNum(res.gz30, 3), res.gz30 >= 0.2],
        [t.c_angMax, "≥ 25°", `${fmtNum(res.angMax)}°`, res.angMax >= 25],
        [t.c_gm, "≥ 0.15 m", fmtNum(GM, 3), GM >= 0.15],
      ]
    : [];

  return (
    <div className="space-y-4">
      <Controls className="items-end">
        <Segmented value={hull} onChange={setHull} label={t.hull} options={[{ value: "box", label: t.box }, { value: "ship", label: t.ship }, { value: "hydro", label: t.hydro }]} />
        <Segmented value={kgMode} onChange={setKgMode} label={t.kgFrom} options={[{ value: "direct", label: t.kgDirect }, { value: "table", label: t.kgTable }]} />
      </Controls>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {hull !== "hydro" && (
          <>
            <Qty label={t.L} value={L} onChange={setL} suffix="m" />
            <Qty label={t.B} value={B} onChange={setB} suffix="m" />
            <Qty label={t.T} value={T} onChange={setT} suffix="m" />
            <Qty label={t.D} value={Dp} onChange={setDp} suffix="m" hint={t.Dhint} />
            {hull === "ship" && <Qty label="Cb" value={cb} onChange={setCb} hint={t.cbHint} />}
            {hull === "ship" && <Qty label="Cw" value={cw} onChange={setCw} hint={t.cwHint} />}
            <Qty label={t.rho} value={rho} onChange={setRho} suffix="t/m³" />
          </>
        )}
        {hull === "hydro" && (
          <>
            <Qty label="KB" value={kbIn} onChange={setKbIn} suffix="m" />
            <Qty label="BM" value={bmIn} onChange={setBmIn} suffix="m" hint={t.bmHint} />
            <Qty label={t.disp} value={dispIn} onChange={setDispIn} suffix="t" />
          </>
        )}
        {kgMode === "direct" && <Qty label="KG" value={kgIn} onChange={setKgIn} suffix="m" hint={t.kgHint} />}
      </Controls>
      {kgMode === "table" && (
        <div className="panel space-y-3">
          <div className="text-sm font-medium text-text-primary">{t.weights}</div>
          {weights.map((w) => (
            <div key={w.id} className="grid items-end gap-3 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
              <div className="min-w-0">
                <label className="label" htmlFor={`w-n-${w.id}`}>
                  {t.item}
                </label>
                <input id={`w-n-${w.id}`} dir="auto" className="field" value={w.name} onChange={(e) => setWeights(weights.map((x) => (x.id === w.id ? { ...x, name: e.target.value } : x)))} />
              </div>
              <Qty label={t.weight} value={w.w} onChange={(v) => setWeights(weights.map((x) => (x.id === w.id ? { ...x, w: v } : x)))} suffix="t" />
              <Qty label="VCG" value={w.kg} onChange={(v) => setWeights(weights.map((x) => (x.id === w.id ? { ...x, kg: v } : x)))} suffix="m" />
              <IconButton label={c.remove} variant="danger" onClick={() => setWeights(weights.filter((x) => x.id !== w.id))}>
                <Trash2 size={16} />
              </IconButton>
            </div>
          ))}
          <Button size="sm" variant="secondary" onClick={() => setWeights([...weights, { id: Math.max(0, ...weights.map((x) => x.id)) + 1, name: "", w: "100", kg: "5" }])}>
            <Plus size={14} aria-hidden="true" />
            {t.addWeight}
          </Button>
          <p className="text-sm text-text-secondary">{fmt(t.combined, { w: fmtNum(comb.W), kg: fmtNum(comb.kg) })}</p>
          {ok && Math.abs(comb.W - disp) > 0.02 * disp && <Note tone="warn">{fmt(t.mismatch, { w: fmtNum(comb.W), d: fmtNum(disp) })}</Note>}
        </div>
      )}
      <div className="panel space-y-3">
        <div className="text-sm font-medium text-text-primary">{t.tanks}</div>
        {tanks.map((k) => (
          <div key={k.id} className="grid items-end gap-3 sm:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))_auto]">
            <div className="min-w-0">
              <label className="label" htmlFor={`t-n-${k.id}`}>
                {t.tank}
              </label>
              <input id={`t-n-${k.id}`} dir="auto" className="field" value={k.name} onChange={(e) => setTanks(tanks.map((x) => (x.id === k.id ? { ...x, name: e.target.value } : x)))} />
            </div>
            <Qty label={t.tankL} value={k.l} onChange={(v) => setTanks(tanks.map((x) => (x.id === k.id ? { ...x, l: v } : x)))} suffix="m" />
            <Qty label={t.tankB} value={k.b} onChange={(v) => setTanks(tanks.map((x) => (x.id === k.id ? { ...x, b: v } : x)))} suffix="m" />
            <Qty label={t.tankRho} value={k.rho} onChange={(v) => setTanks(tanks.map((x) => (x.id === k.id ? { ...x, rho: v } : x)))} suffix="t/m³" />
            <IconButton label={c.remove} variant="danger" onClick={() => setTanks(tanks.filter((x) => x.id !== k.id))}>
              <Trash2 size={16} />
            </IconButton>
          </div>
        ))}
        <Button size="sm" variant="secondary" onClick={() => setTanks([...tanks, { id: Math.max(0, ...tanks.map((x) => x.id)) + 1, name: "", l: "10", b: "5", rho: "1.0" }])}>
          <Plus size={14} aria-hidden="true" />
          {t.addTank}
        </Button>
      </div>
      {res ? (
        <>
          <Headline label={t.gm} value={`${fmtNum(GM)} m`} sub={GM > 0 ? t.stable : GM === 0 ? t.neutral : t.unstable} copy={String(GM)} c={c} />
          <Stats className={statFit}>
            <Stat label="KB" value={`${fmtNum(KB)} m`} />
            <Stat label="BM" value={`${fmtNum(BM)} m`} />
            <Stat label="KM" value={`${fmtNum(KM)} m`} />
            <Stat label="KG" value={`${fmtNum(KG)} m`} />
            <Stat label={t.fsc} value={`${fmtNum(fsc)} m`} hint={fmt(t.gmSolid, { g: fmtNum(GM0) })} />
            <Stat label={t.disp} value={`${fmtNum(disp)} t`} />
            {Number.isFinite(res.roll) && <Stat label={t.roll} value={`${fmtNum(res.roll)} s`} hint={t.rollHint} />}
            {Number.isFinite(res.loll) && <Stat label={t.loll} value={`${fmtNum(res.loll)}°`} hint={t.lollHint} />}
            {deckEdge > 0 && <Stat label={t.deckEdge} value={`${fmtNum(deckEdge)}°`} />}
          </Stats>
          {GM < 0 && <Note tone="warn">{t.negGm}</Note>}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="panel min-w-0">
              <Plot
                series={[
                  { points: res.curveW, label: t.wallSided },
                  { points: res.curveS, label: t.smallAngle, color: "#64748b", dashed: true },
                ]}
                xLabel={t.heel}
                yLabel="GZ (m)"
                xDomain={[0, 60]}
                vLines={[{ value: 57.3, label: "1 rad" }, ...(deckEdge > 0 && deckEdge < 60 ? [{ value: deckEdge, label: t.deckEdgeShort, color: "#ef4444" }] : [])]}
                overlay={(s) => <line x1={s.x(0)} y1={s.y(0)} x2={s.x(57.3)} y2={s.y(GM)} stroke="#f59e0b" strokeDasharray="3 3" />}
                height={300}
                exportName="ship-gz-curve"
                ariaLabel={t.gzCurve}
              />
            </div>
            <div className="panel min-w-0">
              <Diagram width={300} height={240} ariaLabel={t.section} exportName="ship-stability-section">
                {(() => {
                  const sc = 200 / Math.max(KM, n(Dp) || KM, 1) / 1.15;
                  const base = 220,
                    y = (v: number) => base - v * sc;
                  const hw = 70;
                  return (
                    <g>
                      <rect x={150 - hw} y={y(Dv || KM)} width={2 * hw} height={(Dv || KM) * sc} fill="var(--color-surface-section)" stroke="var(--color-text-primary)" />
                      {hull !== "hydro" && <line x1={40} x2={260} y1={y(Tv)} y2={y(Tv)} stroke="#0ea5e9" strokeWidth={2} />}
                      {(
                        [
                          ["K", 0, "var(--color-text-primary)"],
                          ["B", KB, "#0ea5e9"],
                          ["G", KG + fsc, "#ef4444"],
                          ["M", KM, "var(--color-brand-primary)"],
                        ] as [string, number, string][]
                      ).map(([lab, v, col]) => (
                        <g key={lab}>
                          <circle cx={150} cy={y(v)} r={4.5} fill={col} />
                          <Txt at={[164, y(v)]} anchor="start" size={12} weight={600}>
                            {`${lab}  ${fmtNum(v, 3)} m`}
                          </Txt>
                        </g>
                      ))}
                      <line x1={150} x2={150} y1={y(0)} y2={y(KM)} stroke="var(--color-text-tertiary)" strokeDasharray="3 3" />
                    </g>
                  );
                })()}
              </Diagram>
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel min-w-0">
              <div className="mb-2 text-sm font-medium text-text-primary">{t.criteria}</div>
              <Table head={[t.criterion, t.required, t.actual, t.result]} rows={crit.map(([a, r, v, pass]) => [a as string, r as string, v as string, pass ? t.pass : t.fail])} />
              <p className="mt-2 text-xs text-text-tertiary">{fmt(t.critNote, { a: fmtNum(res.lim) })}</p>
            </div>
            <Working
              title={t.working}
              lines={[
                hull === "box" && `KB = T/2 = ${fmtNum(KB)} m,  BM = B² / (12 T) = ${fmtNum(BM)} m,  Δ = ρ L B T = ${fmtNum(disp)} t`,
                hull === "ship" && `KB ≈ T (5/6 - Cb / (3 Cw)) = ${fmtNum(KB)} m (Morrish)`,
                hull === "ship" && `BM = I / ∇ ≈ (Cw²/12) L B³ / (Cb L B T) = ${fmtNum(BM)} m,  Δ = ρ Cb L B T = ${fmtNum(disp)} t`,
                kgMode === "table" && `KG = Σ w·VCG / Σ w = ${fmtNum(comb.moment)} / ${fmtNum(comb.W)} = ${fmtNum(comb.kg)} m`,
                tk.length > 0 && `FSC = Σ ρt l b³ / 12 / Δ = ${fmtNum(fsc)} m`,
                `GM = KB + BM - KG - FSC = ${fmtNum(KB)} + ${fmtNum(BM)} - ${fmtNum(KG)} - ${fmtNum(fsc)} = ${fmtNum(GM)} m`,
                `GZ ≈ GM sin φ (small angles)`,
                `GZ = sin φ (GM + ½ BM tan² φ) (wall-sided)`,
                GM < 0 && `tan φloll = √(-2 GM / BM)`,
                Number.isFinite(res.roll) && `T ≈ 2 C B / √GM,  C = ${fmtNum(res.C, 3)}`,
              ]}
            />
          </div>
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note tone="warn">{t.enter}</Note>
      )}
    </div>
  );
}
