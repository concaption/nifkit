"use client";
// Orthodox Church Calendar: the Eastern Orthodox year on the Old (Julian) or New (Revised Julian) calendar.
// A month grid with the fasting level of each day, the feasts of the selected day with its church (old
// style) date, the Twelve Great Feasts and the Paschal cycle for the year, the fasting periods, and export
// to CSV or a calendar. Fasting follows common practice in simplified form.
import { useMemo, useState } from "react";
import { Download, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Segmented, download, fmt, type ToolProps } from "./kit";
import { CalendarGrid } from "./_faith/CalendarGrid";
import { gregMonthName, weekStart } from "./_faith/calendar-system";
import { ICS_MIME, toIcs } from "./_faith/events";
import { dateLabel, monthYear, num, pageLang, toCsv } from "./_faith/format";
import { DAY, dayFromYmd, isoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { fastingPeriods, orthodoxYear, type FastLevel, type ODay, type OrthoCal } from "./_christian/orthodox";
import { Note, useStored } from "./_christian/ui";

const FAST_COLOR: Record<FastLevel, string> = { free: "#2e7d32", none: "transparent", dairy: "#f9a825", fish: "#1e88e5", fast: "#6a1b9a", strict: "#212121" };
const LEVELS: FastLevel[] = ["free", "dairy", "fish", "fast", "strict"];

export default function OrthodoxChurchCalendar({ t }: ToolProps) {
  const lang = pageLang();
  const today = todayIn();
  const [cal, setCal] = useStored<OrthoCal>("nifkit:christian:ortho-cal", "julian");
  const [sel, setSel] = useState(today);
  const [ym, setYm] = useState(() => {
    const p = ymdFromDay(today);
    return { y: p.y, m: p.m };
  });
  const year = useMemo(() => orthodoxYear(ym.y, cal), [ym.y, cal]);
  const selYear = useMemo(() => orthodoxYear(ymdFromDay(sel).y, cal), [sel, cal]);
  const x = selYear.find((d) => d.day === sel);
  const periods = useMemo(() => fastingPeriods(ym.y, cal), [ym.y, cal]);

  const step = (n: number) => {
    const m0 = ym.m - 1 + n;
    const y = ym.y + Math.floor(m0 / 12);
    const m = (((m0 % 12) + 12) % 12) + 1;
    setYm({ y, m });
    setSel(dayFromYmd(y, m, 1));
  };
  const first = dayFromYmd(ym.y, ym.m, 1);
  const days = year.filter((d) => ymdFromDay(d.day).m === ym.m);
  const great = year.filter((d) => d.feasts.some((f) => f.rank === "great"));
  const fname = (id: string) => t["f_" + id] ?? id;
  const churchLabel = (d: ODay) => `${num(d.church.d, lang)} ${gregMonthName(d.church.m, lang)}`;

  const exportYear = (kind: "csv" | "ics") => {
    if (kind === "csv") {
      const rows = [[t.colDate, t.colChurch, t.colFeasts, t.colFast]];
      for (const d of year) rows.push([isoDay(d.day), `${d.church.y}-${String(d.church.m).padStart(2, "0")}-${String(d.church.d).padStart(2, "0")}`, d.feasts.map((f) => fname(f.id)).join("; "), t["fast_" + d.fast]]);
      download(toCsv(rows), `orthodox-calendar-${ym.y}-${cal}.csv`, "text/csv;charset=utf-8");
    } else {
      const ev = year.flatMap((d) => d.feasts.filter((f) => f.rank !== "minor").map((f) => ({ title: fname(f.id), start: d.day })));
      download(toIcs(ev, fmt(t.calName, { y: ym.y })), `orthodox-feasts-${ym.y}-${cal}.ics`, ICS_MIME);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="panel space-y-3">
        <Segmented label={t.calendar} showLabel value={cal} onChange={setCal} options={[{ value: "julian", label: t.cal_julian }, { value: "revised", label: t.cal_revised }]} />
        <p className="text-xs text-text-tertiary">{cal === "julian" ? t.calNote_julian : t.calNote_revised}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => exportYear("csv")}>
            <Download size={15} aria-hidden="true" />
            {fmt(t.csvYear, { y: ym.y })}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => exportYear("ics")}>
            <Download size={15} aria-hidden="true" />
            {t.icsYear}
          </Button>
        </div>
      </div>

      {x && (
        <section className="panel space-y-2" aria-live="polite" aria-label={t.dayDetails}>
          <p className="text-xs text-text-tertiary">
            {sel === today ? `${t.today} · ` : ""}
            {dateLabel(sel, lang, "full")}
            {cal === "julian" ? ` · ${fmt(t.oldStyle, { date: churchLabel(x) })}` : ""}
          </p>
          {x.feasts.length ? (
            <ul className="space-y-1">
              {x.feasts.map((f) => (
                <li key={f.id} className="flex flex-wrap items-baseline gap-2">
                  <span className={f.rank === "great" ? "text-xl font-semibold text-text-primary" : f.rank === "major" ? "text-lg font-medium text-text-primary" : "text-base text-text-primary"}>{fname(f.id)}</span>
                  <span className="text-xs text-text-tertiary">{t["rank_" + f.rank]}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-base text-text-secondary">{t.noFeast}</p>
          )}
          <p className="flex flex-wrap items-center gap-2 text-sm text-text-primary">
            <FastDot level={x.fast} />
            {t["fast_" + x.fast]}
            {x.period && x.period !== "christmastide" && <span className="text-text-tertiary">· {t["period_" + x.period]}</span>}
          </p>
        </section>
      )}

      <CalendarGrid
        title={monthYear(first, lang)}
        lang={lang}
        weekStart={weekStart(lang)}
        today={today}
        selected={sel}
        onSelect={setSel}
        onPrev={() => step(-1)}
        onNext={() => step(1)}
        onToday={() => {
          const p = ymdFromDay(today);
          setYm({ y: p.y, m: p.m });
          setSel(today);
        }}
        labels={{ prev: t.prevMonth, next: t.nextMonth, today: t.today, grid: t.grid }}
        days={days.map((d) => ({
          day: d.day,
          label: num(ymdFromDay(d.day).d, lang),
          sub: cal === "julian" ? num(d.church.d, lang) : undefined,
          accent: d.feasts.some((f) => f.rank === "great"),
          title: [...d.feasts.map((f) => fname(f.id)), t["fast_" + d.fast]].join(" · "),
          mark: d.fast !== "none" ? <FastDot level={d.fast} /> : undefined,
        }))}
      />
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-tertiary">
        {LEVELS.map((l) => (
          <span key={l} className="inline-flex items-center gap-1.5">
            <FastDot level={l} />
            {t["fast_" + l]}
          </span>
        ))}
        {cal === "julian" && <span>{t.subLegend}</span>}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="panel space-y-2" aria-label={t.greatFeasts}>
          <h2 className="text-sm font-semibold text-text-primary">{fmt(t.greatFeasts, { y: ym.y })}</h2>
          <ul className="divide-y divide-border text-sm">
            {great.map((d) => (
              <li key={d.day}>
                <button type="button" onClick={() => setSel(d.day)} className="flex w-full items-baseline gap-3 py-1.5 text-start hover:text-brand-primary">
                  <span className="w-24 shrink-0 text-xs text-text-tertiary">{dateLabel(d.day, lang, "medium")}</span>
                  <span className="text-text-primary">{d.feasts.filter((f) => f.rank === "great").map((f) => fname(f.id)).join(", ")}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel space-y-2" aria-label={t.fasts}>
          <h2 className="text-sm font-semibold text-text-primary">{fmt(t.fasts, { y: ym.y })}</h2>
          <ul className="divide-y divide-border text-sm">
            {periods.map((p) => (
              <li key={p.id + p.from}>
                <button type="button" onClick={() => setSel(p.from)} className="flex w-full flex-col py-1.5 text-start hover:text-brand-primary">
                  <span className="text-text-primary">{t["period_" + p.id]}</span>
                  <span className="text-xs text-text-tertiary">
                    {dateLabel(p.from, lang, "medium")} - {dateLabel(p.to, lang, "medium")} ({fmt(t.nDays, { n: num(Math.round((p.to - p.from) / DAY) + 1, lang) })})
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="text-xs text-text-tertiary">{t.wedFri}</p>
        </section>
      </div>
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}

function FastDot({ level }: { level: FastLevel }) {
  return <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-full border border-border" style={{ background: FAST_COLOR[level] }} />;
}
