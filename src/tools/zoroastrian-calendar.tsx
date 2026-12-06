"use client";
// Zoroastrian (Parsi) calendar: today's roj and mah in all three reckonings (Shahenshahi, Kadmi, Fasli)
// side by side, the year's observances (Navroz, Khordad Sal, the Jashans, the six Gahambars, Muktad,
// Pateti) in each reckoning with .ics export, and a converter. Pure arithmetic; nothing is sent anywhere.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Download, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Segmented, download, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { ICS_MIME, toIcs } from "./_faith/events";
import { dateLabel, num, pageLang, toCsv, weekdayName } from "./_faith/format";
import { DAY, isoDay, parseIsoDay, todayIn } from "./_faith/zone";
import { GATHA, MAH, RECKONINGS, ROJ, fromZoroastrian, toZoroastrian, zEventsInYear, type Reckoning, type ZDate } from "./_faith-misc/zoroastrian";

export default function ZoroastrianCalendar({ t }: ToolProps) {
  const lang = pageLang();
  const [today, setToday] = useState<number | null>(null);
  const [gy, setGy] = useState<number | null>(null);
  const [group, setGroup] = useState<"all" | "major" | "gahambar">("all");
  useEffect(() => {
    const d = todayIn();
    setToday(d);
    setGy(new Date(d).getUTCFullYear());
  }, []);
  const rows = useMemo(() => {
    if (gy === null) return [];
    const map = new Map<string, { key: string; group: string; at: Partial<Record<Reckoning, { day: number; days: number }>> }>();
    for (const r of RECKONINGS)
      for (const e of zEventsInYear(gy, r)) {
        const k = `${e.ev.key}`;
        const row = map.get(k) ?? { key: e.ev.key, group: e.ev.group, at: {} };
        if (!row.at[r]) row.at[r] = { day: e.day, days: e.days };
        map.set(k, row);
      }
    return [...map.values()].sort((a, b) => (a.at.shahenshahi?.day ?? a.at.fasli?.day ?? 0) - (b.at.shahenshahi?.day ?? b.at.fasli?.day ?? 0));
  }, [gy]);
  if (today === null || gy === null) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const label = (z: ZDate) => (z.month ? fmt(t.rojMah, { roj: ROJ[z.roj - 1], mah: MAH[z.month - 1] }) : fmt(t.gathaDay, { g: GATHA[z.gatha - 1] }));
  const shown = rows.filter((r) => group === "all" || r.group === group);
  const cell = (x?: { day: number; days: number }) => (x ? `${weekdayName(x.day, lang)} ${dateLabel(x.day, lang, "medium")}${x.days > 1 ? ` - ${dateLabel(x.day + (x.days - 1) * DAY, lang, "medium")}` : ""}` : "-");
  const ics = (r: Reckoning) =>
    toIcs(
      rows.filter((x) => x.at[r]).map((x) => ({ title: `${t[`e_${x.key}`]} (${t[`r_${r}`]})`, start: x.at[r]!.day, days: x.at[r]!.days, description: t.icsNote, uid: `zor-${x.key}-${r}-${gy}@nifkit.com` })),
      `${t.icsName} ${gy} (${t[`r_${r}`]})`,
    );
  const csv = () => toCsv([["observance", ...RECKONINGS], ...rows.map((x) => [t[`e_${x.key}`], ...RECKONINGS.map((r) => (x.at[r] ? isoDay(x.at[r]!.day) : ""))])]);

  return (
    <div className="space-y-4">
      <section className="space-y-2" aria-label={t.todayTitle}>
        <p className="text-sm text-text-secondary">
          {weekdayName(today, lang, "long")}, {dateLabel(today, lang, "long")}
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          {RECKONINGS.map((r) => {
            const z = toZoroastrian(today, r);
            return (
              <div key={r} className="panel space-y-1">
                <p className="text-xs font-medium uppercase tracking-wide text-text-tertiary">{t[`r_${r}`]}</p>
                <p className="text-lg font-semibold text-text-primary">{label(z)}</p>
                <p className="text-sm text-text-secondary">{fmt(t.yz, { y: num(z.year, lang) })}</p>
              </div>
            );
          })}
        </div>
        <p className="text-xs text-text-tertiary">{t.dayStarts}</p>
      </section>

      <section className="panel space-y-3" aria-label={t.observances}>
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-32">
            <NumberField label={t.year} value={gy} min={1900} max={2200} onChange={(v) => v !== null && setGy(Math.round(v))} />
          </div>
          <div className="w-44">
            <Select
              label={t.show}
              value={group}
              onChange={(v) => setGroup(v as typeof group)}
              options={[
                { value: "all", label: t.showAll },
                { value: "major", label: t.showMajor },
                { value: "gahambar", label: t.showGahambar },
              ]}
              searchable={false}
            />
          </div>
          <div className="ms-auto flex flex-wrap gap-2">
            {RECKONINGS.map((r) => (
              <Button key={r} type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(ics(r), `zoroastrian-${gy}-${r}.ics`, ICS_MIME)}>
                <CalendarPlus size={15} aria-hidden="true" />
                {t[`r_${r}`]}
              </Button>
            ))}
            <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => download(csv(), `zoroastrian-${gy}.csv`, "text/csv;charset=utf-8")}>
              <Download size={15} aria-hidden="true" />
              CSV
            </Button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-text-tertiary">
                <th scope="col" className="px-2 py-2 text-start font-medium">{t.observance}</th>
                {RECKONINGS.map((r) => (
                  <th key={r} scope="col" className="px-2 py-2 text-start font-medium">
                    {t[`r_${r}`]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((x) => (
                <tr key={x.key} className="border-b border-border last:border-0">
                  <td className={cn("px-2 py-1.5 text-text-primary", x.group === "major" && "font-semibold")}>{t[`e_${x.key}`]}</td>
                  {RECKONINGS.map((r) => (
                    <td key={r} className={cn("px-2 py-1.5 tabular-nums text-text-secondary", x.at[r] && x.at[r]!.day + x.at[r]!.days * DAY <= today && "opacity-60")}>
                      {cell(x.at[r])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-text-tertiary">{t.tableNote}</p>
      </section>

      <Converter t={t} lang={lang} label={label} />
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}

function Converter({ t, lang, label }: { t: Record<string, string>; lang: string; label: (z: ZDate) => string }) {
  const [mode, setMode] = useState<"g2z" | "z2g">("g2z");
  const [g, setG] = useState("");
  const [r, setR] = useState<Reckoning>("shahenshahi");
  const [z, setZ] = useState<{ year: number; month: number; roj: number; gatha: number } | null>(null);
  useEffect(() => {
    const d = todayIn();
    setG(isoDay(d));
    const x = toZoroastrian(d, "shahenshahi");
    setZ({ year: x.year, month: x.month, roj: x.roj || 1, gatha: x.gatha });
  }, []);
  if (!z) return null;
  const gd = parseIsoDay(g);
  const back = fromZoroastrian(z, r);
  return (
    <section className="panel space-y-3" aria-label={t.convert}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text-primary">{t.convert}</h2>
        <Segmented
          label={t.convert}
          value={mode}
          onChange={setMode}
          options={[
            { value: "g2z", label: t.g2z },
            { value: "z2g", label: t.z2g },
          ]}
        />
      </div>
      {mode === "g2z" ? (
        <div className="space-y-3">
          <div className="max-w-xs">
            <DatePicker label={t.gregorian} value={g} onChange={setG} />
          </div>
          {gd !== null && (
            <ul className="grid gap-2 sm:grid-cols-3" aria-live="polite">
              {RECKONINGS.map((x) => {
                const zz = toZoroastrian(gd, x);
                return (
                  <li key={x} className="rounded-lg border border-border p-2">
                    <p className="text-xs text-text-tertiary">{t[`r_${x}`]}</p>
                    <p className="font-medium text-text-primary">{label(zz)}</p>
                    <p className="text-xs text-text-secondary">{fmt(t.yz, { y: num(zz.year, lang) })}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-4">
            <Select label={t.reckoning} value={r} onChange={(v) => setR(v as Reckoning)} options={RECKONINGS.map((x) => ({ value: x, label: t[`r_${x}`] }))} searchable={false} />
            <NumberField label={t.yzYear} value={z.year} min={1} max={2000} onChange={(v) => setZ({ ...z, year: Math.round(v ?? 1395) })} />
            <Select
              label={t.mah}
              value={String(z.month)}
              onChange={(v) => setZ({ ...z, month: +v, gatha: +v ? 0 : 1, roj: +v ? z.roj || 1 : 0 })}
              options={[...MAH.map((m, i) => ({ value: String(i + 1), label: `${i + 1}. ${m}` })), { value: "0", label: t.gathas }]}
            />
            {z.month ? (
              <Select label={t.roj} value={String(z.roj)} onChange={(v) => setZ({ ...z, roj: +v })} options={ROJ.map((n, i) => ({ value: String(i + 1), label: `${i + 1}. ${n}` }))} />
            ) : (
              <Select label={t.gatha} value={String(z.gatha)} onChange={(v) => setZ({ ...z, gatha: +v })} options={GATHA.map((n, i) => ({ value: String(i + 1), label: n }))} searchable={false} />
            )}
          </div>
          <p className="text-lg font-semibold text-text-primary" aria-live="polite">
            {back !== null ? `${weekdayName(back, lang, "long")}, ${dateLabel(back, lang, "long")}` : t.noSuchDay}
          </p>
        </div>
      )}
    </section>
  );
}
