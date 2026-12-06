"use client";
// Korean lunar calendar (음력): solar to lunar and back with leap months (윤달), 간지, 손 없는 날 (lunar days
// ending in 9 or 0, traditionally chosen for moving house), and the Seollal and Chuseok holiday dates.
// Our engine follows Korea's historical time zones (KST since 1961-08-10), as KASI publishes.
import { useMemo } from "react";
import { fmt, type ToolProps } from "./kit";
import { KOREAN_FESTIVALS, festivalsOfYear } from "./_east-asian/festivals";
import { LunarCalendarTool } from "./_east-asian/LunarCalendarTool";
import { CAL_ZONE, useEngines } from "./_east-asian/engines";
import { dateLabel, pageLang } from "./_faith/format";

export default function KoreanLunarConverter(props: ToolProps) {
  const { t } = props;
  return (
    <LunarCalendarTool
      {...props}
      cfg={{
        slug: "korean-lunar-converter",
        cal: "ko",
        scripts: ["ko", "zht"],
        festivals: KOREAN_FESTIVALS,
        monthCycle: "lunar",
        extra: (_d, p) => (p.day % 10 === 9 || p.day % 10 === 0 ? { dot: ["success"], chips: [t.sonEomneun] } : null),
        todayExtra: () => <Holidays t={t} />,
        note: t.note,
      }}
    />
  );
}

function Holidays({ t }: { t: Record<string, string> }) {
  const lang = pageLang();
  const { E } = useEngines();
  const rows = useMemo(() => {
    if (!E) return [];
    const L = E.cal("ko");
    const y = new Date().getUTCFullYear();
    return [y, y + 1, y + 2].map((yy) => {
      const hits = festivalsOfYear(E.astro, L, CAL_ZONE.ko, KOREAN_FESTIVALS, yy);
      return { y: yy, seollal: hits.find((h) => h.f.id === "seollal")!, chuseok: hits.find((h) => h.f.id === "chuseok")! };
    });
  }, [E]);
  if (!rows.length) return null;
  const range = (a: number, b: number) => `${dateLabel(a, lang, "medium")} - ${dateLabel(b, lang, "medium")}`;
  return (
    <div className="overflow-x-auto rounded-xl border border-border p-3 text-sm">
      <table className="w-full">
        <caption className="mb-1 text-start text-xs text-text-tertiary">{t.holidayTable}</caption>
        <thead>
          <tr className="text-xs text-text-tertiary">
            <th className="pe-3 text-start font-medium">{t.year}</th>
            <th className="pe-3 text-start font-medium">{t.f_seollal}</th>
            <th className="text-start font-medium">{t.f_chuseok}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.y}>
              <td className="pe-3 py-0.5 text-text-primary" dir="ltr">
                {r.y}
              </td>
              <td className="pe-3 py-0.5 text-text-primary">{range(r.seollal.first, r.seollal.last)}</td>
              <td className="py-0.5 text-text-primary">{range(r.chuseok.first, r.chuseok.last)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-xs text-text-tertiary">{fmt(t.substituteNote, {})}</p>
    </div>
  );
}
