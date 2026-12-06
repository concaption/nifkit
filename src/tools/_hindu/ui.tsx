"use client";
// Shared UI for the Hindu calendar tools: method settings (ayanamsa, sunrise definition, month naming, clock),
// the place and date bar, time formatting relative to the Hindu day, and the full panchang card.
//
// Every tool that uses these pieces carries the COMMON_KEYS strings in its own `t` (see memory/features/tools-hindu.md).
import { useEffect, useState, type ReactNode } from "react";
import { Info } from "@/components/icons";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { fmt } from "../kit";
import { useStoredSettings } from "../_pdf-3/settings";
import { Group, Note, SettingsPanel } from "../_pdf-3/ui";
import { DateInput } from "../_utilities-2/ui";
import type { Ayanamsa } from "../_faith/astro";
import { clock, dtf, num, pageLang, type ClockMode } from "../_faith/format";
import { PlacePicker, placeTx, usePlace } from "../_faith/place";
import { useAstro } from "../_faith/useAstro";
import { dayOf, isoDay, parseIsoDay, todayIn } from "../_faith/zone";
import { karanaName, MASA_EN, MASA_HI, NAKSHATRA_EN, NAKSHATRA_HI, RASHI_EN, RASHI_HI, samvatsaraNorth, samvatsaraSouth, tithiName, VARA_EN, VARA_HI, YOGA_EN, YOGA_HI } from "./names";
import type { DayPanchang, MonthSystem, PanchangOpts, Span, SunriseId, Window } from "./panchang";
import { FONT_STACK } from "./regions";

export type HinduSettings = { ayanamsa: Ayanamsa; sunrise: SunriseId; months: MonthSystem; clock: ClockMode };
export const HINDU_DEFAULTS: HinduSettings = { ayanamsa: "lahiri", sunrise: "drik", months: "purnimanta", clock: "auto" };
type T = Record<string, string>;

/** Everything a Hindu calendar tool needs: astronomy, place, remembered method settings, today's date. */
export function useHindu(key: string, o: { fallback?: string; defaults?: Partial<HinduSettings> } = {}) {
  const lang = pageLang();
  const { astro, error } = useAstro();
  const { place, setCity, setPoint } = usePlace({ fallback: o.fallback ?? "Delhi|IN" });
  const [s, set, reset, changed] = useStoredSettings(`hindu:${key}`, { ...HINDU_DEFAULTS, ...o.defaults });
  const opts: PanchangOpts = { ayanamsa: s.ayanamsa, sunrise: s.sunrise };
  const spot = place ? { lat: place.lat, lng: place.lng, tz: place.tz } : null;
  return { lang, astro, error, place, setCity, setPoint, s, set, reset, changed, opts, spot, hi: lang === "hi" };
}

/** The method settings sidebar. `months` shows the amanta / purnimanta choice. */
export function MethodSettings({ t, s, set, reset, changed, months = true, sunrise = true, ayanamsa = true, children }: { t: T; s: HinduSettings; set: (p: Partial<HinduSettings>) => void; reset: () => void; changed: boolean; months?: boolean; sunrise?: boolean; ayanamsa?: boolean; children?: ReactNode }) {
  return (
    <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
      <Group title={t.method}>
        {months && (
          <Select
            label={t.monthSystem}
            value={s.months}
            onChange={(v) => set({ months: v as MonthSystem })}
            searchable={false}
            options={[
              { value: "purnimanta", label: t.purnimanta, description: t.purnimantaHint },
              { value: "amanta", label: t.amanta, description: t.amantaHint },
            ]}
          />
        )}
        {ayanamsa && (
          <Select
            label={t.ayanamsa}
            value={s.ayanamsa}
            onChange={(v) => set({ ayanamsa: v as Ayanamsa })}
            searchable={false}
            options={[
              { value: "lahiri", label: t.ayLahiri, description: t.ayLahiriHint },
              { value: "raman", label: t.ayRaman },
              { value: "kp", label: t.ayKp },
              { value: "fagan", label: t.ayFagan },
            ]}
          />
        )}
        {sunrise && (
          <Select
            label={t.sunriseDef}
            value={s.sunrise}
            onChange={(v) => set({ sunrise: v as SunriseId })}
            searchable={false}
            options={[
              { value: "drik", label: t.srDrik, description: t.srDrikHint },
              { value: "center", label: t.srCenter, description: t.srCenterHint },
              { value: "centerNoRefr", label: t.srCenterNoRefr, description: t.srCenterNoRefrHint },
            ]}
          />
        )}
      </Group>
      <Group title={t.display}>
        <Select
          label={t.clock}
          value={s.clock}
          onChange={(v) => set({ clock: v as ClockMode })}
          searchable={false}
          options={[
            { value: "auto", label: t.clockAuto },
            { value: "12", label: t.clock12 },
            { value: "24", label: t.clock24 },
          ]}
        />
        {children}
      </Group>
    </SettingsPanel>
  );
}

/** Place picker with a date field and a "today" link. */
export function PlaceDate({ t, h, date, setDate, label }: { t: T; h: ReturnType<typeof useHindu>; date: string; setDate: (v: string) => void; label?: string }) {
  const { place } = h;
  if (!place) return null;
  const today = todayIn(place.tz);
  return (
    <div className="panel grid gap-3 md:grid-cols-[minmax(0,1fr)_12rem] md:items-start">
      <PlacePicker place={place} setCity={h.setCity} setPoint={h.setPoint} tx={placeTx(t)} locale={h.lang} />
      <div className="space-y-1">
        <DateInput label={label ?? t.date} value={date} onChange={(v) => v && setDate(v)} />
        {parseIsoDay(date) !== today && (
          <button type="button" className="text-xs text-brand-primary underline-offset-2 hover:underline" onClick={() => setDate(isoDay(today))}>
            {t.today}
          </button>
        )}
      </div>
    </div>
  );
}

/** A date string state that starts at today in the place's zone. */
export function useDateState(tz: string | undefined) {
  const [date, setDate] = useState("");
  useEffect(() => {
    if (tz && !date) setDate(isoDay(todayIn(tz)));
  }, [tz, date]);
  return [date, setDate] as const;
}

/** Time of day; adds the date when it falls on another civil day than `base`. */
export function timeAt(ms: number, tz: string, mode: ClockMode, lang: string, base?: number) {
  if (!Number.isFinite(ms)) return "-";
  const c = clock(ms, tz, mode, lang);
  if (base === undefined || dayOf(ms, tz) === base) return c;
  return `${c}, ${dtf(lang, { timeZone: tz, day: "numeric", month: "short" }).format(ms)}`;
}

export const windowText = (w: Window, tz: string, mode: ClockMode, lang: string, base: number) => `${timeAt(w[0], tz, mode, lang, base)} - ${timeAt(w[1], tz, mode, lang, base)}`;

/** "Shukla Ekadashi" style label for tithi 0-29, in Devanagari when hi. */
export function tithiLabel(i: number, t: T, hi = false) {
  const paksha = i < 15 ? t.shukla : t.krishna;
  if (i === 14 || i === 29) return tithiName(i, hi);
  return `${paksha} ${tithiName(i, hi)}`;
}

/** Month name with adhika prefix, by the chosen reckoning. */
export function masaLabel(p: { amanta: number; purnimanta: number; adhika: boolean; purnimantaAdhika: boolean }, sys: MonthSystem, t: T, hi = false) {
  const i = sys === "amanta" ? p.amanta : p.purnimanta;
  const adh = sys === "amanta" ? p.adhika : p.purnimantaAdhika;
  const name = (hi ? MASA_HI : MASA_EN)[i];
  return adh ? fmt(t.adhikaMonth, { m: name }) : name;
}

/** Text in an Indic script with system font fallbacks. */
export function Script({ children, script = "deva", lang = "hi", className }: { children: ReactNode; script?: keyof typeof FONT_STACK; lang?: string; className?: string }) {
  return (
    <span lang={lang} className={className} style={{ fontFamily: FONT_STACK[script] }}>
      {children}
    </span>
  );
}

function Row({ label, children, hint }: { label: ReactNode; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <span className="min-w-0 text-sm text-text-secondary">
        {label}
        {hint && <span className="block text-xs text-text-tertiary">{hint}</span>}
      </span>
      <span className="min-w-0 text-end text-sm text-text-primary">{children}</span>
    </div>
  );
}

function SpanLines({ spans, name, tz, mode, lang, base, t, until }: { spans: Span[]; name: (i: number) => ReactNode; tz: string; mode: ClockMode; lang: string; base: number; t: T; until: number }) {
  return (
    <span className="block space-y-0.5">
      {spans.map((s) => (
        <span key={s.start} className="block">
          <span className="font-medium">{name(s.index)}</span>{" "}
          <span className="text-xs text-text-tertiary tabular-nums">{s.end >= until ? t.fullDay : fmt(t.upto, { time: timeAt(s.end, tz, mode, lang, base) })}</span>
        </span>
      ))}
    </span>
  );
}

/** Full panchang for one Hindu day, in sections. */
export function PanchangCard({ p, t, lang, mode, sys, tz, showMuhurta = true }: { p: DayPanchang; t: T; lang: string; mode: ClockMode; sys: MonthSystem; tz: string; showMuhurta?: boolean }) {
  const hi = lang === "hi";
  const base = p.day;
  const tm = (ms: number) => timeAt(ms, tz, mode, lang, base);
  const w = (x: Window) => windowText(x, tz, mode, lang, base);
  const deva = (s: string) => (hi ? <Script>{s}</Script> : s);
  const sec = "panel divide-y divide-border";
  const h2 = "pb-1 text-sm font-semibold text-text-primary";
  const shukla = p.tithis[0].index < 15;
  return (
    <div className="grid gap-4 md:grid-cols-2" aria-live="polite">
      <section className={sec} aria-label={t.secElements}>
        <h2 className={h2}>{t.secElements}</h2>
        <Row label={t.tithi}>
          <SpanLines spans={p.tithis} name={(i) => deva(tithiLabel(i, t, hi))} tz={tz} mode={mode} lang={lang} base={base} t={t} until={p.nextRise} />
        </Row>
        <Row label={t.nakshatra}>
          <SpanLines spans={p.nakshatras} name={(i) => deva((hi ? NAKSHATRA_HI : NAKSHATRA_EN)[i])} tz={tz} mode={mode} lang={lang} base={base} t={t} until={p.nextRise} />
        </Row>
        <Row label={t.yoga}>
          <SpanLines spans={p.yogas} name={(i) => deva((hi ? YOGA_HI : YOGA_EN)[i])} tz={tz} mode={mode} lang={lang} base={base} t={t} until={p.nextRise} />
        </Row>
        <Row label={t.karana}>
          <SpanLines spans={p.karanas} name={(i) => deva(karanaName(i, hi))} tz={tz} mode={mode} lang={lang} base={base} t={t} until={p.nextRise} />
        </Row>
        <Row label={t.vara}>{deva((hi ? VARA_HI : VARA_EN)[p.weekday])}</Row>
        <Row label={t.paksha}>{shukla ? t.shuklaPaksha : t.krishnaPaksha}</Row>
      </section>

      <section className={sec} aria-label={t.secSunMoon}>
        <h2 className={h2}>{t.secSunMoon}</h2>
        <Row label={t.sunrise} hint={p.polar ? t.polarNote : undefined}>
          <span className="tabular-nums">{tm(p.rise)}</span>
        </Row>
        <Row label={t.sunset}>
          <span className="tabular-nums">{tm(p.set)}</span>
        </Row>
        <Row label={t.moonrise}>
          <span className="tabular-nums">{Number.isFinite(p.moonrise) ? tm(p.moonrise) : t.noMoonrise}</span>
        </Row>
        <Row label={t.moonset}>
          <span className="tabular-nums">{Number.isFinite(p.moonset) ? tm(p.moonset) : t.noMoonset}</span>
        </Row>
        <Row label={t.sunSign}>{deva((hi ? RASHI_HI : RASHI_EN)[p.sunRashi])}</Row>
        <Row label={t.moonSign}>
          <SpanLines spans={p.moonRashis} name={(i) => deva((hi ? RASHI_HI : RASHI_EN)[i])} tz={tz} mode={mode} lang={lang} base={base} t={t} until={p.nextRise} />
        </Row>
      </section>

      <section className={sec} aria-label={t.secCalendar}>
        <h2 className={h2}>{t.secCalendar}</h2>
        <Row label={sys === "amanta" ? t.masaAmanta : t.masaPurnimanta}>{deva(masaLabel(p.masa, sys, t, hi))}</Row>
        <Row label={sys === "amanta" ? t.masaPurnimanta : t.masaAmanta}>{deva(masaLabel(p.masa, sys === "amanta" ? "purnimanta" : "amanta", t, hi))}</Row>
        <Row label={t.vikramSamvat} hint={t.vikramHint}>
          <span className="tabular-nums">
            {num(p.years.vs, lang, 0)} {samvatsaraNorth(p.years.vs)}
          </span>
        </Row>
        <Row label={t.gujaratiSamvat} hint={t.kartikadiHint}>
          <span className="tabular-nums">{num(p.years.vsKartikadi, lang, 0)}</span>
        </Row>
        <Row label={t.shakaSamvat}>
          <span className="tabular-nums">
            {num(p.years.shaka, lang, 0)} {samvatsaraSouth(p.years.shaka)}
          </span>
        </Row>
        <Row label={t.ayanamsaValue}>
          <span className="tabular-nums" dir="ltr">
            {num(p.ayanamsa, lang, 4)}°
          </span>
        </Row>
      </section>

      {showMuhurta && (
        <section className={sec} aria-label={t.secMuhurta}>
          <h2 className={h2}>{t.secMuhurta}</h2>
          <Row label={t.brahma}>
            <span className="tabular-nums">{w(p.muhurta.brahma)}</span>
          </Row>
          <Row label={t.abhijit} hint={p.weekday === 3 ? t.abhijitWed : undefined}>
            <span className="tabular-nums">{w(p.muhurta.abhijit)}</span>
          </Row>
          <Row label={t.rahu}>
            <span className="tabular-nums">{w(p.muhurta.rahu)}</span>
          </Row>
          <Row label={t.yamaganda}>
            <span className="tabular-nums">{w(p.muhurta.yamaganda)}</span>
          </Row>
          <Row label={t.gulika}>
            <span className="tabular-nums">{w(p.muhurta.gulika)}</span>
          </Row>
          <Row label={t.durMuhurta}>
            <span className="block tabular-nums">
              {p.muhurta.durMuhurta.map((x) => (
                <span key={x[0]} className="block">
                  {w(x)}
                </span>
              ))}
            </span>
          </Row>
        </section>
      )}
    </div>
  );
}

/** The standard "method used" note shown under results. */
export function MethodNote({ t, s, extra }: { t: T; s: HinduSettings; extra?: ReactNode }) {
  const ay = { lahiri: t.ayLahiri, raman: t.ayRaman, kp: t.ayKp, fagan: t.ayFagan }[s.ayanamsa];
  const sr = { drik: t.srDrik, center: t.srCenter, centerNoRefr: t.srCenterNoRefr }[s.sunrise];
  return (
    <Note icon={<Info size={15} />}>
      {fmt(t.methodUsed, { ay, sr })} {extra}
    </Note>
  );
}

/** Small pill. */
export function Pill({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "good" | "bad" | "brand" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium",
        tone === "good" && "border-semantic-success/40 bg-semantic-success/10 text-semantic-success",
        tone === "bad" && "border-semantic-error/40 bg-semantic-error/10 text-semantic-error",
        tone === "brand" && "border-brand-primary/40 bg-brand-primary/10 text-brand-primary",
        tone === "muted" && "border-border bg-surface-section text-text-secondary",
      )}
    >
      {children}
    </span>
  );
}

/** Keys every tool using these components must carry in its strings. */
export const COMMON_KEYS = [
  "city", "searchCity", "useLocation", "locating", "locationDenied", "coordinates", "latitude", "longitude", "apply", "myLocation", "badCoords",
  "settings", "reset", "privacy", "method", "display", "monthSystem", "purnimanta", "purnimantaHint", "amanta", "amantaHint", "ayanamsa", "ayLahiri", "ayLahiriHint", "ayRaman", "ayKp", "ayFagan",
  "sunriseDef", "srDrik", "srDrikHint", "srCenter", "srCenterHint", "srCenterNoRefr", "srCenterNoRefrHint", "clock", "clockAuto", "clock12", "clock24", "date", "today", "methodUsed",
  "shukla", "krishna", "adhikaMonth",
] as const;
