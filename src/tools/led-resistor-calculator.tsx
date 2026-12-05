"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { NumberField } from "@/components/ui/NumberField";
import { Diagram } from "./eng-plot";
import { Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { type ESeries, eNearest, fmtNum, fmtSI } from "./_eng-electrical/num";
import { ledResistor, ratingFor } from "./_eng-electrical/circuits";
import { Part, Txt, Wire, Dot, SUB } from "./_eng-electrical/draw";
import { Headline, Note, Qty, U, Working, qv, statFit } from "./_eng-electrical/ui";

const PRESETS: { id: string; vf: string; i: string }[] = [
  { id: "red", vf: "2.0", i: "20" },
  { id: "orange", vf: "2.1", i: "20" },
  { id: "yellow", vf: "2.1", i: "20" },
  { id: "green", vf: "2.2", i: "20" },
  { id: "trueGreen", vf: "3.2", i: "20" },
  { id: "blue", vf: "3.2", i: "20" },
  { id: "white", vf: "3.2", i: "20" },
  { id: "ir", vf: "1.3", i: "20" },
  { id: "uv", vf: "3.4", i: "20" },
  { id: "power", vf: "3.0", i: "350" },
];

function LedArray({ n, m, r, label }: { n: number; m: number; r: string; label: string }) {
  const shownN = Math.min(n, 3),
    shownM = Math.min(m, 3);
  const colW = 110;
  const W = 120 + shownM * colW;
  const top = 40,
    rowH = 64;
  const H = top + 70 + shownN * rowH + 40;
  const bot = H - 30;
  return (
    <Diagram width={W} height={H} ariaLabel={label} exportName="led-array">
      <Part a={[50, bot]} b={[50, top]} kind="V" label="Vs" labelSide={-1} />
      <Wire pts={[[50, top], [120 + (shownM - 1) * colW, top]]} />
      <Wire pts={[[50, bot], [120 + (shownM - 1) * colW, bot]]} />
      {Array.from({ length: shownM }, (_, j) => {
        const x = 120 + j * colW;
        const ys = Array.from({ length: shownN + 1 }, (_, k) => top + 70 + k * rowH);
        return (
          <g key={j}>
            {j > 0 && <Dot at={[x, top]} />}
            {j > 0 && <Dot at={[x, bot]} />}
            <Part a={[x, top]} b={[x, top + 70]} kind="R" label="R" value={j === 0 ? r : undefined} />
            {ys.slice(0, -1).map((y, k) => (
              <Part key={k} a={[x, y]} b={[x, y + rowH]} kind="LED" />
            ))}
            <Wire pts={[[x, ys[ys.length - 1]], [x, bot]]} />
            {n > 3 && <Txt at={[x + 22, top + 70 + rowH * 1.5]} anchor="start" color={SUB} size={12}>{`× ${n}`}</Txt>}
          </g>
        );
      })}
      {m > 3 && (
        <Txt at={[W - 16, top + 20]} anchor="end" color={SUB} size={12}>
          {`× ${m}`}
        </Txt>
      )}
    </Diagram>
  );
}

export default function LedResistor({ t, c }: ToolProps) {
  const [vs, setVs] = useState("12");
  const [preset, setPreset] = useState("red");
  const [vf, setVf] = useState("2.0");
  const [cur, setCur] = useState("20");
  const [curU, setCurU] = useState("m");
  const [n, setN] = useState<number | null>(3);
  const [m, setM] = useState<number | null>(1);
  const [series, setSeries] = useState<ESeries>("E24");

  const Vs = qv(vs, U.volt, "1"),
    Vf = qv(vf, U.volt, "1"),
    If = qv(cur, U.amp, curU);
  const N = n ?? 1,
    M = m ?? 1;
  const ok = Vs > 0 && Vf > 0 && If > 0 && N >= 1 && M >= 1;
  const res = ok ? ledResistor(Vs, Vf, If, N) : null;
  const valid = res && res.vr > 0;
  const near = valid ? eNearest(res.r, series) : null;
  const rStd = near ? near.above : NaN; // round up so current stays at or below target
  const iStd = valid ? res.vr / rStd : NaN;
  const pStd = valid ? iStd * iStd * rStd : NaN;
  const rating = ratingFor(pStd);
  const pLed = Vf * iStd * N * M;
  const pTot = Vs * iStd * M;

  const pick = (id: string) => {
    setPreset(id);
    const p = PRESETS.find((x) => x.id === id);
    if (p) {
      setVf(p.vf);
      setCur(p.i);
      setCurU("m");
    }
  };

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Qty label={t.supply} value={vs} onChange={setVs} suffix="V" />
        <Select label={t.colour} value={preset} onChange={pick} options={PRESETS.map((p) => ({ value: p.id, label: `${t["p_" + p.id]} (${p.vf} V)` }))} />
        <Qty label={t.vf} value={vf} onChange={setVf} suffix="V" hint={t.vfHint} />
        <Qty label={t.if} value={cur} onChange={setCur} units={U.amp} unit={curU} onUnit={setCurU} />
        <NumberField label={t.perString} value={n} onChange={setN} min={1} max={100} />
        <NumberField label={t.strings} value={m} onChange={setM} min={1} max={1000} />
        <Select label={t.series} value={series} onChange={(v) => setSeries(v as ESeries)} options={(["E6", "E12", "E24", "E96"] as ESeries[]).map((s) => ({ value: s, label: s }))} />
      </Controls>
      {!ok ? (
        <Note tone="warn">{t.enter}</Note>
      ) : !valid ? (
        <Note tone="warn">{fmt(t.tooMany, { v: fmtNum(Vf * N), s: fmtNum(Vs) })}</Note>
      ) : (
        <>
          <Headline
            label={M > 1 ? t.perStringR : t.resistor}
            value={`${fmtSI(rStd, "Ω")} (${series})`}
            sub={fmt(t.exact, { r: fmtSI(res.r, "Ω"), i: fmtSI(iStd, "A") })}
            copy={String(rStd)}
            c={c}
          />
          <Stats className={statFit}>
            <Stat label={t.pR} value={fmtSI(pStd, "W")} hint={Number.isFinite(rating) ? fmt(t.rating, { w: rating >= 1 ? `${rating} W` : `1/${Math.round(1 / rating)} W` }) : t.tooHot} />
            <Stat label={t.total} value={fmtSI(iStd * M, "A")} hint={fmt(t.resistorsNeeded, { n: M })} />
            <Stat label={t.pTotal} value={fmtSI(pTot, "W")} />
            <Stat label={t.eff} value={`${((pLed / pTot) * 100).toFixed(1)}%`} hint={t.effHint} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel">
              <LedArray n={N} m={M} r={fmtSI(rStd, "Ω")} label={t.schematic} />
            </div>
            <div className="space-y-4">
              <Working
                title={t.working}
                lines={[
                  `R = (Vs - n × Vf) / If`,
                  `  = (${fmtNum(Vs)} - ${N} × ${fmtNum(Vf)}) / ${fmtNum(If)} = ${fmtSI(res.r, "Ω")}`,
                  `${t.nextUp}: ${fmtSI(rStd, "Ω")}  ->  If = ${fmtNum(res.vr)} / ${fmtNum(rStd)} = ${fmtSI(iStd, "A")}`,
                  `P(R) = If² × R = ${fmtSI(pStd, "W")}`,
                ]}
              />
              {M > 1 && <Note>{t.parallelNote}</Note>}
              {res.vr / Vs < 0.1 && <Note tone="warn">{t.headroom}</Note>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
