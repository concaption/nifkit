"use client";
// The 24 solar terms (节气) of a year: the exact instant the sun reaches each multiple of 15 degrees of
// ecliptic longitude, in any time zone (China Standard Time by default, as the Hong Kong Observatory and
// Purple Mountain Observatory publish). Native names in Chinese, Japanese, Korean and Vietnamese, the
// next term with a countdown, and .ics / CSV export.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Download, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { ZoneSelect } from "./_sky-calendar/ZoneSelect";
import { SOLAR_TERM_KEYS } from "./_faith/astro";
import { ICS_MIME, toIcs } from "./_faith/events";
import { DAY, dayOf, localZone } from "./_faith/zone";
import { clock, dateLabel, num, pageLang, toCsv, weekdayName } from "./_faith/format";
import { CJK_FONT, TERMS, TERM_PINYIN, isZhongqi } from "./_east-asian/cycle";
import { YEAR_MAX, YEAR_MIN, useEngines } from "./_east-asian/engines";
import { yearTerms } from "./_east-asian/terms";

type Names = "zh" | "zht" | "ja" | "ko" | "vi";

export default function SolarTerms({ t }: ToolProps) {
  const lang = pageLang();
  const { E, error } = useEngines();
  const [year, setYear] = useState(2026);
  const [tz, setTz] = useState("Asia/Shanghai");
  const [names, setNames] = useState<Names>("zh");
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    setYear(new Date().getFullYear());
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  const list = useMemo(() => (E ? yearTerms(E.astro, year) : []), [E, year]);
  const next = useMemo(() => {
    if (!E || !now) return null;
    const y = new Date(now).getUTCFullYear();
    return [...yearTerms(E.astro, y), ...yearTerms(E.astro, y + 1)].find((x) => x.ms > now) ?? null;
  }, [E, now]);
  if (error) return <p className="panel text-sm text-semantic-error">{t.loadError}</p>;
  if (!E || !now) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const en = (i: number) => t[`term_${SOLAR_TERM_KEYS[i]}`];
  const native = (i: number) => TERMS[names][i];
  const sunLon = E.astro.sunLon(now);
  const left = next ? next.ms - now : 0;
  const ics = () =>
    toIcs(
      list.map((x) => ({ title: `${native(x.index)} ${en(x.index)}`, start: x.ms, timed: true, description: `${x.lon}°`, uid: `jieqi-${x.index}-${year}@nifkit.com` })),
      fmt(t.icsName, { year }),
    );
  const csv = () =>
    toCsv([
      ["term", "native", "pinyin", "longitude", "date", "time", "time_zone", "utc"],
      ...list.map((x) => [en(x.index), native(x.index), TERM_PINYIN[x.index], x.lon, new Date(dayOf(x.ms, tz)).toISOString().slice(0, 10), clock(x.ms, tz, "24", "en-GB"), tz, new Date(x.ms).toISOString().slice(0, 16).replace("T", " ")]),
    ]);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        {next && (
          <section className="panel space-y-3" aria-live="polite">
            <p className="text-sm text-text-secondary">{t.nextTerm}</p>
            <p className="text-3xl font-semibold text-text-primary">
              <span lang={names === "zht" ? "zh-Hant" : names === "zh" ? "zh-Hans" : names} style={{ fontFamily: CJK_FONT }}>
                {native(next.index)}
              </span>{" "}
              <span className="text-xl text-text-secondary">{en(next.index)}</span>
            </p>
            <Stats className="lg:grid-cols-3">
              <Stat label={t.when} value={`${dateLabel(dayOf(next.ms, tz), lang, "medium")} ${clock(next.ms, tz, "auto", lang)}`} />
              <Stat label={t.countdown} value={fmt(t.dh, { d: num(Math.floor(left / DAY), lang), h: num(Math.floor((left % DAY) / 3600000), lang) })} />
              <Stat label={t.sunNow} value={`${num(sunLon, lang, 2)}°`} hint={fmt(t.toGo, { n: num(next.lon - sunLon < 0 ? next.lon - sunLon + 360 : next.lon - sunLon, lang, 2) })} />
            </Stats>
          </section>
        )}
        <section className="panel space-y-3" aria-label={fmt(t.listTitle, { year })}>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-36">
              <NumberField label={t.year} value={year} min={YEAR_MIN} max={YEAR_MAX} onChange={(v) => v !== null && v >= YEAR_MIN && v <= YEAR_MAX && setYear(Math.round(v))} />
            </div>
            <div className="ms-auto flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(ics(), `solar-terms-${year}.ics`, ICS_MIME)}>
                <CalendarPlus size={15} aria-hidden="true" />
                {t.addToCalendar}
              </Button>
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(csv(), `solar-terms-${year}.csv`, "text/csv;charset=utf-8")}>
                <Download size={15} aria-hidden="true" />
                CSV
              </Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-text-tertiary">
                  <th className="py-2 pe-3 text-start font-medium">{t.term}</th>
                  <th className="py-2 pe-3 text-start font-medium">{t.longitude}</th>
                  <th className="py-2 text-start font-medium">{fmt(t.dateIn, { tz: tz.replace(/_/g, " ") })}</th>
                </tr>
              </thead>
              <tbody>
                {list.map((x) => {
                  const d = dayOf(x.ms, tz);
                  const isNext = next?.ms === x.ms;
                  return (
                    <tr key={x.ms} className={cn("border-b border-border last:border-0", isNext && "bg-brand-primary-light", x.ms < now && "text-text-tertiary")}>
                      <td className="py-2 pe-3">
                        <span lang={names === "zht" ? "zh-Hant" : names === "zh" ? "zh-Hans" : names} className="font-medium text-text-primary" style={{ fontFamily: CJK_FONT }}>
                          {native(x.index)}
                        </span>
                        <span className="ms-2 text-text-secondary">{en(x.index)}</span>
                        {isZhongqi(x.index) && <span className="ms-2 text-xs text-text-tertiary">{t.principal}</span>}
                      </td>
                      <td className="py-2 pe-3 text-text-secondary" dir="ltr">
                        {x.lon}°
                      </td>
                      <td className="py-2 text-text-secondary">
                        {dateLabel(d, lang, "medium")} · {weekdayName(d, lang)} · {clock(x.ms, tz, "auto", lang)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
        <Note icon={<Info size={15} />}>{t.note}</Note>
      </div>
      <aside className="panel space-y-4 lg:sticky lg:top-20" aria-label={t.settings}>
        <ZoneSelect label={t.timeZone} search={t.searchZone} value={tz} onChange={setTz} />
        <div className="flex flex-wrap gap-1.5">
          {["Asia/Shanghai", "Asia/Tokyo", "Asia/Seoul", "Asia/Ho_Chi_Minh", localZone()].filter((z, i, a) => a.indexOf(z) === i).map((z) => (
            <Button key={z} type="button" size="sm" variant={z === tz ? "primary" : "ghost"} onClick={() => setTz(z)}>
              {z === localZone() && !["Asia/Shanghai", "Asia/Tokyo", "Asia/Seoul", "Asia/Ho_Chi_Minh"].includes(z) ? t.myZone : z.split("/")[1].replace(/_/g, " ")}
            </Button>
          ))}
        </div>
        <Select
          label={t.names}
          value={names}
          onChange={(v) => setNames(v as Names)}
          options={[
            { value: "zh", label: t.script_zh },
            { value: "zht", label: t.script_zht },
            { value: "ja", label: t.script_ja },
            { value: "ko", label: t.script_ko },
            { value: "vi", label: t.script_vi },
          ]}
          searchable={false}
        />
        <p className="text-xs text-text-tertiary">{t.privacy}</p>
      </aside>
    </div>
  );
}
