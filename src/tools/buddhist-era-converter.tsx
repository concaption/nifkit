"use client";
// Buddhist Era converter: Common Era years and dates to B.E. and back, for Thailand and Laos (CE + 543 from
// 1 January) and for Sri Lanka, Myanmar and Cambodia (the year turns at Vesak, so CE + 543 before it and
// CE + 544 after). Includes Thailand's April new year before 1941. Everything runs on the device.
import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, CalendarDays } from "@/components/icons";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { CopyButton, Segmented, fmt, type ToolProps } from "./kit";
import { Toggle } from "./_pdf-3/ui";
import { DateInput } from "./_utilities-2/ui";
import { useAstro } from "./_faith/useAstro";
import { isoDay, parseIsoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { dateLabel, num, pageLang } from "./_faith/format";
import { ERA_SYSTEMS, beOf, offsetOf, vesakDay, type EraSystem } from "./_buddhist/era";

const THAI_DIGITS = "๐๑๒๓๔๕๖๗๘๙";
const thaiDigits = (n: number) => String(n).replace(/\d/g, (d) => THAI_DIGITS[+d]);

export default function BuddhistEraConverter({ t, c }: ToolProps) {
  const lang = pageLang();
  const { astro } = useAstro();
  const [dir, setDir] = useState<"ce2be" | "be2ce">("ce2be");
  const [sys, setSys] = useState<EraSystem>("thai");
  const [year, setYear] = useState<number | null>(2026);
  const [date, setDate] = useState("");
  const [thaiNum, setThaiNum] = useState(false);
  useEffect(() => {
    const d = todayIn();
    setDate(isoDay(d));
    setYear(dir === "ce2be" ? ymdFromDay(d).y : ymdFromDay(d).y + 543);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const off = offsetOf(sys);
  const out = year === null ? null : dir === "ce2be" ? year + off : year - off;
  const show = (n: number) => (thaiNum ? thaiDigits(n) : num(n, lang).replace(/[,.\s  ]/g, ""));
  const day = parseIsoDay(date);
  const rows = useMemo(() => (day === null ? [] : ERA_SYSTEMS.map((s) => ({ s, r: beOf(astro, day, s), v: s === "thai" || s === "lao" ? null : astro ? vesakDay(astro, ymdFromDay(day).y, s) : null }))), [day, astro]);
  const thaiFull = useMemo(() => {
    if (day === null) return "";
    try {
      return new Intl.DateTimeFormat("th-TH-u-ca-buddhist", { timeZone: "UTC", dateStyle: "full" }).format(day);
    } catch {
      return "";
    }
  }, [day]);
  const sysLabel = (s: EraSystem) => t[`sys_${s}`];

  return (
    <div className="space-y-4">
      <section className="panel space-y-4" aria-label={t.yearTitle}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <ArrowLeftRight size={16} aria-hidden="true" />
            {t.yearTitle}
          </h2>
          <Segmented
            label={t.direction}
            value={dir}
            onChange={(v) => {
              setDir(v);
              if (out !== null) setYear(out);
            }}
            options={[
              { value: "ce2be", label: t.ce2be },
              { value: "be2ce", label: t.be2ce },
            ]}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-end">
          <NumberField label={dir === "ce2be" ? t.ceYear : t.beYear} value={year} min={1} max={9999} onChange={setYear} />
          <Select label={t.system} value={sys} onChange={(v) => setSys(v as EraSystem)} options={ERA_SYSTEMS.map((s) => ({ value: s, label: sysLabel(s), description: t[`sysHint_${s}`] }))} searchable={false} />
        </div>
        {out !== null && (
          <div className="flex flex-wrap items-center gap-3" aria-live="polite">
            <p className="text-4xl font-semibold tabular-nums text-text-primary">
              {dir === "ce2be" ? `${t.be} ${show(out)}` : `${show(out)} ${t.ce}`}
            </p>
            <CopyButton text={String(out)} c={c} />
          </div>
        )}
        <p className="text-sm text-text-secondary">{off === 543 ? fmt(t.ruleJan, { n: "543" }) : t.ruleVesak}</p>
        {sys === "thai" && year !== null && (dir === "ce2be" ? year : year - 543) < 1941 && <p className="text-sm text-brand-primary">{t.pre1941}</p>}
        <Toggle label={t.thaiDigits} hint={t.thaiDigitsHint} v={thaiNum} set={setThaiNum} />
      </section>

      <section className="panel space-y-4" aria-label={t.dateTitle}>
        <h2 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
          <CalendarDays size={16} aria-hidden="true" />
          {t.dateTitle}
        </h2>
        <DateInput label={t.date} value={date} onChange={(v) => v && setDate(v)} className="w-48" />
        {thaiFull && (
          <p className="text-lg text-text-primary" lang="th">
            {thaiFull}
          </p>
        )}
        <ul className="divide-y divide-border" aria-live="polite">
          {rows.map(({ s, r, v }) => (
            <li key={s} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2">
              <span className="min-w-0">
                <span className="block text-sm text-text-primary">{sysLabel(s)}</span>
                <span className="block text-xs text-text-tertiary">
                  {r.note === "april" ? t.noteApril : r.note === "lunarNewYear" ? t.noteLunar : r.note === "vesakUnknown" ? t.noteVesakUnknown : v ? fmt(t.vesakOn, { date: dateLabel(v.day, lang, "medium") }) + (v.approx ? ` (${t.approx})` : "") : t.noteJan}
                </span>
              </span>
              <span className="shrink-0 text-xl font-semibold tabular-nums text-text-primary">
                {t.be} {show(r.be)}
                {r.approx ? <span className="ms-1 text-xs font-normal text-text-tertiary">≈</span> : null}
              </span>
            </li>
          ))}
        </ul>
        {!astro && <p className="text-xs text-text-tertiary">{t.loadingMoon}</p>}
      </section>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
