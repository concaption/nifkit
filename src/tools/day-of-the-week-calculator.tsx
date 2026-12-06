"use client";
// Day of the week for any date: any year from 1 to 9999, Gregorian or Julian calendar, worked out with Conway's
// Doomsday rule (shown step by step) and checked with Zeller's congruence, plus the same date in nearby years.
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { DataTable, ErrorText, Field, ResultHero, Segmented, fmt, useUrlState, type ToolProps } from "./kit";
import { Num } from "./_utilities/ui";
import { Steps, stepsText, type StepLine } from "./_tk-math/ui";
import { doomsday, epochDay, monthDays, weekdayOf, zeller } from "./_tk-dates/calc";
import { pageLang } from "./_faith/format";
import { julianToJdn } from "./_faith/computus";

type Cal = "gregorian" | "julian";
const pad = (n: number, w = 2) => String(n).padStart(w, "0");

export default function DayOfTheWeekCalculator({ t, c }: ToolProps) {
  const [y, setY] = useState("1969");
  const [m, setM] = useState("7");
  const [d, setD] = useState("20");
  const [cal, setCal] = useState<Cal>("gregorian");
  const [todayEpoch, setTodayEpoch] = useState<number | null>(null);
  const lang = pageLang();
  useEffect(() => {
    const n = new Date();
    setTodayEpoch(epochDay(n.getFullYear(), n.getMonth() + 1, n.getDate()));
  }, []);
  useUrlState({
    date: {
      value: `${y.trim()}-${pad(Number(m))}-${pad(Number(d) || 0)}`,
      set: (v: string) => {
        const r = /^(\d{1,4})-(\d{2})-(\d{2})$/.exec(v);
        if (r) {
          setY(String(Number(r[1])));
          setM(String(Number(r[2])));
          setD(String(Number(r[3])));
        }
      },
      default: "1969-07-20",
    },
    cal: { value: cal, set: (v: string) => (v === "julian" || v === "gregorian") && setCal(v), default: "gregorian" as Cal },
  });

  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: new Intl.DateTimeFormat(lang, { month: "long", timeZone: "UTC" }).format(Date.UTC(2001, i, 1)) })), [lang]);
  const wdName = (w: number) => new Intl.DateTimeFormat(lang, { weekday: "long", timeZone: "UTC" }).format(Date.UTC(2023, 0, 1 + w));

  const Y = Number(y),
    M = Number(m),
    D = Number(d);
  const julian = cal === "julian";
  const err = !Number.isInteger(Y) || Y < 1 || Y > 9999 ? t.badYear : !Number.isInteger(D) || D < 1 || D > monthDays(Y, M, julian) ? fmt(t.badDay, { max: monthDays(Y, M, julian) }) : null;

  const res = useMemo(() => {
    if (err) return null;
    const z = zeller(Y, M, D, julian);
    const wd = z.wd;
    const g = julian ? null : doomsday(Y, M, D);
    const ep = julian ? julianToJdn(Y, M, D) - 2440588 : epochDay(Y, M, D);
    return { wd, z, g, ep };
  }, [err, Y, M, D, julian]);

  const steps: StepLine[] = [];
  if (res?.g) {
    const g = res.g;
    steps.push({ title: fmt(t.s_anchor, { c: g.c * 100, wd: wdName(g.anchor) }), math: `(5 × (${g.c} mod 4) + 2) mod 7 = ${g.anchor}` });
    steps.push({ title: fmt(t.s_year, { yy: pad(g.yy) }), math: `⌊${g.yy}/12⌋ = ${g.q}, ${g.yy} mod 12 = ${g.r}, ⌊${g.r}/4⌋ = ${g.s}` });
    steps.push({ title: fmt(t.s_doomsday, { y: Y, wd: wdName(g.doomsday) }), math: `(${g.anchor} + ${g.q} + ${g.r} + ${g.s}) mod 7 = ${g.doomsday}` });
    steps.push({ title: fmt(t.s_ref, { ref: `${months[M - 1].label} ${g.ref}` }), note: t.s_refNote });
    steps.push({ title: fmt(t.s_count, { wd: wdName(g.wd) }), math: `(${g.doomsday} + ${D} - ${g.ref}) mod 7 = ${g.wd}` });
  }
  const zSteps: StepLine[] = [];
  if (res) {
    const z = res.z;
    zSteps.push({
      title: julian ? t.z_julian : t.z_gregorian,
      math: julian ? `h = (q + ⌊13(m+1)/5⌋ + K + ⌊K/4⌋ + 5 + 6J) mod 7` : `h = (q + ⌊13(m+1)/5⌋ + K + ⌊K/4⌋ + ⌊J/4⌋ + 5J) mod 7`,
      note: t.z_vars,
    });
    zSteps.push({ title: t.z_values, math: `q = ${D}, m = ${z.mm}, K = ${z.K}, J = ${z.J}` });
    zSteps.push({ title: fmt(t.z_result, { h: z.h, wd: wdName(z.wd) }), math: `(${D} + ${z.a} + ${z.K} + ${z.b} + ${z.cTerm}) mod 7 = ${z.h}`, note: t.z_hNote });
  }

  const diff = res && todayEpoch !== null ? res.ep - todayEpoch : null;
  const label = res ? `${months[M - 1].label} ${D}, ${Y}` : "";
  const nearby = res && !julian ? Array.from({ length: 11 }, (_, i) => Y - 5 + i).filter((yy) => yy >= 1 && yy <= 9999 && D <= monthDays(yy, M)) : [];

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Num className="w-20" label={t.day} value={d} onChange={setD} />
          <Field label={t.month} className="w-44">
            <Select aria-label={t.month} value={m} onChange={setM} options={months} />
          </Field>
          <Num className="w-28" label={t.year} value={y} onChange={setY} />
          <Button
            variant="secondary"
            onClick={() => {
              const n = new Date();
              setY(String(n.getFullYear()));
              setM(String(n.getMonth() + 1));
              setD(String(n.getDate()));
            }}
          >
            {t.today}
          </Button>
        </div>
        <Field label={t.calendar}>
          <Segmented<Cal>
            size="field"
            value={cal}
            onChange={setCal}
            options={[
              { value: "gregorian", label: t.gregorian },
              { value: "julian", label: t.julian },
            ]}
          />
        </Field>
        {julian && <p className="text-xs text-text-tertiary">{t.julianNote}</p>}
      </div>
      {err ? (
        <ErrorText msg={err} />
      ) : (
        res && (
          <>
            <ResultHero
              live
              label={label}
              value={wdName(res.wd)}
              sub={diff === null ? undefined : diff === 0 ? t.isToday : diff > 0 ? fmt(t.inDays, { n: diff.toLocaleString(lang) }) : fmt(t.daysAgo, { n: (-diff).toLocaleString(lang) })}
            />
            {res.g && <Steps title={t.doomsdayTitle} steps={steps} copy={stepsText(steps as { title: string; math?: string }[])} c={c} />}
            <Steps title={t.zellerTitle} steps={zSteps} copy={stepsText(zSteps as { title: string; math?: string }[])} c={c} />
            {nearby.length > 0 && (
              <DataTable
                title={fmt(t.nearby, { date: `${months[M - 1].label} ${D}` })}
                dense
                rows={nearby.map((yy) => ({ yy }))}
                rowKey={(r) => r.yy}
                rowClassName={(r) => (r.yy === Y ? "bg-brand-primary-light/40" : undefined)}
                columns={[
                  { header: t.year, mono: true, render: (r) => r.yy },
                  { header: t.weekday, render: (r) => wdName(weekdayOf(r.yy, M, D)) },
                ]}
              />
            )}
          </>
        )
      )}
    </div>
  );
}
