"use client";
// Jain calendar (panchang): today's tithi, paksha and month, the Vira Nirvana Samvat year, a month grid
// with the parva tithis marked, and the year's Jain festivals (Mahavir Jayanti, Paryushan, Samvatsari,
// Das Lakshana, Diwali / Mahavir Nirvan, Gyan Panchami, Ayambil Oli...) for a chosen place, with .ics.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { CalendarGrid, type GridDay } from "./_faith/CalendarGrid";
import { weekStart } from "./_faith/calendar-system";
import { ICS_MIME, toIcs } from "./_faith/events";
import { dateLabel, num, pageLang, weekdayName } from "./_faith/format";
import { PlacePicker, placeTx, usePlace } from "./_faith/place";
import { useAstro } from "./_faith/useAstro";
import { DAY, dayFromYmd, todayIn, ymdFromDay } from "./_faith/zone";
import { MONTHS_LATIN, makePanchang, tithiName, type Panchang } from "./_faith-misc/panchang-lite";

/** Parva tithis (index within the paksha, 0-based): Bij, Pancham, Atham, Agiyaras, Chaudas, Punam / Amas. */
const PARVA = new Set([1, 4, 7, 10, 13, 14]);
const MONTHS_DEV = ["चैत्र", "वैशाख", "ज्येष्ठ", "आषाढ़", "श्रावण", "भाद्रपद", "आश्विन", "कार्तिक", "मार्गशीर्ष", "पौष", "माघ", "फाल्गुन"];
type Fest = { key: string; day: number; days?: number };

function festivals(P: Panchang, gy: number): Fest[] {
  const out: Fest[] = [];
  const add = (key: string, day: number | null, days?: number) => day !== null && out.push({ key, day, days });
  add("mahavirJayanti", P.tithiDay(gy, 0, 12, "sunrise"));
  add("olipChaitra", P.tithiDay(gy, 0, 6, "sunrise"), 9);
  add("akshayaTritiya", P.tithiDay(gy, 1, 2, "sunrise"));
  const samv = P.tithiDay(gy, 5, 3, "sunrise");
  if (samv !== null) {
    add("paryushan", samv - 7 * DAY, 8);
    add("samvatsari", samv);
  }
  const dl = P.tithiDay(gy, 5, 4, "sunrise");
  const ac = P.tithiDay(gy, 5, 13, "sunrise");
  if (dl !== null && ac !== null) add("dasLakshana", dl, Math.round((ac - dl) / DAY) + 1);
  add("kshamavani", P.tithiDay(gy, 5, 15, "sunrise"));
  add("oliAshvin", P.tithiDay(gy, 6, 6, "sunrise"), 9);
  const diwali = P.tithiDay(gy, 6, 29, "sunset");
  if (diwali !== null) {
    add("nirvan", diwali);
    add("newYear", diwali + DAY);
  }
  add("gyanPanchami", P.tithiDay(gy, 7, 4, "sunrise"));
  add("kartikPurnima", P.tithiDay(gy, 7, 14, "sunrise"));
  add("maunEkadashi", P.tithiDay(gy, 8, 10, "sunrise"));
  return out.filter((f) => new Date(f.day).getUTCFullYear() === gy).sort((a, b) => a.day - b.day);
}

export default function JainCalendar({ t }: ToolProps) {
  const lang = pageLang();
  const { astro, error } = useAstro();
  const { place, setCity, setPoint } = usePlace({ fallback: "Ahmedabad|IN" });
  const [s, set, reset, changed] = useStoredSettings("jain-calendar", { latinMonths: true });
  const [today, setToday] = useState<number | null>(null);
  const [view, setView] = useState<{ y: number; m: number } | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [gy, setGy] = useState<number | null>(null);
  useEffect(() => {
    if (!place) return;
    const d = todayIn(place.tz);
    setToday(d);
    setSel(d);
    const g = ymdFromDay(d);
    setView((v) => v ?? { y: g.y, m: g.m });
    setGy((y) => y ?? g.y);
  }, [place]);
  const P = useMemo(() => (astro && place ? makePanchang(astro, { lat: place.lat, lng: place.lng, tz: place.tz }) : null), [astro, place]);
  const fests = useMemo(() => (P && gy !== null ? festivals(P, gy) : []), [P, gy]);
  const viewFests = useMemo(() => (P && view ? [...festivals(P, view.y), ...(view.m === 1 ? festivals(P, view.y - 1) : [])] : []), [P, view]);
  const grid = useMemo(() => {
    if (!P || !view) return [];
    const start = dayFromYmd(view.y, view.m, 1);
    const len = Math.round((dayFromYmd(view.m === 12 ? view.y + 1 : view.y, view.m === 12 ? 1 : view.m + 1, 1) - start) / DAY);
    return Array.from({ length: len }, (_, i) => P.dayInfo(start + i * DAY));
  }, [P, view]);
  if (error) return <p className="panel text-sm text-semantic-error">{error}</p>;
  if (!P || !place || !view || today === null || gy === null) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const monthName = (i: number) => (s.latinMonths ? MONTHS_LATIN[i] : MONTHS_DEV[i]);
  const tithiLabel = (tt: number) => fmt(t.tithiFmt, { paksha: t[tt < 15 ? "shukla" : "krishna"], tithi: tithiName(tt) });
  const info = P.dayInfo(today);
  // Vira Nirvana Samvat: a new year starts the day after Diwali (Kartika Shukla Pratipada).
  const diwaliThis = P.tithiDay(ymdFromDay(today).y, 6, 29, "sunset");
  const vns = ymdFromDay(today).y + (diwaliThis !== null && today > diwaliThis ? 527 : 526);
  const vs = vns - 470;
  const festOn = (day: number) => viewFests.filter((f) => day >= f.day && day < f.day + (f.days ?? 1) * DAY);
  const days: GridDay[] = grid.map((d) => {
    const fs = festOn(d.day);
    const parva = PARVA.has(d.tithi % 15) || d.tithi === 29;
    return {
      day: d.day,
      label: num(ymdFromDay(d.day).d, lang),
      sub: `${d.paksha === "shukla" ? t.sh : t.kr} ${num((d.tithi % 15) + 1, lang)}`,
      dots: [...(parva ? (["muted"] as const) : []), ...fs.map(() => "brand" as const)],
      title: [tithiLabel(d.tithi), ...fs.map((f) => t[`f_${f.key}`])].join(", "),
      accent: fs.length > 0,
    };
  });
  const step = (n: number) => {
    let { y, m } = view;
    m += n;
    if (m < 1) (y -= 1), (m = 12);
    if (m > 12) (y += 1), (m = 1);
    setView({ y, m });
  };
  const ics = () => toIcs(fests.map((f) => ({ title: t[`f_${f.key}`], start: f.day, days: f.days ?? 1, description: fmt(t.icsNote, { city: place.name }), uid: `jain-${f.key}-${gy}@nifkit.com` })), `${t.icsName} ${gy}`);
  const selInfo = sel !== null ? P.dayInfo(sel) : null;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <section className="panel space-y-1" aria-label={t.todayTitle}>
          <p className="text-sm text-text-secondary">
            {weekdayName(today, lang, "long")}, {dateLabel(today, lang, "long")} · {place.name}
          </p>
          <p className="text-2xl font-semibold text-text-primary">{tithiLabel(info.tithi)}</p>
          <p className="text-sm text-text-secondary">
            {fmt(t.monthLine, { m: monthName(info.month), adhika: info.adhika ? ` (${t.adhika})` : "" })} · {fmt(t.vnsLine, { y: num(vns, lang) })} · {fmt(t.vsLine, { y: num(vs, lang) })}
          </p>
          {(PARVA.has(info.tithi % 15) || info.tithi === 29) && <p className="text-sm font-medium text-brand-primary">{t.parvaToday}</p>}
          <p className="text-xs text-text-tertiary">{t.sunriseNote}</p>
        </section>

        <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
          <CalendarGrid
            title={new Intl.DateTimeFormat(lang, { timeZone: "UTC", month: "long", year: "numeric" }).format(dayFromYmd(view.y, view.m, 1))}
            subtitle={t.gridSub}
            days={days}
            lang={lang}
            weekStart={weekStart(lang)}
            today={today}
            selected={sel}
            onSelect={setSel}
            onPrev={() => step(-1)}
            onNext={() => step(1)}
            onToday={() => {
              const g = ymdFromDay(today);
              setView({ y: g.y, m: g.m });
              setSel(today);
            }}
            labels={{ prev: t.prev, next: t.next, today: t.today }}
          >
            {sel !== null && selInfo && (
              <div className="space-y-1">
                <p className="font-medium text-text-primary">
                  {weekdayName(sel, lang, "long")}, {dateLabel(sel, lang, "long")}
                </p>
                <p className="text-text-secondary">
                  {tithiLabel(selInfo.tithi)} · {monthName(selInfo.month)}
                  {selInfo.adhika ? ` (${t.adhika})` : ""}
                </p>
                {festOn(sel).map((f) => (
                  <p key={f.key} className="text-brand-primary">
                    {t[`f_${f.key}`]}
                  </p>
                ))}
              </div>
            )}
          </CalendarGrid>

          <section className="panel space-y-3" aria-label={t.festivals}>
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div className="w-32">
                <NumberField label={t.year} value={gy} min={1950} max={2100} onChange={(v) => v !== null && setGy(Math.round(v))} />
              </div>
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(ics(), `jain-festivals-${gy}.ics`, ICS_MIME)}>
                <CalendarPlus size={15} aria-hidden="true" />
                {t.addToCalendar}
              </Button>
            </div>
            <ul className="divide-y divide-border">
              {fests.map((f) => (
                <li key={f.key} className={cn("flex flex-wrap items-baseline justify-between gap-2 py-2", f.day + (f.days ?? 1) * DAY <= today && "opacity-60")}>
                  <span className="text-sm text-text-primary">{t[`f_${f.key}`]}</span>
                  <span className="text-sm tabular-nums text-text-secondary">
                    {weekdayName(f.day, lang)} {dateLabel(f.day, lang, "medium")}
                    {f.days && f.days > 1 ? ` - ${dateLabel(f.day + (f.days - 1) * DAY, lang, "medium")}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <Note icon={<Info size={15} />}>{t.note}</Note>
      </div>
      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.place}>
          <PlacePicker place={place} setCity={setCity} setPoint={setPoint} tx={placeTx(t)} locale={lang} />
          <p className="text-xs text-text-tertiary">{t.placeHint}</p>
        </Group>
        <Group title={t.display}>
          <Toggle label={t.latinMonths} hint={t.latinMonthsHint} v={s.latinMonths} set={(v) => set({ latinMonths: v })} />
        </Group>
      </SettingsPanel>
    </div>
  );
}
