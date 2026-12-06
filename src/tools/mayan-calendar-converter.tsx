"use client";
// Maya calendar converter: any date to the Long Count, Tzolk'in, Haab' and Lord of the Night, and a Long
// Count back to the date, with the GMT correlation (584283) or the astronomical variant (584285).
import { useEffect, useState } from "react";
import { Info } from "@/components/icons";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { CopyButton, Segmented, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Note } from "./_pdf-3/ui";
import { mayaFromJdn } from "./_faith/calendar-system";
import { dayFromJdn, gregorianToJdn, jdnToGregorian } from "./_faith/computus";
import { dateLabel, num, pageLang, weekdayName } from "./_faith/format";
import { todayIn, ymdFromDay } from "./_faith/zone";

const UNITS = ["baktun", "katun", "tun", "winal", "kin"] as const;
const SIZE = [144000, 7200, 360, 20, 1];
const MAX = [19, 19, 17, 17, 19];

export default function MayanCalendarConverter({ t, c }: ToolProps) {
  const lang = pageLang();
  const [s, set] = useStoredSettings<{ corr: number }>("mayan-calendar-converter", { corr: 584283 });
  const [mode, setMode] = useState<"g2m" | "m2g">("g2m");
  const [g, setG] = useState<{ y: number; m: number; d: number } | null>(null);
  const [lc, setLc] = useState([13, 0, 13, 4, 0]);
  useEffect(() => {
    const d = ymdFromDay(todayIn());
    setG({ y: d.y, m: d.m, d: d.d });
  }, []);
  if (!g) return <div className="panel h-72 skeleton" aria-busy="true" />;

  const jdn = mode === "g2m" ? gregorianToJdn(g.y, g.m, g.d) : s.corr + lc.reduce((a, v, i) => a + v * SIZE[i], 0);
  const m = mayaFromJdn(jdn, s.corr);
  const lord = ((((jdn - s.corr - 1) % 9) + 9) % 9) + 1;
  const back = jdnToGregorian(jdn);
  const day = dayFromJdn(jdn);
  const inJsRange = Math.abs(day) < 8.64e15;
  const gLabel = inJsRange ? `${weekdayName(day, lang, "long")}, ${dateLabel(day, lang, "long")}` : `${back.y}-${back.m}-${back.d}`;
  const text = `${m.longCountText} ${m.tzolkin.n} ${m.tzolkin.name} ${m.haab.d} ${m.haab.month}, G${lord}`;
  const yearLabel = (y: number) => (y > 0 ? `${y}` : fmt(t.bce, { y: 1 - y }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label={t.direction}
          value={mode}
          onChange={(v) => {
            if (v === "m2g") setLc(mayaFromJdn(gregorianToJdn(g.y, g.m, g.d), s.corr).longCount);
            else {
              const x = jdnToGregorian(jdn);
              setG({ y: x.y, m: x.m, d: x.d });
            }
            setMode(v);
          }}
          options={[
            { value: "g2m", label: t.g2m },
            { value: "m2g", label: t.m2g },
          ]}
        />
        <div className="w-64">
          <Select
            label={t.correlation}
            value={String(s.corr)}
            onChange={(v) => set({ corr: +v })}
            options={[
              { value: "584283", label: t.gmt, description: t.gmtHint },
              { value: "584285", label: t.astro, description: t.astroHint },
            ]}
            searchable={false}
          />
        </div>
      </div>
      <section className="panel space-y-3" aria-label={t.input}>
        {mode === "g2m" ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <NumberField label={t.year} hint={t.yearHint} value={g.y} min={-3200} max={4000} onChange={(v) => setG({ ...g, y: Math.round(v ?? 2000) })} />
            <Select label={t.month} value={String(g.m)} onChange={(v) => setG({ ...g, m: +v })} options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: new Intl.DateTimeFormat(lang, { month: "long", timeZone: "UTC" }).format(Date.UTC(2001, i, 15)) }))} />
            <NumberField label={t.day} value={g.d} min={1} max={31} onChange={(v) => setG({ ...g, d: Math.min(31, Math.max(1, Math.round(v ?? 1))) })} />
          </div>
        ) : (
          <div className="grid grid-cols-5 gap-2">
            {UNITS.map((u, i) => (
              <NumberField key={u} label={t[u]} value={lc[i]} min={0} max={MAX[i]} onChange={(v) => setLc(lc.map((x, k) => (k === i ? Math.min(MAX[i], Math.max(0, Math.round(v ?? 0))) : x)))} />
            ))}
          </div>
        )}
      </section>
      <section className="panel space-y-3" aria-label={t.result} aria-live="polite">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-primary">{t.result}</h2>
          <CopyButton text={`${text}\n${gLabel}`} c={c} />
        </div>
        <p className="text-3xl font-semibold tabular-nums tracking-wide text-text-primary" dir="ltr">
          {m.longCountText}
        </p>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-text-tertiary">{t.tzolkin}</dt>
            <dd className="text-lg font-medium text-text-primary">
              {m.tzolkin.n} {m.tzolkin.name}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-text-tertiary">{t.haab}</dt>
            <dd className="text-lg font-medium text-text-primary">
              {m.haab.d} {m.haab.month}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-text-tertiary">{t.lord}</dt>
            <dd className="text-lg font-medium text-text-primary">G{lord}</dd>
          </div>
          <div>
            <dt className="text-xs text-text-tertiary">{t.gregorian}</dt>
            <dd className="text-lg font-medium text-text-primary">{back.y <= 0 ? `${back.d}.${back.m}. ${yearLabel(back.y)}` : gLabel}</dd>
          </div>
        </dl>
        <p className="text-xs text-text-tertiary">{fmt(t.jdn, { n: num(jdn, lang), d: num(jdn - s.corr, lang) })}</p>
      </section>
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
