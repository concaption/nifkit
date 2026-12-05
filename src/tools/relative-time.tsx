"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { DateTimePicker } from "@/components/ui/DatePicker";
import { Check, Controls, CopyButton, Stat, Stats, type ToolProps } from "./kit";
import { useNow } from "./_utilities-2/hooks";
import { KV, Readout } from "./_utilities-2/ui";
import { nf } from "./_utilities-2/num";

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31536000],
  ["month", 2629800],
  ["week", 604800],
  ["day", 86400],
  ["hour", 3600],
  ["minute", 60],
  ["second", 1],
];
const LOCALES = ["", "en", "es", "fr", "de", "pt", "it", "ar", "ur", "hi", "zh", "ja", "ko", "ru", "tr"];

const toLocalInput = (d: Date) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 16);
};

function best(sec: number, rtf: Intl.RelativeTimeFormat) {
  const a = Math.abs(sec);
  for (const [u, s] of UNITS) if (a >= s || u === "second") return rtf.format(Math.round(sec / s), u);
  return "";
}

/** Calendar breakdown between two instants. */
function breakdown(a: Date, b: Date) {
  let [s, e] = a <= b ? [a, b] : [b, a];
  let y = e.getFullYear() - s.getFullYear();
  let m = e.getMonth() - s.getMonth();
  const probe = new Date(s);
  probe.setFullYear(s.getFullYear() + y, s.getMonth() + m);
  if (probe > e) {
    m--;
    probe.setFullYear(s.getFullYear() + y, s.getMonth() + m);
  }
  if (m < 0) (y--, (m += 12));
  const anchor = new Date(s);
  anchor.setFullYear(s.getFullYear() + y, s.getMonth() + m);
  let rest = Math.floor((e.getTime() - anchor.getTime()) / 1000);
  const d = Math.floor(rest / 86400);
  rest %= 86400;
  return { y, m, d, h: Math.floor(rest / 3600), mi: Math.floor((rest % 3600) / 60), s: rest % 60 };
}

export default function RelativeTime({ t, c }: ToolProps) {
  const now = useNow(1000);
  const [target, setTarget] = useState("");
  const [useBase, setUseBase] = useState(false);
  const [base, setBase] = useState("");
  const [loc, setLoc] = useState("");
  useEffect(() => {
    const d = new Date(Date.now() - 3 * 86400000);
    setTarget(toLocalInput(d));
    setBase(toLocalInput(new Date()));
  }, []);
  const tgt = target ? new Date(target) : null;
  const ref = useBase ? (base ? new Date(base) : null) : now;
  if (!tgt || !ref || isNaN(tgt.getTime()) || isNaN(ref.getTime()))
    return (
      <Controls>
        <DateTimePicker label={t.date} value={target} onChange={setTarget} className="w-full sm:w-60" />
      </Controls>
    );
  const sec = (tgt.getTime() - ref.getTime()) / 1000;
  const locale = loc || undefined;
  const auto = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const always = new Intl.RelativeTimeFormat(locale, { numeric: "always" });
  const shortF = new Intl.RelativeTimeFormat(locale, { style: "short" });
  const main = best(sec, auto);
  const b = breakdown(tgt, ref);
  const parts = [
    [b.y, t.years],
    [b.m, t.months],
    [b.d, t.days],
    [b.h, t.hours],
    [b.mi, t.minutes],
    [b.s, t.seconds],
  ].filter(([n]) => n) as [number, string][];
  const exact = parts.map(([n, u]) => `${n} ${u}`).join(", ") || `0 ${t.seconds}`;
  const dn = new Intl.DisplayNames([locale ?? navigator.language], { type: "language" });

  return (
    <div className="space-y-4">
      <Controls>
        <DateTimePicker label={t.date} value={target} onChange={setTarget} className="w-full sm:w-60" />
        <Check label={t.customBase} v={useBase} set={setUseBase} />
        {useBase && <DateTimePicker label={t.base} value={base} onChange={setBase} className="w-full sm:w-60" />}
        <Select label={t.language} value={loc} onChange={setLoc} containerClassName="w-full sm:w-48" options={LOCALES.map((l) => ({ value: l, label: l ? `${dn.of(l) ?? l} (${l})` : t.browser }))} />
        <Button size="sm" variant="ghost" onClick={() => setTarget(toLocalInput(new Date()))}>
          {t.now}
        </Button>
      </Controls>
      <Readout value={<span dir="auto">{main}</span>} mono={false} sub={sec > 0 ? t.future : sec < 0 ? t.past : ""} />
      <Stats>
        <Stat label={t.exact} value={<span className="text-base [word-break:normal]">{exact}</span>} />
        <Stat label={t.totalDays} value={nf(Math.abs(sec) / 86400, 2)} />
        <Stat label={t.totalHours} value={nf(Math.abs(sec) / 3600, 1)} />
        <Stat label={t.totalSeconds} value={nf(Math.round(Math.abs(sec)), 0)} />
      </Stats>
      <KV
        rows={[
          [t.numericAuto, main],
          [t.numericAlways, best(sec, always)],
          [t.short, best(sec, shortF)],
          ...UNITS.map(([u, s]) => [t[`u_${u}`] ?? u, always.format(Number((sec / s).toFixed(2)), u)] as [string, string]),
        ]}
        action={(v) => <CopyButton text={v} c={c} />}
      />
    </div>
  );
}
