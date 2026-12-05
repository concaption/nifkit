"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Diagram } from "./eng-plot";
import { Check, Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { type ESeries, fmtNum, fmtSI } from "./_eng-electrical/num";
import { dividerSearch, par } from "./_eng-electrical/circuits";
import { Gnd, Part, Terminal, Wire, Dot } from "./_eng-electrical/draw";
import { Headline, Note, Qty, Table, U, Working, qv, statFit } from "./_eng-electrical/ui";

function Schematic({ r1, r2, rl, vin, vout, label }: { r1: string; r2: string; rl?: string; vin: string; vout: string; label: string }) {
  return (
    <Diagram width={420} height={300} ariaLabel={label} exportName="voltage-divider">
      <Part a={[70, 250]} b={[70, 40]} kind="V" label="Vin" value={vin} labelSide={-1} />
      <Wire pts={[[70, 40], [200, 40]]} />
      <Part a={[200, 40]} b={[200, 145]} kind="R" label="R1" value={r1} />
      <Part a={[200, 145]} b={[200, 250]} kind="R" label="R2" value={r2} labelSide={-1} />
      <Wire pts={[[70, 250], [340, 250]]} />
      <Wire pts={[[200, 145], [340, 145]]} />
      <Dot at={[200, 145]} />
      <Dot at={[200, 250]} />
      {rl ? (
        <>
          <Part a={[300, 145]} b={[300, 250]} kind="R" label="RL" value={rl} />
          <Dot at={[300, 145]} />
          <Dot at={[300, 250]} />
        </>
      ) : null}
      <Terminal at={[350, 145]} label={`Vout ${vout}`} side="end" />
      <Gnd at={[135, 250]} />
    </Diagram>
  );
}

export default function VoltageDivider({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"vout" | "design">("vout");
  const [vin, setVin] = useState("12");
  const [r1, setR1] = useState("10");
  const [r1u, setR1u] = useState("k");
  const [r2, setR2] = useState("4.7");
  const [r2u, setR2u] = useState("k");
  const [loaded, setLoaded] = useState(false);
  const [rl, setRl] = useState("100");
  const [rlu, setRlu] = useState("k");
  const [target, setTarget] = useState("3.3");
  const [series, setSeries] = useState<ESeries>("E24");
  const [rmin, setRmin] = useState("1");
  const [rmax, setRmax] = useState("100");

  const Vin = qv(vin, U.volt, "1");
  const R1 = qv(r1, U.ohm, r1u);
  const R2 = qv(r2, U.ohm, r2u);
  const RL = loaded ? qv(rl, U.ohm, rlu) : Infinity;
  const ok = Vin > 0 && R1 > 0 && R2 > 0 && RL > 0;
  const R2e = Number.isFinite(RL) ? par(R2, RL) : R2;
  const vNo = (Vin * R2) / (R1 + R2);
  const vL = (Vin * R2e) / (R1 + R2e);
  const I = Vin / (R1 + R2e);
  const rth = par(R1, R2);

  const Vt = qv(target, U.volt, "1");
  const picks = useMemo(
    () => (mode === "design" ? dividerSearch(Vin, Vt, series, qv(rmin, U.ohm, "k"), qv(rmax, U.ohm, "k"), RL) : []),
    [mode, Vin, Vt, series, rmin, rmax, RL],
  );

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={mode}
          onChange={setMode}
          label={t.mode}
          options={[
            { value: "vout", label: t.findVout },
            { value: "design", label: t.design },
          ]}
        />
        <Check label={t.withLoad} v={loaded} set={setLoaded} />
      </Controls>
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Qty label={t.vin} value={vin} onChange={setVin} suffix="V" />
        {mode === "vout" ? (
          <>
            <Qty label="R1" value={r1} onChange={setR1} units={U.ohm} unit={r1u} onUnit={setR1u} hint={t.r1Hint} />
            <Qty label="R2" value={r2} onChange={setR2} units={U.ohm} unit={r2u} onUnit={setR2u} hint={t.r2Hint} />
          </>
        ) : (
          <>
            <Qty label={t.target} value={target} onChange={setTarget} suffix="V" />
            <Select label={t.series} value={series} onChange={(v) => setSeries(v as ESeries)} options={(["E6", "E12", "E24", "E48", "E96", "E192"] as ESeries[]).map((s) => ({ value: s, label: s }))} />
          </>
        )}
        {loaded && <Qty label={t.load} value={rl} onChange={setRl} units={U.ohm} unit={rlu} onUnit={setRlu} />}
        {mode === "design" && (
          <>
            <Qty label={t.rmin} value={rmin} onChange={setRmin} suffix="kΩ" />
            <Qty label={t.rmax} value={rmax} onChange={setRmax} suffix="kΩ" />
          </>
        )}
      </Controls>

      {mode === "vout" ? (
        ok ? (
          <>
            <Headline label={loaded ? t.voutLoaded : t.vout} value={fmtSI(loaded ? vL : vNo, "V")} sub={fmt(t.ratio, { r: fmtNum((loaded ? vL : vNo) / Vin, 5) })} copy={String(loaded ? vL : vNo)} c={c} />
            <Stats className={statFit}>
              {loaded && <Stat label={t.vout} value={fmtSI(vNo, "V")} hint={fmt(t.sag, { p: (((vL - vNo) / vNo) * 100).toFixed(2) })} />}
              <Stat label={t.current} value={fmtSI(I, "A")} />
              <Stat label={t.pR1} value={fmtSI(I * I * R1, "W")} />
              <Stat label={t.pR2} value={fmtSI((vL * vL) / R2, "W")} />
              <Stat label={t.rth} value={fmtSI(rth, "Ω")} hint={t.rthHint} />
            </Stats>
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="panel">
                <Schematic label={t.schematic} r1={fmtSI(R1, "Ω")} r2={fmtSI(R2, "Ω")} rl={loaded ? fmtSI(RL, "Ω") : undefined} vin={fmtSI(Vin, "V")} vout={fmtSI(loaded ? vL : vNo, "V")} />
              </div>
              <Working
                title={t.working}
                lines={[
                  `Vout = Vin × R2 / (R1 + R2)`,
                  `     = ${fmtNum(Vin)} × ${fmtNum(R2)} / (${fmtNum(R1)} + ${fmtNum(R2)}) = ${fmtSI(vNo, "V")}`,
                  loaded && `R2 || RL = ${fmtNum(R2)} × ${fmtNum(RL)} / (${fmtNum(R2)} + ${fmtNum(RL)}) = ${fmtSI(R2e, "Ω")}`,
                  loaded && `Vout(loaded) = ${fmtNum(Vin)} × ${fmtNum(R2e)} / (${fmtNum(R1)} + ${fmtNum(R2e)}) = ${fmtSI(vL, "V")}`,
                  `Rth = R1 || R2 = ${fmtSI(rth, "Ω")}`,
                ]}
              />
            </div>
          </>
        ) : (
          <Note tone="warn">{t.enter}</Note>
        )
      ) : Vt > 0 && Vt < Vin ? (
        picks.length ? (
          <>
            <Headline label={t.best} value={`R1 = ${fmtSI(picks[0].r1, "Ω")}, R2 = ${fmtSI(picks[0].r2, "Ω")}`} sub={fmt(t.gives, { v: fmtSI(picks[0].vout, "V"), e: (picks[0].errPct >= 0 ? "+" : "") + picks[0].errPct.toFixed(3) })} />
            <Table
              head={["#", "R1", "R2", t.vout, t.error, t.current]}
              rows={picks.map((p, i) => [String(i + 1), fmtSI(p.r1, "Ω"), fmtSI(p.r2, "Ω"), fmtSI(p.vout, "V"), `${p.errPct >= 0 ? "+" : ""}${p.errPct.toFixed(3)}%`, fmtSI(Vin / (p.r1 + (Number.isFinite(RL) ? par(p.r2, RL) : p.r2)), "A")])}
            />
          </>
        ) : (
          <Note tone="warn">{t.noPairs}</Note>
        )
      ) : (
        <Note tone="warn">{t.targetRange}</Note>
      )}
    </div>
  );
}
