"use client";
// Name Day Calendar: whose name day it is today (or on any date) in Poland, Czechia, Slovakia, Hungary and
// Sweden, the coming week, and a reverse lookup from a name to its dates. Lists are loaded on demand from
// public/data/christian/name-days/<country>.json (compiled from Wikipedia, CC BY-SA 4.0, credited below).
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Gift } from "@/components/icons";
import { DatePicker } from "@/components/ui/DatePicker";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { CopyButton, Segmented, fmt, type ToolProps } from "./kit";
import { dateLabel, dtf, pageLang, weekdayName } from "./_faith/format";
import { DAY, dayFromYmd, isoDay, parseIsoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { Note, useJson, useStored } from "./_christian/ui";

type Entry = { m: string[]; o?: string[] };
type NameDays = { country: string; lang: string; source: string; sourceUrl: string; license: string; licenseUrl: string; notice: string; days: Record<string, Entry> };
const COUNTRIES = ["pl", "cz", "sk", "hu", "se"] as const;
type CC = (typeof COUNTRIES)[number];

const key = (day: number) => {
  const { m, d } = ymdFromDay(day);
  return `${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};
const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l");

export default function NameDayCalendar({ t, c }: ToolProps) {
  const lang = pageLang();
  const today = todayIn();
  const [cc, setCc] = useStored<CC>("nifkit:christian:nameday-country", "pl");
  const [day, setDay] = useState(today);
  const [q, setQ] = useState("");
  const { data, error, loading } = useJson<NameDays>(`/data/christian/name-days/${cc}.json`);
  const e = data?.days[key(day)];
  const names = e ? [...e.m, ...(e.o ?? [])] : [];
  const dayMonth = (d: number) => dtf(lang, { timeZone: "UTC", day: "numeric", month: "long" }).format(d);

  const hits = useMemo(() => {
    const k = fold(q.trim());
    if (!data || k.length < 2) return [];
    const y = ymdFromDay(today).y;
    const out: { name: string; day: number; main: boolean }[] = [];
    for (const [md, v] of Object.entries(data.days)) {
      const [m, d] = md.split("-").map(Number);
      for (const [list, main] of [[v.m, true], [v.o ?? [], false]] as const)
        for (const n of list) if (fold(n).startsWith(k)) out.push({ name: n, day: dayFromYmd(y, m, d), main });
    }
    return out.sort((a, b) => Number(fold(a.name) !== k) - Number(fold(b.name) !== k) || a.day - b.day).slice(0, 30);
  }, [q, data, today]);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="panel flex flex-wrap items-end gap-3">
        <Segmented label={t.country} showLabel value={cc} onChange={(v) => setCc(v)} options={COUNTRIES.map((k) => ({ value: k, label: t["country_" + k] }))} />
        <div className="flex items-end gap-2">
          <IconButton label={t.prevDay} onClick={() => setDay(day - DAY)}>
            <ChevronLeft size={18} className="rtl:rotate-180" />
          </IconButton>
          <DatePicker label={t.date} value={isoDay(day)} onChange={(v) => setDay(parseIsoDay(v) ?? today)} />
          <IconButton label={t.nextDay} onClick={() => setDay(day + DAY)}>
            <ChevronRight size={18} className="rtl:rotate-180" />
          </IconButton>
        </div>
      </div>

      <section className="panel space-y-3" aria-live="polite">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-text-tertiary">
              {day === today ? `${t.today} · ` : ""}
              {fmt(t.nameDaysIn, { date: dateLabel(day, lang, "full"), country: t["country_" + cc] })}
            </p>
            {loading && <p className="mt-2 text-sm text-text-tertiary">{t.loading}</p>}
            {error && <p className="mt-2 text-sm text-semantic-error">{t.loadError}</p>}
            {data && (
              <p lang={data.lang} className="mt-1 text-2xl font-semibold text-text-primary">
                {e?.m.length ? e.m.join(", ") : t.none}
              </p>
            )}
            {data && e?.o?.length ? (
              <p lang={data.lang} className="mt-1 text-sm text-text-secondary">
                {t.alsoNames}: {e.o.join(", ")}
              </p>
            ) : null}
          </div>
          {names.length > 0 && <CopyButton text={names.join(", ")} c={c} />}
        </div>
      </section>

      {data && (
        <section className="panel space-y-2" aria-label={t.comingWeek}>
          <h2 className="text-sm font-semibold text-text-primary">{t.comingWeek}</h2>
          <ul className="divide-y divide-border">
            {Array.from({ length: 7 }, (_, i) => day + (i + 1) * DAY).map((d) => (
              <li key={d}>
                <button type="button" onClick={() => setDay(d)} className="flex w-full items-baseline gap-3 py-2 text-start hover:text-brand-primary">
                  <span className="w-28 shrink-0 text-xs text-text-tertiary">
                    {weekdayName(d, lang, "short")} {dayMonth(d)}
                  </span>
                  <span lang={data.lang} className="min-w-0 text-sm text-text-primary">
                    {data.days[key(d)]?.m.join(", ") || t.none}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel space-y-3" aria-label={t.lookup}>
        <Input label={t.lookup} value={q} onChange={(ev) => setQ(ev.target.value)} placeholder={t.lookupPlaceholder} dir="auto" />
        {q.trim().length >= 2 && data && (
          <ul className="space-y-1 text-sm" aria-live="polite">
            {hits.length === 0 && <li className="text-text-tertiary">{fmt(t.noMatch, { country: t["country_" + cc] })}</li>}
            {hits.map((h) => (
              <li key={h.name + h.day}>
                <button type="button" onClick={() => setDay(h.day)} className="flex w-full flex-wrap items-baseline gap-x-3 py-1 text-start hover:text-brand-primary">
                  <Gift size={13} aria-hidden="true" className="text-text-tertiary" />
                  <span lang={data.lang} className={h.main ? "font-medium text-text-primary" : "text-text-primary"}>
                    {h.name}
                  </span>
                  <span className="text-xs text-text-tertiary">{dayMonth(h.day)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Note>{t["note_" + cc]}</Note>
      {data && (
        <p className="text-xs text-text-tertiary">
          {t.source}:{" "}
          <a href={data.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-brand-primary underline-offset-2 hover:underline">
            {data.source}
          </a>{" "}
          ·{" "}
          <a href={data.licenseUrl} target="_blank" rel="noopener noreferrer" className="text-brand-primary underline-offset-2 hover:underline" dir="ltr">
            {data.license}
          </a>{" "}
          · {t.adapted}
        </p>
      )}
    </div>
  );
}
