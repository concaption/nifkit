"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Plot, type Pt } from "./eng-plot";
import { Check, Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fmtNum, parseNum } from "./_eng-systems/num";
import { arpsEffective, arpsFit, arpsNp, arpsQ, arpsTimeTo } from "./_eng-systems/sci";
import { Headline, Note, Qty, Table, Working, statFit } from "./_eng-systems/ui";

const DAYS = { day: 1, month: 30.4375, year: 365.25 } as const;
type TU = keyof typeof DAYS;

const SAMPLE = [
  [1, 912],
  [2, 801],
  [3, 731],
  [4, 659],
  [5, 611],
  [6, 556],
  [7, 522],
  [8, 488],
  [9, 452],
  [10, 431],
  [11, 404],
  [12, 382],
  [14, 345],
  [16, 315],
  [18, 287],
  [20, 266],
  [22, 246],
  [24, 231],
]
  .map((r) => r.join("\t"))
  .join("\n");

function parseData(s: string) {
  const t: number[] = [],
    q: number[] = [];
  for (const line of s.split(/\r?\n/)) {
    const parts = line.trim().split(/[\s,;]+/).filter(Boolean);
    if (parts.length < 2) continue;
    const a = parseNum(parts[0]),
      b = parseNum(parts[1]);
    if (Number.isFinite(a) && Number.isFinite(b)) {
      t.push(a);
      q.push(b);
    }
  }
  return { t, q };
}

export default function DeclineCurve({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"fit" | "forecast">("fit");
  const [data, setData] = useState(SAMPLE);
  const [bMode, setBMode] = useState("auto1");
  const [qi, setQi] = useState("1000");
  const [di, setDi] = useState("0.15");
  const [b, setB] = useState("0.6");
  const [tu, setTu] = useState<TU>("month");
  const [ru, setRu] = useState<TU>("day");
  const [unit, setUnit] = useState("bbl");
  const [qlim, setQlim] = useState("20");
  const [semilog, setSemilog] = useState(true);

  const parsed = parseData(data);
  const fit = mode === "fit" ? arpsFit(parsed.t, parsed.q, bMode === "exp" ? 0 : bMode === "harm" ? 1 : null, bMode === "auto2" ? 2 : 1) : null;
  const Qi = mode === "fit" ? fit?.qi ?? NaN : parseNum(qi);
  const Di = mode === "fit" ? fit?.di ?? NaN : parseNum(di);
  const B = mode === "fit" ? fit?.b ?? NaN : parseNum(b);
  const QL = parseNum(qlim);
  const ok = Qi > 0 && Di > 0 && B >= 0 && B <= 2 && QL > 0 && QL < Qi;
  const k = DAYS[tu] / DAYS[ru]; // rate-unit x time-unit -> volume
  const rateLbl = `${unit}/${t["u_" + ru]}`;

  const res = (() => {
    if (!ok) return null;
    const tLim = arpsTimeTo(Qi, Di, B, QL);
    const eur = arpsNp(Qi, Di, B, tLim) * k;
    const tLast = parsed.t.length ? Math.max(...parsed.t) : 0;
    const npToDate = mode === "fit" && tLast > 0 ? arpsNp(Qi, Di, B, tLast) * k : NaN;
    const tMax = Math.min(tLim * 1.1, 1e6);
    const N = 300;
    const qCurve: Pt[] = [],
      npCurve: Pt[] = [],
      qvsNp: Pt[] = [];
    for (let i = 0; i <= N; i++) {
      const tt = (tMax * i) / N;
      const q = arpsQ(Qi, Di, B, tt);
      const np = arpsNp(Qi, Di, B, tt) * k;
      qCurve.push([tt, q]);
      npCurve.push([tt, np]);
      qvsNp.push([np, q]);
    }
    const yearsPerTu = DAYS[tu] / 365.25;
    const diAnnualNominal = Di / yearsPerTu;
    const effAnnual = arpsEffective(diAnnualNominal, B);
    return { tLim, eur, npToDate, qCurve, npCurve, qvsNp, effAnnual, diAnnualNominal, tLast };
  })();

  const kindName = B < 1e-6 ? t.exponential : Math.abs(B - 1) < 1e-6 ? t.harmonic : t.hyperbolic;
  const tuName = t["u_" + tu];

  return (
    <div className="space-y-4">
      <Controls className="items-end">
        <Segmented value={mode} onChange={setMode} label={t.mode} options={[{ value: "fit", label: t.fitMode }, { value: "forecast", label: t.forecastMode }]} />
        <Select label={t.timeUnit} value={tu} onChange={(v) => setTu(v as TU)} options={(["day", "month", "year"] as TU[]).map((u) => ({ value: u, label: t["u_" + u + "s"] }))} containerClassName="w-full sm:w-40" />
        <Select label={t.ratePer} value={ru} onChange={(v) => setRu(v as TU)} options={(["day", "month", "year"] as TU[]).map((u) => ({ value: u, label: t["u_" + u] }))} containerClassName="w-full sm:w-36" />
        <Select
          label={t.volUnit}
          value={unit}
          onChange={setUnit}
          options={["bbl", "STB", "Mscf", "MMscf", "m³", "boe"].map((u) => ({ value: u, label: u }))}
          containerClassName="w-full sm:w-32"
        />
      </Controls>
      {mode === "fit" ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="min-w-0">
            <label className="label" htmlFor="dca-data">
              {fmt(t.data, { tu: tuName, r: rateLbl })}
            </label>
            <textarea id="dca-data" dir="ltr" rows={8} className="code-field w-full" value={data} onChange={(e) => setData(e.target.value)} spellCheck={false} />
            <p className="mt-1 text-xs text-text-tertiary">{fmt(t.dataHint, { n: parsed.t.length })}</p>
          </div>
          <div className="space-y-4">
            <Select
              label={t.bFit}
              value={bMode}
              onChange={setBMode}
              options={[
                { value: "auto1", label: t.auto1 },
                { value: "auto2", label: t.auto2 },
                { value: "exp", label: t.exponential },
                { value: "harm", label: t.harmonic },
              ]}
            />
            <Qty label={t.qlim} value={qlim} onChange={setQlim} suffix={rateLbl} hint={t.qlimHint} />
          </div>
        </div>
      ) : (
        <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Qty label={t.qi} value={qi} onChange={setQi} suffix={rateLbl} />
          <Qty label={t.di} value={di} onChange={setDi} suffix={`1/${t["u_" + tu]}`} hint={t.diHint} />
          <Qty label={t.b} value={b} onChange={setB} hint={t.bHint} invalid={!(parseNum(b) >= 0 && parseNum(b) <= 2)} />
          <Qty label={t.qlim} value={qlim} onChange={setQlim} suffix={rateLbl} hint={t.qlimHint} />
        </Controls>
      )}
      {res ? (
        <>
          <Headline label={t.eur} value={`${fmtNum(res.eur)} ${unit}`} sub={fmt(t.eurSub, { q: fmtNum(QL), r: rateLbl, t: fmtNum(res.tLim), u: tuName })} copy={String(res.eur)} c={c} />
          <Stats className={statFit}>
            <Stat label="qi" value={`${fmtNum(Qi)} ${rateLbl}`} />
            <Stat label="Di" value={`${fmtNum(Di, 4)} 1/${t["u_" + tu]}`} hint={t.nominal} />
            <Stat label="b" value={fmtNum(B, 3)} hint={kindName} />
            <Stat label={t.effAnnual} value={`${fmtNum(res.effAnnual * 100)} %`} hint={t.firstYear} />
            {fit && <Stat label="R²" value={fmtNum(fit.r2, 5)} hint={fmt(t.points, { n: fit.n })} />}
            {Number.isFinite(res.npToDate) && <Stat label={t.npDate} value={`${fmtNum(res.npToDate)} ${unit}`} hint={fmt(t.atT, { t: fmtNum(res.tLast), u: tuName })} />}
            {Number.isFinite(res.npToDate) && <Stat label={t.remaining} value={`${fmtNum(res.eur - res.npToDate)} ${unit}`} />}
          </Stats>
          {B > 1 && <Note tone="warn">{t.bAbove1}</Note>}
          <div className="panel space-y-4">
            <div className="flex justify-end">
              <Check label={t.semilog} v={semilog} set={setSemilog} />
            </div>
            <Plot
              series={[
                { points: res.qCurve, label: fmt(t.arps, { k: kindName }) },
                ...(mode === "fit" ? [{ points: parsed.t.map((x, i) => [x, parsed.q[i]] as Pt), dots: true, label: t.dataPts, color: "#0ea5e9" }] : []),
              ]}
              yLog={semilog}
              xLabel={fmt(t.timeAx, { u: tuName })}
              yLabel={fmt(t.rateAx, { r: rateLbl })}
              hLines={[{ value: QL, label: t.limit, color: "#ef4444" }]}
              height={300}
              exportName="decline-curve-rate"
              ariaLabel={t.rateTitle}
            />
            <div className="grid gap-4 lg:grid-cols-2">
              <Plot series={[{ points: res.npCurve, label: t.cum, color: "#22c55e" }]} xLabel={fmt(t.timeAx, { u: tuName })} yLabel={fmt(t.cumAx, { v: unit })} height={240} exportName="decline-curve-cumulative" ariaLabel={t.cum} />
              <Plot series={[{ points: res.qvsNp, label: t.rateCum, color: "#a855f7" }]} xLabel={fmt(t.cumAx, { v: unit })} yLabel={fmt(t.rateAx, { r: rateLbl })} height={240} exportName="decline-curve-rate-cumulative" ariaLabel={t.rateCum} />
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Working
              title={t.working}
              lines={[
                B < 1e-6 ? `q(t) = qi e^(-Di t)` : `q(t) = qi / (1 + b Di t)^(1/b)`,
                B < 1e-6 ? `Np = (qi - q) / Di` : Math.abs(B - 1) < 1e-6 ? `Np = (qi / Di) ln(qi / q)` : `Np = qi^b / ((1 - b) Di) × (qi^(1-b) - q^(1-b))`,
                B < 1e-6 ? `t(qlim) = ln(qi / qlim) / Di = ${fmtNum(res.tLim)}` : `t(qlim) = ((qi / qlim)^b - 1) / (b Di) = ${fmtNum(res.tLim)}`,
                `EUR = Np(t(qlim)) × ${fmtNum(k, 6)} (${t["u_" + ru]} → ${tuName}) = ${fmtNum(res.eur)} ${unit}`,
                B < 1e-6 ? `De = 1 - e^(-Di) per year` : `De = 1 - (1 + b Di)^(-1/b) per year = ${fmtNum(res.effAnnual * 100)} %`,
                fit && `${t.fitLine}`,
              ]}
            />
            <div className="panel min-w-0">
              <div className="mb-2 text-sm font-medium text-text-primary">{t.forecast}</div>
              <Table
                head={[fmt(t.timeAx, { u: tuName }), fmt(t.rateAx, { r: rateLbl }), fmt(t.cumAx, { v: unit })]}
                rows={[0, 0.1, 0.25, 0.5, 0.75, 1].map((f) => {
                  const tt = res.tLim * f;
                  return [fmtNum(tt), fmtNum(arpsQ(Qi, Di, B, tt)), fmtNum(arpsNp(Qi, Di, B, tt) * k)];
                })}
              />
            </div>
          </div>
          <Note>{t.note}</Note>
        </>
      ) : (
        <Note tone="warn">{mode === "fit" ? t.enterFit : t.enter}</Note>
      )}
    </div>
  );
}
