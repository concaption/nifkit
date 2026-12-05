"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Plot } from "./eng-plot";
import { Check, Controls, ErrorText, fmt, Output, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import * as N from "./_eng-thermofluids/naca";
import { fmtEng, NumField, QtyField, SysToggle, useNum, useQty, Working } from "./_eng-thermofluids/ui";
import { fromSI, type Sys } from "./_eng-thermofluids/units";

const PRESETS = ["0012", "2412", "4412", "4415", "6409", "23012", "23015", "23112"];

export default function NacaAirfoilGenerator({ t, c }: ToolProps) {
  const [sys, setSys] = useState<Sys>("si");
  const [code, setCode] = useState("2412");
  const pts = useNum(81);
  const [closed, setClosed] = useState(true);
  const [cosine, setCosine] = useState(true);
  const chord = useQty("L", 1, sys, ["mm", "in"]);
  const alpha = useNum(4);
  const [fmtOut, setFmtOut] = useState<"dat" | "csv" | "lednicer">("dat");

  const foil = useMemo(() => N.parseNaca(code), [code]);
  const ok = "err" in foil ? null : foil;
  const n = Math.round(Math.min(Math.max(pts.v || 81, 10), 400));
  const geo = useMemo(() => (ok ? N.coords(ok, n, closed, cosine) : null), [ok, n, closed, cosine]);
  const ta = useMemo(() => (ok ? N.thinAirfoil(ok.camber) : null), [ok]);
  const st = useMemo(() => (ok ? N.shapeStats(ok, closed) : null), [ok, closed]);

  const cu = sys === "si" ? "mm" : "in";
  const scale = Number.isFinite(chord.si) && chord.si > 0 ? fromSI("L", chord.si, cu) : 1;
  const text = useMemo(() => {
    if (!geo || !ok) return "";
    const f = (v: number) => (v * (fmtOut === "csv" ? scale : 1)).toFixed(fmtOut === "csv" ? 5 : 6);
    if (fmtOut === "dat") {
      const up = [...geo.upper].reverse();
      const lo = geo.lower.slice(1);
      return [ok.name, ...[...up, ...lo].map(([x, y]) => `  ${f(x)}  ${f(y)}`)].join("\n");
    }
    if (fmtOut === "lednicer") {
      return [ok.name, `  ${n}.  ${n}.`, "", ...geo.upper.map(([x, y]) => `  ${f(x)}  ${f(y)}`), "", ...geo.lower.map(([x, y]) => `  ${f(x)}  ${f(y)}`)].join("\n");
    }
    const up = [...geo.upper].reverse();
    const lo = geo.lower.slice(1);
    return [`x (${cu}),y (${cu}),z (${cu})`, ...[...up, ...lo].map(([x, y]) => `${f(x)},${f(y)},0`)].join("\n");
  }, [geo, ok, fmtOut, scale, n, cu]);

  const errMsg = "err" in foil ? t["err_" + foil.err] : null;
  const a = (alpha.v * Math.PI) / 180;
  const cl = ta ? 2 * Math.PI * (a - ta.alphaL0) : NaN;
  const d = 180 / Math.PI;

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-full sm:w-48">
          <Input label={t.code} value={code} onChange={(e) => setCode(e.target.value)} dir="ltr" spellCheck={false} />
        </div>
        <Segmented value={PRESETS.includes(code) ? code : ""} onChange={setCode} label={t.presets} showLabel options={PRESETS.map((p) => ({ value: p, label: p }))} />
      </Controls>
      <Controls>
        <SysToggle sys={sys} set={setSys} t={t} />
        <NumField n={pts} label={t.points} hint={t.pointsHint} />
        <QtyField q={chord} label={t.chord} hint={t.chordHint} />
        <NumField n={alpha} label={t.alpha} suffix="°" />
        <Check label={t.closedTE} v={closed} set={setClosed} />
        <Check label={t.cosine} v={cosine} set={setCosine} />
      </Controls>
      {errMsg && <ErrorText msg={errMsg} />}

      {ok && geo && ta && st && (
        <>
          <Panel>
            <Plot
              series={[
                { points: [...geo.upper, ...[...geo.lower].reverse()], label: ok.name, width: 2 },
                { points: geo.camber, label: t.camberLine, dashed: true, color: "#f59e0b", width: 1.5 },
                { points: [[0, 0], [1, 0]], label: t.chordLine, color: "var(--color-text-tertiary)", width: 0.8 },
              ]}
              markers={[{ x: st.xt, y: ok.camber.yc(st.xt), label: `t ${fmtEng(st.tMax * 100, 3)}%`, color: "#0ea5e9" }]}
              xDomain={[-0.02, 1.02]}
              yDomain={[-0.2, 0.2]}
              equalAspect
              xLabel="x/c"
              yLabel="y/c"
              exportName={`naca-${code.trim()}`}
              height={260}
            />
          </Panel>
          <Stats>
            <Stat label={t.maxThick} value={`${fmtEng(st.tMax * 100, 4)}% c`} hint={fmt(t.at, { x: fmtEng(st.xt * 100, 3) })} live />
            <Stat label={t.maxCamber} value={`${fmtEng(st.cMax * 100, 4)}% c`} hint={st.cMax ? fmt(t.at, { x: fmtEng(st.xc * 100, 3) }) : ""} />
            <Stat label={t.leRadius} value={`${fmtEng(st.rLE * 100, 4)}% c`} />
            <Stat label={t.alphaL0} value={`${fmtEng(ta.alphaL0 * d, 4)}°`} />
            <Stat label={t.clAt} value={fmtEng(cl, 4)} hint={fmt(t.atAlpha, { a: alpha.v })} />
            <Stat label={t.cm} value={fmtEng(ta.cmc4, 4)} />
            <Stat label={t.idealAlpha} value={`${fmtEng(ta.alphaIdeal * d, 4)}°`} hint={fmt(t.clIdeal, { cl: fmtEng(ta.clIdeal, 3) })} />
            <Stat label={t.liftSlope} value={`2π /rad = ${fmtEng((2 * Math.PI) / d, 4)} /°`} />
          </Stats>
          <Panel className="space-y-3">
            <Segmented
              value={fmtOut}
              onChange={setFmtOut}
              label={t.format}
              showLabel
              options={[
                { value: "dat", label: t.fmtDat },
                { value: "lednicer", label: t.fmtLednicer },
                { value: "csv", label: t.fmtCsv },
              ]}
            />
            <Output value={text} c={c} label={fmt(t.coordsLabel, { n: fmtOut === "lednicer" ? 2 * n : 2 * n - 1 })} filename={`naca${code.trim()}.${fmtOut === "csv" ? "csv" : "dat"}`} rows={10} />
            <p className="text-xs text-text-tertiary">{fmtOut === "csv" ? fmt(t.csvHint, { c: `${fmtEng(scale)} ${cu}` }) : t.datHint}</p>
          </Panel>
          <Working
            title={t.working}
            lines={[
              ok.kind === 4
                ? { eq: `m = ${ok.info.m}, p = ${ok.info.p}, t = ${ok.info.t}` }
                : { eq: `Cl,design = 0.15·L = ${fmtEng(ok.info.cld, 3)},  peak camber at p = ${ok.info.p},  m = ${ok.info.m},  t = ${ok.info.t}` },
              { eq: `yt = 5t(0.2969√x - 0.1260x - 0.3516x² + 0.2843x³ - ${closed ? "0.1036" : "0.1015"}x⁴)` },
              ok.kind === 4 ? { eq: `yc = m/p²·(2px - x²) for x < p;  m/(1-p)²·(1 - 2p + 2px - x²) for x ≥ p` } : { eq: `yc = k1/6·(x³ - 3mx² + m²(3 - m)x) for x < m;  k1·m³/6·(1 - x) for x ≥ m (scaled by L/2)` },
              { eq: `xu = x - yt·sinθ, yu = yc + yt·cosθ;  xl = x + yt·sinθ, yl = yc - yt·cosθ;  θ = atan(dyc/dx)` },
              { eq: `αL0 = -(1/π)∫(dyc/dx)(cosθ - 1)dθ = ${fmtEng(ta.alphaL0 * d, 4)}°` },
              { eq: `Cl = 2π(α - αL0) = 2π(${fmtEng(a, 4)} - (${fmtEng(ta.alphaL0, 4)})) = ${fmtEng(cl, 4)}` },
              { eq: `Cm,c/4 = π/4·(A2 - A1) = π/4·(${fmtEng(ta.A2, 4)} - ${fmtEng(ta.A1, 4)}) = ${fmtEng(ta.cmc4, 4)}` },
            ]}
          />
          <p className="text-xs text-text-tertiary">{t.note}</p>
        </>
      )}
    </div>
  );
}
