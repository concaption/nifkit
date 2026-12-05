"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DataTable, Headline, Num } from "./_utilities/ui";
import { nf } from "./_utilities/num";
import { dimWeight, roundUp, type Sys } from "./_home-life/calc";
import { SysField, pos } from "./_home-life/ui";

// Divisors: in³/lb for imperial, cm³/kg for metric.
const DIV: Record<Sys, { id: string; d: number }[]> = {
  imperial: [
    { id: "d139", d: 139 },
    { id: "d166", d: 166 },
    { id: "d194", d: 194 },
  ],
  metric: [
    { id: "d5000", d: 5000 },
    { id: "d6000", d: 6000 },
    { id: "d4000", d: 4000 },
  ],
};

export default function DimensionalWeightCalculator({ t, c }: ToolProps) {
  const [sys, setSys] = useState<Sys>("imperial");
  const [l, setL] = useState("20");
  const [w, setW] = useState("16");
  const [h, setH] = useState("12");
  const [actual, setActual] = useState("18");
  const [qty, setQty] = useState("1");
  const [div, setDiv] = useState("139");
  const met = sys === "metric";
  const lu = met ? "cm" : "in", wu = met ? "kg" : "lb", step = met ? 0.5 : 1;
  const d = pos(div);
  const dim = dimWeight(pos(l), pos(w), pos(h), d);
  const act = pos(actual);
  const n = Math.max(1, Math.round(pos(qty) || 1));
  const ok = Number.isFinite(dim) && dim > 0;
  const dimR = roundUp(dim, step), actR = Number.isFinite(act) ? roundUp(act, step) : 0;
  const billable = Math.max(dimR, actR);
  const vol = pos(l) * pos(w) * pos(h);

  return (
    <div className="space-y-4">
      <Controls>
        <SysField
          t={t}
          sys={sys}
          setSys={(s) => {
            if (s === sys) return;
            setSys(s);
            const f = s === "metric" ? 2.54 : 1 / 2.54;
            const cv = (x: string) => (Number.isFinite(pos(x)) ? String(+(pos(x) * f).toFixed(1)) : x);
            setL(cv(l)), setW(cv(w)), setH(cv(h));
            setActual(Number.isFinite(pos(actual)) ? String(+(pos(actual) * (s === "metric" ? 0.45359237 : 1 / 0.45359237)).toFixed(1)) : actual);
            setDiv(s === "metric" ? "5000" : "139");
          }}
        />
        <Select label={t.divisor} value={DIV[sys].some((x) => String(x.d) === div) ? div : ""} placeholder={t.custom} onChange={setDiv} options={DIV[sys].map((x) => ({ value: String(x.d), label: `${x.d} · ${t[x.id]}` }))} containerClassName="w-full sm:w-80" />
        <Num label={t.customDivisor} value={div} onChange={setDiv} hint={met ? "cm³/kg" : "in³/lb"} className="w-[calc(50%-0.5rem)] sm:w-32" />
      </Controls>
      <Controls>
        <Num label={t.length} value={l} onChange={setL} suffix={lu} className="w-[calc(50%-0.5rem)] sm:w-28" />
        <Num label={t.width} value={w} onChange={setW} suffix={lu} className="w-[calc(50%-0.5rem)] sm:w-28" />
        <Num label={t.height} value={h} onChange={setH} suffix={lu} className="w-[calc(50%-0.5rem)] sm:w-28" />
        <Num label={t.actual} value={actual} onChange={setActual} suffix={wu} className="w-[calc(50%-0.5rem)] sm:w-28" />
        <Num label={t.packages} value={qty} onChange={setQty} className="w-[calc(50%-0.5rem)] sm:w-24" />
      </Controls>
      {!ok ? (
        <p className="text-sm text-semantic-error">{t.invalid}</p>
      ) : (
        <>
          <Headline label={t.billable} value={`${nf(billable * n, 1)} ${wu}`} sub={dimR > actR ? t.dimWins : t.actualWins} copy={`${nf(billable * n, 1)} ${wu}`} c={c} />
          <Stats>
            <Stat label={t.dimWeight} value={`${nf(dim, 2)} ${wu}`} hint={fmt(t.roundedTo, { x: `${nf(dimR, 1)} ${wu}` })} />
            <Stat label={t.actual} value={`${nf(act, 2)} ${wu}`} hint={fmt(t.roundedTo, { x: `${nf(actR, 1)} ${wu}` })} />
            <Stat label={t.volume} value={met ? `${nf(vol / 1e6, 4)} m³` : `${nf(vol / 1728, 3)} ft³`} hint={`${nf(vol, 0)} ${lu}³`} />
            {n > 1 && <Stat label={t.perPackage} value={`${nf(billable, 1)} ${wu}`} />}
          </Stats>
          <div className="panel space-y-1 text-sm text-text-secondary">
            <p className="font-medium text-text-primary">{t.working}</p>
            <p dir="ltr" className="font-mono text-[12.5px]">
              {l} x {w} x {h} / {d} = {nf(dim, 3)} {wu} → {nf(dimR, 1)} {wu}
            </p>
            <p dir="ltr" className="font-mono text-[12.5px]">
              max({nf(dimR, 1)}, {nf(actR, 1)}) x {n} = {nf(billable * n, 1)} {wu}
            </p>
          </div>
          <DataTable c={c} title={t.compare} head={[t.divisor, t.dimWeight, t.billable]} rows={DIV[sys].map((x) => { const dw = roundUp(dimWeight(pos(l), pos(w), pos(h), x.d), step); return [`${x.d} (${t[x.id]})`, `${nf(dw, 1)} ${wu}`, `${nf(Math.max(dw, actR) * n, 1)} ${wu}`]; })} />
        </>
      )}
      <p className="text-sm text-text-tertiary">{t.note}</p>
    </div>
  );
}
