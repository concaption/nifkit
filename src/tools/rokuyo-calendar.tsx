"use client";
// Rokuyo calendar (六曜 / 旧暦): the rokuyo of every day from the Japanese old lunisolar calendar (kyureki),
// a month grid, the traditional selected days (天赦日, 一粒万倍日, 不成就日, 寅の日, 巳の日), the zassetsu
// (節分, 彼岸, 八十八夜, 土用...) and a finder for days like 大安 or 友引 in the coming months. Cultural
// information only; customs for weddings and funerals are described, not recommended.
import { useEffect, useMemo, useState } from "react";
import { Info } from "@/components/icons";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Segmented, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import type { LunarDate } from "./_faith/lunisolar";
import { DAY, todayIn, ymdFromDay } from "./_faith/zone";
import { dateLabel, num, pageLang, weekdayName } from "./_faith/format";
import { CJK_FONT, TERMS, nativeDate } from "./_east-asian/cycle";
import { YEAR_MAX, YEAR_MIN, useEngines, type Engines } from "./_east-asian/engines";
import { LunarMonth } from "./_east-asian/LunarViews";
import { ROKUYO, ROKUYO_KANA, ROKUYO_KEY, rokuyo, senjitsu, zassetsu, type Senjitsu } from "./_east-asian/japan";

const SEN_NATIVE: Record<Senjitsu, string> = { tenshanichi: "天赦日", ichiryu: "一粒万倍日", fujoju: "不成就日", tora: "寅の日", mi: "巳の日", tsuchinotomi: "己巳の日" };

export default function RokuyoCalendar({ t }: ToolProps) {
  const lang = pageLang();
  const { E, error } = useEngines();
  const [today, setToday] = useState<number | null>(null);
  const [view, setView] = useState<"month" | "find" | "zassetsu">("month");
  useEffect(() => setToday(todayIn("Asia/Tokyo")), []);
  if (error) return <p className="panel text-sm text-semantic-error">{t.loadError}</p>;
  if (!E || today === null) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const L = E.cal("ja");
  const p = L.fromDay(today);
  const r = rokuyo(p);
  const sen = senjitsu(E.astro, today, p);
  const y = ymdFromDay(today).y;

  return (
    <div className="space-y-4">
      <section className="panel flex flex-wrap items-center gap-4" aria-live="polite" aria-label={t.todayTitle}>
        <span lang="ja" className="grid h-20 min-w-20 place-items-center rounded-2xl bg-brand-primary-light px-3 text-3xl font-semibold text-brand-primary" style={{ fontFamily: CJK_FONT }}>
          {ROKUYO[r]}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-text-secondary">{dateLabel(today, lang, "full")}</p>
          <p className="text-xl font-semibold text-text-primary">
            {t[`r_${ROKUYO_KEY[r]}`]} <span lang="ja" className="text-sm font-normal text-text-tertiary">({ROKUYO_KANA[r]})</span>
          </p>
          <p className="text-sm text-text-secondary">{t[`rm_${ROKUYO_KEY[r]}`]}</p>
          <p lang="ja" className="mt-1 text-xs text-text-tertiary" style={{ fontFamily: CJK_FONT }}>
            {nativeDate("ja", p)}
            {sen.length > 0 && ` · ${sen.map((s) => SEN_NATIVE[s]).join(" · ")}`}
          </p>
        </div>
      </section>
      <Segmented
        label={t.view}
        value={view}
        onChange={setView}
        options={[
          { value: "month", label: t.viewMonth },
          { value: "find", label: t.viewFind },
          { value: "zassetsu", label: t.viewZassetsu },
        ]}
      />
      {view === "month" ? (
        <LunarMonth
          E={E}
          cal="ja"
          script="ja"
          lang={lang}
          today={today}
          labels={{ prev: t.prevMonth, next: t.nextMonth, today: t.today }}
          termNames={TERMS.ja}
          decorate={(d, pp) => {
            const s = senjitsu(E.astro, d, pp);
            const ri = rokuyo(pp);
            return {
              sub: ROKUYO[ri],
              dots: s.includes("tenshanichi") ? ["success"] : s.includes("ichiryu") ? ["brand"] : s.includes("fujoju") ? ["muted"] : undefined,
              accent: ri === 0,
              title: [t[`r_${ROKUYO_KEY[ri]}`], ...s.map((x) => SEN_NATIVE[x])].join(" · "),
            };
          }}
          details={(d, pp, term) => <DayInfo t={t} E={E} lang={lang} day={d} p={pp} term={term} />}
        />
      ) : view === "find" ? (
        <Finder t={t} E={E} lang={lang} today={today} />
      ) : (
        <ZassetsuList t={t} E={E} lang={lang} initial={y} />
      )}
      <ul className="panel grid gap-2 sm:grid-cols-2 lg:grid-cols-3" aria-label={t.legend}>
        {ROKUYO.map((n, i) => (
          <li key={n} className="text-sm">
            <span lang="ja" className="font-semibold text-text-primary" style={{ fontFamily: CJK_FONT }}>
              {n}
            </span>{" "}
            <span className="text-text-secondary">{t[`r_${ROKUYO_KEY[i]}`]}</span>
            <p className="text-xs text-text-tertiary">{t[`rm_${ROKUYO_KEY[i]}`]}</p>
          </li>
        ))}
      </ul>
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}

function DayInfo({ t, E, lang, day, p, term }: { t: Record<string, string>; E: Engines; lang: string; day: number; p: LunarDate; term: number | null }) {
  const r = rokuyo(p);
  const s = senjitsu(E.astro, day, p);
  const z = zassetsu(E.astro, ymdFromDay(day).y).filter((x) => day >= x.day && day <= (x.last ?? x.day));
  return (
    <div className="space-y-1">
      <p className="font-medium text-text-primary">{dateLabel(day, lang, "full")}</p>
      <p lang="ja" className="text-text-primary" style={{ fontFamily: CJK_FONT }}>
        {nativeDate("ja", p)} · {ROKUYO[r]}
      </p>
      <p className="text-text-secondary">
        {t[`r_${ROKUYO_KEY[r]}`]}: {t[`rm_${ROKUYO_KEY[r]}`]}
      </p>
      {term !== null && (
        <p lang="ja" className="text-text-secondary">
          {TERMS.ja[term]}
        </p>
      )}
      {s.map((x) => (
        <p key={x} className="text-text-secondary">
          <span lang="ja">{SEN_NATIVE[x]}</span>: {t[`s_${x}`]}
        </p>
      ))}
      {z.map((x) => (
        <p key={x.key} className="text-text-secondary">
          <span lang="ja">{x.native}</span> ({t[`z_${x.key}`]})
        </p>
      ))}
    </div>
  );
}

type Want = `r${number}` | Senjitsu;

function Finder({ t, E, lang, today }: { t: Record<string, string>; E: Engines; lang: string; today: number }) {
  const [want, setWant] = useState<Want>("r0");
  const [months, setMonths] = useState(3);
  const [weekendOnly, setWeekendOnly] = useState(false);
  const L = E.cal("ja");
  const hits = useMemo(() => {
    const out: { day: number; p: LunarDate; s: Senjitsu[] }[] = [];
    const end = today + months * 30.44 * DAY;
    for (let d = today; d < end; d += DAY) {
      if (ymdFromDay(d).y > YEAR_MAX) break;
      const p = L.fromDay(d);
      const s = senjitsu(E.astro, d, p);
      const ok = want.startsWith("r") && want.length <= 2 ? rokuyo(p) === +want.slice(1) : s.includes(want as Senjitsu);
      const wd = new Date(d).getUTCDay();
      if (ok && (!weekendOnly || wd === 0 || wd === 6)) out.push({ day: d, p, s });
    }
    return out;
  }, [E, L, today, months, want, weekendOnly]);
  const options = [
    ...ROKUYO.map((n, i) => ({ value: `r${i}`, label: `${n} ${t[`r_${ROKUYO_KEY[i]}`]}` })),
    ...(Object.keys(SEN_NATIVE) as Senjitsu[]).map((k) => ({ value: k, label: `${SEN_NATIVE[k]} ${t[`sn_${k}`]}` })),
  ];
  return (
    <section className="panel space-y-3" aria-label={t.viewFind}>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-60">
          <Select label={t.findWhat} value={want} onChange={(v) => setWant(v as Want)} options={options} searchable={false} />
        </div>
        <div className="w-32">
          <NumberField label={t.monthsAhead} value={months} min={1} max={24} onChange={(v) => v !== null && setMonths(Math.max(1, Math.min(24, Math.round(v))))} />
        </div>
        <Segmented
          label={t.days}
          value={weekendOnly ? "we" : "all"}
          onChange={(v) => setWeekendOnly(v === "we")}
          options={[
            { value: "all", label: t.allDays },
            { value: "we", label: t.weekends },
          ]}
        />
      </div>
      <p className="text-sm text-text-secondary" aria-live="polite">
        {fmt(t.found, { n: num(hits.length, lang) })}
      </p>
      <ul className="grid gap-x-4 sm:grid-cols-2">
        {hits.map((h) => {
          const wd = new Date(h.day).getUTCDay();
          return (
            <li key={h.day} className={cn("flex items-baseline gap-2 border-b border-border py-1.5 text-sm", (wd === 0 || wd === 6) && "font-medium")}>
              <span className="text-text-primary">{dateLabel(h.day, lang, "medium")}</span>
              <span className="text-text-secondary">{weekdayName(h.day, lang)}</span>
              <span lang="ja" className="ms-auto text-xs text-text-tertiary" style={{ fontFamily: CJK_FONT }}>
                {ROKUYO[rokuyo(h.p)]}
                {h.s.length > 0 && ` · ${h.s.map((x) => SEN_NATIVE[x]).join(" · ")}`}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ZassetsuList({ t, E, lang, initial }: { t: Record<string, string>; E: Engines; lang: string; initial: number }) {
  const [year, setYear] = useState(initial);
  const list = useMemo(() => zassetsu(E.astro, year), [E, year]);
  return (
    <section className="panel space-y-3" aria-label={t.viewZassetsu}>
      <div className="w-36">
        <NumberField label={t.year} value={year} min={YEAR_MIN} max={YEAR_MAX} onChange={(v) => v !== null && v >= YEAR_MIN && v <= YEAR_MAX && setYear(Math.round(v))} />
      </div>
      {(year === 2033 || year === 2034) && <p className="rounded-xl border border-semantic-warning p-3 text-sm text-text-primary">{t.problem2033}</p>}
      <ul className="divide-y divide-border">
        {list.map((z) => (
          <li key={z.key} className="grid gap-1 py-2 text-sm sm:grid-cols-[12rem_minmax(0,1fr)]">
            <span className="text-text-primary">
              {dateLabel(z.day, lang, "medium")}
              {z.last ? ` - ${dateLabel(z.last, lang, "medium")}` : ""}
            </span>
            <span>
              <span lang="ja" className="font-medium text-text-primary" style={{ fontFamily: CJK_FONT }}>
                {z.native}
              </span>{" "}
              <span className="text-text-secondary">{t[`z_${z.key}`]}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
