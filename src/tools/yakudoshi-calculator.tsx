"use client";
// Yakudoshi calculator (厄年): the unlucky years of Japanese custom by counted age (数え年), for men
// (25, 42, 61) and women (19, 33, 37, and 61 at some shrines), each with the year before (前厄) and after
// (後厄), plus longevity celebrations and shichi-go-san years. Customs differ between shrines and regions;
// the year can be counted from 1 January or from Setsubun, as many shrines do.
import { useMemo, useState } from "react";
import { Info } from "@/components/icons";
import { DatePicker } from "@/components/ui/DatePicker";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { Segmented, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { parseIsoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { dateLabel, pageLang } from "./_faith/format";
import { CJK_FONT } from "./_east-asian/cycle";
import { YEAR_MAX, YEAR_MIN, useEngines } from "./_east-asian/engines";
import { zassetsu } from "./_east-asian/japan";
import { CELEBRATIONS, kazoe, yakuYears, type Formula } from "./_east-asian/folk";

const KIND_JA = { mae: "前厄", hon: "本厄", ato: "後厄" } as const;

export default function YakudoshiCalculator({ t }: ToolProps) {
  const lang = pageLang();
  const { E, error } = useEngines();
  const [iso, setIso] = useState("1990-06-15");
  const [f, setF] = useState<Formula>("female");
  const [from, setFrom] = useState<"jan1" | "setsubun">("jan1");
  const [year, setYear] = useState<number | null>(() => ymdFromDay(todayIn("Asia/Tokyo")).y);
  const day = parseIsoDay(iso);
  const r = useMemo(() => {
    if (!E || day === null) return null;
    const by = ymdFromDay(day).y;
    if (by < YEAR_MIN || by > YEAR_MAX - 1) return null;
    let birthYear = by;
    let setsubun: number | null = null;
    if (from === "setsubun") {
      setsubun = zassetsu(E.astro, by).find((z) => z.key === "setsubun")!.day;
      if (day <= setsubun) birthYear = by - 1;
    }
    return { birthYear, setsubun, list: yakuYears(birthYear, f) };
  }, [E, day, f, from]);
  if (error) return <p className="panel text-sm text-semantic-error">{t.loadError}</p>;
  if (!E) return <div className="panel h-64 skeleton" aria-busy="true" />;
  const y = year ?? ymdFromDay(todayIn("Asia/Tokyo")).y;
  const age = r ? kazoe(y, r.birthYear) : 0;
  const now = r?.list.filter((x) => x.year === y) ?? [];
  const byMain = r ? [...new Set(r.list.map((x) => x.main))] : [];
  const birthY = day !== null ? ymdFromDay(day).y : 0;
  const shichigosan = f === "male" ? [3, 5] : [3, 7];

  return (
    <div className="space-y-4">
      <section className="panel space-y-3" aria-label={t.input}>
        <div className="grid gap-3 sm:grid-cols-3">
          <DatePicker label={t.birthDate} value={iso} onChange={setIso} min={`${YEAR_MIN}-01-01`} max={`${YEAR_MAX - 1}-12-31`} />
          <Segmented label={t.gender} showLabel value={f} onChange={setF} options={[{ value: "female", label: t.female }, { value: "male", label: t.male }]} />
          <NumberField label={t.checkYear} value={year} onChange={setYear} min={YEAR_MIN} max={YEAR_MAX} step={1} />
        </div>
        <Segmented label={t.countFrom} showLabel value={from} onChange={setFrom} options={[{ value: "jan1", label: t.fromJan1 }, { value: "setsubun", label: t.fromSetsubun }]} />
        {r?.setsubun != null && <p className="text-xs text-text-tertiary">{fmt(t.setsubunLine, { date: dateLabel(r.setsubun, lang, "medium"), year: r.birthYear })}</p>}
      </section>
      {r && (
        <>
          <section className="panel space-y-1" aria-live="polite">
            <p className="text-sm text-text-secondary">{fmt(t.ageIn, { year: y, age })}</p>
            {now.length ? (
              now.map((x) => (
                <p key={x.main + x.kind} className="text-2xl font-semibold text-text-primary">
                  <span lang="ja" style={{ fontFamily: CJK_FONT }}>
                    {KIND_JA[x.kind]}
                  </span>{" "}
                  {fmt(t[`k_${x.kind}`], { age: x.main })}
                  {x.taiyaku && <span className="ms-2 text-sm text-semantic-warning">{t.taiyaku}</span>}
                  {x.some && <span className="ms-2 text-sm text-text-tertiary">{t.someShrines}</span>}
                </p>
              ))
            ) : (
              <p className="text-2xl font-semibold text-text-primary">{t.notYaku}</p>
            )}
          </section>
          <section className="panel space-y-2" aria-label={t.yakuTable}>
            <h3 className="text-sm font-semibold text-text-primary">{t.yakuTable}</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-start text-xs text-text-tertiary">
                    <th className="py-1 text-start font-medium">{t.countedAge}</th>
                    <th className="py-1 text-start font-medium">{t.maeyaku}</th>
                    <th className="py-1 text-start font-medium">{t.honyaku}</th>
                    <th className="py-1 text-start font-medium">{t.atoyaku}</th>
                  </tr>
                </thead>
                <tbody>
                  {byMain.map((m) => {
                    const row = r.list.filter((x) => x.main === m);
                    return (
                      <tr key={m} className="border-t border-border">
                        <td className="py-1.5 font-medium text-text-primary">
                          {m}
                          {row[0].taiyaku && <span className="ms-1 text-xs text-semantic-warning">{t.taiyaku}</span>}
                          {row[0].some && <span className="ms-1 text-xs text-text-tertiary">{t.someShrines}</span>}
                        </td>
                        {row.map((x) => (
                          <td key={x.kind} className={cn("py-1.5", x.year === y ? "font-semibold text-brand-primary" : "text-text-secondary")} dir="ltr">
                            {x.year}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
          <section className="panel grid gap-4 sm:grid-cols-2">
            <div>
              <h3 className="mb-2 text-sm font-semibold text-text-primary">{t.celebrations}</h3>
              <ul className="space-y-1 text-sm">
                {CELEBRATIONS.map((c) => (
                  <li key={c.key} className="flex justify-between gap-2">
                    <span>
                      <span lang="ja" style={{ fontFamily: CJK_FONT }} className="text-text-primary">
                        {c.ja}
                      </span>{" "}
                      <span className="text-text-secondary">{t[`c_${c.key}`]}</span>
                    </span>
                    <span className="text-text-secondary" dir="ltr">
                      {r.birthYear + c.age - 1}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-text-tertiary">{t.celebrationNote}</p>
            </div>
            <div>
              <h3 className="mb-2 text-sm font-semibold text-text-primary">
                <span lang="ja" style={{ fontFamily: CJK_FONT }}>
                  七五三
                </span>{" "}
                {t.shichigosan}
              </h3>
              <ul className="space-y-1 text-sm">
                {shichigosan.map((a) => (
                  <li key={a} className="text-text-secondary">
                    {fmt(t.sgsLine, { age: a, counted: r.birthYear + a - 1, full: birthY + a })}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-text-tertiary">{t.sgsNote}</p>
            </div>
          </section>
        </>
      )}
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
