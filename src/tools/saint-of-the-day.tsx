"use client";
// Saint of the Day: the celebration of the General Roman Calendar for today or any date (with optional
// memorials and saints whose day is not kept this year because of a Sunday or a higher feast), a short
// description of each, the coming week, national celebrations for a few countries, and a search that finds
// a saint's feast day. Descriptions are Nifkit's own short notes.
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Info, Search } from "@/components/icons";
import { DatePicker } from "@/components/ui/DatePicker";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CopyButton, fmt, type ToolProps } from "./kit";
import { dateLabel, dtf, pageLang, weekdayName } from "./_faith/format";
import { DAY, dayFromYmd, isoDay, parseIsoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { REGIONS, REGION_DEFAULTS, SANCTORALE, romanDay, type Celebration, type LitDay, type RomanOptions } from "./_christian/roman";
import { celBio, celName, gradeKey, type RomanData } from "./_christian/litnames";
import { ColorChip, Note, useLocaleData, useStored } from "./_christian/ui";

export default function SaintOfTheDay({ t, c }: ToolProps) {
  const lang = pageLang();
  const today = todayIn();
  const [day, setDay] = useState(today);
  const [region, setRegion] = useStored("nifkit:christian:saint-region", "");
  const [q, setQ] = useState("");
  const { data } = useLocaleData<RomanData>("roman-calendar", lang);
  const opt: RomanOptions = { epiphanySunday: false, ascensionSunday: false, corpusSunday: false, ...REGION_DEFAULTS[region], region };
  const x = romanDay(day, opt);
  const week = Array.from({ length: 7 }, (_, i) => romanDay(day + (i + 1) * DAY, opt));

  // Saints of the day: everything the calendar lists for this date, whether kept, optional or impeded.
  const saints: Celebration[] = [x.principal, ...x.optional, ...x.omitted].filter((s) => s.grade !== "D" && s.id !== "saturday-mary" && (!data || !!data.celebrations[s.id]));
  const dayMonth = (d: number) => dtf(lang, { timeZone: "UTC", day: "numeric", month: "long" }).format(d);
  const main = saints[0];
  const copy = main ? `${dateLabel(day, lang, "long")}: ${celName(main, x, data, lang)}` : "";

  const results = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (k.length < 2 || !data) return [];
    const y = ymdFromDay(day).y;
    return SANCTORALE.filter(([, id, , , r]) => !r || r === region)
      .filter(([, id]) => (data.celebrations[id]?.[0] ?? id).toLowerCase().includes(k))
      .slice(0, 12)
      .map(([md, id, grade, , r]) => {
        const [m, d] = md.split("-").map(Number);
        return { id, grade, r, day: dayFromYmd(y, m, d) };
      });
  }, [q, data, day, region]);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="panel flex flex-wrap items-end gap-3">
        <div className="flex items-end gap-2">
          <IconButton label={t.prevDay} onClick={() => setDay(day - DAY)}>
            <ChevronLeft size={18} className="rtl:rotate-180" />
          </IconButton>
          <DatePicker label={t.date} value={isoDay(day)} onChange={(v) => setDay(parseIsoDay(v) ?? today)} />
          <IconButton label={t.nextDay} onClick={() => setDay(day + DAY)}>
            <ChevronRight size={18} className="rtl:rotate-180" />
          </IconButton>
        </div>
        <Select label={t.region} value={region} onChange={setRegion} searchable={false} options={REGIONS.map((r) => ({ value: r, label: t["region_" + (r || "general")] }))} containerClassName="min-w-56" />
      </div>

      <section className="panel space-y-4" aria-live="polite">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-text-tertiary">
              {day === today ? `${t.today} · ` : ""}
              {dateLabel(day, lang, "full")}
            </p>
            <h2 className="mt-1 text-2xl font-semibold text-text-primary">{main ? celName(main, x, data, lang) : celName(x.principal, x, data, lang)}</h2>
          </div>
          {copy && <CopyButton text={copy} c={c} />}
        </div>
        {saints.length === 0 && <p className="text-sm text-text-secondary">{t.noSaint}</p>}
        <ul className="space-y-3">
          {saints.map((s, i) => (
            <SaintRow key={s.id} s={s} x={x} t={t} data={data} lang={lang} first={i === 0} />
          ))}
        </ul>
        {x.principal.grade === "D" && x.principal.rank <= 6 && saints.length > 0 && <p className="text-xs text-text-tertiary">{fmt(t.dayIs, { name: celName(x.principal, x, data, lang) })}</p>}
      </section>

      <section className="panel space-y-2" aria-label={t.comingWeek}>
        <h2 className="text-sm font-semibold text-text-primary">{t.comingWeek}</h2>
        <ul className="divide-y divide-border">
          {week.map((w) => (
            <li key={w.day}>
              <button type="button" onClick={() => setDay(w.day)} className="flex w-full items-baseline gap-3 py-2 text-start hover:text-brand-primary">
                <span className="w-24 shrink-0 text-xs text-text-tertiary">
                  {weekdayName(w.day, lang, "short")} {dayMonth(w.day)}
                </span>
                <span className="min-w-0 text-sm text-text-primary">{celName(w.principal.grade === "D" && w.optional[0] && w.optional[0].id !== "saturday-mary" ? w.optional[0] : w.principal, w, data, lang)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel space-y-3" aria-label={t.find}>
        <Input label={t.find} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.findPlaceholder} dir="auto" />
        {q.trim().length >= 2 && (
          <ul className="space-y-1 text-sm" aria-live="polite">
            {results.length === 0 && <li className="text-text-tertiary">{t.noMatch}</li>}
            {results.map((r) => (
              <li key={r.id + r.day}>
                <button type="button" className="flex w-full flex-wrap items-baseline gap-x-3 py-1 text-start hover:text-brand-primary" onClick={() => setDay(r.day)}>
                  <Search size={13} aria-hidden="true" className="text-text-tertiary" />
                  <span className="text-text-primary">{data?.celebrations[r.id]?.[0]}</span>
                  <span className="text-xs text-text-tertiary">{dayMonth(r.day)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}

function SaintRow({ s, x, t, data, lang, first }: { s: Celebration; x: LitDay; t: Record<string, string>; data: RomanData | null; lang: string; first: boolean }) {
  const kept = x.principal.id === s.id;
  const optional = x.optional.some((o) => o.id === s.id);
  const status = kept ? (s.moved ? t.transferred : "") : optional ? t.mayBeKept : t.notKept;
  return (
    <li className={first ? "" : "border-t border-border pt-3"}>
      {!first && <p className="font-medium text-text-primary">{celName(s, x, data, lang)}</p>}
      <p className="text-sm text-text-secondary">{celBio(s, data)}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className="rounded-full bg-surface-section px-2 py-0.5 text-text-primary">{t[gradeKey(s, x)]}</span>
        <ColorChip color={s.color} label={t["color_" + s.color]} className="text-xs" />
        {s.region && <span className="text-text-tertiary">{t["region_" + s.region]}</span>}
        {status && <span className="text-text-tertiary">{status}</span>}
      </div>
    </li>
  );
}
