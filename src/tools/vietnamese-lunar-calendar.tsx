"use client";
// Vietnamese lunar calendar (Âm lịch): today's âm lịch date and can chi, a month grid with mùng 1 and rằm,
// solar terms and festivals, a two-way converter and Tết dates. Computed for Vietnam's time zone (UTC+7,
// UTC+8 before 1968), so a few years differ from the Chinese calendar (Tết 1985 and 2007).
import { useMemo } from "react";
import { fmt, type ToolProps } from "./kit";
import { BRANCH_VI } from "./_east-asian/cycle";
import { VIETNAMESE_FESTIVALS } from "./_east-asian/festivals";
import { LunarCalendarTool } from "./_east-asian/LunarCalendarTool";
import { useEngines } from "./_east-asian/engines";
import { dateLabel, pageLang } from "./_faith/format";

// Vietnamese zodiac: buffalo for 丑 and cat for 卯.
const VI_ANIMALS = ["rat", "buffalo", "tiger", "cat", "dragon", "snake", "horse", "goat", "monkey", "rooster", "dog", "pig"];

export default function VietnameseLunarCalendar(props: ToolProps) {
  const { t } = props;
  return (
    <LunarCalendarTool
      {...props}
      cfg={{
        slug: "vietnamese-lunar-calendar",
        cal: "vi",
        scripts: ["vi", "zht"],
        festivals: VIETNAMESE_FESTIVALS,
        monthCycle: "lunar",
        animalKey: (b) => `${t[`a_${VI_ANIMALS[b]}`]} (${BRANCH_VI[b]})`,
        extra: (_d, p) => (p.day === 1 ? { dot: ["brand"], chips: [t.mung1] } : p.day === 15 ? { dot: ["brand"], chips: [t.ram] } : null),
        todayExtra: () => <TetCompare t={t} />,
        note: t.note,
      }}
    />
  );
}

/** Tết vs Chinese New Year for this year and the years where they differ. */
function TetCompare({ t }: { t: Record<string, string> }) {
  const lang = pageLang();
  const { E } = useEngines();
  const rows = useMemo(() => {
    if (!E) return [];
    const vi = E.cal("vi");
    const zh = E.cal("zh");
    const y = new Date().getUTCFullYear();
    return [y, y + 1, y + 2].map((yy) => ({ y: yy, vi: vi.newYear(yy), zh: zh.newYear(yy) }));
  }, [E]);
  if (!rows.length) return null;
  return (
    <div className="rounded-xl border border-border p-3 text-sm">
      <p className="mb-1 text-xs text-text-tertiary">{t.tetDates}</p>
      <ul className="space-y-0.5">
        {rows.map((r) => (
          <li key={r.y} className="text-text-primary">
            {fmt(t.tetLine, { year: r.y, date: dateLabel(r.vi, lang, "full") })}
            {r.vi !== r.zh && <span className="ms-2 text-semantic-warning">{fmt(t.tetDiffers, { date: dateLabel(r.zh, lang, "medium") })}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
