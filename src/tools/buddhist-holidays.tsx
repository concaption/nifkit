"use client";
// Buddhist holidays: Vesak and the other festivals of a year by tradition (Thailand, Laos, Cambodia, Sri Lanka,
// Myanmar, Chinese, Vietnamese, Korean, Japanese and Tibetan calendars), a side-by-side table of when each
// country keeps Vesak / the Buddha's birthday, and downloads as a calendar file or CSV. Calculated on the device.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, ChevronLeft, ChevronRight, Download, Sparkles } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel } from "./_pdf-3/ui";
import { useAstro } from "./_faith/useAstro";
import { ICS_MIME, toIcs } from "./_faith/events";
import { DAY, isoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { dateLabel, num, pageLang, toCsv, weekdayName } from "./_faith/format";
import { TRADITIONS, buddhistHolidays, type BHoliday, type Tradition } from "./_buddhist/holidays";

type Settings = { tradition: string };
const DEFAULTS: Settings = { tradition: "thailand" };

export default function BuddhistHolidays({ t }: ToolProps) {
  const lang = pageLang();
  const { astro } = useAstro();
  const [s, set, reset, changed] = useStoredSettings("buddhist-holidays", DEFAULTS);
  const [year, setYear] = useState(0);
  const [today, setToday] = useState(0);
  useEffect(() => {
    const d = todayIn();
    setToday(d);
    setYear(ymdFromDay(d).y);
  }, []);
  const tr = (TRADITIONS as string[]).includes(s.tradition) ? (s.tradition as Tradition) : "thailand";

  const list = useMemo(() => (astro && year ? buddhistHolidays(astro, year, tr) : []), [astro, year, tr]);
  const vesak = useMemo(
    () => (astro && year ? TRADITIONS.map((x) => ({ tr: x, h: buddhistHolidays(astro, year, x).find((h) => h.vesak) })).filter((x) => x.h) : []),
    [astro, year],
  );
  if (!astro || !year) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const name = (h: BHoliday) => t[`h_${h.id}`] ?? h.id;
  const lunar = (h: BHoliday) => {
    if (!h.lunar) return "";
    const p = h.lunar.split("|");
    if (h.tradition === "sriLanka") return "";
    if (p.length === 3) return fmt(t.thaiLunar, { m: p[0], phase: p[1] === "waxing" ? t.waxing : t.waning, n: p[2] });
    return fmt(h.tradition === "tibet" ? t.tibLunar : t.cnLunar, { m: p[0], d: p[1] });
  };
  const span = (h: BHoliday) => (h.end && h.end !== h.day ? fmt(t.range, { a: dateLabel(h.day, lang, "medium"), b: dateLabel(h.end, lang, "medium") }) : `${weekdayName(h.day, lang, "short")}, ${dateLabel(h.day, lang, "long")}`);
  const trLabel = t[`tr_${tr}`];
  const fileBase = `buddhist-holidays-${tr}-${year}`;
  const exportIcs = () =>
    download(
      toIcs(
        list.map((h) => ({ title: name(h), start: h.day, days: h.end ? Math.round((h.end - h.day) / DAY) + 1 : 1, description: [trLabel, lunar(h), t[`d_${h.id}`] ?? ""].filter(Boolean).join(" · "), uid: `bh-${tr}-${h.id}-${isoDay(h.day)}@nifkit.com` })),
        `${t.title} ${year} (${trLabel})`,
      ),
      `${fileBase}.ics`,
      ICS_MIME,
    );
  const exportCsv = () => download(toCsv([["date", "end", "holiday", "tradition", "lunar_date", "estimate"], ...list.map((h) => [isoDay(h.day), h.end ? isoDay(h.end) : "", name(h), trLabel, lunar(h), h.approx ? "yes" : ""])]), `${fileBase}.csv`, "text/csv;charset=utf-8");
  const nextIdx = list.findIndex((h) => (h.end ?? h.day) >= today);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <section className="panel space-y-3" aria-label={trLabel}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <IconButton label={t.prevYear} onClick={() => setYear(year - 1)}>
                <ChevronLeft size={18} className="rtl:rotate-180" />
              </IconButton>
              <h2 className="text-sm font-semibold text-text-primary">{fmt(t.yearTitle, { y: String(year), tr: trLabel })}</h2>
              <IconButton label={t.nextYear} onClick={() => setYear(year + 1)}>
                <ChevronRight size={18} className="rtl:rotate-180" />
              </IconButton>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={exportIcs} disabled={!list.length}>
                <CalendarPlus size={15} aria-hidden="true" />
                {t.addCalendar}
              </Button>
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={exportCsv} disabled={!list.length}>
                <Download size={15} aria-hidden="true" />
                CSV
              </Button>
            </div>
          </div>
          {list.length ? (
            <ul className="divide-y divide-border">
              {list.map((h, i) => (
                <li key={`${h.id}-${h.day}`} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2">
                  <span className="min-w-0">
                    <span className={cn("block text-sm", h.vesak ? "font-semibold text-brand-primary" : "text-text-primary")}>
                      {name(h)}
                      {i === nextIdx && <span className="ms-2 rounded-full bg-surface-section px-2 py-0.5 text-xs font-normal text-text-secondary">{t.next}</span>}
                    </span>
                    <span className="block text-xs text-text-tertiary">{[t[`d_${h.id}`], lunar(h), h.approx ? t.estimate : ""].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="shrink-0 text-sm tabular-nums text-text-secondary">{span(h)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-tertiary">{t.outOfRange}</p>
          )}
        </section>

        <section className="panel space-y-3" aria-label={t.vesakTitle}>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <Sparkles size={16} aria-hidden="true" />
            {fmt(t.vesakTitle, { y: String(year) })}
          </h2>
          <ul className="divide-y divide-border">
            {vesak.map(({ tr: x, h }) => (
              <li key={x} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5 text-sm">
                <button type="button" className="text-start text-text-primary hover:underline" onClick={() => set({ tradition: x })}>
                  {t[`tr_${x}`]} <span className="text-xs text-text-tertiary">· {name(h!)}</span>
                </button>
                <span className="tabular-nums text-text-secondary">
                  {weekdayName(h!.day, lang, "short")}, {dateLabel(h!.day, lang, "medium")}
                  {h!.approx ? ` (${t.estimate})` : ""}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-text-tertiary">{t.vesakNote}</p>
        </section>
        <Note icon={<Sparkles size={15} />}>{fmt(t.note, { n: num(list.length, lang) })}</Note>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.tradition}>
          <Select label={t.tradition} value={tr} onChange={(v) => set({ tradition: v })} options={TRADITIONS.map((x) => ({ value: x, label: t[`tr_${x}`], description: t[`trHint_${x}`] }))} searchable={false} />
          <p className="text-xs text-text-tertiary">{t[`trNote_${tr}`]}</p>
        </Group>
      </SettingsPanel>
    </div>
  );
}
