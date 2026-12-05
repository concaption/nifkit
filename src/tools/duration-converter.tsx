"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { ErrorText, fmt, type ToolProps } from "./kit";
import { Outputs } from "./_utilities-3/ui";
import { useUnitPreset } from "@/lib/unit-preset";

type U = "ns" | "us" | "ms" | "s" | "min" | "h" | "d" | "wk" | "fortnight" | "mo" | "yr";
const SEC: Record<U, number> = { ns: 1e-9, us: 1e-6, ms: 1e-3, s: 1, min: 60, h: 3600, d: 86400, wk: 604800, fortnight: 1209600, mo: 2629746, yr: 31556952 };
const UNITS: U[] = ["ns", "us", "ms", "s", "min", "h", "d", "wk", "fortnight", "mo", "yr"];
const ALIASES: Record<string, U> = {
  ns: "ns", nanosecond: "ns", nanoseconds: "ns",
  us: "us", "µs": "us", "μs": "us", microsecond: "us", microseconds: "us",
  ms: "ms", millisecond: "ms", milliseconds: "ms", msec: "ms",
  s: "s", sec: "s", secs: "s", second: "s", seconds: "s",
  m: "min", min: "min", mins: "min", minute: "min", minutes: "min",
  h: "h", hr: "h", hrs: "h", hour: "h", hours: "h",
  d: "d", day: "d", days: "d",
  w: "wk", wk: "wk", week: "wk", weeks: "wk",
  fn: "fortnight", fortnight: "fortnight", fortnights: "fortnight",
  mo: "mo", month: "mo", months: "mo",
  y: "yr", yr: "yr", year: "yr", years: "yr",
};

type Parsed = { sec: number; kind: string };

function parse(raw: string, unit: U): Parsed | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(s)) return { sec: Number(s) * SEC[unit], kind: "number" };
  // ISO 8601: P1Y2M3W4DT5H6M7.5S
  let m = /^(-)?P(?:(\d+(?:[.,]\d+)?)Y)?(?:(\d+(?:[.,]\d+)?)M)?(?:(\d+(?:[.,]\d+)?)W)?(?:(\d+(?:[.,]\d+)?)D)?(?:T(?:(\d+(?:[.,]\d+)?)H)?(?:(\d+(?:[.,]\d+)?)M)?(?:(\d+(?:[.,]\d+)?)S)?)?$/i.exec(s);
  if (m && s.length > 1 && !/T$/i.test(s)) {
    const n = (x?: string) => Number((x ?? "0").replace(",", "."));
    const sec = n(m[2]) * SEC.yr + n(m[3]) * SEC.mo + n(m[4]) * SEC.wk + n(m[5]) * SEC.d + n(m[6]) * 3600 + n(m[7]) * 60 + n(m[8]);
    return { sec: m[1] ? -sec : sec, kind: "iso" };
  }
  // .NET TimeSpan: [-][d.]hh:mm:ss[.fffffff]
  m = /^(-)?(?:(\d+)\.)?(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d{1,7}))?$/.exec(s);
  if (m && m[2] !== undefined) {
    const sec = Number(m[2]) * 86400 + Number(m[3]) * 3600 + Number(m[4]) * 60 + Number(m[5]) + Number("0." + (m[6] ?? "0"));
    return { sec: m[1] ? -sec : sec, kind: "dotnet" };
  }
  // Clock: [-][h]h:mm[:ss[.fff]] (hours may exceed 24), or mm:ss
  m = /^(-)?(\d+):(\d{2})(?::(\d{2}))?(?:\.(\d+))?$/.exec(s);
  if (m) {
    const sec = m[4] !== undefined ? Number(m[2]) * 3600 + Number(m[3]) * 60 + Number(m[4]) : Number(m[2]) * 60 + Number(m[3]);
    const total = sec + Number("0." + (m[5] ?? "0"));
    return { sec: m[1] ? -total : total, kind: m[4] !== undefined ? "clock" : "minsec" };
  }
  // Go / human: 1h30m, 2d 4h, 1.5 hours, 3 days 4 minutes
  const re = /([-+]?\d*\.?\d+)\s*([a-zµμ]+)/gi;
  let sec = 0;
  let any = false;
  let rest = s;
  for (const mm of s.matchAll(re)) {
    const u = ALIASES[mm[2].toLowerCase()];
    if (!u) return null;
    sec += Number(mm[1]) * SEC[u];
    any = true;
    rest = rest.replace(mm[0], "");
  }
  if (any && /^[\s,and]*$/i.test(rest.replace(/\band\b/gi, ""))) return { sec, kind: /^[-+\d.a-zµμ]+$/i.test(s) && !/\s/.test(s) ? "go" : "human" };
  return null;
}

const trim = (n: number, digits = 6) => {
  if (!Number.isFinite(n)) return "-";
  if (n !== 0 && (Math.abs(n) >= 1e15 || Math.abs(n) < 1e-6)) return n.toExponential(6).replace(/\.?0+e/, "e");
  return Number(n.toFixed(digits)).toLocaleString("en-US", { maximumFractionDigits: digits, useGrouping: false });
};

function frac(sec: number, places: number) {
  const f = Math.round((Math.abs(sec) % 1) * 10 ** places);
  return f ? "." + String(f).padStart(places, "0").replace(/0+$/, "") : "";
}

function split(total: number) {
  let s = Math.abs(total);
  const d = Math.floor(s / 86400);
  s -= d * 86400;
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  s -= m * 60;
  return { d, h, m, s: Math.round(s * 1e9) / 1e9 };
}

function formats(sec: number) {
  const neg = sec < 0 ? "-" : "";
  const { d, h, m, s } = split(sec);
  const whole = Math.floor(s);
  const p = (n: number) => String(n).padStart(2, "0");
  const fs = (pl: number) => frac(s, pl);
  const short = [d && `${d}d`, h && `${h}h`, m && `${m}m`, (s || (!d && !h && !m)) && `${trim(s, 3)}s`].filter(Boolean).join(" ");
  const iso = `${neg}P${d ? d + "D" : ""}${h || m || s || !d ? "T" : ""}${h ? h + "H" : ""}${m ? m + "M" : ""}${s || (!d && !h && !m) ? trim(s, 9) + "S" : ""}`;
  const totalH = d * 24 + h;
  const javaIso = `${neg}PT${totalH ? totalH + "H" : ""}${m ? m + "M" : ""}${s || (!totalH && !m) ? trim(s, 9) + "S" : ""}`;
  let go = "";
  const absNs = Math.round(Math.abs(sec) * 1e9);
  if (absNs === 0) go = "0s";
  else if (absNs < 1e3) go = `${neg}${absNs}ns`;
  else if (absNs < 1e6) go = `${neg}${trim(absNs / 1e3, 3)}µs`;
  else if (absNs < 1e9) go = `${neg}${trim(absNs / 1e6, 6)}ms`;
  else go = `${neg}${totalH ? totalH + "h" : ""}${totalH || m ? m + "m" : ""}${trim(s, 9)}s`;
  const dotnet = `${neg}${d ? d + "." : ""}${p(h)}:${p(m)}:${p(whole)}${fs(7)}`;
  const clock = `${neg}${p(totalH)}:${p(m)}:${p(whole)}${fs(3)}`;
  const pg = `${neg ? "-" : ""}${d ? `${d} day${d === 1 ? "" : "s"} ` : ""}${p(h)}:${p(m)}:${p(whole)}${fs(6)}`;
  return { short, iso, javaIso, go, dotnet, clock, pg };
}

export default function DurationConverter({ t, c }: ToolProps) {
  const [text, setText] = useState("1h30m");
  // ?from=min sets the unit for plain numbers (the output lists every unit, so `to` is not needed).
  const preset = useUnitPreset((id) => (UNITS as string[]).includes(id));
  const [unit, setUnit] = useState<U>((preset.from as U) ?? "s");
  const parsed = useMemo(() => parse(text, unit), [text, unit]);
  const f = parsed ? formats(parsed.sec) : null;
  return (
    <div className="space-y-4">
      <div className="panel grid gap-4 sm:grid-cols-[1fr_14rem]">
        <div>
          <Input label={t.input} value={text} onChange={(e) => setText(e.target.value)} placeholder="90, 1h30m, PT1H30M, 01:30:00, 1.02:03:04, 2 days 4 hours" dir="ltr" className="font-mono" />
          <p className="mt-1.5 text-xs text-text-tertiary">{parsed ? fmt(t.detected, { kind: t[`k_${parsed.kind}`] }) : t.formatsHint}</p>
        </div>
        <Select label={t.unit} value={unit} onChange={(v) => setUnit(v as U)} options={UNITS.map((u) => ({ value: u, label: t[`u_${u}`] }))} />
      </div>
      {!parsed && text.trim() && <ErrorText msg={t.invalid} />}
      {parsed && f && (
        <>
          <div className="panel grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {UNITS.map((u) => (
              <div key={u} className="min-w-0">
                <p className="text-xs text-text-tertiary">{t[`u_${u}`]}</p>
                <p dir="ltr" className="truncate text-start font-mono text-sm text-text-primary" title={trim(parsed.sec / SEC[u], 9)}>
                  {trim(parsed.sec / SEC[u], u === "ns" || u === "us" ? 0 : 6)}
                </p>
              </div>
            ))}
          </div>
          <Outputs
            c={c}
            rows={[
              [t.readable, f.short],
              [t.clock, f.clock],
              ["ISO 8601", f.iso],
              ["Java Duration", f.javaIso],
              ["Go time.Duration", f.go],
              [".NET TimeSpan", f.dotnet],
              ["PostgreSQL interval", f.pg],
            ]}
          />
          <p className="text-xs text-text-tertiary">{t.calendarNote}</p>
        </>
      )}
    </div>
  );
}
