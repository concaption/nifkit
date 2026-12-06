"use client";
// Chinese zodiac calculator: the birth animal, element and yin or yang from a full birth date, using the
// Lunar New Year boundary (popular custom) or Lichun (the solar-term boundary used in almanacs and bazi).
// Also lists every year of each animal with its New Year date, and the traditional pairings as folk lore.
import { useMemo, useState } from "react";
import { Info } from "@/components/icons";
import { DatePicker, TimePicker } from "@/components/ui/DatePicker";
import { cn } from "@/lib/utils";
import { Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { ANIMALS, BRANCHES, STEMS } from "./_faith/lunisolar";
import { DAY, parseIsoDay, ymdFromDay } from "./_faith/zone";
import { dateLabel, dateTime, pageLang } from "./_faith/format";
import { CJK_FONT, ELEMENT_ZH, cycleText, stemElement, yearCycle } from "./_east-asian/cycle";
import { YEAR_MAX, YEAR_MIN, useEngines } from "./_east-asian/engines";
import { lichun } from "./_east-asian/terms";

// Traditional pairings (folk lore): trines (三合), secret friends (六合) and clashes (六冲).
const TRINES = [[8, 0, 4], [11, 3, 7], [2, 6, 10], [5, 9, 1]];
const SECRET = [1, 0, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2];
const CLASH = (b: number) => (b + 6) % 12;

export default function ChineseZodiacCalculator({ t }: ToolProps) {
  const lang = pageLang();
  const { E, error } = useEngines();
  const [iso, setIso] = useState("1990-06-15");
  const [time, setTime] = useState("12:00");
  const [rule, setRule] = useState<"lny" | "lichun">("lny");
  const [browse, setBrowse] = useState(-1);
  const day = parseIsoDay(iso);
  const res = useMemo(() => {
    if (!E || day === null) return null;
    const y = ymdFromDay(day).y;
    if (y < YEAR_MIN || y > YEAR_MAX) return null;
    const L = E.cal("zh");
    let zy: number;
    let boundary: number;
    let boundaryTimed = false;
    if (rule === "lny") {
      const ny = L.newYear(y);
      zy = day >= ny ? y : y - 1;
      boundary = ny;
    } else {
      const [hh, mm] = time.split(":").map(Number);
      // The birth time is read as China Standard Time (UTC+8), as almanacs date Lichun.
      const ms = day + ((hh || 0) * 60 + (mm || 0) - 480) * 60000;
      const lc = lichun(E.astro, y);
      zy = ms >= lc ? y : y - 1;
      boundary = lc;
      boundaryTimed = true;
    }
    const c = yearCycle(zy);
    return { zy, c, stem: c % 10, branch: c % 12, boundary, boundaryTimed, lny: L.newYear(zy), lnyNext: L.newYear(zy + 1) };
  }, [E, day, rule, time]);
  if (error) return <p className="panel text-sm text-semantic-error">{t.loadError}</p>;
  if (!E) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const nearBoundary = day !== null && res && Math.abs(day - (res.boundaryTimed ? Math.floor(res.boundary / DAY) * DAY : res.boundary)) <= 2 * DAY;

  return (
    <div className="space-y-4">
      <section className="panel space-y-4" aria-label={t.input}>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-48">
            <DatePicker label={t.birthDate} value={iso} onChange={setIso} min={`${YEAR_MIN}-01-01`} max={`${YEAR_MAX}-12-31`} />
          </div>
          {rule === "lichun" && (
            <div className="w-36">
              <TimePicker label={t.birthTime} value={time} onChange={setTime} />
            </div>
          )}
          <Segmented
            label={t.boundary}
            showLabel
            value={rule}
            onChange={setRule}
            options={[
              { value: "lny", label: t.ruleLny },
              { value: "lichun", label: t.ruleLichun },
            ]}
          />
        </div>
        <p className="text-xs text-text-tertiary">{rule === "lny" ? t.ruleLnyHint : t.ruleLichunHint}</p>
      </section>

      {res && (
        <section className="panel space-y-4" aria-live="polite">
          <div className="flex flex-wrap items-center gap-4">
            <span lang="zh-Hans" className="grid h-20 w-20 place-items-center rounded-2xl bg-brand-primary-light text-5xl text-brand-primary" style={{ fontFamily: CJK_FONT }} aria-hidden="true">
              {BRANCHES[res.branch]}
            </span>
            <div className="min-w-0">
              <p className="text-sm text-text-secondary">{t.youAre}</p>
              <p className="text-3xl font-semibold text-text-primary">{fmt(t.animalLine, { element: t[`e_${stemElement(res.stem)}`], animal: t[`a_${ANIMALS[res.branch]}`] })}</p>
              <p className="text-sm text-text-secondary" lang="zh-Hans" style={{ fontFamily: CJK_FONT }}>
                {cycleText(res.c)} · {ELEMENT_ZH[Math.floor(res.stem / 2)]} · {res.stem % 2 ? t.yin : t.yang}
              </p>
            </div>
          </div>
          <Stats className="lg:grid-cols-3">
            <Stat label={t.zodiacYear} value={fmt(t.yearRange, { a: dateLabel(res.lny, lang, "medium"), b: dateLabel(res.lnyNext - DAY, lang, "medium") })} hint={t.byLny} />
            <Stat label={t.stemBranch} value={<span lang="zh-Hans">{cycleText(res.c)} ({cycleText(res.c, "pinyin")})</span>} />
            <Stat label={t.polarity} value={res.stem % 2 ? t.yin : t.yang} hint={t[`e_${stemElement(res.stem)}`]} />
          </Stats>
          {nearBoundary && (
            <p className="rounded-xl border border-semantic-warning p-3 text-sm text-text-primary">
              {fmt(t.nearBoundary, { date: res.boundaryTimed ? dateTime(res.boundary, "Asia/Shanghai", lang, "24") + " (UTC+8)" : dateLabel(res.boundary, lang, "long") })}
            </p>
          )}
          <Pairings t={t} branch={res.branch} />
        </section>
      )}

      <AnimalYears t={t} lang={lang} browse={browse < 0 ? (res?.branch ?? 6) : browse} setBrowse={setBrowse} />
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}

function Pairings({ t, branch }: { t: Record<string, string>; branch: number }) {
  const trine = TRINES.find((g) => g.includes(branch))!.filter((b) => b !== branch);
  const name = (b: number) => t[`a_${ANIMALS[b]}`];
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-text-primary">{t.pairings}</h3>
      <ul className="grid gap-2 sm:grid-cols-3">
        <li className="rounded-xl border border-border p-3">
          <p className="text-xs text-text-tertiary">{t.trine}</p>
          <p className="text-sm text-text-primary">{trine.map(name).join(", ")}</p>
        </li>
        <li className="rounded-xl border border-border p-3">
          <p className="text-xs text-text-tertiary">{t.secretFriend}</p>
          <p className="text-sm text-text-primary">{name(SECRET[branch])}</p>
        </li>
        <li className="rounded-xl border border-border p-3">
          <p className="text-xs text-text-tertiary">{t.clash}</p>
          <p className="text-sm text-text-primary">{name(CLASH(branch))}</p>
        </li>
      </ul>
      <p className="text-xs text-text-tertiary">{t.pairingsNote}</p>
    </div>
  );
}

function AnimalYears({ t, lang, browse, setBrowse }: { t: Record<string, string>; lang: string; browse: number; setBrowse: (b: number) => void }) {
  const { E } = useEngines();
  const thisYear = new Date().getFullYear();
  const rows = useMemo(() => {
    if (!E) return [];
    const L = E.cal("zh");
    const out: { y: number; ny: number; c: number }[] = [];
    for (let y = 1900; y <= thisYear + 30; y++) if ((((y - 4) % 12) + 12) % 12 === browse) out.push({ y, ny: L.newYear(y), c: yearCycle(y) });
    return out;
  }, [E, browse, thisYear]);
  return (
    <section className="panel space-y-3" aria-label={t.yearsOf}>
      <h3 className="text-sm font-semibold text-text-primary">{t.yearsOf}</h3>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t.pickAnimal}>
        {ANIMALS.map((a, b) => (
          <button
            key={a}
            type="button"
            aria-pressed={b === browse}
            onClick={() => setBrowse(b)}
            className={cn("rounded-full border px-3 py-1 text-sm transition-colors", b === browse ? "border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border text-text-secondary hover:border-border-hover")}
          >
            <span lang="zh-Hans" style={{ fontFamily: CJK_FONT }} className="me-1">
              {BRANCHES[b]}
            </span>
            {t[`a_${a}`]}
          </button>
        ))}
      </div>
      <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((r) => (
          <li key={r.y} className={cn("flex items-baseline gap-2 text-sm", r.y === thisYear && "font-semibold")}>
            <span className="w-12 shrink-0 text-text-primary" dir="ltr">
              {r.y}
            </span>
            <span lang="zh-Hans" className="text-text-secondary" style={{ fontFamily: CJK_FONT }}>
              {STEMS[r.c % 10]}
              {BRANCHES[r.c % 12]}
            </span>
            <span className="text-text-tertiary">{t[`e_${stemElement(r.c % 10)}`]}</span>
            <span className="ms-auto text-xs text-text-tertiary">{fmt(t.from, { date: dateLabel(r.ny, lang, "medium") })}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

