"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Plus, Trash2 } from "@/components/icons";
import { Diagram } from "./eng-plot";
import { Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { type ESeries, fmtNum, fmtSI } from "./_eng-electrical/num";
import { comboSearch } from "./_eng-electrical/circuits";
import { Dot, Part, Terminal, Wire, type Kind } from "./_eng-electrical/draw";
import { Headline, Note, Qty, Table, U, type Unit, Working, qv, statFit } from "./_eng-electrical/ui";

type Comp = "R" | "C" | "L";
const UNITS: Record<Comp, Unit[]> = { R: U.ohm, C: U.farad, L: U.henry };
const SYM: Record<Comp, string> = { R: "Ω", C: "F", L: "H" };
const DEF: Record<Comp, { v: string; u: string }[]> = {
  R: [
    { v: "100", u: "1" },
    { v: "220", u: "1" },
    { v: "330", u: "1" },
  ],
  C: [
    { v: "10", u: "n" },
    { v: "22", u: "n" },
  ],
  L: [
    { v: "10", u: "u" },
    { v: "47", u: "u" },
  ],
};

function Chain({ comp, conn, labels, aria }: { comp: Comp; conn: "series" | "parallel"; labels: string[]; aria: string }) {
  const n = Math.min(labels.length, 6);
  if (conn === "series") {
    const W = 60 + n * 110;
    return (
      <Diagram width={W} height={110} ariaLabel={aria} exportName={`${comp}-series`}>
        <Terminal at={[20, 55]} />
        {labels.slice(0, n).map((l, i) => (
          <Part key={i} a={[20 + i * 110, 55]} b={[20 + (i + 1) * 110, 55]} kind={comp as Kind} label={`${comp}${i + 1}`} value={l} />
        ))}
        <Terminal at={[20 + n * 110, 55]} />
      </Diagram>
    );
  }
  const H = 40 + n * 70;
  return (
    <Diagram width={360} height={H} ariaLabel={aria} exportName={`${comp}-parallel`}>
      <Terminal at={[20, 40]} />
      <Terminal at={[340, 40]} />
      <Wire pts={[[20, 40], [80, 40], [80, 40 + (n - 1) * 70]]} />
      <Wire pts={[[340, 40], [280, 40], [280, 40 + (n - 1) * 70]]} />
      {labels.slice(0, n).map((l, i) => (
        <g key={i}>
          <Part a={[80, 40 + i * 70]} b={[280, 40 + i * 70]} kind={comp as Kind} label={`${comp}${i + 1}`} value={l} />
          {i > 0 && i < n - 1 && <Dot at={[80, 40 + i * 70]} />}
          {i > 0 && i < n - 1 && <Dot at={[280, 40 + i * 70]} />}
        </g>
      ))}
    </Diagram>
  );
}

export default function SeriesParallel({ t, c }: ToolProps) {
  const [tab, setTab] = useState<"calc" | "find">("calc");
  const [comp, setComp] = useState<Comp>("R");
  const [conn, setConn] = useState<"series" | "parallel">("parallel");
  const [rows, setRows] = useState(DEF.R);
  const [target, setTarget] = useState("1234");
  const [tu, setTu] = useState("1");
  const [series, setSeries] = useState<ESeries>("E24");
  const [maxParts, setMaxParts] = useState<"1" | "2" | "3">("3");

  const setType = (k: Comp) => {
    setComp(k);
    setRows(DEF[k]);
    setTu(k === "R" ? "1" : k === "C" ? "n" : "u");
    setTarget(k === "R" ? "1234" : k === "C" ? "4.5" : "150");
  };
  const units = UNITS[comp];
  const vals = rows.map((r) => qv(r.v, units, r.u));
  const good = vals.filter((v) => v > 0);
  const addsInSeries = comp !== "C";
  const sumRecip = (xs: number[]) => 1 / xs.reduce((s, v) => s + 1 / v, 0);
  const total = good.length ? ((conn === "series") === addsInSeries ? good.reduce((s, v) => s + v, 0) : sumRecip(good)) : NaN;
  const recipForm = (conn === "series") !== addsInSeries;

  const T = qv(target, units, tu);
  const dT = useDeferredValue(T);
  const dS = useDeferredValue(series);
  const dM = useDeferredValue(maxParts);
  const combos = useMemo(() => (tab === "find" && dT > 0 ? comboSearch(dT, dS, addsInSeries, Number(dM) as 1 | 2 | 3, (v) => fmtSI(v, SYM[comp], 3)) : []), [tab, dT, dS, dM, addsInSeries, comp]);
  const bestBy = [1, 2, 3].map((k) => combos.find((x) => x.count === k)).filter(Boolean) as typeof combos;

  const names: Record<Comp, string> = { R: t.resistors, C: t.capacitors, L: t.inductors };

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={tab}
          onChange={setTab}
          label={t.mode}
          options={[
            { value: "calc", label: t.calc },
            { value: "find", label: t.find },
          ]}
        />
        <Segmented
          value={comp}
          onChange={setType}
          label={t.component}
          options={(["R", "C", "L"] as Comp[]).map((k) => ({ value: k, label: names[k] }))}
        />
        {tab === "calc" && (
          <Segmented
            value={conn}
            onChange={setConn}
            label={t.connection}
            options={[
              { value: "series", label: t.series },
              { value: "parallel", label: t.parallel },
            ]}
          />
        )}
      </Controls>

      {tab === "calc" ? (
        <>
          <div className="panel space-y-3">
            {rows.map((r, i) => (
              <div key={i} className="flex items-end gap-2">
                <Qty
                  className="flex-1"
                  label={`${comp}${i + 1}`}
                  value={r.v}
                  onChange={(v) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, v } : x)))}
                  units={units}
                  unit={r.u}
                  onUnit={(u) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, u } : x)))}
                />
                <IconButton label={c.remove} variant="ghost" disabled={rows.length <= 1} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
                  <Trash2 size={16} />
                </IconButton>
              </div>
            ))}
            <Button variant="secondary" size="sm" onClick={() => setRows((rs) => [...rs, { v: rs[rs.length - 1]?.v ?? "1", u: rs[rs.length - 1]?.u ?? units[1].id }])} disabled={rows.length >= 20}>
              <Plus size={14} aria-hidden="true" />
              {t.add}
            </Button>
          </div>
          {good.length ? (
            <>
              <Headline label={fmt(t.equivalent, { c: names[comp].toLowerCase() })} value={fmtSI(total, SYM[comp])} copy={String(total)} c={c} />
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="panel overflow-x-auto">
                  <Chain comp={comp} conn={conn} labels={vals.map((v) => fmtSI(v, SYM[comp], 3))} aria={t.schematic} />
                  {rows.length > 6 && <p className="mt-2 text-xs text-text-tertiary">{fmt(t.firstSix, { n: rows.length })}</p>}
                </div>
                <Working
                  title={t.working}
                  lines={
                    recipForm
                      ? [`1/${comp}eq = ${good.map((_, i) => `1/${comp}${i + 1}`).join(" + ")}`, `      = ${good.map((v) => fmtNum(1 / v)).join(" + ")}`, `${comp}eq = ${fmtSI(total, SYM[comp])}`, good.length === 2 && `(${t.twoRule}: ${comp}1 × ${comp}2 / (${comp}1 + ${comp}2))`]
                      : [`${comp}eq = ${good.map((_, i) => `${comp}${i + 1}`).join(" + ")}`, `    = ${good.map((v) => fmtSI(v, SYM[comp], 3)).join(" + ")}`, `    = ${fmtSI(total, SYM[comp])}`]
                  }
                />
              </div>
              {comp === "L" && <Note>{t.inductorNote}</Note>}
            </>
          ) : (
            <Note tone="warn">{t.enter}</Note>
          )}
        </>
      ) : (
        <>
          <Controls className="grid items-start gap-4 sm:grid-cols-3">
            <Qty label={t.target} value={target} onChange={setTarget} units={units} unit={tu} onUnit={setTu} />
            <Select label={t.eseries} value={series} onChange={(v) => setSeries(v as ESeries)} options={(["E6", "E12", "E24", "E48", "E96"] as ESeries[]).map((s) => ({ value: s, label: s }))} />
            <Select
              label={t.maxParts}
              value={maxParts}
              onChange={(v) => setMaxParts(v as "1" | "2" | "3")}
              options={["1", "2", "3"].map((k) => ({ value: k, label: k }))}
            />
          </Controls>
          {T > 0 ? (
            <>
              <Stats className={statFit}>
                {bestBy.map((b) => (
                  <Stat key={b.count} label={fmt(t.bestN, { n: b.count })} value={b.expr} hint={`${fmtSI(b.value, SYM[comp], 5)} (${b.errPct >= 0 ? "+" : ""}${b.errPct.toFixed(3)}%)`} />
                ))}
              </Stats>
              <Table head={["#", t.network, t.value, t.error]} rows={combos.slice(0, 15).map((x, i) => [String(i + 1), x.expr, fmtSI(x.value, SYM[comp], 5), `${x.errPct >= 0 ? "+" : ""}${x.errPct.toFixed(4)}%`])} />
              <Note>{t.notation}</Note>
            </>
          ) : (
            <Note tone="warn">{t.enter}</Note>
          )}
        </>
      )}
    </div>
  );
}
