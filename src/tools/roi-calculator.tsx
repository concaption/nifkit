"use client";
import { useState } from "react";
import { DatePicker } from "@/components/ui/DatePicker";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, nf, parseNum, plain } from "./_business/num";
import { Headline, Num, SplitBar, statFit } from "./_business/ui";

export default function RoiCalculator({ t, c }: ToolProps) {
  const [invested, setInvested] = useState("10000");
  const [returned, setReturned] = useState("14500");
  const [costs, setCosts] = useState("");
  const [lenMode, setLenMode] = useState<"length" | "dates">("length");
  const [years, setYears] = useState("3");
  const [months, setMonths] = useState("0");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");

  const I = parseNum(invested) + (parseNum(costs) || 0),
    R = parseNum(returned);
  let Y = NaN;
  if (lenMode === "length") Y = (parseNum(years) || 0) + (parseNum(months) || 0) / 12;
  else if (start && end) Y = (Date.parse(end) - Date.parse(start)) / (365.2425 * 864e5);
  const ok = Number.isFinite(I) && Number.isFinite(R) && I > 0;
  const gain = R - I;
  const roi = gain / I;
  const annual = Y > 0 && R >= 0 ? Math.pow(R / I, 1 / Y) - 1 : NaN;

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-3">
        <Num label={t.invested} value={invested} onChange={setInvested} />
        <Num label={t.returned} value={returned} onChange={setReturned} hint={t.returnedHint} />
        <Num label={t.costs} value={costs} onChange={setCosts} hint={t.costsHint} />
      </Controls>
      <Controls>
        <Field label={t.length}>
          <Segmented
            value={lenMode}
            onChange={setLenMode}
            label={t.length}
            options={[
              { value: "length", label: t.byLength },
              { value: "dates", label: t.byDates },
            ]}
          />
        </Field>
        {lenMode === "length" ? (
          <>
            <div className="w-32">
              <Num label={t.years} value={years} onChange={setYears} />
            </div>
            <div className="w-32">
              <Num label={t.months} value={months} onChange={setMonths} />
            </div>
          </>
        ) : (
          <>
            <DatePicker label={t.start} value={start} onChange={setStart} className="w-full sm:w-44" />
            <DatePicker label={t.end} value={end} onChange={setEnd} className="w-full sm:w-44" />
          </>
        )}
      </Controls>
      {ok ? (
        <>
          <Headline label={t.roi} value={`${nf(roi * 100, 2)}%`} sub={fmt(gain >= 0 ? t.gainSub : t.lossSub, { v: money(Math.abs(gain)) })} copy={plain(roi * 100)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.gain} value={money(gain)} />
            <Stat label={t.annualized} value={Number.isFinite(annual) ? `${nf(annual * 100, 2)}%` : "-"} hint={Number.isFinite(Y) && Y > 0 ? fmt(t.overYears, { y: nf(Y, 2) }) : t.needLength} />
            <Stat label={t.multiple} value={`${nf(R / I, 3)}x`} />
            <Stat label={t.totalCost} value={money(I)} />
          </Stats>
          {gain > 0 && <SplitBar a={I} b={gain} aLabel={t.totalCost} bLabel={t.gain} />}
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
