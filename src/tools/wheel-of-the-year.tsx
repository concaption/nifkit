"use client";
// Wheel of the Year: the eight Pagan and Wiccan sabbats for any year, with the solstices and equinoxes to
// the minute in your time zone, the cross-quarter days either by the traditional fixed dates or
// astronomically (the Sun at 315, 45, 135 and 225 degrees), for the Northern or Southern Hemisphere.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel } from "./_pdf-3/ui";
import { ICS_MIME, toIcs } from "./_faith/events";
import { clock, dateLabel, num, pageLang, weekdayName } from "./_faith/format";
import { useAstro } from "./_faith/useAstro";
import { DAY, dayFromYmd, dayOf, localZone, todayIn } from "./_faith/zone";

type S = { hemi: "north" | "south"; cross: "fixed" | "astro" };
/** Northern-hemisphere sabbats in calendar order: [key, solar longitude, fixed month, fixed day]. */
const NORTH: [string, number, number, number][] = [
  ["imbolc", 315, 2, 1],
  ["ostara", 0, 3, 0],
  ["beltane", 45, 5, 1],
  ["litha", 90, 6, 0],
  ["lughnasadh", 135, 8, 1],
  ["mabon", 180, 9, 0],
  ["samhain", 225, 10, 31],
  ["yule", 270, 12, 0],
];
/** In the Southern Hemisphere each festival moves half a year: Yule in June, Samhain at the end of April... */
const SOUTH_OF: Record<string, string> = { imbolc: "lughnasadh", ostara: "mabon", beltane: "samhain", litha: "yule", lughnasadh: "imbolc", mabon: "ostara", samhain: "beltane", yule: "litha" };

export default function WheelOfTheYear({ t }: ToolProps) {
  const lang = pageLang();
  const { astro, error } = useAstro();
  const [s, set, reset, changed] = useStoredSettings<S>("wheel-of-the-year", { hemi: "north", cross: "fixed" });
  const [year, setYear] = useState<number | null>(null);
  const [today, setToday] = useState(0);
  const [tz, setTz] = useState("UTC");
  useEffect(() => {
    const d = todayIn();
    setToday(d);
    setYear(new Date(d).getUTCFullYear());
    setTz(localZone());
  }, []);
  const list = useMemo(() => {
    if (!astro || year === null) return [];
    return NORTH.map(([key, lon, m, d]) => {
      const name = s.hemi === "north" ? key : SOUTH_OF[key];
      const quarter = lon % 90 === 0;
      let ms = NaN;
      if (quarter || s.cross === "astro") ms = astro.sunLonTimes(lon, Date.UTC(year, m - 1, 1) - 40 * DAY, Date.UTC(year, m - 1, 1) + 60 * DAY)[0] ?? NaN;
      const day = quarter || s.cross === "astro" ? dayOf(ms, tz) : dayFromYmd(year, m, d);
      return { key: name, lon, quarter, ms, day };
    });
  }, [astro, year, s, tz]);
  if (error) return <p className="panel text-sm text-semantic-error">{error}</p>;
  if (!astro || year === null) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const next = list.find((x) => x.day >= today);
  const ics = () => toIcs(list.map((x) => ({ title: t[`s_${x.key}`], start: x.day, description: t[`d_${x.key}`], uid: `wheel-${x.key}-${year}-${s.hemi}@nifkit.com` })), `${t.icsName} ${year}`);
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        {next && (
          <section className="panel space-y-1" aria-label={t.nextTitle}>
            <p className="text-sm text-text-secondary">{t.nextTitle}</p>
            <p className="text-2xl font-semibold text-text-primary">{t[`s_${next.key}`]}</p>
            <p className="text-sm text-brand-primary">
              {weekdayName(next.day, lang, "long")}, {dateLabel(next.day, lang, "long")} · {next.day === today ? t.today : fmt(t.inDays, { n: num(Math.round((next.day - today) / DAY), lang) })}
            </p>
          </section>
        )}
        <section className="panel space-y-3" aria-label={t.sabbats}>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="w-32">
              <NumberField label={t.year} value={year} min={1600} max={2400} onChange={(v) => v !== null && setYear(Math.round(v))} />
            </div>
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(ics(), `wheel-of-the-year-${year}.ics`, ICS_MIME)}>
              <CalendarPlus size={15} aria-hidden="true" />
              {t.addToCalendar}
            </Button>
          </div>
          <ol className="grid gap-2 sm:grid-cols-2">
            {list.map((x) => (
              <li key={x.key} className={cn("rounded-xl border border-border p-3", x.day < today && "opacity-60", next?.key === x.key && "border-brand-primary")}>
                <p className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-text-primary">{t[`s_${x.key}`]}</span>
                  <span className="text-xs text-text-tertiary">{t[x.quarter ? "quarter" : "crossQuarter"]}</span>
                </p>
                <p className="text-sm text-text-secondary">
                  {weekdayName(x.day, lang, "long")}, {dateLabel(x.day, lang, "long")}
                  {Number.isFinite(x.ms) && (x.quarter || s.cross === "astro") && <span className="ms-1 tabular-nums">{fmt(t.at, { time: clock(x.ms, tz, "auto", lang) })}</span>}
                </p>
                <p className="text-xs text-text-tertiary">{t[`d_${x.key}`]}</p>
              </li>
            ))}
          </ol>
          <p className="text-xs text-text-tertiary">{fmt(t.zoneNote, { tz })}</p>
        </section>
        <Note icon={<Info size={15} />}>{t.note}</Note>
      </div>
      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.settings}>
          <Select
            label={t.hemisphere}
            value={s.hemi}
            onChange={(v) => set({ hemi: v as S["hemi"] })}
            options={[
              { value: "north", label: t.north },
              { value: "south", label: t.south, description: t.southHint },
            ]}
            searchable={false}
          />
          <Select
            label={t.crossQuarters}
            value={s.cross}
            onChange={(v) => set({ cross: v as S["cross"] })}
            options={[
              { value: "fixed", label: t.fixed, description: t.fixedHint },
              { value: "astro", label: t.astro, description: t.astroHint },
            ]}
            searchable={false}
          />
        </Group>
      </SettingsPanel>
    </div>
  );
}
