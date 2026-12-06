"use client";
// Nowruz date: the exact moment of the March equinox (the Persian New Year's "tahvil") in Tehran, Kabul,
// Baku, Dushanbe and your own time zone, the Nowruz day by the Iranian noon rule, the Bahá'í Naw-Rúz, the
// new Persian (Solar Hijri) year, a live countdown and a multi-year table with .ics export.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { useNow } from "./_utilities-2/hooks";
import { nawRuzTehran } from "./_faith/calendar-system";
import { ICS_MIME, toIcs } from "./_faith/events";
import { clock, dateLabel, num, pageLang, weekdayName } from "./_faith/format";
import { useAstro } from "./_faith/useAstro";
import { DAY, dayOf, localMidnight, localZone, offsetLabel } from "./_faith/zone";

const ZONES = [
  { id: "tehran", tz: "Asia/Tehran" },
  { id: "kabul", tz: "Asia/Kabul" },
  { id: "baku", tz: "Asia/Baku" },
  { id: "dushanbe", tz: "Asia/Dushanbe" },
] as const;

export default function NowruzDate({ t }: ToolProps) {
  const lang = pageLang();
  const { astro, error } = useAstro();
  const now = useNow(1000);
  const [tz, setTz] = useState("UTC");
  const [from, setFrom] = useState<number | null>(null);
  const [span, setSpan] = useState(10);
  useEffect(() => {
    setTz(localZone());
    setFrom(new Date().getFullYear());
  }, []);
  /** Nowruz day by the noon rule: the equinox day if the tahvil is before local noon, else the next day. */
  const noonRule = (eq: number, zone: string) => {
    const d = dayOf(eq, zone);
    return eq < localMidnight(d, zone) + DAY / 2 ? d : d + DAY;
  };
  const rows = useMemo(() => {
    if (!astro || from === null) return [];
    const nr = nawRuzTehran(astro);
    return Array.from({ length: span }, (_, i) => {
      const gy = from + i;
      const eq = astro.seasons(gy).marEquinox;
      return { gy, eq, iran: noonRule(eq, "Asia/Tehran"), afg: noonRule(eq, "Asia/Kabul"), bahai: nr(gy), py: gy - 621 };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [astro, from, span]);
  if (error) return <p className="panel text-sm text-semantic-error">{error}</p>;
  if (!astro || from === null || !now) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const nowMs = now.getTime();
  const gy = now.getFullYear();
  const eqThis = astro.seasons(gy).marEquinox;
  const eq = eqThis > nowMs - DAY ? eqThis : astro.seasons(gy + 1).marEquinox;
  const ny = new Date(eq).getUTCFullYear();
  const left = eq - nowMs;
  const iranDay = noonRule(eq, "Asia/Tehran");
  const ics = () =>
    toIcs(
      rows.map((r) => ({ title: fmt(t.icsTitle, { y: r.py }), start: r.iran, description: fmt(t.icsDesc, { time: clock(r.eq, "Asia/Tehran", "24", "en-GB"), utc: new Date(r.eq).toISOString().slice(0, 16).replace("T", " ") }), uid: `nowruz-${r.gy}@nifkit.com` })),
      t.icsName,
    );
  const zones = [...ZONES.map((z) => ({ id: z.id, tz: z.tz, label: t[z.id] })), { id: "you", tz, label: fmt(t.yourZone, { tz }) }];

  return (
    <div className="space-y-4">
      <section className="panel space-y-2" aria-label={t.next} aria-live="off">
        <p className="text-sm text-text-secondary">{fmt(t.next, { y: num(ny - 621, lang) })}</p>
        <p className="text-3xl font-semibold tabular-nums text-text-primary">{left > 0 ? fmt(t.countdown, { d: num(Math.floor(left / DAY), lang), h: num(Math.floor((left % DAY) / 3600000), lang), m: num(Math.floor((left % 3600000) / 60000), lang), s: num(Math.floor((left % 60000) / 1000), lang) }) : t.happened}</p>
        <p className="text-sm text-text-secondary">
          {fmt(t.tahvil, { date: `${weekdayName(dayOf(eq, tz), lang, "long")}, ${dateLabel(dayOf(eq, tz), lang, "long")}`, time: clock(eq, tz, "auto", lang, true), zone: offsetLabel(eq, tz) })}
        </p>
      </section>
      <Stats>
        <Stat label={t.iranDay} value={dateLabel(iranDay, lang, "medium")} hint={t.iranHint} />
        <Stat label={t.persianYear} value={num(ny - 621, lang)} hint={t.persianYearHint} />
        <Stat label={t.bahai} value={dateLabel(nawRuzTehran(astro)(ny), lang, "medium")} hint={t.bahaiHint} />
        <Stat label={t.international} value={dateLabel(Date.UTC(ny, 2, 21), lang, "medium")} hint={t.internationalHint} />
      </Stats>
      <section className="panel space-y-2" aria-label={t.whereTitle}>
        <h2 className="text-sm font-semibold text-text-primary">{t.whereTitle}</h2>
        <ul className="divide-y divide-border">
          {zones.map((z) => (
            <li key={z.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
              <span className="text-sm text-text-primary">{z.label}</span>
              <span className="text-sm tabular-nums text-text-secondary">
                {weekdayName(dayOf(eq, z.tz), lang)} {dateLabel(dayOf(eq, z.tz), lang, "medium")} · {clock(eq, z.tz, "auto", lang, true)} <span className="text-xs text-text-tertiary">{offsetLabel(eq, z.tz)}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="panel space-y-3" aria-label={t.table}>
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-32">
            <NumberField label={t.fromYear} value={from} min={1600} max={2400} onChange={(v) => v !== null && setFrom(Math.round(v))} />
          </div>
          <div className="w-28">
            <Select label={t.years} value={String(span)} onChange={(v) => setSpan(+v)} options={[5, 10, 20, 50].map((n) => ({ value: String(n), label: num(n, lang) }))} searchable={false} />
          </div>
          <Button type="button" size="sm" variant="secondary" className="ms-auto gap-1.5" onClick={() => download(ics(), `nowruz-${from}.ics`, ICS_MIME)}>
            <CalendarPlus size={15} aria-hidden="true" />
            {t.addToCalendar}
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-text-tertiary">
                <th scope="col" className="px-2 py-2 text-start font-medium">{t.colYear}</th>
                <th scope="col" className="px-2 py-2 text-start font-medium">{t.colTahvil}</th>
                <th scope="col" className="px-2 py-2 text-start font-medium">{t.colIran}</th>
                <th scope="col" className="px-2 py-2 text-start font-medium">{t.colAfg}</th>
                <th scope="col" className="px-2 py-2 text-start font-medium">{t.colBahai}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.gy} className="border-b border-border last:border-0">
                  <td className="px-2 py-1.5 tabular-nums text-text-primary">
                    {num(r.py, lang)} <span className="text-xs text-text-tertiary">({num(r.gy, lang)})</span>
                  </td>
                  <td className="px-2 py-1.5 tabular-nums text-text-secondary">
                    {dateLabel(dayOf(r.eq, "Asia/Tehran"), lang, "short")} {clock(r.eq, "Asia/Tehran", "24", lang, true)}
                  </td>
                  <td className="px-2 py-1.5 tabular-nums text-text-secondary">{dateLabel(r.iran, lang, "medium")}</td>
                  <td className="px-2 py-1.5 tabular-nums text-text-secondary">{dateLabel(r.afg, lang, "medium")}</td>
                  <td className="px-2 py-1.5 tabular-nums text-text-secondary">{dateLabel(r.bahai, lang, "medium")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-text-tertiary">{t.tableNote}</p>
      </section>
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
