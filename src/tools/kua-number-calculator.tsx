"use client";
// Kua number calculator (命卦, Eight Mansions feng shui): the kua from the birth year and the male or female
// formula, with the solar year starting at Lichun (about 4 February), the East or West group, and the
// traditional table of four favourable and four unfavourable directions. Folk tradition, shown as such.
import { useMemo, useState } from "react";
import { Info } from "@/components/icons";
import { DatePicker } from "@/components/ui/DatePicker";
import { cn } from "@/lib/utils";
import { Segmented, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { dayOf, parseIsoDay, ymdFromDay } from "./_faith/zone";
import { dateLabel, pageLang } from "./_faith/format";
import { CJK_FONT } from "./_east-asian/cycle";
import { YEAR_MAX, YEAR_MIN, useEngines } from "./_east-asian/engines";
import { lichun } from "./_east-asian/terms";
import { kuaOf, type Formula } from "./_east-asian/folk";

const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
type Dir = (typeof DIRS)[number];
const GOOD = ["shengqi", "tianyi", "yannian", "fuwei"] as const;
const BAD = ["huohai", "wugui", "liusha", "jueming"] as const;
const STAR_ZH: Record<string, string> = { shengqi: "生气", tianyi: "天医", yannian: "延年", fuwei: "伏位", huohai: "祸害", wugui: "五鬼", liusha: "六煞", jueming: "绝命" };
/** Order: sheng qi, tian yi, yan nian, fu wei, huo hai, wu gui, liu sha, jue ming. */
const TABLE: Record<number, Dir[]> = {
  1: ["SE", "E", "S", "N", "W", "NE", "NW", "SW"],
  2: ["NE", "W", "NW", "SW", "E", "SE", "S", "N"],
  3: ["S", "N", "SE", "E", "SW", "NW", "NE", "W"],
  4: ["N", "S", "E", "SE", "NW", "SW", "W", "NE"],
  6: ["W", "NE", "SW", "NW", "SE", "E", "N", "S"],
  7: ["NW", "SW", "NE", "W", "N", "S", "SE", "E"],
  8: ["SW", "NW", "W", "NE", "S", "N", "E", "SE"],
  9: ["E", "SE", "N", "S", "NE", "W", "SW", "NW"],
};
const TRIGRAM: Record<number, [string, string, string]> = { 1: ["坎", "☵", "kan"], 2: ["坤", "☷", "kun"], 3: ["震", "☳", "zhen"], 4: ["巽", "☴", "xun"], 6: ["乾", "☰", "qian"], 7: ["兑", "☱", "dui"], 8: ["艮", "☶", "gen"], 9: ["离", "☲", "li"] };

export default function KuaNumberCalculator({ t }: ToolProps) {
  const lang = pageLang();
  const { E, error } = useEngines();
  const [iso, setIso] = useState("1990-06-15");
  const [f, setF] = useState<Formula>("female");
  const day = parseIsoDay(iso);
  const info = useMemo(() => {
    if (!E || day === null) return null;
    const y = ymdFromDay(day).y;
    if (y < YEAR_MIN || y > YEAR_MAX) return null;
    const lc = dayOf(lichun(E.astro, y), "Asia/Shanghai");
    const sy = day >= lc ? y : y - 1;
    return { sy, lc, before: day < lc, near: Math.abs(day - lc) <= 86400000 };
  }, [E, day]);
  if (error) return <p className="panel text-sm text-semantic-error">{t.loadError}</p>;
  if (!E) return <div className="panel h-64 skeleton" aria-busy="true" />;
  const k = info ? kuaOf(info.sy, f) : 0;
  const east = [1, 3, 4, 9].includes(k);
  const row = TABLE[k];
  const tg = TRIGRAM[k];

  return (
    <div className="space-y-4">
      <section className="panel space-y-3" aria-label={t.input}>
        <div className="grid gap-3 sm:grid-cols-2">
          <DatePicker label={t.birthDate} value={iso} onChange={setIso} min={`${YEAR_MIN}-01-01`} max={`${YEAR_MAX}-12-31`} />
          <Segmented label={t.formula} showLabel value={f} onChange={setF} options={[{ value: "female", label: t.female }, { value: "male", label: t.male }]} />
        </div>
      </section>
      {info && row && (
        <>
          <section className="panel flex flex-wrap items-center gap-5" aria-live="polite">
            <div className="text-center">
              <p className="text-xs text-text-tertiary">{t.kua}</p>
              <p className="text-6xl font-bold text-text-primary">{k}</p>
            </div>
            <div className="space-y-1">
              <p className="text-lg font-semibold text-text-primary">
                <span lang="zh-Hans" style={{ fontFamily: CJK_FONT }}>
                  {tg[0]} {tg[1]}
                </span>{" "}
                {t[`tg_${tg[2]}`]}
              </p>
              <p className="text-sm text-text-secondary">{east ? t.eastGroup : t.westGroup}</p>
              <p className="text-sm text-text-secondary">{fmt(t.solarYear, { year: info.sy, date: dateLabel(info.lc, lang, "medium") })}</p>
              {info.before && <p className="text-xs text-semantic-warning">{fmt(t.beforeLichun, { year: info.sy })}</p>}
              {info.near && <p className="text-xs text-semantic-warning">{t.nearLichun}</p>}
            </div>
          </section>
          <section className="panel space-y-3" aria-label={t.directions}>
            <h3 className="text-sm font-semibold text-text-primary">{t.directions}</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {[GOOD, BAD].map((list, gi) => (
                <ul key={gi} className="space-y-1.5">
                  <li className={cn("text-xs font-semibold", gi ? "text-semantic-error" : "text-semantic-success")}>{gi ? t.unfavourable : t.favourable}</li>
                  {list.map((s) => {
                    const idx = (gi ? 4 : 0) + list.indexOf(s as never);
                    return (
                      <li key={s} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                        <span className="w-10 font-semibold text-text-primary">{t[`d_${row[idx]}`]}</span>
                        <span lang="zh-Hans" style={{ fontFamily: CJK_FONT }} className="text-text-primary">
                          {STAR_ZH[s]}
                        </span>
                        <span className="text-text-secondary">{t[`s_${s}`]}</span>
                      </li>
                    );
                  })}
                </ul>
              ))}
            </div>
          </section>
        </>
      )}
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
