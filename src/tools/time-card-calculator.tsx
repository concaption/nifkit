"use client";
import { useEffect, useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { TimePicker } from "@/components/ui/DatePicker";
import { Check, CopyButton, DownloadButton, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { parseNum, safeGet, safeSet, toCsv } from "./_converters-2/num";
import { Num } from "./_converters-2/ui";

type Row = { day: string; inT: string; outT: string; brk: string };
const KEY = "nifkit:time-card";
const mins = (s: string) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(s);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

export default function TimeCardCalculator({ t, c }: ToolProps) {
  const days = [t.mon, t.tue, t.wed, t.thu, t.fri, t.sat, t.sun];
  const blank = (): Row[] => days.map((d, i) => ({ day: d, inT: i < 5 ? "09:00" : "", outT: i < 5 ? "17:30" : "", brk: i < 5 ? "30" : "" }));
  const [rows, setRows] = useState<Row[]>(blank);
  const [rate, setRate] = useState("20");
  const [cur, setCur] = useState("$");
  const [weekly, setWeekly] = useState("40");
  const [daily, setDaily] = useState("8");
  const [useDaily, setUseDaily] = useState(false);
  const [mult, setMult] = useState("1.5");
  const [view, setView] = useState<"hm" | "dec">("hm");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const s = JSON.parse(safeGet(KEY) ?? "null");
      if (s && Array.isArray(s.rows)) {
        setRows(s.rows);
        setRate(s.rate ?? "20");
        setCur(s.cur ?? "$");
        setWeekly(s.weekly ?? "40");
        setDaily(s.daily ?? "8");
        setUseDaily(!!s.useDaily);
        setMult(s.mult ?? "1.5");
      }
    } catch {
      /* ignore */
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded) safeSet(KEY, JSON.stringify({ rows, rate, cur, weekly, daily, useDaily, mult }));
  }, [loaded, rows, rate, cur, weekly, daily, useDaily, mult]);

  const set = (i: number, k: keyof Row, v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const hours = rows.map((r) => {
    const a = mins(r.inT),
      b = mins(r.outT);
    if (a == null || b == null) return { h: 0, overnight: false, bad: false };
    let span = b - a;
    const overnight = span < 0;
    if (overnight) span += 1440;
    const brk = parseNum(r.brk || "0");
    const net = span - (Number.isFinite(brk) ? brk : 0);
    return { h: Math.max(0, net) / 60, overnight, bad: net < 0 };
  });
  const total = hours.reduce((s, x) => s + x.h, 0);
  const D = parseNum(daily),
    W = parseNum(weekly),
    R = parseNum(rate),
    M = parseNum(mult);
  const dailyOT = useDaily && Number.isFinite(D) ? hours.reduce((s, x) => s + Math.max(0, x.h - D), 0) : 0;
  const regBeforeWeekly = total - dailyOT;
  const weeklyOT = Number.isFinite(W) ? Math.max(0, regBeforeWeekly - W) : 0;
  const ot = dailyOT + weeklyOT;
  const reg = total - ot;
  const pay = Number.isFinite(R) ? reg * R + ot * R * (Number.isFinite(M) ? M : 1) : NaN;

  const hm = (h: number) => {
    const m = Math.round(h * 60);
    return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
  };
  const showH = (h: number) => (view === "hm" ? hm(h) : h.toFixed(2));
  const money = (x: number) => (Number.isFinite(x) ? `${cur}${x.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "-");

  const csv = toCsv([
    [t.day, t.in, t.out, t.breakMin, t.hours, t.hoursDecimal],
    ...rows.map((r, i) => [r.day, r.inT, r.outT, r.brk, hm(hours[i].h), hours[i].h.toFixed(2)]),
    [t.total, "", "", "", hm(total), total.toFixed(2)],
    [t.regular, "", "", "", hm(reg), reg.toFixed(2)],
    [t.overtime, "", "", "", hm(ot), ot.toFixed(2)],
    [t.pay, "", "", "", "", Number.isFinite(pay) ? pay.toFixed(2) : ""],
  ]);
  const summary = fmt(t.summary, { total: showH(total), reg: showH(reg), ot: showH(ot), pay: money(pay) });

  return (
    <div className="space-y-4">
      <div className="panel grid items-end gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <Num label={t.rate} value={rate} onChange={setRate} prefix={cur || undefined} />
        <Num label={t.currency} value={cur} onChange={setCur} />
        <Num label={t.weeklyAfter} value={weekly} onChange={setWeekly} suffix="h" />
        <Num label={t.multiplier} value={mult} onChange={setMult} suffix="×" />
        <div className="sm:col-span-2 flex flex-wrap items-end gap-3">
          <Check label={t.dailyOT} v={useDaily} set={setUseDaily} />
          {useDaily && <Num className="w-28" ariaLabel={t.dailyAfter} value={daily} onChange={setDaily} suffix="h" />}
        </div>
      </div>

      <div className="panel p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <Segmented
            value={view}
            onChange={setView}
            label={t.format}
            options={[
              { value: "hm", label: "h:mm" },
              { value: "dec", label: t.decimalHours },
            ]}
          />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" onClick={() => setRows(blank())}>
              {t.reset}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setRows((r) => r.map((x) => ({ ...x, inT: "", outT: "", brk: "" })))}>
              {c.clear}
            </Button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-sm">
            <thead className="bg-surface-section text-text-secondary">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{t.day}</th>
                <th className="px-3 py-2 text-start font-medium">{t.in}</th>
                <th className="px-3 py-2 text-start font-medium">{t.out}</th>
                <th className="px-3 py-2 text-start font-medium">{t.breakMin}</th>
                <th className="px-3 py-2 text-end font-medium">{t.hours}</th>
                <th className="w-10 px-2 py-2">
                  <span className="sr-only">{c.remove}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-border">
                  <td className="px-3 py-2">
                    <input className="field w-28" value={r.day} onChange={(e) => set(i, "day", e.target.value)} aria-label={t.day} dir="auto" />
                  </td>
                  <td className="px-3 py-2">
                    <TimePicker size="sm" className="w-32" value={r.inT} onChange={(v) => set(i, "inT", v)} aria-label={`${r.day} ${t.in}`} />
                  </td>
                  <td className="px-3 py-2">
                    <TimePicker size="sm" className="w-32" value={r.outT} onChange={(v) => set(i, "outT", v)} aria-label={`${r.day} ${t.out}`} />
                  </td>
                  <td className="px-3 py-2">
                    <input inputMode="numeric" className="field w-20" value={r.brk} onChange={(e) => set(i, "brk", e.target.value)} aria-label={`${r.day} ${t.breakMin}`} dir="ltr" placeholder="0" />
                  </td>
                  <td className="px-3 py-2 text-end font-mono tabular-nums text-text-primary" dir="ltr">
                    {showH(hours[i].h)}
                    {hours[i].overnight && <div className="text-[11px] font-sans text-text-tertiary">{t.overnight}</div>}
                    {hours[i].bad && <div className="text-[11px] font-sans text-semantic-error">{t.breakTooLong}</div>}
                  </td>
                  <td className="px-2 py-2">
                    <IconButton label={c.remove} variant="danger" size="sm" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} disabled={rows.length <= 1}>
                      <Trash2 size={14} aria-hidden="true" />
                    </IconButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="border-t border-border px-4 py-3">
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setRows((r) => [...r, { day: fmt(t.dayN, { n: r.length + 1 }), inT: "", outT: "", brk: "" }])}>
            <Plus size={14} aria-hidden="true" />
            {t.addRow}
          </Button>
        </div>
      </div>

      <Stats>
        <Stat label={t.total} value={<span dir="ltr">{showH(total)}</span>} hint={view === "hm" ? fmt(t.decHint, { n: total.toFixed(2) }) : hm(total)} live />
        <Stat label={t.regular} value={<span dir="ltr">{showH(reg)}</span>} />
        <Stat label={t.overtime} value={<span dir="ltr">{showH(ot)}</span>} hint={ot > 0 && Number.isFinite(M) ? fmt(t.atRate, { m: M }) : undefined} />
        <Stat label={t.pay} value={<span dir="ltr">{money(pay)}</span>} hint={Number.isFinite(R) && ot > 0 ? fmt(t.payBreakdown, { reg: money(reg * R), ot: money(pay - reg * R) }) : undefined} />
      </Stats>
      <div className="flex flex-wrap gap-2">
        <CopyButton text={summary} c={c} size="md" />
        <DownloadButton data={csv} filename="time-card.csv" type="text/csv;charset=utf-8" c={c} size="md" label="CSV" />
      </div>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
