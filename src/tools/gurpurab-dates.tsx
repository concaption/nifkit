"use client";
// Gurpurab dates for a year in the calendars Sikhs follow, side by side without taking a side: the original
// Nanakshahi calendar (2003, fixed solar dates, three lunar observances), the SGPC calendar (lunar tithis
// reckoned at sunrise in Amritsar, sangrand-based Vaisakhi) and Mool Nanakshahi (everything fixed).
// Highlights the dates that differ, and exports .ics or CSV.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Download, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { Segmented, download, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { useAstro } from "./_faith/useAstro";
import { ICS_MIME, toIcs } from "./_faith/events";
import { DAY, isoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { dateLabel, num, pageLang, toCsv, weekdayName } from "./_faith/format";
import { observances, type Kind, type Observance } from "./_sikh/calendar";

type View = "compare" | "ns2003" | "sgpc" | "mool";
const MIN = 1900;
const MAX = 2199;
const TONE: Record<Kind, string> = {
  gurpurab: "bg-brand-primary/10 text-brand-primary",
  shaheedi: "bg-semantic-error/10 text-semantic-error",
  gurgaddi: "bg-semantic-success/10 text-semantic-success",
  "jor-mela": "bg-semantic-warning/10 text-semantic-warning",
  other: "bg-surface-section text-text-secondary",
};

export default function GurpurabDates({ t }: ToolProps) {
  const lang = pageLang();
  const { astro, error } = useAstro();
  const [year, setYear] = useState(2026);
  const [today, setToday] = useState(0);
  const [view, setView] = useState<View>("compare");
  useEffect(() => {
    const d = todayIn("Asia/Kolkata");
    setToday(d);
    setYear(ymdFromDay(d).y);
  }, []);
  const data = useMemo(() => {
    if (!astro) return null;
    return { ns2003: observances(astro, year, "ns2003"), sgpc: observances(astro, year, "sgpc"), mool: observances(astro, year, "mool") };
  }, [astro, year]);
  if (error) return <p className="panel text-sm text-semantic-error">{t.loadError}</p>;
  if (!data) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const name = (k: string) => t[`o_${k}`] ?? k;
  const sysName: Record<Exclude<View, "compare">, string> = { ns2003: t.sysNs2003, sgpc: t.sysSgpc, mool: t.sysMool };
  const exportList: Observance[] = view === "compare" ? [...data.ns2003, ...data.sgpc] : data[view];
  const ics = () =>
    toIcs(
      exportList.map((o) => ({ title: `${name(o.key)} (${sysName[o.system]})`, start: o.day, uid: `sikh-${o.system}-${o.key}-${isoDay(o.day)}@nifkit.com` })),
      fmt(t.icsName, { year }),
    );
  const csv = () => toCsv([["date", "weekday", "observance", "calendar", "kind", "reckoning"], ...exportList.map((o) => [isoDay(o.day), weekdayName(o.day, "en", "long"), name(o.key), sysName[o.system], o.kind, o.note === "lunar" ? "lunar (tithi at sunrise, Amritsar)" : "fixed solar"])]);
  const dateCell = (list: Observance[]) =>
    list.length ? (
      <span className="block">
        {list.map((o) => (
          <span key={o.day} className="block">
            {dateLabel(o.day, lang, "medium")} <span className="text-text-tertiary">{weekdayName(o.day, lang)}</span>
          </span>
        ))}
      </span>
    ) : (
      <span className="text-text-tertiary">{t.notComputed}</span>
    );

  // Compare rows: every observance key in either system, ordered by its earliest date.
  const keys = view === "compare" ? [...new Set([...data.ns2003, ...data.sgpc].sort((a, b) => a.day - b.day).map((o) => o.key))] : [];
  const kindOf = (k: string) => (data.ns2003.find((o) => o.key === k) ?? data.sgpc.find((o) => o.key === k))!.kind;
  const nextList = view === "compare" ? data.sgpc : data[view];
  const next = nextList.find((o) => o.day >= today);

  return (
    <div className="space-y-4">
      <section className="panel flex flex-wrap items-end gap-3" aria-label={t.input}>
        <div className="w-36">
          <NumberField label={t.year} value={year} min={MIN} max={MAX} onChange={(v) => v !== null && v >= MIN && v <= MAX && setYear(Math.round(v))} />
        </div>
        <Segmented
          label={t.calendar}
          showLabel
          value={view}
          onChange={setView}
          options={[
            { value: "compare", label: t.compare },
            { value: "ns2003", label: t.sysNs2003 },
            { value: "sgpc", label: t.sysSgpc },
            { value: "mool", label: t.sysMool },
          ]}
        />
        <div className="ms-auto flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(ics(), `gurpurab-${view}-${year}.ics`, ICS_MIME)}>
            <CalendarPlus size={15} aria-hidden="true" />
            {t.addToCalendar}
          </Button>
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(csv(), `gurpurab-${view}-${year}.csv`, "text/csv;charset=utf-8")}>
            <Download size={15} aria-hidden="true" />
            CSV
          </Button>
        </div>
      </section>
      {next && ymdFromDay(today).y === year && (
        <p className="panel text-sm text-text-primary" aria-live="polite">
          {fmt(t.nextUp, { name: name(next.key), date: dateLabel(next.day, lang, "full"), n: num(Math.round((next.day - today) / DAY), lang) })}
        </p>
      )}
      {view === "compare" ? (
        <section className="panel overflow-x-auto" aria-label={fmt(t.listTitle, { year })}>
          <table className="w-full min-w-[36rem] text-sm">
            <thead>
              <tr className="border-b border-border text-start text-xs text-text-tertiary">
                <th className="py-2 pe-3 text-start font-medium">{t.observance}</th>
                <th className="py-2 pe-3 text-start font-medium">{t.sysNs2003}</th>
                <th className="py-2 text-start font-medium">{t.sysSgpc}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {keys.map((k) => {
                const a = data.ns2003.filter((o) => o.key === k);
                const b = data.sgpc.filter((o) => o.key === k);
                const differ = a.length > 0 && b.length > 0 && a.map((o) => o.day).join() !== b.map((o) => o.day).join();
                return (
                  <tr key={k} className={cn(differ && "bg-semantic-warning/5")}>
                    <td className="py-2 pe-3 align-top">
                      <span className="text-text-primary">{name(k)}</span>
                      <span className={cn("ms-2 rounded-full px-2 py-0.5 text-xs", TONE[kindOf(k)])}>{t[`k_${kindOf(k)}`]}</span>
                      {differ && <span className="ms-2 text-xs text-semantic-warning">{t.differs}</span>}
                    </td>
                    <td className="py-2 pe-3 align-top text-text-primary">{dateCell(a)}</td>
                    <td className="py-2 align-top text-text-primary">{dateCell(b)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ) : (
        <section className="panel" aria-label={fmt(t.listTitle, { year })}>
          <ul className="divide-y divide-border">
            {data[view].map((o) => (
              <li key={`${o.key}-${o.day}`} className={cn("grid gap-1 py-3 sm:grid-cols-[11rem_minmax(0,1fr)_auto] sm:items-baseline sm:gap-4", o.day < today && "opacity-60")}>
                <span className="text-sm font-medium text-text-primary">
                  {dateLabel(o.day, lang, "medium")} · {weekdayName(o.day, lang)}
                </span>
                <span className="min-w-0 text-sm text-text-primary">
                  {name(o.key)}
                  <span className={cn("ms-2 rounded-full px-2 py-0.5 text-xs", TONE[o.kind])}>{t[`k_${o.kind}`]}</span>
                </span>
                <span className="text-xs text-text-tertiary">{o.note === "lunar" ? t.lunar : t.fixed}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {view !== "ns2003" && view !== "mool" && <Note icon={<Info size={15} />}>{t.sgpcPartial}</Note>}
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
