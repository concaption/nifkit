"use client";
// Ramadan timetable: Sehri (Fajr) and Iftar (Maghrib) for every day of Ramadan in a city, with Imsak,
// the other prayers and the fasting length; printable and as CSV. Uses the islamic pack's prayer-time
// maths (same methods and country defaults as Prayer Times) and the Umm al-Qura Hijri calendar.
import { useEffect, useMemo, useState } from "react";
import { Download, Info, Moon, Print } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { prayerTimes, type HighLat, type Times } from "./_islamic/astro";
import { METHOD_IDS, defaultAsr, defaultMethod, methodAngles, methodOf, type MethodId } from "./_islamic/methods";
import { PlacePicker, placeTx, usePlace } from "./_faith/place";
import { monthDays, toHijri, todayDay } from "./_islamic/hijri";
import { clock, dateLabel, num, pageLang, printTable, toCsv, weekdayName, type ClockMode } from "./_faith/format";

type S = { method: string; asr: "auto" | "standard" | "hanafi"; highLat: HighLat; clock: ClockMode; imsak: boolean; imsakMin: number; adj: number; all: boolean };
const DEF: S = { method: "auto", asr: "auto", highLat: "angle", clock: "auto", imsak: true, imsakMin: 10, adj: 0, all: false };

export default function RamadanTimetable({ t }: ToolProps) {
  const lang = pageLang();
  const { place, setCity, setPoint } = usePlace();
  const [s, set, reset, changed] = useStoredSettings("ramadan-timetable", DEF);
  const [today, setToday] = useState(0);
  const [year, setYear] = useState<number | null>(null);
  useEffect(() => {
    const d = todayDay();
    setToday(d);
    const h = toHijri(d, "islamic-umalqura");
    setYear(h.m > 9 ? h.y + 1 : h.y);
  }, []);
  const methodId = (s.method === "auto" ? defaultMethod(place?.cc ?? "") : s.method) as MethodId;
  const asr = s.asr === "auto" ? defaultAsr(place?.cc ?? "") : s.asr;
  const rows = useMemo(() => {
    if (!place || year === null) return [];
    const method = methodOf(methodId, 18, 17);
    return monthDays(year, 9, "islamic-umalqura", s.adj).map((day, i) => {
      const d = new Date(day);
      const tm: Times = prayerTimes(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), place.lat, place.lng, { method, asr, highLat: s.highLat, imsakMin: s.imsakMin, tune: {}, ramadan: true });
      return { n: i + 1, day, tm, fast: tm.maghrib - tm.fajr };
    });
  }, [place, year, methodId, asr, s.highLat, s.imsakMin, s.adj]);
  if (!place || year === null || !today) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const time = (ms: number) => clock(ms, place.tz, s.clock, lang);
  const hm = (ms: number) => (Number.isFinite(ms) ? fmt(t.hm, { h: num(Math.floor(ms / 3600000), lang), m: num(Math.round((ms % 3600000) / 60000), lang) }) : "-");
  const cols = [
    ...(s.imsak ? (["imsak"] as const) : []),
    "fajr" as const,
    ...(s.all ? (["sunrise", "dhuhr", "asr"] as const) : []),
    "maghrib" as const,
    ...(s.all ? (["isha"] as const) : []),
  ];
  const colLabel = (k: string) => (k === "fajr" ? t.sehri : k === "maghrib" ? t.iftar : t[k]);
  const head = [t.dayCol, t.dateCol, ...cols.map(colLabel), t.fastCol];
  const body = rows.map((r) => [num(r.n, lang), `${weekdayName(r.day, lang)} ${dateLabel(r.day, lang, "medium")}`, ...cols.map((k) => time(r.tm[k])), hm(r.fast)]);
  const country = place.cc ? new Intl.DisplayNames([lang, "en"], { type: "region" }).of(place.cc) : "";
  const title = fmt(t.title, { y: num(year, lang), city: place.name });
  const subtitle = `${place.name}${country ? `, ${country}` : ""} · ${t[`m_${methodId}`] ?? ""} · ${t.asr} ${asr === "hanafi" ? t.asrHanafi : t.asrStandard}`;
  const first = rows[0];
  const last = rows[rows.length - 1];
  const fasts = rows.map((r) => r.fast).filter(Number.isFinite);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <div className="panel space-y-3">
          <PlacePicker place={place} setCity={setCity} setPoint={setPoint} tx={placeTx(t)} locale={lang} />
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-40">
              <NumberField label={t.hijriYear} value={year} min={1400} max={1500} onChange={(v) => v !== null && setYear(Math.round(v))} suffix="AH" />
            </div>
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => printTable(title, subtitle, head, body, lang === "ar" || lang === "ur" ? "rtl" : "ltr")}>
              <Print size={15} aria-hidden="true" />
              {t.print}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="gap-1.5"
              onClick={() => download(toCsv([["day", "date", ...cols, "fasting_minutes"], ...rows.map((r) => [r.n, new Date(r.day).toISOString().slice(0, 10), ...cols.map((k) => clock(r.tm[k], place.tz, "24", "en-GB")), Math.round(r.fast / 60000)])]), `ramadan-${year}-${place.name.toLowerCase().replace(/\W+/g, "-")}.csv`, "text/csv;charset=utf-8")}
            >
              <Download size={15} aria-hidden="true" />
              CSV
            </Button>
          </div>
        </div>
        {first && last && (
          <Stats>
            <Stat label={t.starts} value={dateLabel(first.day, lang, "medium")} hint={t.startsHint} />
            <Stat label={t.eid} value={dateLabel(last.day + 86400000, lang, "medium")} hint={t.eidHint} />
            <Stat label={t.longest} value={hm(Math.max(...fasts))} />
            <Stat label={t.shortest} value={hm(Math.min(...fasts))} />
          </Stats>
        )}
        <section className="panel space-y-2" aria-label={title}>
          <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
          <p className="text-xs text-text-tertiary">{subtitle}</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[30rem] text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-text-tertiary">
                  {head.map((h) => (
                    <th key={h} scope="col" className="px-2 py-2 text-start font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.day} className={cn("border-b border-border last:border-0", r.day === today && "bg-brand-primary-light", r.n >= 21 && r.n % 2 === 1 && "font-medium")}>
                    {body[i].map((cell, k) => (
                      <td key={k} className={cn("px-2 py-1.5 tabular-nums", k === 0 ? "text-text-primary" : "text-text-secondary", (cols[k - 2] === "fajr" || cols[k - 2] === "maghrib") && "font-semibold text-text-primary")}>
                        {cell}
                        {k === 0 && r.n >= 21 && r.n % 2 === 1 && <Moon size={12} aria-label={t.oddNight} className="ms-1 inline text-brand-primary" />}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-text-tertiary">{t.oddNightHint}</p>
        </section>
        <Note icon={<Info size={15} />}>{t.sightingNote}</Note>
      </div>
      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.calculation}>
          <Select
            label={t.method}
            value={s.method}
            onChange={(v) => set({ method: v })}
            options={[{ value: "auto", label: fmt(t.methodAuto, { m: t[`m_${defaultMethod(place.cc)}`] }) }, ...METHOD_IDS.filter((m) => m !== "custom").map((m) => ({ value: m, label: t[`m_${m}`], description: methodAngles(m) }))]}
          />
          <Select
            label={t.asr}
            value={s.asr}
            onChange={(v) => set({ asr: v as S["asr"] })}
            options={[
              { value: "auto", label: t.asrAuto },
              { value: "standard", label: t.asrStandard, description: t.asrStandardHint },
              { value: "hanafi", label: t.asrHanafi, description: t.asrHanafiHint },
            ]}
            searchable={false}
          />
          <Select
            label={t.highLat}
            value={s.highLat}
            onChange={(v) => set({ highLat: v as HighLat })}
            options={[
              { value: "angle", label: t.hlAngle },
              { value: "middle", label: t.hlMiddle },
              { value: "seventh", label: t.hlSeventh },
              { value: "none", label: t.hlNone },
            ]}
            searchable={false}
          />
          <NumberField label={t.adj} hint={t.adjHint} value={s.adj} min={-2} max={2} onChange={(v) => set({ adj: Math.round(v ?? 0) })} />
        </Group>
        <Group title={t.columns}>
          <Toggle label={t.showImsak} hint={fmt(t.imsakHint, { n: s.imsakMin })} v={s.imsak} set={(v) => set({ imsak: v })} />
          {s.imsak && <NumberField label={t.imsakMinutes} value={s.imsakMin} min={0} max={30} onChange={(v) => set({ imsakMin: Math.round(v ?? 10) })} />}
          <Toggle label={t.showAll} v={s.all} set={(v) => set({ all: v })} />
          <Select
            label={t.clock}
            value={s.clock}
            onChange={(v) => set({ clock: v as ClockMode })}
            options={[
              { value: "auto", label: t.clockAuto },
              { value: "12", label: t.clock12 },
              { value: "24", label: t.clock24 },
            ]}
            searchable={false}
          />
        </Group>
      </SettingsPanel>
    </div>
  );
}
