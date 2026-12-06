"use client";
// Shubh muhurat finder: the windows a panchang marks as auspicious for a place, day by day for a week: Brahma
// muhurta, Abhijit muhurta (not on Wednesday) and the good choghadiyas (Amrit, Shubh, Labh), each flagged when
// it overlaps Rahu kalam, Yamaganda, Gulika or Dur muhurtam. Traditional timings only, no predictions.
import { useMemo, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Segmented, download, type ToolProps } from "./kit";
import { dateLabel, toCsv, weekdayName } from "./_faith/format";
import { DAY, dayOf, isoDay, parseIsoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { CHOGHADIYA_KIND } from "./_hindu/names";
import { choghadiyas, muhurtas, overlap, riseSet, type Window } from "./_hindu/panchang";
import { MethodNote, MethodSettings, PlaceDate, Pill, timeAt, useDateState, useHindu } from "./_hindu/ui";

type Slot = { kind: string; label: string; w: Window; clash: string[] };

export default function ShubhMuhurat({ t }: ToolProps) {
  const h = useHindu("shubh-muhurat");
  const { astro, place, spot, s, opts, lang } = h;
  const [date, setDate] = useDateState(place?.tz);
  const [span, setSpan] = useState<"1" | "7">("7");
  const [clean, setClean] = useState<"all" | "clean">("all");
  const day = place && date ? (parseIsoDay(date) ?? todayIn(place.tz)) : null;

  const days = useMemo(() => {
    if (!astro || !spot || day === null) return [];
    return Array.from({ length: Number(span) }, (_, k) => {
      const d = day + k * DAY;
      const r = riseSet(astro, d, spot, opts.sunrise);
      const prev = riseSet(astro, d - DAY, spot, opts.sunrise);
      const next = riseSet(astro, d + DAY, spot, opts.sunrise);
      const wd = ymdFromDay(d).wd;
      const m = muhurtas(r.rise, r.set, prev.set, next.rise, wd);
      const bad: [string, Window][] = [
        ["rahu", m.rahu],
        ["yamaganda", m.yamaganda],
        ["gulika", m.gulika],
        ...m.durMuhurta.map((w) => ["durMuhurta", w] as [string, Window]),
      ];
      const clash = (w: Window) => bad.filter(([, b]) => overlap(w[0], w[1], b[0], b[1]) > 60000).map(([k]) => k);
      const slots: Slot[] = [{ kind: "brahma", label: t.brahma, w: m.brahma, clash: [] }];
      if (wd !== 3) slots.push({ kind: "abhijit", label: t.abhijit, w: m.abhijit, clash: clash(m.abhijit) });
      for (const c of choghadiyas(r.rise, r.set, next.rise, wd)) {
        if (CHOGHADIYA_KIND[c.name] !== "good") continue;
        slots.push({ kind: c.name, label: `${t[`ch_${c.name}`]} ${c.night ? t.nightTag : t.dayTag}`, w: [c.start, c.end], clash: c.night ? [] : clash([c.start, c.end]) });
      }
      slots.sort((a, b) => a.w[0] - b.w[0]);
      return { d, slots };
    });
  }, [astro, spot?.lat, spot?.lng, spot?.tz, day, span, opts.sunrise, t]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!astro || !place || !spot || day === null || !days.length) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const tz = spot.tz;
  const now = Date.now();
  const csv = () => {
    const c = (ms: number) => `${isoDay(dayOf(ms, tz))} ${timeAt(ms, tz, "24", "en-GB")}`;
    const rows: (string | number)[][] = [["date", "window", "start", "end", "overlaps", "time_zone"]];
    for (const x of days) for (const sl of x.slots) rows.push([isoDay(x.d), sl.kind, c(sl.w[0]), c(sl.w[1]), sl.clash.join(" "), tz]);
    download(toCsv(rows), `shubh-muhurat-${place.name.toLowerCase().replace(/\W+/g, "-")}-${isoDay(day)}.csv`, "text/csv;charset=utf-8");
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <PlaceDate t={t} h={h} date={date} setDate={setDate} label={t.from} />
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap gap-3">
            <Segmented
              label={t.days}
              value={span}
              onChange={setSpan}
              options={[
                { value: "1", label: t.oneDay },
                { value: "7", label: t.sevenDays },
              ]}
            />
            <Segmented
              label={t.filter}
              value={clean}
              onChange={setClean}
              options={[
                { value: "all", label: t.showAll },
                { value: "clean", label: t.onlyClear },
              ]}
            />
          </div>
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={csv}>
            <Download size={15} aria-hidden="true" />
            {t.csv}
          </Button>
        </div>
        {days.map((x) => (
          <section key={x.d} className="panel space-y-2" aria-label={dateLabel(x.d, lang, "long")}>
            <h2 className="text-sm font-semibold text-text-primary">
              {weekdayName(x.d, lang, "long")}, {dateLabel(x.d, lang, "long")}
            </h2>
            <ul className="divide-y divide-border text-sm">
              {x.slots
                .filter((sl) => clean === "all" || !sl.clash.length)
                .map((sl) => (
                  <li key={`${sl.kind}-${sl.w[0]}`} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                    <span className="text-text-primary">
                      {sl.label} {now >= sl.w[0] && now < sl.w[1] && <Pill tone="brand">{t.now}</Pill>}
                    </span>
                    <span className="flex flex-wrap items-center gap-2 tabular-nums text-text-secondary">
                      {timeAt(sl.w[0], tz, s.clock, lang, x.d)} - {timeAt(sl.w[1], tz, s.clock, lang, x.d)}
                      {sl.clash.length ? <Pill tone="bad">{sl.clash.map((k) => t[k]).join(", ")}</Pill> : <Pill tone="good">{t.clear}</Pill>}
                    </span>
                  </li>
                ))}
            </ul>
          </section>
        ))}
        <p className="rounded-md border border-border bg-surface-section px-3 py-2 text-sm text-text-secondary">{t.muhuratNote}</p>
        <MethodNote t={t} s={s} />
      </div>
      <MethodSettings t={t} s={s} set={h.set} reset={h.reset} changed={h.changed} months={false} ayanamsa={false} />
    </div>
  );
}
