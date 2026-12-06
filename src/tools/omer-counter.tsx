"use client";
// Counting of the Omer: tonight's count (it turns at sunset where you are, and is said after nightfall) in
// Hebrew with the blessing, a transliteration and an English sentence, the sefirah of the day, a 49-day
// tracker remembered on this device, and a calendar file with an evening reminder for every night.
// Sun times from astronomy-engine on the device; nothing is sent anywhere.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Check, ChevronLeft, ChevronRight, ListChecks } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { PlacePicker, placeTx } from "./_faith/place";
import { useAstro } from "./_faith/useAstro";
import { ICS_MIME, toIcs } from "./_faith/events";
import { DAY, isoDay } from "./_faith/zone";
import { clock, dateLabel, num, pageLang, weekdayName, type ClockMode } from "./_faith/format";
import { hebrewDateEn, toHebrew } from "./_jewish/hdate";
import { zmanimFor } from "./_jewish/zmanim";
import { BLESSING_HE, BLESSING_TRANSLIT, SEFIROT, SEFIROT_HE, countHebrew, omerDay, omerStart, sefirah } from "./_jewish/omer";
import { He, RabbiNote, hebrewToday, spotOf, useJewishPlace, useNow } from "./_jewish/ui";

type Settings = { nusach: string; sefirot: boolean; blessing: boolean; clock: string };
const DEFAULTS: Settings = { nusach: "ashkenaz", sefirot: true, blessing: true, clock: "auto" };

/** Days marked as counted for one Hebrew year, remembered on this device. */
function useLog(year: number) {
  const key = `nifkit:omer-log:${year}`;
  const [log, setLog] = useState<number[]>([]);
  useEffect(() => {
    try {
      setLog(JSON.parse(localStorage.getItem(key) ?? "[]"));
    } catch {
      setLog([]);
    }
  }, [key]);
  const save = (next: number[]) => {
    setLog(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* storage blocked: the tracker still works for this visit */
    }
  };
  return { log, toggle: (n: number) => save(log.includes(n) ? log.filter((x) => x !== n) : [...log, n].sort((a, b) => a - b)), clear: () => save([]) };
}

export default function OmerCounter({ t, c }: ToolProps) {
  const lang = pageLang();
  const { astro } = useAstro();
  const { place, setCity, setPoint } = useJewishPlace();
  const [s, set, reset, changed] = useStoredSettings("omer-counter", DEFAULTS);
  const now = useNow();
  const spot = place ? spotOf(place, "") : null;
  const mode = s.clock as ClockMode;

  // Which Hebrew day it is now (after sunset it is already tomorrow's), and the Omer year to show.
  const state = useMemo(() => {
    if (!astro || !spot || !now) return null;
    const h = hebrewToday(astro, spot.tz, spot.lat, spot.lng, now);
    const cur = h.after ? h.day + DAY : h.day;
    const hy = toHebrew(cur).y;
    const year = cur > omerStart(hy) + 48 * DAY ? hy + 1 : hy;
    const tonight = h.after ? omerDay(cur, year) : omerDay(h.day + DAY, year);
    const today = h.after ? 0 : omerDay(h.day, year);
    const z = zmanimFor(astro, h.day, spot);
    return { ...h, year, tonight, today, nightfall: z.tzeit85 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [astro, spot?.lat, spot?.lng, spot?.tz, Math.floor(now / 60000)]);

  const [sel, setSel] = useState(0);
  const { log, toggle, clear } = useLog(state?.year ?? 0);
  useEffect(() => {
    if (state) setSel(state.tonight || state.today || 1);
  }, [state?.tonight, state?.today]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!place || !astro || !spot || !state) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const nusach = s.nusach === "sefard" ? "sefard" : "ashkenaz";
  const start = omerStart(state.year);
  const eveOf = (n: number) => start + (n - 2) * DAY; // civil day whose evening begins Omer day n
  const nightOf = (n: number) => zmanimFor(astro, eveOf(n), spot).tzeit85;
  const cl = (ms: number) => (Number.isFinite(ms) ? clock(ms, spot.tz, mode, lang) : "-");

  const english = (n: number) => {
    const days = (k: number) => (k === 1 ? t.day1 : fmt(t.daysN, { n: num(k, lang) }));
    if (n < 7) return fmt(t.countSimple, { days: days(n) });
    const w = Math.floor(n / 7);
    const d = n % 7;
    const weeks = w === 1 ? t.week1 : fmt(t.weeksN, { n: num(w, lang) });
    return fmt(t.countWeeks, { days: days(n), weeks: d ? fmt(t.weeksAndDays, { weeks, days: days(d) }) : weeks });
  };
  const sf = sefirah(sel);
  const counted = log.length;
  const active = state.tonight || state.today;
  const missed = active ? Array.from({ length: Math.max(0, active - 1) }, (_, i) => i + 1).filter((n) => !log.includes(n)) : [];
  const fullText = `${s.blessing ? BLESSING_HE + "\n" : ""}${countHebrew(sel, nusach)}`;

  const exportIcs = () =>
    download(
      toIcs(
        Array.from({ length: 49 }, (_, i) => i + 1).map((n) => {
          const ms = nightOf(n);
          return { title: fmt(t.icsTitle, { n: String(n) }), start: Number.isFinite(ms) ? ms : eveOf(n) + 20 * 3600000, timed: true, minutes: 0, description: `${english(n)}\n${countHebrew(n, nusach)}`, location: place.name, uid: `omer-${state.year}-${n}-${place.lat.toFixed(2)}@nifkit.com`, alarm: 0 };
        }),
        fmt(t.icsName, { y: String(state.year) }),
      ),
      `omer-${state.year}.ics`,
      ICS_MIME,
    );

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <div className="panel">
          <PlacePicker place={place} setCity={setCity} setPoint={setPoint} tx={placeTx(t)} locale={lang} />
        </div>

        <section className="panel space-y-2" aria-live="polite" aria-label={t.statusTitle}>
          {state.tonight ? (
            <>
              <p className="text-sm text-text-secondary">{state.after ? fmt(t.nowCount, { time: cl(state.nightfall) }) : fmt(t.tonightCount, { sunset: cl(state.sunset), time: cl(state.nightfall) })}</p>
              <p className="text-3xl font-semibold text-text-primary">{fmt(t.dayN, { n: num(state.tonight, lang) })}</p>
            </>
          ) : null}
          {state.today ? <p className="text-sm text-text-secondary">{fmt(t.todayIs, { n: num(state.today, lang) })}</p> : null}
          {!state.tonight && !state.today && (
            <p className="text-sm text-text-secondary">{fmt(t.notNow, { date: `${weekdayName(start - DAY, lang, "long")}, ${dateLabel(start - DAY, lang, "long")}`, y: String(state.year) })}</p>
          )}
        </section>

        <section className="panel space-y-4" aria-label={t.countTitle}>
          <div className="flex items-center justify-between gap-2">
            <IconButton label={t.prev} onClick={() => setSel(Math.max(1, sel - 1))} disabled={sel <= 1}>
              <ChevronLeft size={18} className="rtl:rotate-180" />
            </IconButton>
            <div className="text-center">
              <p className="text-lg font-semibold text-text-primary">{fmt(t.dayN, { n: num(sel, lang) })}</p>
              <p className="text-xs text-text-tertiary">
                {fmt(t.evening, { date: `${weekdayName(eveOf(sel), lang, "long")}, ${dateLabel(eveOf(sel), lang, "medium")}` })} · {hebrewDateEn(toHebrew(eveOf(sel) + DAY), lang)}
              </p>
            </div>
            <IconButton label={t.next} onClick={() => setSel(Math.min(49, sel + 1))} disabled={sel >= 49}>
              <ChevronRight size={18} className="rtl:rotate-180" />
            </IconButton>
          </div>
          {s.blessing && (
            <div className="space-y-1">
              <p className="text-xs font-medium text-text-tertiary">{t.blessing}</p>
              <He as="p" className="text-xl leading-loose text-text-primary">
                {BLESSING_HE}
              </He>
              <p className="text-sm italic text-text-secondary">{BLESSING_TRANSLIT}</p>
            </div>
          )}
          <div className="space-y-1">
            <p className="text-xs font-medium text-text-tertiary">{t.theCount}</p>
            <He as="p" className="text-2xl font-semibold leading-relaxed text-text-primary">
              {countHebrew(sel, nusach)}
            </He>
            <p className="text-sm text-text-secondary">{english(sel)}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton text={fullText} c={c} />
            <Button type="button" size="sm" variant={log.includes(sel) ? "secondary" : "primary"} className="gap-1.5" onClick={() => toggle(sel)}>
              <Check size={15} aria-hidden="true" />
              {log.includes(sel) ? t.unmark : t.mark}
            </Button>
          </div>
          {s.sefirot && (
            <p className="text-sm text-text-secondary">
              {t.sefirah}: {fmt(t.sefirahOf, { inner: SEFIROT[sf.inner], outer: SEFIROT[sf.outer] })} <He className="text-text-tertiary">{`${SEFIROT_HE[sf.inner]} ש${SEFIROT_HE[sf.outer]}`}</He>
            </p>
          )}
        </section>

        <Stats className="lg:grid-cols-3">
          <Stat label={t.statCounted} value={`${num(counted, lang)} / 49`} />
          <Stat label={t.statNightfall} value={cl(nightOf(sel))} hint={dateLabel(eveOf(sel), lang, "medium")} />
          <Stat label={t.statLeft} value={num(Math.max(0, 49 - (active || 0)), lang)} hint={fmt(t.shavuotOn, { date: dateLabel(start + 49 * DAY, lang, "medium") })} />
        </Stats>

        <section className="panel space-y-3" aria-label={t.tracker}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">{fmt(t.trackerTitle, { y: String(state.year) })}</h2>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={exportIcs}>
                <CalendarPlus size={15} aria-hidden="true" />
                {t.addCalendar}
              </Button>
              {log.length > 0 && (
                <Button type="button" size="sm" variant="ghost" onClick={() => window.confirm(t.clearConfirm) && clear()}>
                  {t.clear}
                </Button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1.5" role="grid" aria-label={t.tracker}>
            {Array.from({ length: 7 }, (_, w) => (
              <div key={w} role="row" className="contents">
                {Array.from({ length: 7 }, (_, d) => {
                  const n = w * 7 + d + 1;
                  const done = log.includes(n);
                  return (
                    <button
                      key={n}
                      type="button"
                      role="gridcell"
                      aria-selected={n === sel}
                      aria-label={`${fmt(t.dayN, { n: String(n) })}${done ? `, ${t.done}` : ""}`}
                      onClick={() => setSel(n)}
                      className={cn(
                        "relative flex aspect-square items-center justify-center rounded-lg border text-sm tabular-nums transition-colors",
                        done ? "border-brand-primary bg-brand-primary/15 text-text-primary" : "border-border text-text-secondary hover:border-border-hover",
                        n === sel && "ring-2 ring-brand-primary",
                        n === active && "font-semibold text-text-primary",
                      )}
                    >
                      {num(n, lang)}
                      {done && <Check size={11} className="absolute end-1 top-1 text-brand-primary" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <p className="text-xs text-text-tertiary">{t.trackerHint}</p>
          {missed.length > 0 && log.length > 0 && <p className="text-sm text-text-secondary">{fmt(t.missedNote, { days: missed.slice(0, 10).join(", ") + (missed.length > 10 ? "..." : "") })}</p>}
        </section>
        <RabbiNote>{t.rabbiNote}</RabbiNote>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.display}>
          <Select
            label={t.nusach}
            value={nusach}
            onChange={(v) => set({ nusach: v })}
            options={[
              { value: "ashkenaz", label: t.ashkenaz, description: t.ashkenazHint },
              { value: "sefard", label: t.sefard, description: t.sefardHint },
            ]}
            searchable={false}
          />
          <Toggle label={t.showBlessing} v={s.blessing} set={(v) => set({ blessing: v })} />
          <Toggle label={t.showSefirot} hint={t.showSefirotHint} v={s.sefirot} set={(v) => set({ sefirot: v })} />
          <Select label={t.clock} value={s.clock} onChange={(v) => set({ clock: v })} options={[{ value: "auto", label: t.clockAuto }, { value: "12", label: t.clock12 }, { value: "24", label: t.clock24 }]} searchable={false} />
        </Group>
        <p className="flex items-start gap-2 text-xs text-text-tertiary">
          <ListChecks size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          {t.nightfallHint}
        </p>
      </SettingsPanel>
    </div>
  );
}
