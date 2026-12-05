"use client";
import { useState } from "react";
import { Controls, Check, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Headline, Num } from "./_utilities/ui";
import { midParental, pctAdult, type Sys } from "./_home-life/calc";
import { SysField, pos } from "./_home-life/ui";
import { FormulaNote, Disclaimer, SexField, type Sex } from "./_health/ui";

const IN = 2.54;

export default function ChildHeightPredictor({ t, c }: ToolProps) {
  const [sys, setSys] = useState<Sys>("metric");
  const [sex, setSex] = useState<Sex>("female");
  const [father, setFather] = useState("180");
  const [mother, setMother] = useState("165");
  const [useNow, setUseNow] = useState(true);
  const [age, setAge] = useState("8");
  const [now, setNow] = useState("128");
  const met = sys === "metric";
  const toCm = (s: string) => pos(s) * (met ? 1 : IN);
  const show = (cm: number) => (met ? `${cm.toFixed(1)} cm` : `${Math.floor(cm / IN / 12)} ft ${((cm / IN) % 12).toFixed(1)} in`);
  const alt = (cm: number) => (met ? `${(cm / IN).toFixed(1)} in` : `${cm.toFixed(1)} cm`);
  const boy = sex === "male";
  const mph = midParental(toCm(father), toCm(mother), boy);
  const ok = Number.isFinite(mph) && mph > 100;
  const a = pos(age), h = toCm(now);
  const pct = Number.isFinite(a) && a >= 2 && a <= 18 ? pctAdult(a, boy) : NaN;
  const byNow = useNow && Number.isFinite(h) && h > 40 ? (h / pct) * 100 : NaN;
  const blend = Number.isFinite(byNow) ? (mph + byNow) / 2 : mph;

  return (
    <div className="space-y-4">
      <Controls>
        <SysField
          t={t}
          sys={sys}
          setSys={(s) => {
            if (s === sys) return;
            const f = s === "imperial" ? 1 / IN : IN;
            const cv = (x: string) => (Number.isFinite(pos(x)) ? String(+(pos(x) * f).toFixed(1)) : x);
            setFather(cv(father)), setMother(cv(mother)), setNow(cv(now));
            setSys(s);
          }}
        />
        <SexField t={t} sex={sex} setSex={setSex} />
      </Controls>
      <Controls>
        <Num label={t.father} value={father} onChange={setFather} suffix={met ? "cm" : "in"} className="w-[calc(50%-0.5rem)] sm:w-36" />
        <Num label={t.mother} value={mother} onChange={setMother} suffix={met ? "cm" : "in"} className="w-[calc(50%-0.5rem)] sm:w-36" />
        <Check label={t.useNow} v={useNow} set={setUseNow} />
        {useNow && (
          <>
            <Num label={t.age} value={age} onChange={setAge} suffix={t.years} hint={t.ageHint} className="w-[calc(50%-0.5rem)] sm:w-32" />
            <Num label={t.current} value={now} onChange={setNow} suffix={met ? "cm" : "in"} className="w-[calc(50%-0.5rem)] sm:w-36" />
          </>
        )}
      </Controls>
      {ok && (
        <>
          <Headline label={t.predicted} value={show(blend)} sub={fmt(t.range, { lo: show(mph - 8.5), hi: show(mph + 8.5) })} copy={show(blend)} c={c} />
          <Stats>
            <Stat label={t.midParental} value={show(mph)} hint={alt(mph)} />
            {Number.isFinite(byNow) && <Stat label={t.byGrowth} value={show(byNow)} hint={fmt(t.pctHint, { p: pct.toFixed(1) })} />}
            {Number.isFinite(byNow) && <Stat label={t.toGrow} value={show(Math.max(0, blend - h))} />}
          </Stats>
          <FormulaNote
            title={t.formulaTitle}
            lines={[
              boy ? "(father + mother + 13 cm) / 2" : "(father + mother - 13 cm) / 2",
              `= (${toCm(father).toFixed(1)} + ${toCm(mother).toFixed(1)} ${boy ? "+" : "-"} 13) / 2 = ${mph.toFixed(1)} cm ± 8.5 cm`,
              ...(Number.isFinite(byNow) ? [`${h.toFixed(1)} cm / ${pct.toFixed(1)}% = ${byNow.toFixed(1)} cm`] : []),
            ]}
          />
        </>
      )}
      <Disclaimer t={t} />
    </div>
  );
}
