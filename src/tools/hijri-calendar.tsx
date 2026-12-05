"use client";
// Hijri calendar: today's Islamic date, a month grid with Gregorian dates, a two-way converter,
// upcoming Islamic days and age in Hijri years. Umm al-Qura by default, with a +-2 day adjustment for
// local moon sighting. Everything runs on the device.
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { DateInput } from "./_utilities-2/ui";
import { DAY, EVENTS, addMonths, fromHijri, hijriDiff, monthDays, toHijri, todayDay, type HDate, type HijriCal } from "./_islamic/hijri";
import { gregLabel, hijriLabel, num, pageLang, weekday } from "./_islamic/format";

type Tab = "calendar" | "convert" | "events" | "age";
type Settings = { cal: HijriCal; adj: string; week: "auto" | "6" | "0" | "1"; greg: boolean };
const DEFAULTS: Settings = { cal: "islamic-umalqura", adj: "0", week: "auto", greg: true };

const iso = (day: number) => new Date(day).toISOString().slice(0, 10);
const fromIso = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
};

/** First day of the week for a language (Intl.Locale weekInfo where available). */
function weekStart(lang: string): number {
  try {
    const loc = new Intl.Locale(lang) as Intl.Locale & { weekInfo?: { firstDay: number }; getWeekInfo?: () => { firstDay: number } };
    const fd = loc.getWeekInfo?.().firstDay ?? loc.weekInfo?.firstDay;
    if (fd) return fd % 7;
  } catch {
    /* old browser */
  }
  return ["ar", "ur", "fa"].includes(lang) ? 6 : 1;
}

export default function HijriCalendar({ t, c }: ToolProps) {
  const lang = pageLang();
  const [s, set, reset, changed] = useStoredSettings("hijri-calendar", DEFAULTS);
  const adj = Number(s.adj) || 0;
  const [today, setToday] = useState<number | null>(null);
  useEffect(() => setToday(todayDay()), []);
  const [tab, setTab] = useState<Tab>("calendar");

  if (today === null) return <div className="panel h-72 skeleton" aria-busy="true" />;
  const h = toHijri(today, s.cal, adj);
  const todayText = `${weekday(today, lang, "long")}, ${hijriLabel(h, t, lang)}`;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <section aria-label={t.today} className="panel flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-text-secondary">{t.todayIs}</p>
            <p className="mt-1 text-2xl font-semibold text-text-primary sm:text-3xl" aria-live="polite">
              {todayText}
            </p>
            <p className="mt-1 text-sm text-text-secondary">{gregLabel(today, lang, "full")}</p>
          </div>
          <CopyButton text={`${todayText} (${gregLabel(today, lang, "long")})`} c={c} />
        </section>

        <Segmented
          label={t.view}
          value={tab}
          onChange={setTab}
          options={[
            { value: "calendar", label: t.tabCalendar },
            { value: "convert", label: t.tabConvert },
            { value: "events", label: t.tabEvents },
            { value: "age", label: t.tabAge },
          ]}
        />

        {tab === "calendar" && <MonthGrid t={t} lang={lang} today={today} cal={s.cal} adj={adj} week={s.week === "auto" ? weekStart(lang) : +s.week} greg={s.greg} />}
        {tab === "convert" && <Convert t={t} c={c} lang={lang} today={today} cal={s.cal} adj={adj} />}
        {tab === "events" && <Events t={t} lang={lang} today={today} cal={s.cal} adj={adj} />}
        {tab === "age" && <Age t={t} lang={lang} today={today} cal={s.cal} adj={adj} />}
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.calendarGroup}>
          <Select
            label={t.calendarType}
            value={s.cal}
            onChange={(v) => set({ cal: v as HijriCal })}
            options={[
              { value: "islamic-umalqura", label: t.calUmmAlQura, description: t.calUmmAlQuraHint },
              { value: "islamic-civil", label: t.calCivil, description: t.calCivilHint },
              { value: "islamic-tbla", label: t.calTabular, description: t.calTabularHint },
            ]}
          />
          <div className="space-y-1.5">
            <span className="label">{t.adjust}</span>
            <Segmented
              label={t.adjust}
              value={s.adj}
              onChange={(v) => set({ adj: v })}
              options={["-2", "-1", "0", "1", "2"].map((v) => ({ value: v, label: v === "0" ? "0" : `${+v > 0 ? "+" : ""}${v}` }))}
            />
            <p className="text-xs text-text-tertiary">{t.adjustHint}</p>
          </div>
        </Group>
        <Group title={t.display}>
          <Select
            label={t.weekStarts}
            value={s.week}
            onChange={(v) => set({ week: v as Settings["week"] })}
            options={[
              { value: "auto", label: t.auto },
              { value: "6", label: weekday(Date.UTC(2026, 0, 3), lang, "long") },
              { value: "0", label: weekday(Date.UTC(2026, 0, 4), lang, "long") },
              { value: "1", label: weekday(Date.UTC(2026, 0, 5), lang, "long") },
            ]}
          />
          <Toggle label={t.showGregorian} v={s.greg} set={(v) => set({ greg: v })} />
        </Group>
      </SettingsPanel>
    </div>
  );
}

type P = { t: Record<string, string>; lang: string; today: number; cal: HijriCal; adj: number };

function eventOn(hd: HDate) {
  return EVENTS.find((e) => e.m === hd.m && hd.d >= e.d && hd.d < e.d + (e.days ?? 1));
}

function MonthGrid({ t, lang, today, cal, adj, week, greg }: P & { week: number; greg: boolean }) {
  const th = toHijri(today, cal, adj);
  const [ym, setYm] = useState({ y: th.y, m: th.m });
  const [sel, setSel] = useState<number>(today);
  const days = useMemo(() => monthDays(ym.y, ym.m, cal, adj), [ym, cal, adj]);
  if (!days.length) return null;
  const lead = (new Date(days[0]).getUTCDay() - week + 7) % 7;
  const heads = Array.from({ length: 7 }, (_, i) => weekday(Date.UTC(2026, 0, 4 + ((week + i) % 7)), lang, "short")); // 4 Jan 2026 is a Sunday
  const gSpan = (() => {
    const a = new Intl.DateTimeFormat(lang, { timeZone: "UTC", month: "short" }).format(days[0]);
    const b = new Intl.DateTimeFormat(lang, { timeZone: "UTC", month: "short", year: "numeric" }).format(days[days.length - 1]);
    return `${a} - ${b}`;
  })();
  const go = (n: number) => setYm((v) => addMonths(v.y, v.m, n));
  const selH = toHijri(sel, cal, adj);
  const selEvent = eventOn(selH);
  return (
    <section aria-label={t.tabCalendar} className="panel space-y-3">
      <div className="flex items-center justify-between gap-2">
        <IconButton label={t.prevMonth} onClick={() => go(-1)}>
          <ChevronLeft size={18} className="rtl:rotate-180" />
        </IconButton>
        <div className="text-center">
          <h2 className="text-lg font-semibold text-text-primary">
            {t[`hm${ym.m}`]} {num(ym.y, lang)}
          </h2>
          <p className="text-xs text-text-tertiary">{gSpan}</p>
        </div>
        <IconButton label={t.nextMonth} onClick={() => go(1)}>
          <ChevronRight size={18} className="rtl:rotate-180" />
        </IconButton>
      </div>
      {(ym.y !== th.y || ym.m !== th.m) && (
        <div className="text-center">
          <Button type="button" size="sm" variant="ghost" onClick={() => (setYm({ y: th.y, m: th.m }), setSel(today))}>
            {t.today}
          </Button>
        </div>
      )}
      <div className="grid grid-cols-7 gap-1 text-center" role="grid" aria-label={`${t[`hm${ym.m}`]} ${ym.y}`}>
        {heads.map((w, i) => (
          <div key={i} className="pb-1 text-xs font-medium text-text-tertiary" role="columnheader">
            {w}
          </div>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <div key={`e${i}`} />
        ))}
        {days.map((d, i) => {
          const hd = { y: ym.y, m: ym.m, d: i + 1 };
          const ev = eventOn(hd);
          const g = new Date(d);
          return (
            <button
              key={d}
              type="button"
              role="gridcell"
              aria-selected={d === sel}
              aria-current={d === today ? "date" : undefined}
              title={ev ? t[ev.key] : undefined}
              onClick={() => setSel(d)}
              className={cn(
                "relative flex min-h-12 flex-col items-center justify-center rounded-lg border border-transparent py-1 transition-colors hover:bg-surface-section focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary sm:min-h-14",
                d === today && "border-brand-primary",
                d === sel && "bg-brand-primary/10",
                g.getUTCDay() === 5 && "text-brand-primary",
              )}
            >
              <span className={cn("text-base font-semibold sm:text-lg", g.getUTCDay() !== 5 && "text-text-primary")}>{num(i + 1, lang)}</span>
              {greg && (
                <span className="text-[10px] leading-tight text-text-tertiary sm:text-[11px]">
                  {num(g.getUTCDate(), lang)}
                  {g.getUTCDate() === 1 || i === 0 ? ` ${new Intl.DateTimeFormat(lang, { timeZone: "UTC", month: "short" }).format(d)}` : ""}
                </span>
              )}
              {ev && <span className="absolute top-1 end-1 h-1.5 w-1.5 rounded-full bg-semantic-success" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <div className="rounded-xl bg-surface-section p-3 text-sm" aria-live="polite">
        <p className="font-medium text-text-primary">
          {weekday(sel, lang, "long")}, {hijriLabel(selH, t, lang)}
        </p>
        <p className="text-text-secondary">{gregLabel(sel, lang, "long")}</p>
        {selEvent && <p className="mt-1 font-medium text-semantic-success">{t[selEvent.key]}</p>}
      </div>
    </section>
  );
}

function Convert({ t, c, lang, today, cal, adj }: P & { c: Record<string, string> }) {
  const th = toHijri(today, cal, adj);
  const [g, setG] = useState(iso(today));
  const [hy, setHy] = useState(String(th.y));
  const [hm, setHm] = useState(String(th.m));
  const [hd, setHd] = useState(String(th.d));
  const gDay = fromIso(g);
  const gRes = gDay !== null ? toHijri(gDay, cal, adj) : null;
  const hRes = (() => {
    const y = parseInt(hy, 10);
    if (!(y >= 1 && y <= 1600)) return null;
    return fromHijri({ y, m: +hm, d: +hd }, cal, adj);
  })();
  const gText = gRes && gDay !== null ? `${weekday(gDay, lang, "long")}, ${hijriLabel(gRes, t, lang)}` : "";
  const hText = hRes !== null ? gregLabel(hRes, lang, "full") : "";
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section aria-label={t.gregToHijri} className="panel space-y-3">
        <h2 className="text-sm font-semibold text-text-primary">{t.gregToHijri}</h2>
        <DateInput label={t.gregDate} value={g} onChange={setG} />
        <div className="min-h-16 rounded-xl bg-surface-section p-3" aria-live="polite">
          {gText ? (
            <>
              <p className="text-lg font-semibold text-text-primary">{gText}</p>
              <p className="text-xs text-text-tertiary" dir="ltr">
                {gRes!.d}/{gRes!.m}/{gRes!.y}
              </p>
            </>
          ) : (
            <p className="text-sm text-text-tertiary">{t.pickDate}</p>
          )}
        </div>
        {gText && <CopyButton text={gText} c={c} />}
      </section>
      <section aria-label={t.hijriToGreg} className="panel space-y-3">
        <h2 className="text-sm font-semibold text-text-primary">{t.hijriToGreg}</h2>
        <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_5.5rem] gap-2">
          <Select label={t.day} value={hd} onChange={setHd} options={Array.from({ length: 30 }, (_, i) => ({ value: String(i + 1), label: num(i + 1, lang) }))} searchable={false} />
          <Select label={t.month} value={hm} onChange={setHm} options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: `${num(i + 1, lang)}. ${t[`hm${i + 1}`]}` }))} searchable={false} />
          <Input label={t.year} value={hy} onChange={(e) => setHy(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" dir="ltr" />
        </div>
        <div className="min-h-16 rounded-xl bg-surface-section p-3" aria-live="polite">
          {hText ? <p className="text-lg font-semibold text-text-primary">{hText}</p> : <p className="text-sm text-semantic-error">{+hd === 30 ? t.only29 : t.badHijri}</p>}
        </div>
        {hText && <CopyButton text={hText} c={c} />}
      </section>
    </div>
  );
}

function Events({ t, lang, today, cal, adj }: P) {
  const th = toHijri(today, cal, adj);
  const rtf = useMemo(() => {
    try {
      return new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
    } catch {
      return new Intl.RelativeTimeFormat("en", { numeric: "auto" });
    }
  }, [lang]);
  const list = useMemo(() => {
    const out: { key: string; h: HDate; day: number }[] = [];
    for (const y of [th.y, th.y + 1])
      for (const e of EVENTS) {
        const day = fromHijri({ y, m: e.m, d: e.d }, cal, adj);
        // Keep multi-day festivals while they are on.
        if (day !== null && day + ((e.days ?? 1) - 1) * DAY >= today) out.push({ key: e.key, h: { y, m: e.m, d: e.d }, day });
      }
    return out.sort((a, b) => a.day - b.day).slice(0, 12);
  }, [th.y, cal, adj, today]);
  return (
    <section aria-label={t.tabEvents} className="panel">
      <ul className="divide-y divide-border">
        {list.map((e) => {
          const n = Math.round((e.day - today) / DAY);
          return (
            <li key={`${e.key}${e.h.y}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
              <div className="min-w-0">
                <p className="font-medium text-text-primary">{t[e.key]}</p>
                <p className="text-sm text-text-secondary">
                  {hijriLabel(e.h, t, lang)} · {gregLabel(e.day, lang, "medium")}
                </p>
              </div>
              <span className={cn("rounded-full px-2.5 py-1 text-xs font-medium", n <= 0 ? "bg-semantic-success/15 text-semantic-success" : "bg-surface-section text-text-secondary")}>{n <= 0 ? t.happeningNow : rtf.format(n, "day")}</span>
            </li>
          );
        })}
      </ul>
      <p className="pt-2 text-xs text-text-tertiary">{t.eventsNote}</p>
    </section>
  );
}

function Age({ t, lang, today, cal, adj }: P) {
  const [b, setB] = useState("2000-01-01");
  const bd = fromIso(b);
  const valid = bd !== null && bd <= today;
  const bh = valid ? toHijri(bd, cal, adj) : null;
  const th = toHijri(today, cal, adj);
  const hAge = bh ? hijriDiff(bh, th, cal) : null;
  const gYears = valid
    ? (() => {
        const a = new Date(bd),
          n = new Date(today);
        let y = n.getUTCFullYear() - a.getUTCFullYear();
        if (n.getUTCMonth() < a.getUTCMonth() || (n.getUTCMonth() === a.getUTCMonth() && n.getUTCDate() < a.getUTCDate())) y--;
        return y;
      })()
    : 0;
  const next = (() => {
    if (!bh) return null;
    for (const y of [th.y, th.y + 1]) {
      const d = fromHijri({ y, m: bh.m, d: bh.d }, cal, adj) ?? fromHijri({ y, m: bh.m, d: Math.min(bh.d, 29) }, cal, adj);
      if (d !== null && d >= today) return d;
    }
    return null;
  })();
  return (
    <section aria-label={t.tabAge} className="panel space-y-4">
      <div className="max-w-xs">
        <DateInput label={t.birthDate} value={b} onChange={setB} />
      </div>
      {hAge && bh ? (
        <>
          <div aria-live="polite">
            <p className="text-sm text-text-secondary">{t.hijriAge}</p>
            <p className="text-3xl font-semibold text-text-primary">{fmt(t.ageYmd, { y: num(hAge.y, lang), m: num(hAge.m, lang), d: num(hAge.d, lang) })}</p>
          </div>
          <Stats className="lg:grid-cols-3">
            <Stat label={t.gregAge} value={fmt(t.ageYears, { n: num(gYears, lang) })} />
            <Stat label={t.bornOn} value={hijriLabel(bh, t, lang)} />
            <Stat label={t.nextHijriBirthday} value={next !== null ? gregLabel(next, lang, "medium") : "-"} hint={next !== null ? fmt(t.inDays, { n: num(Math.round((next - today) / DAY), lang) }) : undefined} />
          </Stats>
          <p className="text-xs text-text-tertiary">{fmt(t.ageNote, { n: num(hAge.y - gYears, lang) })}</p>
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.pickDate}</p>
      )}
    </section>
  );
}
