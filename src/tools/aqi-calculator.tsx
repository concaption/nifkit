"use client";
import { useState } from "react";
import { Diagram } from "./eng-plot";
import { Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fmtNum, parseNum } from "./_eng-systems/num";
import { AQI_CATS, AQI_DIGITS, AQI_TABLE, type Pollutant, aqiCat, aqiFor } from "./_eng-systems/sci";
import { Headline, Note, Qty, Table, Working, statFit } from "./_eng-systems/ui";
import { Txt } from "./_eng-systems/draw";

const POLS: { p: Pollutant; unit: string; def: string }[] = [
  { p: "pm25", unit: "µg/m³", def: "35.9" },
  { p: "pm10", unit: "µg/m³", def: "60" },
  { p: "o3_8", unit: "ppm", def: "0.062" },
  { p: "o3_1", unit: "ppm", def: "" },
  { p: "co", unit: "ppm", def: "1.2" },
  { p: "so2", unit: "ppb", def: "5" },
  { p: "no2", unit: "ppb", def: "40" },
];

export default function AqiCalc({ t, c }: ToolProps) {
  const [vals, setVals] = useState<Record<Pollutant, string>>(() => Object.fromEntries(POLS.map((x) => [x.p, x.def])) as Record<Pollutant, string>);
  const rows = POLS.map((x) => {
    const raw = vals[x.p].trim();
    if (!raw) return { ...x, r: null as ReturnType<typeof aqiFor> | null, bad: false };
    const v = parseNum(raw);
    if (!(v >= 0)) return { ...x, r: null, bad: true };
    return { ...x, r: aqiFor(x.p, v), bad: false };
  });
  const valid = rows.filter((r) => r.r && Number.isFinite(r.r.aqi));
  const top = valid.reduce<(typeof valid)[number] | null>((a, r) => (!a || r.r!.aqi > a.r!.aqi ? r : a), null);
  const overall = top?.r?.aqi ?? NaN;
  const cat = Number.isFinite(overall) ? aqiCat(overall) : null;

  // scale graphic 0..500
  const W = 600,
    sx = (v: number) => 20 + (Math.min(500, v) / 500) * (W - 40);
  const bands = [0, 50, 100, 150, 200, 300, 500];

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {POLS.map((x) => (
          <Qty key={x.p} label={t["l_" + x.p]} value={vals[x.p]} onChange={(v) => setVals({ ...vals, [x.p]: v })} suffix={x.unit} hint={t["h_" + x.p]} />
        ))}
      </Controls>
      {top && cat ? (
        <>
          <Headline label={t.aqi} value={String(overall)} sub={fmt(t.dominant, { cat: t["c_" + cat.key], p: t["l_" + top.p] })} copy={String(overall)} c={c} />
          <div className="panel min-w-0 space-y-3">
            <Diagram width={W} height={90} ariaLabel={t.scale} exportName="aqi-scale">
              {bands.slice(0, -1).map((b, i) => (
                <rect key={b} x={sx(b)} y={30} width={sx(bands[i + 1]) - sx(b)} height={22} fill={AQI_CATS[i].color} />
              ))}
              {bands.map((b) => (
                <Txt key={b} at={[sx(b), 66]} size={11} color="var(--color-text-tertiary)">
                  {b}
                </Txt>
              ))}
              <path d={`M${sx(overall)},28 l-7,-12 l14,0 z`} fill="var(--color-text-primary)" />
              <Txt at={[sx(overall), 9]} size={12} weight={600}>
                {String(overall)}
              </Txt>
            </Diagram>
            <p className="text-sm text-text-secondary">{t["m_" + cat.key]}</p>
          </div>
          <Stats className={statFit}>
            {valid.map((r) => (
              <Stat key={r.p} label={t["l_" + r.p]} value={String(r.r!.aqi)} hint={t["c_" + aqiCat(r.r!.aqi).key]} />
            ))}
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel min-w-0">
              <div className="mb-2 text-sm font-medium text-text-primary">{t.breakdown}</div>
              <Table
                head={[t.pollutant, t.truncated, t.breakpoint, t.index]}
                rows={rows
                  .filter((r) => r.r)
                  .map((r) => [
                    t["l_" + r.p],
                    `${r.r!.c.toFixed(AQI_DIGITS[r.p])} ${r.unit}`,
                    r.r!.bp ? `${r.r!.bp[0]} - ${r.r!.bp[1]} → ${r.r!.bp[2]} - ${r.r!.bp[3]}` : r.r!.below ? t.belowTable : "-",
                    Number.isFinite(r.r!.aqi) ? `${r.r!.aqi}${r.r!.beyond ? " *" : ""}` : "-",
                  ])}
              />
              {rows.some((r) => r.r?.beyond) && <p className="mt-2 text-xs text-text-tertiary">{t.beyond}</p>}
              {rows.some((r) => r.p === "o3_1" && r.r?.below) && <p className="mt-2 text-xs text-text-tertiary">{t.o3low}</p>}
            </div>
            <Working
              title={t.working}
              lines={[
                `I = (Ihi - Ilo) / (BPhi - BPlo) × (C - BPlo) + Ilo`,
                top.r!.bp &&
                  `${t["l_" + top.p]}: (${top.r!.bp[3]} - ${top.r!.bp[2]}) / (${top.r!.bp[1]} - ${top.r!.bp[0]}) × (${top.r!.c} - ${top.r!.bp[0]}) + ${top.r!.bp[2]} = ${fmtNum(((top.r!.bp[3] - top.r!.bp[2]) / (top.r!.bp[1] - top.r!.bp[0])) * (top.r!.c - top.r!.bp[0]) + top.r!.bp[2])} → ${overall}`,
                `${t.truncRule}`,
                `AQI = max(${valid.map((r) => r.r!.aqi).join(", ")}) = ${overall}`,
              ]}
            />
          </div>
          <div className="panel min-w-0">
            <div className="mb-2 text-sm font-medium text-text-primary">{t.tableTitle}</div>
            <Table
              head={[t.category, t["l_pm25"], t["l_pm10"], t["l_o3_8"], t["l_co"], t["l_so2"], t["l_no2"]]}
              rows={AQI_CATS.map((k, i) => [
                `${t["c_" + k.key]} (${AQI_TABLE.pm25[i][2]}-${AQI_TABLE.pm25[i][3]})`,
                ...(["pm25", "pm10", "o3_8", "co", "so2", "no2"] as Pollutant[]).map((p) => (AQI_TABLE[p][i] ? `${AQI_TABLE[p][i][0]} - ${AQI_TABLE[p][i][1]}` : "-")),
              ])}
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
