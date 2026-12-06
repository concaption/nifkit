"use client";
// Calendar converter: enter a date in any of 16 calendars and see it in all of them at once (Gregorian,
// Julian, Hebrew, Islamic Umm al-Qura and civil, Persian, Indian national, Chinese, Korean, Vietnamese,
// Thai Buddhist, Japanese era, Minguo, Ethiopian, Coptic, Bahá'í), plus the Maya Long Count, Julian Day
// Number, ISO week and day of the year. Browser calendars (Intl) first; our own engines for the rest.
import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, type ToolProps, fmt } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { useAstro } from "./_faith/useAstro";
import type { Astro } from "./_faith/astro";
import { GREGORIAN, JULIAN, badiCalendar, intlCalendar, lunisolarCalendar, mayaFromJdn, nawRuzTehran, type CalendarSystem, type IntlCalId } from "./_faith/calendar-system";
import { jdnFromDay } from "./_faith/computus";
import { LUNISOLAR, ganzhiYear, makeLunisolar } from "./_faith/lunisolar";
import { DAY, todayIn, ymdFromDay } from "./_faith/zone";
import { num, pageLang, weekdayName } from "./_faith/format";

type SysId = "gregorian" | "julian" | "hebrew" | "islamic-umalqura" | "islamic-civil" | "persian" | "indian" | "chinese" | "dangi" | "vietnamese" | "buddhist" | "japanese" | "roc" | "ethiopic" | "coptic" | "badi";
const ORDER: SysId[] = ["gregorian", "julian", "hebrew", "islamic-umalqura", "islamic-civil", "persian", "indian", "chinese", "dangi", "vietnamese", "buddhist", "japanese", "roc", "ethiopic", "coptic", "badi"];
/** Calendars whose day begins at sunset: shown for the next civil date when "after sunset" is on. */
const SUNSET = new Set<SysId>(["hebrew", "islamic-umalqura", "islamic-civil", "badi"]);
/** A second line in the calendar's home language. */
const NATIVE: Partial<Record<SysId, string>> = { hebrew: "he", "islamic-umalqura": "ar", "islamic-civil": "ar", persian: "fa", indian: "hi", chinese: "zh", dangi: "ko", buddhist: "th", japanese: "ja", roc: "zh-TW", ethiopic: "am", coptic: "ar" };
/** Year range each engine handles well (Gregorian years). */
const RANGE: Partial<Record<SysId, [number, number]>> = { vietnamese: [1800, 2200], badi: [1844, 2500], "islamic-umalqura": [1900, 2076] };

type Settings = { afterSunset: boolean; maya: "584283" | "584285" };

export default function CalendarConverter({ t, c }: ToolProps) {
  const lang = pageLang();
  const { astro } = useAstro();
  const [s, set, reset, changed] = useStoredSettings<Settings>("calendar-converter", { afterSunset: false, maya: "584283" });
  const [day, setDay] = useState<number | null>(null);
  const [src, setSrc] = useState<SysId>("gregorian");
  useEffect(() => setDay(todayIn()), []);

  const systems = useMemo(() => (astro ? makeSystems(astro, t) : null), [astro, t]);
  if (!systems || day === null) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const name = (id: SysId) => t[`cal_${id.replace("-", "_")}`];
  const source = systems[src];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <section className="panel space-y-3" aria-label={t.input}>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1 basis-56">
              <Select label={t.from} value={src} onChange={(v) => setSrc(v as SysId)} options={ORDER.filter((id) => systems[id].supported).map((id) => ({ value: id, label: name(id) }))} />
            </div>
            <Button type="button" variant="secondary" size="sm" onClick={() => setDay(todayIn())}>
              {t.today}
            </Button>
          </div>
          <DateFields t={t} lang={lang} sys={source} id={src} day={day} setDay={setDay} />
          <p className="text-sm text-text-secondary" aria-live="polite">
            {weekdayName(day, lang, "long")} · {GREGORIAN.format(day, lang)}
          </p>
        </section>

        <Results t={t} c={c} lang={lang} systems={systems} day={day} afterSunset={s.afterSunset} name={name} maya={+s.maya} />
        <Note icon={<Info size={15} />}>{t.note}</Note>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.dayStart}>
          <Toggle label={t.afterSunset} hint={t.afterSunsetHint} v={s.afterSunset} set={(v) => set({ afterSunset: v })} />
        </Group>
        <Group title={t.mayaGroup}>
          <Select
            label={t.correlation}
            value={s.maya}
            onChange={(v) => set({ maya: v as Settings["maya"] })}
            options={[
              { value: "584283", label: t.gmt283, description: t.gmt283Hint },
              { value: "584285", label: t.gmt285, description: t.gmt285Hint },
            ]}
            searchable={false}
          />
        </Group>
      </SettingsPanel>
    </div>
  );
}

function makeSystems(A: Astro, t: Record<string, string>): Record<SysId, CalendarSystem> {
  const intl = (id: IntlCalId) => intlCalendar(id);
  const vi = lunisolarCalendar(makeLunisolar(A, LUNISOLAR.vietnamese), (m, leap) => fmt(leap ? t.leapMonth : t.lunarMonth, { n: m }));
  return {
    gregorian: GREGORIAN,
    julian: JULIAN,
    hebrew: intl("hebrew"),
    "islamic-umalqura": intl("islamic-umalqura"),
    "islamic-civil": intl("islamic-civil"),
    persian: intl("persian"),
    indian: intl("indian"),
    chinese: intl("chinese"),
    dangi: intl("dangi"),
    vietnamese: vi,
    buddhist: intl("buddhist"),
    japanese: intl("japanese"),
    roc: intl("roc"),
    ethiopic: intl("ethiopic"),
    coptic: intl("coptic"),
    badi: badiCalendar(nawRuzTehran(A)),
  };
}

function inRange(id: SysId, day: number) {
  const r = RANGE[id];
  if (!r) return true;
  const y = ymdFromDay(day).y;
  if (id === "badi") return day >= Date.UTC(1844, 2, 21) && y <= r[1];
  return y >= r[0] && y <= r[1];
}

/** Year / month / day fields in the source calendar. */
function DateFields({ t, lang, sys, id, day, setDay }: { t: Record<string, string>; lang: string; sys: CalendarSystem; id: SysId; day: number; setDay: (d: number) => void }) {
  const safe = inRange(id, day) || id === "islamic-umalqura";
  const p = safe ? sys.toParts(day) : null;
  const [yText, setYText] = useState<number | null>(p?.y ?? null);
  useEffect(() => setYText(p?.y ?? null), [p?.y, id]);
  if (!p) return <p className="text-sm text-semantic-error">{t.outOfRange}</p>;
  const months = sys.months(p.y);
  const mi = months[p.m - 1];
  const go = (y: number, m: number, d: number) => {
    const ms = sys.months(y);
    if (!ms.length) return;
    const mm = Math.min(m, ms.length);
    const dd = Math.min(d, ms[mm - 1].days);
    const next = sys.fromParts({ y, m: mm, d: dd });
    if (next !== null) setDay(next);
  };
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)_7rem] gap-2">
      <Select label={t.day} value={String(p.d)} onChange={(v) => go(p.y, p.m, +v)} options={Array.from({ length: mi?.days ?? 30 }, (_, i) => ({ value: String(i + 1), label: num(i + 1, lang) }))} searchable={false} />
      <Select label={t.month} value={String(p.m)} onChange={(v) => go(p.y, +v, p.d)} options={months.map((m) => ({ value: String(m.m), label: sys.monthName(p.y, m.m, lang) || String(m.m), description: m.leap ? t.leap : undefined }))} searchable={months.length > 13} />
      <NumberField
        label={t.year}
        value={yText}
        step={1}
        onChange={(v) => {
          setYText(v);
          if (v !== null && Number.isInteger(v) && Math.abs(v) < 100000) go(v, p.m, p.d);
        }}
      />
    </div>
  );
}

function Results({ t, c, lang, systems, day, afterSunset, name, maya }: { t: Record<string, string>; c: Record<string, string>; lang: string; systems: Record<SysId, CalendarSystem>; day: number; afterSunset: boolean; name: (id: SysId) => string; maya: number }) {
  const rows = ORDER.map((id) => {
    const sys = systems[id];
    const d = afterSunset && SUNSET.has(id) ? day + DAY : day;
    if (!sys.supported) return { id, main: t.unsupported, native: "", muted: true, hint: "" };
    if (id !== "islamic-umalqura" && !inRange(id, d)) return { id, main: t.outOfRange, native: "", muted: true, hint: "" };
    try {
      let main = sys.format(d, lang);
      if (id === "vietnamese") main += ` (${ganzhiYear(sys.toParts(d).y).text})`;
      const nl = NATIVE[id];
      const native = nl && !lang.startsWith(nl.slice(0, 2)) ? sys.format(d, nl) : "";
      return { id, main, native, muted: false, hint: id === "islamic-umalqura" && !inRange(id, d) ? t.umalquraRange : "" };
    } catch {
      return { id, main: t.outOfRange, native: "", muted: true, hint: "" };
    }
  });
  const jdn = jdnFromDay(day);
  const g = ymdFromDay(day);
  const doy = Math.round((day - Date.UTC(2000, 0, 1)) / DAY) - Math.round((dayOfYearStart(g.y) - Date.UTC(2000, 0, 1)) / DAY) + 1;
  const iso = isoWeek(day);
  const m = mayaFromJdn(jdn, maya);
  const extras: [string, string][] = [
    [t.jdn, String(jdn)],
    [t.isoWeek, `${iso.y}-W${String(iso.w).padStart(2, "0")}-${iso.d}`],
    [t.dayOfYear, num(doy, lang)],
    [t.mayaLong, m.longCountText],
    [t.mayaCalendarRound, `${m.tzolkin.n} ${m.tzolkin.name} ${m.haab.d} ${m.haab.month}`],
  ];
  const all = [...rows.filter((r) => !r.muted).map((r) => `${name(r.id)}: ${r.main}`), ...extras.map(([k, v]) => `${k}: ${v}`)].join("\n");
  return (
    <section className="panel space-y-2" aria-label={t.results}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-text-primary">
          <CalendarDays size={16} aria-hidden="true" />
          {t.results}
        </h2>
        <CopyButton text={all} c={c} label={t.copyAll} />
      </div>
      <ul className="divide-y divide-border" aria-live="polite">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
            <div className="min-w-0">
              <p className="text-xs text-text-tertiary">
                {name(r.id)}
                {afterSunset && SUNSET.has(r.id) && <span className="ms-1 text-brand-primary">· {t.eveningShift}</span>}
              </p>
              <p className={cn("font-medium", r.muted ? "text-text-tertiary" : "text-text-primary")}>{r.main}</p>
              {r.hint && <p className="text-xs text-text-tertiary">{r.hint}</p>}
              {r.native && (
                <p className="text-sm text-text-secondary" lang={NATIVE[r.id]} dir="auto">
                  {r.native}
                </p>
              )}
            </div>
            {!r.muted && <CopyButton text={r.native ? `${r.main} (${r.native})` : r.main} c={c} variant="ghost" />}
          </li>
        ))}
      </ul>
      <div className="grid gap-2 border-t border-border pt-3 sm:grid-cols-2">
        {extras.map(([k, v]) => (
          <div key={k} className="rounded-xl bg-surface-section px-3 py-2">
            <p className="text-xs text-text-tertiary">{k}</p>
            <p className="font-medium tabular-nums text-text-primary" dir="ltr">
              {v}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

const dayOfYearStart = (y: number) => {
  const d = new Date(0);
  d.setUTCFullYear(y, 0, 1);
  return d.getTime();
};

/** ISO 8601 week-numbering year, week and weekday (1 = Monday). */
function isoWeek(day: number) {
  const wd = (new Date(day).getUTCDay() + 6) % 7; // Monday 0
  const thursday = day + (3 - wd) * DAY;
  const y = new Date(thursday).getUTCFullYear();
  const w = Math.floor(Math.round((thursday - dayOfYearStart(y)) / DAY) / 7) + 1;
  return { y, w, d: wd + 1 };
}
