"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DataTable, tableStrings, type Col, type Row } from "./_eng-reference/DataTable";
import { PIPES, SCHEDULES, pipeCalc, type Schedule } from "./_eng-reference/pipes";

type View = "schedule" | "size";
type Units = "in" | "mm";

export default function PipeSizeChart({ t, c }: ToolProps) {
  const [view, setView] = useState<View>("schedule");
  const [units, setUnits] = useState<Units>("mm");
  const [sch, setSch] = useState<Schedule>("40");
  const [nps, setNps] = useState("2");

  const mm = units === "mm";
  const L = mm ? "mm" : "in";
  const len = (inch: number, mmv: number) => (mm ? +mmv.toFixed(2) : +inch.toFixed(3));
  const area = (in2: number, mm2: number) => (mm ? Math.round(mm2) : +in2.toFixed(3));
  const mass = (kg: number, lb: number) => (mm ? +kg.toFixed(2) : +lb.toFixed(2));
  const massU = mm ? "kg/m" : "lb/ft";
  const areaU = mm ? "mm²" : "in²";

  const commonCols: Col[] = [
    { key: "od", label: `${t.od} (${L})`, num: true },
    { key: "wall", label: `${t.wall} (${L})`, num: true },
    { key: "id", label: `${t.id} (${L})`, num: true, className: "font-medium text-text-primary" },
    { key: "flow", label: `${t.flowArea} (${areaU})`, num: true },
    { key: "mass", label: `${t.mass} (${massU})`, num: true },
    { key: "water", label: `${t.water} (${mm ? "kg/m" : "lb/ft"})`, num: true },
  ];
  const rowFor = (od: number, w: number): Row => {
    const k = pipeCalc(od, w);
    return {
      od: len(od, k.odMm),
      wall: len(w, k.tMm),
      id: len(k.idIn, k.idMm),
      flow: area(k.flowIn2, k.flowMm2),
      mass: mass(k.kgPerM, k.lbPerFt),
      water: mm ? +k.waterKgPerM.toFixed(2) : +(k.waterKgPerM * 0.671969).toFixed(2),
    };
  };

  const bySchedule: Row[] = PIPES.filter((p) => p.walls[sch] !== undefined).map((p) => ({ nps: p.nps, dn: p.dn, ...rowFor(p.od, p.walls[sch]!) }));
  const pipe = PIPES.find((p) => p.nps === nps)!;
  const bySize: Row[] = SCHEDULES.filter((s) => pipe.walls[s] !== undefined).map((s) => ({ sch: s, ...rowFor(pipe.od, pipe.walls[s]!) }));

  const sizeCols: Col[] = [{ key: "nps", label: "NPS", ltr: true, className: "font-medium text-text-primary" }, { key: "dn", label: "DN", num: true }, ...commonCols];
  const schCols: Col[] = [{ key: "sch", label: t.schedule, ltr: true, className: "font-medium text-text-primary" }, ...commonCols];

  const schOptions = SCHEDULES.map((s) => ({ value: s, label: t[`sch_${s}`] ? `${s} (${t[`sch_${s}`]})` : `${t.schedule} ${s}` }));
  const npsOptions = PIPES.map((p) => ({ value: p.nps, label: `NPS ${p.nps} / DN ${p.dn}` }));
  const k40 = pipe.walls["40"] ?? pipe.walls.STD!;
  const kk = pipeCalc(pipe.od, k40);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Segmented label={t.view} value={view} onChange={setView} options={[{ value: "schedule", label: t.bySchedule }, { value: "size", label: t.bySize }]} />
        <Segmented label={t.units} value={units} onChange={setUnits} options={[{ value: "mm", label: t.metric }, { value: "in", label: t.inch }]} />
      </div>

      {view === "schedule" ? (
        <DataTable
          cols={sizeCols}
          rows={bySchedule}
          c={c}
          s={tableStrings(t)}
          filename={`pipe-schedule-${sch}-${units}`}
          caption={fmt(t.captionSchedule, { s: sch })}
          onRowClick={(r) => {
            setNps(String(r.nps));
            setView("size");
          }}
          toolbar={<Select size="sm" aria-label={t.schedule} value={sch} onChange={(v) => setSch(v as Schedule)} options={schOptions} containerClassName="w-full sm:w-56" />}
        />
      ) : (
        <>
          <Stats>
            <Stat label="NPS / DN" value={<span dir="ltr">{pipe.nps} / {pipe.dn}</span>} />
            <Stat label={t.od} value={<span dir="ltr">{mm ? `${kk.odMm.toFixed(1)} mm` : `${pipe.od} in`}</span>} />
            <Stat label={fmt(t.idAt, { s: pipe.walls["40"] ? "40" : "STD" })} value={<span dir="ltr">{mm ? `${kk.idMm.toFixed(1)} mm` : `${kk.idIn.toFixed(3)} in`}</span>} />
            <Stat label={t.schedules} value={bySize.length} />
          </Stats>
          <DataTable
            cols={schCols}
            rows={bySize}
            c={c}
            s={tableStrings(t)}
            filename={`pipe-nps-${pipe.nps.replace("/", "-")}-${units}`}
            caption={fmt(t.captionSize, { s: pipe.nps })}
            searchable={false}
            toolbar={<Select size="sm" aria-label="NPS" value={nps} onChange={setNps} options={npsOptions} containerClassName="w-full sm:w-56" />}
          />
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.sources}</p>
    </div>
  );
}
