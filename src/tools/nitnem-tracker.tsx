"use client";
// Nitnem tracker: a daily checklist of the Nitnem banis (Japji Sahib, Jaap Sahib, Tav-Prasad Savaiye,
// Chaupai Sahib and Anand Sahib in the morning, Rehras Sahib in the evening, Kirtan Sohila at night), with
// optional extra banis, the current and longest streak, a five-week view, CSV export and a JSON backup
// that can be restored on another device. Everything stays in this browser.
import { useEffect, useMemo, useState } from "react";
import { Download, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { DatePicker } from "@/components/ui/DatePicker";
import { cn } from "@/lib/utils";
import { Check, FileDrop, Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { useStoredSettings } from "./_pdf-3/settings";
import { DAY, isoDay, parseIsoDay, todayIn } from "./_faith/zone";
import { dateLabel, num, pageLang, toCsv, weekdayName } from "./_faith/format";
import { GURMUKHI_FONT, useGurmukhiFont } from "./_sikh/font";

type Time = "morning" | "evening" | "night";
const BANIS: { key: string; pa: string; time: Time; core: boolean }[] = [
  { key: "japji", pa: "ਜਪੁ ਜੀ ਸਾਹਿਬ", time: "morning", core: true },
  { key: "jaap", pa: "ਜਾਪੁ ਸਾਹਿਬ", time: "morning", core: true },
  { key: "savaiye", pa: "ਤ੍ਵ ਪ੍ਰਸਾਦਿ ਸਵਯੇ", time: "morning", core: true },
  { key: "chaupai", pa: "ਚੌਪਈ ਸਾਹਿਬ", time: "morning", core: true },
  { key: "anand", pa: "ਅਨੰਦੁ ਸਾਹਿਬ", time: "morning", core: true },
  { key: "sukhmani", pa: "ਸੁਖਮਨੀ ਸਾਹਿਬ", time: "morning", core: false },
  { key: "asaDiVar", pa: "ਆਸਾ ਦੀ ਵਾਰ", time: "morning", core: false },
  { key: "rehras", pa: "ਰਹਰਾਸਿ ਸਾਹਿਬ", time: "evening", core: true },
  { key: "sohila", pa: "ਕੀਰਤਨ ਸੋਹਿਲਾ", time: "night", core: true },
  { key: "ardas", pa: "ਅਰਦਾਸ", time: "night", core: false },
];
const LOG_KEY = "nifkit:nitnem-tracker:log";
type Log = Record<string, string[]>;

export default function NitnemTracker({ t, c }: ToolProps) {
  useGurmukhiFont();
  const lang = pageLang();
  const [s, update] = useStoredSettings("nitnem-tracker", { sukhmani: false, asaDiVar: false, ardas: false });
  const [log, setLog] = useState<Log>({});
  const [today, setToday] = useState(0);
  const [day, setDay] = useState(0);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    const d = todayIn();
    setToday(d);
    setDay(d);
    try {
      const raw = localStorage.getItem(LOG_KEY);
      if (raw) setLog(JSON.parse(raw) as Log);
    } catch {
      /* storage blocked */
    }
  }, []);
  const save = (next: Log) => {
    setLog(next);
    try {
      localStorage.setItem(LOG_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };
  const enabled = BANIS.filter((b) => b.core || s[b.key as keyof typeof s]);
  const complete = (d: number) => {
    const l = log[isoDay(d)] ?? [];
    return enabled.every((b) => l.includes(b.key));
  };
  const stats = useMemo(() => {
    if (!today) return { cur: 0, best: 0, days: 0 };
    let cur = 0;
    let d = complete(today) ? today : today - DAY;
    while (complete(d)) (cur++, (d -= DAY));
    const keys = Object.keys(log)
      .map(parseIsoDay)
      .filter((x): x is number => x !== null)
      .sort((a, b) => a - b);
    let best = 0;
    let run = 0;
    let prev = -Infinity;
    let days = 0;
    for (const k of keys) {
      if (!complete(k)) {
        run = 0;
        prev = -Infinity;
        continue;
      }
      days++;
      run = k - prev === DAY ? run + 1 : 1;
      prev = k;
      best = Math.max(best, run);
    }
    return { cur, best, days };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [log, today, s]);
  if (!day) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const key = isoDay(day);
  const done = log[key] ?? [];
  const toggle = (b: string, v: boolean) => {
    const list = v ? [...new Set([...done, b])] : done.filter((x) => x !== b);
    const next = { ...log };
    if (list.length) next[key] = list;
    else delete next[key];
    save(next);
  };
  const doneCount = enabled.filter((b) => done.includes(b.key)).length;
  const weeks = Array.from({ length: 35 }, (_, i) => today - (34 - i) * DAY);
  const csv = () =>
    toCsv([
      ["date", ...BANIS.map((b) => b.key), "complete"],
      ...Object.keys(log)
        .sort()
        .map((k) => [k, ...BANIS.map((b) => (log[k].includes(b.key) ? 1 : 0)), complete(parseIsoDay(k)!) ? 1 : 0]),
    ]);
  const restore = async (files: File[]) => {
    try {
      const data = JSON.parse(await files[0].text()) as { app?: string; log?: Log };
      if (data.app !== "nitnem-tracker" || !data.log || typeof data.log !== "object") throw new Error();
      const merged: Log = { ...log };
      for (const [k, v] of Object.entries(data.log)) if (parseIsoDay(k) !== null && Array.isArray(v)) merged[k] = [...new Set([...(merged[k] ?? []), ...v.filter((x) => BANIS.some((b) => b.key === x))])];
      save(merged);
      setMsg(fmt(t.restored, { n: num(Object.keys(data.log).length, lang) }));
    } catch {
      setMsg(t.badBackup);
    }
  };

  return (
    <div className="space-y-4">
      <section className="panel space-y-4" aria-label={t.checklist}>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-48">
            <DatePicker label={t.date} value={key} onChange={(v: string) => {
              const d = parseIsoDay(v);
              if (d !== null && d <= today) setDay(d);
            }} />
          </div>
          <p className="pb-2 text-sm text-text-secondary" aria-live="polite">
            {fmt(t.progress, { done: num(doneCount, lang), total: num(enabled.length, lang) })}
          </p>
        </div>
        {(["morning", "evening", "night"] as Time[]).map((time) => (
          <fieldset key={time} className="space-y-2">
            <legend className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">{t[`time_${time}`]}</legend>
            {enabled
              .filter((b) => b.time === time)
              .map((b) => (
                <label key={b.key} className={cn("flex cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2", done.includes(b.key) && "bg-semantic-success/5")}>
                  <Checkbox wrapper="span" checked={done.includes(b.key)} onChange={(v) => toggle(b.key, v)} />
                  <span className="text-sm text-text-primary">{t[`b_${b.key}`]}</span>
                  <span lang="pa" className="ms-auto text-base text-text-secondary" style={{ fontFamily: GURMUKHI_FONT }}>
                    {b.pa}
                  </span>
                </label>
              ))}
          </fieldset>
        ))}
      </section>

      <section className="panel space-y-3" aria-label={t.statsTitle}>
        <Stats>
          <Stat label={t.streak} value={num(stats.cur, lang)} live />
          <Stat label={t.best} value={num(stats.best, lang)} />
          <Stat label={t.completeDays} value={num(stats.days, lang)} />
        </Stats>
        <div className="grid grid-cols-7 gap-1.5" role="list" aria-label={t.last5Weeks}>
          {weeks.map((d) => {
            const l = log[isoDay(d)] ?? [];
            const n = enabled.filter((b) => l.includes(b.key)).length;
            const full = n === enabled.length;
            return (
              <div
                key={d}
                role="listitem"
                title={`${dateLabel(d, lang, "medium")}: ${num(n, lang)}/${num(enabled.length, lang)}`}
                className={cn("flex h-9 flex-col items-center justify-center rounded-md text-[11px]", full ? "bg-semantic-success text-semantic-success-foreground" : n ? "bg-semantic-success/25 text-text-primary" : "bg-surface-section text-text-tertiary", d === day && "ring-2 ring-brand-primary")}
              >
                <span>{weekdayName(d, lang, "narrow")}</span>
                <span>{num(Number(isoDay(d).slice(8)), lang)}</span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="panel space-y-3" aria-label={t.settings}>
        <h2 className="text-sm font-semibold text-text-primary">{t.extras}</h2>
        <div className="flex flex-wrap gap-4">
          <Check label={t.b_sukhmani} v={s.sukhmani} set={(v) => update({ sukhmani: v })} />
          <Check label={t.b_asaDiVar} v={s.asaDiVar} set={(v) => update({ asaDiVar: v })} />
          <Check label={t.b_ardas} v={s.ardas} set={(v) => update({ ardas: v })} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(csv(), "nitnem.csv", "text/csv;charset=utf-8")}>
            <Download size={15} aria-hidden="true" />
            CSV
          </Button>
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(JSON.stringify({ app: "nitnem-tracker", version: 1, log }, null, 1), "nitnem-backup.json", "application/json")}>
            <Download size={15} aria-hidden="true" />
            {t.backup}
          </Button>
        </div>
        <FileDrop accept=".json,application/json" onFiles={restore} c={c} hint={t.restoreHint} compact />
        {msg && (
          <p className="text-sm text-text-secondary" aria-live="polite">
            {msg}
          </p>
        )}
      </section>
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
