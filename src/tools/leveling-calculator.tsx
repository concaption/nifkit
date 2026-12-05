"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot } from "./eng-plot";
import { CodeNote, NumIn, ResultTable, RowsEditor, Working, fx, mkRows, num, type Col, type Row } from "./_eng-civil-industrial/ui";
import { reduceLevels } from "./_eng-civil-industrial/survey";

type Method = "rf" | "hi";
type Preset = { rows: (string | number)[][]; start: number; close: number | null };

const PRESETS: Record<string, Preset> = {
  slope: {
    start: 80.75,
    close: null,
    rows: [
      ["BM", 0, 0.68, "", ""],
      ["2", 30, "", 1.455, ""],
      ["3", 60, "", 1.855, ""],
      ["4", 90, "", 2.33, ""],
      ["5", 120, "", 2.885, ""],
      ["CP1", 150, 1.055, "", 3.38],
      ["7", 180, "", 1.86, ""],
      ["8", 210, "", 2.265, ""],
      ["CP2", 240, 0.835, "", 3.54],
      ["10", 270, "", 0.945, ""],
      ["11", 300, "", 1.53, ""],
      ["12", 330, "", "", 2.25],
    ],
  },
  closed: {
    start: 100,
    close: 100,
    rows: [
      ["BM1", 0, 1.525, "", ""],
      ["A", 40, "", 2.105, ""],
      ["CP1", 80, 0.987, "", 2.65],
      ["B", 120, "", 1.43, ""],
      ["CP2", 160, 2.876, "", 1.222],
      ["C", 200, "", 1.31, ""],
      ["BM1", 240, "", "", 1.512],
    ],
  },
};

export default function LevelingCalculator({ t }: ToolProps) {
  const cols: Col[] = [
    { key: "name", label: t.station, text: true, width: "min-w-16" },
    { key: "dist", label: t.distance, width: "min-w-20" },
    { key: "bs", label: "BS", width: "min-w-20" },
    { key: "is", label: "IS", width: "min-w-20" },
    { key: "fs", label: "FS", width: "min-w-20" },
  ];
  const [preset, setPreset] = useState("slope");
  const [method, setMethod] = useState<Method>("rf");
  const [unit, setUnit] = useState<"m" | "ft">("m");
  const [rows, setRows] = useState<Row[]>(() => mkRows(cols, PRESETS.slope.rows));
  const [start, setStart] = useState(80.75);
  const [hasClose, setHasClose] = useState(false);
  const [close, setClose] = useState(80.75);
  const [cMm, setCMm] = useState(12);
  const [km, setKm] = useState(0.24);

  const applyPreset = (k: string) => {
    const p = PRESETS[k];
    setPreset(k);
    setRows(mkRows(cols, p.rows));
    setStart(p.start);
    setHasClose(p.close !== null);
    if (p.close !== null) setClose(p.close);
    const last = p.rows[p.rows.length - 1][1];
    setKm(+(Number(last) / 1000).toFixed(3));
  };

  const res = useMemo(
    () => reduceLevels(rows.map((r) => ({ label: r.name, bs: num(r, "bs"), is: num(r, "is"), fs: num(r, "fs") })), start, hasClose ? close : undefined),
    [rows, start, hasClose, close],
  );
  const err = !res.ok ? (t["err_" + res.err] ?? t.err_rows) : null;
  const u = unit;
  const f3 = (v: number) => (Number.isFinite(v) ? fx(v, 3) : "");
  const tol = 1e-6;
  const ck1 = res.ok && Math.abs(res.sumBS - res.sumFS - (res.last - res.first)) < tol;
  const ck2 = res.ok && Math.abs(res.sumRise - res.sumFall - (res.last - res.first)) < tol;
  const ck3 = res.ok && Math.abs(res.hiCheckLeft - res.hiCheckRight) < tol;
  // Allowable misclosure C·√K in mm (or ft-based constant entered by the user in the same unit as mm / 1000 ft).
  const allow = (cMm * Math.sqrt(Math.max(0, km))) / (u === "m" ? 1000 : 1);
  const misOk = Number.isFinite(res.misclosure) && Math.abs(res.misclosure) <= allow + 1e-12;

  const dists = rows.filter((r) => Number.isFinite(num(r, "bs")) || Number.isFinite(num(r, "is")) || Number.isFinite(num(r, "fs"))).map((r) => num(r, "dist"));
  const useDist = res.ok && dists.length === res.rows.length && dists.every(Number.isFinite);

  const lines = useMemo(() => {
    if (!res.ok) return [];
    const L: string[] = ["# " + t.wChecks];
    L.push(`ΣBS - ΣFS = ${f3(res.sumBS)} - ${f3(res.sumFS)} = ${f3(res.sumBS - res.sumFS)}`);
    if (method === "rf") L.push(`ΣRise - ΣFall = ${f3(res.sumRise)} - ${f3(res.sumFall)} = ${f3(res.sumRise - res.sumFall)}`);
    L.push(`${t.lastRL} - ${t.firstRL} = ${f3(res.last)} - ${f3(res.first)} = ${f3(res.last - res.first)}`);
    if (method === "hi") {
      L.push(`Σ(HI × ${t.sightsFrom}) - ΣIS - ΣFS = ${f3(res.hiCheckLeft)}`);
      L.push(`Σ RL (${t.exceptFirst}) = ${f3(res.hiCheckRight)}`);
    }
    L.push("# " + (method === "rf" ? t.rf : t.hi));
    L.push(method === "rf" ? `${t.wRf}` : `${t.wHi}`);
    if (Number.isFinite(res.misclosure)) {
      L.push("# " + t.wClosure);
      L.push(`e = ${t.lastRL} - ${t.knownRL} = ${f3(res.last)} - ${f3(close)} = ${f3(res.misclosure)} ${u}`);
      L.push(`${t.allowable} = C √K = ${cMm} √${km} = ${f3(allow)} ${u}  -> ${misOk ? t.within : t.exceeds}`);
      L.push(fmt(t.wDistribute, { n: res.setups }));
    }
    return L;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [res, method, t, close, cMm, km, u]);

  const showAdj = Number.isFinite(res.misclosure);
  const head = method === "rf" ? [t.station, "BS", "IS", "FS", t.rise, t.fall, "RL"] : [t.station, "BS", "IS", "FS", "HI", "RL"];
  if (showAdj) head.push(t.adjRL);

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-48 flex-1">
          <Select label={t.example} value={preset} onChange={applyPreset} options={[{ value: "slope", label: t.preset_slope }, { value: "closed", label: t.preset_closed }]} />
        </div>
        <Segmented value={method} onChange={setMethod} label={t.method} showLabel options={[{ value: "rf", label: t.rf }, { value: "hi", label: t.hi }]} />
        <Segmented value={unit} onChange={setUnit} label={t.unit} showLabel options={[{ value: "m", label: "m" }, { value: "ft", label: "ft" }]} />
      </Controls>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <NumIn className="w-40" label={t.startRL} value={start} onChange={setStart} unit={u} />
          <Check label={t.closeOn} v={hasClose} set={setHasClose} />
          {hasClose && (
            <>
              <NumIn className="w-40" label={t.knownRL} value={close} onChange={setClose} unit={u} />
              <NumIn className="w-28" label={u === "m" ? "C (mm)" : "C"} value={cMm} onChange={setCMm} min={0} />
              <NumIn className="w-28" label={u === "m" ? "K (km)" : "K (mi)"} value={km} onChange={setKm} min={0} />
            </>
          )}
        </div>
        <RowsEditor cols={cols} rows={rows} onChange={setRows} addLabel={t.addRow} removeLabel={t.removeRow} rowLabel={t.row} minRows={2} />
        <p className="text-xs text-text-tertiary">{t.hint}</p>
      </Panel>

      <ErrorText msg={err} />

      {res.ok && (
        <>
          <Stats>
            <Stat label={t.lastRL} value={`${f3(res.last)} ${u}`} hint={`${t.firstRL} ${f3(res.first)}`} live />
            <Stat label="ΣBS - ΣFS" value={f3(res.sumBS - res.sumFS)} hint={ck1 ? t.checkOk : t.checkFail} />
            {method === "rf" ? (
              <Stat label="ΣRise - ΣFall" value={f3(res.sumRise - res.sumFall)} hint={ck2 ? t.checkOk : t.checkFail} />
            ) : (
              <Stat label={t.hiCheck} value={f3(res.hiCheckLeft)} hint={ck3 ? t.checkOk : t.checkFail} />
            )}
            <Stat label={t.setups} value={String(res.setups)} />
            {showAdj && <Stat label={t.misclosure} value={`${f3(res.misclosure)} ${u}`} hint={`${t.allowable} ±${f3(allow)} · ${misOk ? t.within : t.exceeds}`} />}
          </Stats>

          <ResultTable
            head={head}
            highlight={res.rows.map((r) => Number.isFinite(r.bs) && Number.isFinite(r.fs))}
            rows={res.rows.map((r) => {
              const base = [r.label || "-", f3(r.bs), f3(r.is), f3(r.fs)];
              const mid = method === "rf" ? [f3(r.rise), f3(r.fall)] : [f3(r.hi)];
              const out = [...base, ...mid, f3(r.rl)];
              if (showAdj) out.push(f3(r.adj));
              return out;
            })}
          />

          <Panel className="space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.profile}</h3>
            <Plot
              height={260}
              series={[
                { points: res.rows.map((r, i) => [useDist ? dists[i] : i + 1, r.rl]), label: "RL", area: false },
                ...(showAdj ? [{ points: res.rows.map((r, i) => [useDist ? dists[i] : i + 1, r.adj] as [number, number]), label: t.adjRL, dashed: true }] : []),
              ]}
              markers={res.rows.map((r, i) => ({ x: useDist ? dists[i] : i + 1, y: r.rl, label: r.label }))}
              xLabel={useDist ? `${t.distance} (${u})` : t.reading}
              yLabel={`RL (${u})`}
              exportName="level-profile"
            />
          </Panel>

          <Working title={t.working} lines={lines} />
        </>
      )}
      <CodeNote>{t.note}</CodeNote>
    </div>
  );
}
