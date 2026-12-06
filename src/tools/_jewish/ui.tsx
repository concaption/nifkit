"use client";
// UI pieces shared by the jewish pack: Hebrew text with a proper font fallback and direction, the
// Israel / Diaspora schedule switch, the "ask your rabbi" note, and the place with an optional zone override.
import { useEffect, useState, type ReactNode } from "react";
import { BookOpen } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Segmented } from "../kit";
import { Note } from "../_pdf-3/ui";
import { usePlace, type Place } from "../_faith/place";
import { DAY, todayIn } from "../_faith/zone";
import type { Astro } from "../_faith/astro";
import { hebrewDateEn, hebrewDateHe, toHebrew } from "./hdate";

/** System Hebrew fonts first (no download), then common fallbacks on every OS. */
export const HEBREW_FONT = '"Noto Sans Hebrew", "Noto Serif Hebrew", "SBL Hebrew", "Ezra SIL", "Taamey Frank CLM", "Arial Hebrew", "David", "Narkisim", "Times New Roman", "Arial", sans-serif';

/** Hebrew text: lang="he", right to left, Hebrew-capable font stack. */
export function He({ children, className, as = "span" }: { children: ReactNode; className?: string; as?: "span" | "p" | "div" }) {
  const Tag = as;
  return (
    <Tag lang="he" dir="rtl" className={cn("[unicode-bidi:isolate]", className)} style={{ fontFamily: HEBREW_FONT }}>
      {children}
    </Tag>
  );
}

/** Israel or Diaspora festival schedule. */
export function ScheduleSwitch({ israel, set, t }: { israel: boolean; set: (v: boolean) => void; t: Record<string, string> }) {
  return (
    <Segmented
      label={t.schedule}
      showLabel
      value={israel ? "israel" : "diaspora"}
      onChange={(v) => set(v === "israel")}
      options={[
        { value: "diaspora", label: t.diaspora },
        { value: "israel", label: t.israel },
      ]}
    />
  );
}

/** "Customs differ, ask your rabbi" note. */
export function RabbiNote({ children }: { children: ReactNode }) {
  return <Note icon={<BookOpen size={15} />}>{children}</Note>;
}

/** Place shared with the other time-of-day tools, plus a schedule default (Israel when the place is in Israel or Jerusalem). */
export function useJewishPlace() {
  const p = usePlace({ fallback: "New York|US" });
  return p;
}
export const placeIsIsrael = (p: Place | null) => !!p && (p.cc === "IL" || /^Jerusalem$/i.test(p.name));

/** Spot for astronomy with an optional zone override ("" keeps the place's own zone). */
export const spotOf = (p: Place, tzOverride: string) => ({ lat: p.lat, lng: p.lng, tz: tzOverride || p.tz, elev: 0 });

/** Current time, refreshed every 30 s (0 before mount so server and client render the same). */
export function useNow(every = 30000) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(id);
  }, [every]);
  return now;
}

/** Today's civil day in a zone and whether the Hebrew day has already turned (after sunset). */
export function hebrewToday(astro: Astro, tz: string, lat: number, lng: number, now: number) {
  const day = todayIn(tz);
  const rs = astro.sunRiseSet(day, { lat, lng, tz }, { limb: "upper", refraction: true });
  const after = Number.isFinite(rs.set) && now >= rs.set;
  return { day, after, sunset: rs.set, hebrew: toHebrew(after ? day + DAY : day) };
}

/** Hebrew date in transliteration and in Hebrew letters, stacked. */
export function HDateLabel({ day, lang, big }: { day: number; lang: string; big?: boolean }) {
  const h = toHebrew(day);
  return (
    <span className="inline-flex flex-col">
      <span className={cn("font-semibold text-text-primary", big ? "text-2xl sm:text-3xl" : "text-sm")}>{hebrewDateEn(h, lang)}</span>
      <He className={cn("text-text-secondary", big ? "text-xl" : "text-sm")}>{hebrewDateHe(h)}</He>
    </span>
  );
}
