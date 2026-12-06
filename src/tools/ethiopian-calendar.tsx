"use client";
// Ethiopian and Coptic calendar: today's date (13 months, Ge'ez or Coptic names), the Ethiopian clock,
// a month grid, the year's Orthodox feasts and fasts (Enkutatash, Meskel, Genna, Timket, Fasika...) with
// .ics export, and a two-way converter. Pure arithmetic; nothing is sent anywhere.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Clock, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Segmented, download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Note } from "./_pdf-3/ui";
import { useNow } from "./_utilities-2/hooks";
import { CalendarGrid, type GridDay } from "./_faith/CalendarGrid";
import { ICS_MIME, toIcs } from "./_faith/events";
import { dateLabel, num, pageLang, weekdayName } from "./_faith/format";
import { DAY, isoDay, parseIsoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { COPTIC_MONTHS, ETH_MONTHS, ETH_WEEKDAYS, ethiopianClock, feastsInYear, fromEth, monthDays, toEth, type EDate, type EthCal } from "./_faith-misc/ethiopic";

export default function EthiopianCalendar({ t }: ToolProps) {
  const lang = pageLang();
  const [s, set] = useStoredSettings<{ cal: EthCal }>("ethiopian-calendar", { cal: "ethiopic" });
  const now = useNow(15000);
  const [today, setToday] = useState<number | null>(null);
  const [view, setView] = useState<{ y: number; m: number } | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [gy, setGy] = useState<number | null>(null);
  useEffect(() => {
    const d = todayIn();
    setToday(d);
    setGy(new Date(d).getUTCFullYear());
    setSel(d);
  }, []);
  useEffect(() => {
    if (today !== null) {
      const e = toEth(s.cal, today);
      setView({ y: e.y, m: e.m });
    }
  }, [today, s.cal]);
  const feasts = useMemo(() => (gy === null ? [] : feastsInYear(gy, s.cal)), [gy, s.cal]);
  const viewFeasts = useMemo(() => {
    if (!view) return [];
    const a = fromEth(s.cal, { y: view.y, m: view.m, d: 1 })!;
    const yA = new Date(a).getUTCFullYear();
    return [...feastsInYear(yA, s.cal), ...feastsInYear(yA + 1, s.cal)];
  }, [view, s.cal]);
  if (today === null || !view || gy === null) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const eth = s.cal === "ethiopic";
  const mName = (m: number) => (eth ? ETH_MONTHS[m - 1][1] : COPTIC_MONTHS[m - 1][0]);
  const mNative = (m: number) => (eth ? ETH_MONTHS[m - 1][0] : COPTIC_MONTHS[m - 1][1]);
  const eraLabel = (y: number) => fmt(eth ? t.yearEth : t.yearAM, { y: num(y, lang) });
  const dl = (e: EDate) => `${num(e.d, lang)} ${mName(e.m)} ${eraLabel(e.y)}`;
  const te = toEth(s.cal, today);
  const clk = now ? ethiopianClock(now.getHours(), now.getMinutes()) : null;
  const len = monthDays(view.y, view.m);
  const start = fromEth(s.cal, { y: view.y, m: view.m, d: 1 })!;
  const on = (day: number) => viewFeasts.filter((f) => day >= f.day && day < f.day + (f.f.fast ? 1 : f.f.days ?? 1) * DAY);
  const days: GridDay[] = Array.from({ length: len }, (_, i) => {
    const day = start + i * DAY;
    const fs = on(day);
    const g = ymdFromDay(day);
    return { day, label: num(i + 1, lang), sub: `${num(g.d, lang)} ${new Intl.DateTimeFormat(lang, { timeZone: "UTC", month: "short" }).format(day)}`, dots: fs.map((f) => (f.f.fast ? "muted" : "brand")), title: fs.map((f) => t[`f_${f.f.key}`]).join(", ") || undefined, accent: fs.some((f) => !f.f.fast) };
  });
  const step = (n: number) => {
    let { y, m } = view;
    m += n;
    if (m < 1) (y -= 1), (m = 13);
    if (m > 13) (y += 1), (m = 1);
    setView({ y, m });
  };
  const ics = () => toIcs(feasts.map((f) => ({ title: t[`f_${f.f.key}`], start: f.day, days: f.f.days ?? 1, description: t.icsNote, uid: `${s.cal}-${f.f.key}-${gy}@nifkit.com` })), `${t.icsName} ${gy}`);
  const selE = sel !== null ? toEth(s.cal, sel) : null;

  return (
    <div className="space-y-4">
      <div className="flex justify-center">
        <Segmented
          label={t.calendar}
          value={s.cal}
          onChange={(v) => set({ cal: v })}
          options={[
            { value: "ethiopic", label: t.ethiopic },
            { value: "coptic", label: t.coptic },
          ]}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="panel space-y-1" aria-label={t.todayTitle} aria-live="polite">
          <p className="text-sm text-text-secondary">
            {weekdayName(today, lang, "long")}, {dateLabel(today, lang, "long")}
          </p>
          <p className="text-2xl font-semibold text-text-primary">{dl(te)}</p>
          <p lang={eth ? "am" : "ar"} dir={eth ? "ltr" : "rtl"} className="text-lg text-text-secondary">
            {eth ? `${ETH_WEEKDAYS[ymdFromDay(today).wd][0]} · ${mNative(te.m)}` : mNative(te.m)}
          </p>
          <p className="text-xs text-text-tertiary">{fmt(t.monthOf, { m: num(te.m, lang) })}</p>
        </section>
        {eth && (
          <section className="panel space-y-1" aria-label={t.clock}>
            <p className="flex items-center gap-1.5 text-sm font-semibold text-text-primary">
              <Clock size={15} aria-hidden="true" />
              {t.clock}
            </p>
            <p className="text-3xl font-semibold tabular-nums text-text-primary">{clk ? `${clk.hour}:${String(clk.min).padStart(2, "0")}` : "-"}</p>
            <p className="text-sm text-text-secondary">{clk ? (clk.night ? t.night : t.day) : ""}</p>
            <p className="text-xs text-text-tertiary">{t.clockHint}</p>
          </section>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <CalendarGrid
          title={`${mName(view.m)} ${num(view.y, lang)}`}
          subtitle={`${mNative(view.m)} · ${dateLabel(start, lang, "medium")} - ${dateLabel(start + (len - 1) * DAY, lang, "medium")}`}
          days={days}
          lang={lang}
          weekStart={0}
          today={today}
          selected={sel}
          onSelect={setSel}
          onPrev={() => step(-1)}
          onNext={() => step(1)}
          onToday={() => {
            setView({ y: te.y, m: te.m });
            setSel(today);
          }}
          labels={{ prev: t.prev, next: t.next, today: t.today }}
        >
          {sel !== null && selE && (
            <div className="space-y-1">
              <p className="font-medium text-text-primary">
                {weekdayName(sel, lang, "long")}, {dateLabel(sel, lang, "long")}
              </p>
              <p className="text-text-secondary">{dl(selE)}</p>
              {on(sel).map((f) => (
                <p key={f.f.key} className="text-brand-primary">
                  {t[`f_${f.f.key}`]}
                </p>
              ))}
            </div>
          )}
        </CalendarGrid>

        <section className="panel space-y-3" aria-label={t.feasts}>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="w-32">
              <NumberField label={t.year} value={gy} min={1900} max={2200} onChange={(v) => v !== null && setGy(Math.round(v))} />
            </div>
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(ics(), `${s.cal}-feasts-${gy}.ics`, ICS_MIME)}>
              <CalendarPlus size={15} aria-hidden="true" />
              {t.addToCalendar}
            </Button>
          </div>
          <ul className="divide-y divide-border">
            {feasts.map((f) => (
              <li key={`${f.f.key}-${f.day}`} className={cn("flex flex-wrap items-baseline justify-between gap-2 py-2", f.day + (f.f.days ?? 1) * DAY <= today && "opacity-60")}>
                <span className={cn("text-sm text-text-primary", !f.f.fast && "font-medium")}>{t[`f_${f.f.key}`]}</span>
                <span className="text-sm tabular-nums text-text-secondary">
                  {weekdayName(f.day, lang)} {dateLabel(f.day, lang, "medium")}
                  {f.f.days && f.f.days > 1 ? ` - ${dateLabel(f.day + (f.f.days - 1) * DAY, lang, "medium")}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <Converter t={t} lang={lang} cal={s.cal} dl={dl} mName={mName} />
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}

function Converter({ t, lang, cal, dl, mName }: { t: Record<string, string>; lang: string; cal: EthCal; dl: (e: EDate) => string; mName: (m: number) => string }) {
  const [mode, setMode] = useState<"g2e" | "e2g">("g2e");
  const [g, setG] = useState("");
  const [e, setE] = useState<EDate | null>(null);
  useEffect(() => {
    const d = todayIn();
    setG(isoDay(d));
    setE(toEth(cal, d));
  }, [cal]);
  if (!e) return null;
  const gd = parseIsoDay(g);
  const back = fromEth(cal, e);
  return (
    <section className="panel space-y-3" aria-label={t.convert}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text-primary">{t.convert}</h2>
        <Segmented
          label={t.convert}
          value={mode}
          onChange={setMode}
          options={[
            { value: "g2e", label: t.g2e },
            { value: "e2g", label: t.e2g },
          ]}
        />
      </div>
      {mode === "g2e" ? (
        <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
          <DatePicker label={t.gregorian} value={g} onChange={setG} />
          <p className="text-lg font-semibold text-text-primary" aria-live="polite">
            {gd !== null ? dl(toEth(cal, gd)) : ""}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <NumberField label={t.yearLocal} value={e.y} min={1} max={9999} onChange={(v) => setE({ ...e, y: Math.round(v ?? 1) })} />
            <Select label={t.month} value={String(e.m)} onChange={(v) => setE({ ...e, m: +v, d: Math.min(e.d, monthDays(e.y, +v)) })} options={Array.from({ length: 13 }, (_, i) => ({ value: String(i + 1), label: `${i + 1}. ${mName(i + 1)}` }))} />
            <NumberField label={t.dayLabel} value={e.d} min={1} max={monthDays(e.y, e.m)} onChange={(v) => setE({ ...e, d: Math.round(v ?? 1) })} />
          </div>
          <p className="text-lg font-semibold text-text-primary" aria-live="polite">
            {back !== null ? `${weekdayName(back, lang, "long")}, ${dateLabel(back, lang, "long")}` : t.noSuchDay}
          </p>
        </div>
      )}
    </section>
  );
}
