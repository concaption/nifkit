"use client";
// Leap year checker: is a year a leap year, and why (the divisible by 4, 100 and 400 rule chain), the previous and
// next leap years, and every leap year in a range with a count. Gregorian rules, with the Julian rule noted.
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { CheckCircle, XCircle } from "@/components/icons";
import { CopyButton, ErrorText, ResultHero, Stat, Stats, fmt, useUrlState, type ToolProps } from "./kit";
import { Num } from "./_utilities/ui";
import { isJulianLeap, leapReason, leapYearsIn, nextLeap } from "./_tk-dates/calc";

export default function LeapYearChecker({ t, c }: ToolProps) {
  const [y, setY] = useState("2028");
  const [from, setFrom] = useState("2000");
  const [to, setTo] = useState("2100");
  useUrlState({ y: { value: y.trim(), set: setY, default: "2028" } });

  const Y = Number(y);
  const ok = y.trim() !== "" && Number.isInteger(Y) && Y >= 1 && Y <= 999999;
  const r = ok ? leapReason(Y) : null;
  const A = Number(from),
    B = Number(to);
  const rangeOk = Number.isInteger(A) && Number.isInteger(B) && A >= 1 && B >= 1 && Math.abs(B - A) <= 8000;
  const list = rangeOk ? leapYearsIn(A, B) : [];
  const ruleText = (rule: string, yes: boolean) => fmt(t[`r_${rule}_${yes ? "yes" : "no"}`], { y: Y });

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-3">
        <Num className="w-40" label={t.year} value={y} onChange={setY} />
        <Button variant="secondary" onClick={() => setY(String(new Date().getFullYear()))}>
          {t.thisYear}
        </Button>
      </div>
      {!ok ? (
        <ErrorText msg={y.trim() ? t.badYear : null} />
      ) : (
        r && (
          <>
            <ResultHero
              live
              tone={r.leap ? "brand" : "neutral"}
              label={String(Y)}
              value={
                <span className="inline-flex items-center gap-2">
                  {r.leap ? <CheckCircle size={28} aria-hidden="true" /> : <XCircle size={28} aria-hidden="true" />}
                  {r.leap ? t.isLeap : t.notLeap}
                </span>
              }
              sub={r.leap ? t.leapSub : t.commonSub}
              action={<CopyButton text={`${Y}: ${r.leap ? t.isLeap : t.notLeap}`} c={c} />}
            />
            <section className="panel space-y-2">
              <h2 className="text-sm font-semibold text-text-primary">{t.why}</h2>
              <ol className="space-y-1.5 text-sm text-text-secondary">
                {r.steps.map((s, i) => (
                  <li key={s.rule} className="flex gap-2">
                    <span className="tabular-nums text-text-tertiary">{i + 1}.</span>
                    <span>{ruleText(s.rule, s.yes)}</span>
                  </li>
                ))}
              </ol>
              <p className="text-xs text-text-tertiary">{t.ruleNote}</p>
            </section>
            <Stats>
              <Stat label={t.prev} value={Y > 4 ? nextLeap(Y, -1) : "-"} />
              <Stat label={t.next} value={nextLeap(Y, 1)} />
              <Stat label={t.days} value={r.leap ? 366 : 365} hint={fmt(t.feb, { n: r.leap ? 29 : 28 })} />
              <Stat label={t.julianRule} value={isJulianLeap(Y) ? t.yes : t.no} />
            </Stats>
          </>
        )
      )}
      <section className="panel space-y-3">
        <h2 className="text-sm font-semibold text-text-primary">{t.range}</h2>
        <div className="flex flex-wrap items-end gap-3">
          <Num className="w-32" label={t.from} value={from} onChange={setFrom} />
          <Num className="w-32" label={t.to} value={to} onChange={setTo} />
        </div>
        {!rangeOk ? (
          <ErrorText msg={t.badRange} />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-text-primary">{fmt(t.count, { n: list.length, a: Math.min(A, B), b: Math.max(A, B) })}</p>
              {list.length > 0 && <CopyButton text={list.join(", ")} c={c} />}
            </div>
            <p className="font-mono text-sm leading-relaxed text-text-secondary [overflow-wrap:anywhere]" dir="ltr">
              {list.join(", ")}
            </p>
          </>
        )}
      </section>
    </div>
  );
}
