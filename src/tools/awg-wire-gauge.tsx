"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, CopyButton, DataTable, PaneHeader, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fmtNum } from "./_eng-electrical/num";
import { MM2, SWG_IN, areaMm2, awgDiameter, awgName, rhoAt, swgName } from "./_eng-electrical/circuits";
import { Headline, Note, Qty } from "./_eng-electrical/ui";

type From = "awg" | "swg" | "mm2" | "dmm" | "din";
const AWGS = Array.from({ length: 44 }, (_, i) => i - 3); // 4/0 .. 40
const SWGS = SWG_IN.map((_, i) => i);
const awgVal = (s: string) => {
  const m = s.trim().match(/^(\d)\/0$/);
  if (m) return 1 - Number(m[1]);
  const n = Number(s);
  return Number.isInteger(n) ? n : NaN;
};

export default function AwgWireGauge({ t, c }: ToolProps) {
  const [from, setFrom] = useState<From>("awg");
  const [awg, setAwg] = useState("12");
  const [swg, setSwg] = useState(String(SWG_IN.indexOf(0.064)));
  const [num, setNum] = useState("2.5");
  const [metal, setMetal] = useState<"cu" | "al">("cu");
  const [table, setTable] = useState<"awg" | "swg">("awg");

  let d = NaN; // mm
  if (from === "awg") d = awgDiameter(awgVal(awg));
  else if (from === "swg") d = SWG_IN[Number(swg)] * 25.4;
  else if (from === "mm2") d = Math.sqrt((4 * Number(num)) / Math.PI);
  else if (from === "dmm") d = Number(num);
  else d = Number(num) * 25.4;
  const ok = d > 0 && Number.isFinite(d);
  const A = areaMm2(d);
  const cmil = (d / 0.0254) ** 2;
  const rho = rhoAt(metal, 20);
  const rkm = (rho / (A * 1e-6)) * 1000;
  // nearest gauges by area (log distance)
  const nearestBy = <T,>(items: T[], area: (x: T) => number) => items.reduce((best, x) => (Math.abs(Math.log(area(x) / A)) < Math.abs(Math.log(area(best) / A)) ? x : best), items[0]);
  const nAwg = nearestBy(AWGS, (g) => areaMm2(awgDiameter(g)));
  const nSwg = nearestBy(SWGS, (i) => areaMm2(SWG_IN[i] * 25.4));
  const nMm2 = MM2.find((s) => s >= A * 0.97) ?? MM2[MM2.length - 1];

  const rowsAwg = AWGS.map((g) => {
    const dd = awgDiameter(g),
      a = areaMm2(dd);
    return { name: awgName(g), d: dd, a, r: (rho / (a * 1e-6)) * 1000, hit: g === nAwg };
  });
  const rowsSwg = SWGS.map((i) => {
    const dd = SWG_IN[i] * 25.4,
      a = areaMm2(dd);
    return { name: swgName(i), d: dd, a, r: (rho / (a * 1e-6)) * 1000, hit: i === nSwg };
  });
  const rows = table === "awg" ? rowsAwg : rowsSwg;
  const csv = `${table.toUpperCase()},diameter_mm,diameter_in,area_mm2,kcmil,ohm_per_km_${metal},ohm_per_1000ft_${metal}\n` + rows.map((r) => [r.name, r.d.toFixed(4), (r.d / 25.4).toFixed(5), r.a.toFixed(4), ((r.d / 0.0254) ** 2 / 1000).toFixed(3), r.r.toFixed(4), (r.r * 0.3048).toFixed(4)].join(",")).join("\n");

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.from}
          value={from}
          onChange={(v) => setFrom(v as From)}
          options={(["awg", "swg", "mm2", "dmm", "din"] as From[]).map((k) => ({ value: k, label: t["f_" + k] }))}
          containerClassName="w-full sm:w-56"
        />
        {from === "awg" ? (
          <Select label="AWG" value={awg} onChange={setAwg} options={AWGS.map((g) => ({ value: String(g), label: awgName(g) }))} containerClassName="w-full sm:w-36" />
        ) : from === "swg" ? (
          <Select label="SWG" value={swg} onChange={setSwg} options={SWGS.map((i) => ({ value: String(i), label: swgName(i) }))} containerClassName="w-full sm:w-36" />
        ) : (
          <Qty label={t["f_" + from]} value={num} onChange={setNum} suffix={from === "mm2" ? "mm²" : from === "dmm" ? "mm" : "in"} className="w-full sm:w-44" />
        )}
        <Segmented
          value={metal}
          onChange={setMetal}
          label={t.material}
          options={[
            { value: "cu", label: t.copper },
            { value: "al", label: t.aluminium },
          ]}
        />
      </Controls>
      {ok ? (
        <>
          <Headline label={t.area} value={`${fmtNum(A, 4)} mm²`} sub={fmt(t.diam, { mm: fmtNum(d, 4), inch: fmtNum(d / 25.4, 4) })} copy={String(A)} c={c} />
          <Stats>
            <Stat label={t.nearAwg} value={`${awgName(nAwg)} AWG`} hint={`${fmtNum(areaMm2(awgDiameter(nAwg)), 4)} mm²`} />
            <Stat label={t.nearSwg} value={`${swgName(nSwg)} SWG`} hint={`${fmtNum(areaMm2(SWG_IN[nSwg] * 25.4), 4)} mm²`} />
            <Stat label={t.nearMm2} value={`${nMm2} mm²`} hint={t.nearMm2Hint} />
            <Stat label={t.cmil} value={fmtNum(cmil, 5)} hint={`${fmtNum(cmil / 1000, 4)} kcmil`} />
            <Stat label={t.rkm} value={`${fmtNum(rkm, 4)} Ω/km`} hint={fmt(t.rft, { r: fmtNum(rkm * 0.3048, 4) })} />
          </Stats>
        </>
      ) : (
        <Note tone="warn">{t.enter}</Note>
      )}
      <div className="panel">
        <PaneHeader label={t.table}>
          <Segmented
            value={table}
            onChange={setTable}
            label={t.table}
            options={[
              { value: "awg", label: "AWG" },
              { value: "swg", label: "SWG" },
            ]}
          />
          <CopyButton text={csv} c={{ ...c, copy: t.copyCsv }} />
        </PaneHeader>
        <div dir="ltr">
          <DataTable
            framed={false}
            dense
            maxHeight="480px"
            className="overflow-hidden rounded-xl border border-border"
            columns={[
              { header: table.toUpperCase(), render: (r: (typeof rows)[number]) => r.name },
              { header: "mm", numeric: true, align: "start", render: (r: (typeof rows)[number]) => r.d.toFixed(3) },
              { header: "in", numeric: true, align: "start", render: (r: (typeof rows)[number]) => (r.d / 25.4).toFixed(4) },
              { header: "mm²", numeric: true, align: "start", render: (r: (typeof rows)[number]) => fmtNum(r.a, 4) },
              { header: "kcmil", numeric: true, align: "start", render: (r: (typeof rows)[number]) => fmtNum((r.d / 0.0254) ** 2 / 1000, 4) },
              { header: "Ω/km", numeric: true, align: "start", render: (r: (typeof rows)[number]) => fmtNum(r.r, 4) },
              { header: "Ω/1000 ft", numeric: true, align: "start", render: (r: (typeof rows)[number]) => fmtNum(r.r * 0.3048, 4) },
            ]}
            rows={rows}
            rowKey={(r) => r.name}
            rowClassName={(r) => (r.hit ? "bg-brand-primary-light/40 font-semibold" : undefined)}
          />
        </div>
      </div>
      <Note>{t.note}</Note>
    </div>
  );
}
