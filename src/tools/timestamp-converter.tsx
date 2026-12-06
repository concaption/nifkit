"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Clock } from "@/components/icons";
import { DateTimePicker } from "@/components/ui/DatePicker";
import { CopyButton, ErrorText, Segmented, fmt, type ToolProps } from "./kit";
import { CopyIcon } from "./_developer/ui";
import { allZones, dayOfYear, fmtOffset, isoIn, isoWeek, localZone, offsetMin, partsIn, relative, zonedToUtc } from "./_developer/time";
import { intlLocale } from "@/lib/i18n";

type Unit = "auto" | "s" | "ms" | "us" | "ns";

/** Parse a number as a Unix time; auto picks the unit from the digit count. */
function parseUnix(s: string, unit: Unit): { ms: number; unit: Exclude<Unit, "auto"> } | null {
  const x = s.trim().replace(/[_,\s]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(x)) return null;
  const n = Number(x);
  const digits = x.replace(/^-/, "").split(".")[0].length;
  const u: Exclude<Unit, "auto"> = unit !== "auto" ? unit : digits > 17 ? "ns" : digits > 14 ? "us" : digits > 11 ? "ms" : "s";
  const ms = u === "s" ? n * 1000 : u === "ms" ? n : u === "us" ? n / 1000 : n / 1e6;
  if (!isFinite(ms) || Math.abs(ms) > 8.64e15) return null;
  return { ms, unit: u };
}

export default function TimestampConverter({ t, c }: ToolProps) {
  const zones = useMemo(() => allZones(), []);
  const [now, setNow] = useState(() => Date.now());
  const [tz, setTz] = useState(() => localZone());
  const [ts, setTs] = useState(() => String(Math.floor(Date.now() / 1000)));
  const [unit, setUnit] = useState<Unit>("auto");
  const [dateStr, setDateStr] = useState("");
  const [wall, setWall] = useState(() => {
    const p = partsIn(Date.now(), localZone());
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}`;
  });
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const parsed = parseUnix(ts, unit);
  const ms = parsed?.ms ?? null;

  const rows = (m: number): [string, string][] => {
    const p = partsIn(m, tz);
    const off = offsetMin(m, tz);
    return [
      [t.inZone, new Date(m).toLocaleString(undefined, { timeZone: tz, dateStyle: "full", timeStyle: "long" })],
      ["ISO 8601", isoIn(m, tz)],
      ["UTC", new Date(m).toISOString()],
      ["RFC 2822", new Date(m).toUTCString()],
      [t.relative, relative(m, now, intlLocale(document.documentElement.lang) || undefined)],
      [t.offset, `UTC${fmtOffset(off)}`],
      [t.dayOfYear, String(dayOfYear(p.y, p.mo, p.d))],
      [t.isoWeek, String(isoWeek(p.y, p.mo, p.d))],
      [t.seconds, String(Math.floor(m / 1000))],
      [t.milliseconds, String(Math.round(m))],
    ];
  };

  // Wall clock in the chosen zone -> instant
  const wm = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(wall);
  const fromWall = wm ? zonedToUtc(+wm[1], +wm[2], +wm[3], +wm[4], +wm[5], +(wm[6] ?? 0), 0, tz) : null;

  // Free-form date text
  const fromText = dateStr.trim() ? Date.parse(dateStr.trim()) : NaN;

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex items-center gap-3">
          <Clock size={18} className="text-text-tertiary" aria-hidden="true" />
          <span className="text-sm text-text-secondary">{t.now}</span>
          <span className="font-mono text-lg font-semibold tabular-nums text-text-primary" dir="ltr">
            {Math.floor(now / 1000)}
          </span>
          <CopyButton text={String(Math.floor(now / 1000))} c={c} />
        </div>
        <Select label={t.timeZone} containerClassName="w-full sm:w-72 sm:ms-auto" value={tz} onChange={setTz} searchable options={zones.map((z) => ({ value: z, label: z.replace(/_/g, " ") }))} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="panel space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1">
              <Input label={t.toDate} value={ts} onChange={(e) => setTs(e.target.value)} dir="ltr" className="font-mono" />
            </div>
            <Button type="button" variant="secondary" onClick={() => setTs(String(Math.floor(Date.now() / 1000)))}>
              {t.nowBtn}
            </Button>
          </div>
          <Segmented
            value={unit}
            onChange={setUnit}
            label={t.unit}
            options={[
              { value: "auto", label: t.auto },
              { value: "s", label: "s" },
              { value: "ms", label: "ms" },
              { value: "us", label: "µs" },
              { value: "ns", label: "ns" },
            ]}
          />
          {ts.trim() && !parsed && <ErrorText msg={t.invalidTs} />}
          {parsed && unit === "auto" && <p className="text-xs text-text-tertiary">{fmt(t.detected, { unit: t[`unit_${parsed.unit}`] })}</p>}
          {ms !== null && <Rows rows={rows(ms)} c={c} />}
        </div>

        <div className="panel space-y-3">
          <DateTimePicker label={fmt(t.toTimestamp, { zone: tz })} seconds value={wall} onChange={setWall} />
          {fromWall !== null && !isNaN(fromWall) && (
            <Rows
              c={c}
              rows={[
                [t.seconds, String(Math.floor(fromWall / 1000))],
                [t.milliseconds, String(fromWall)],
                ["ISO 8601", isoIn(fromWall, tz)],
                ["UTC", new Date(fromWall).toISOString()],
              ]}
            />
          )}
          <div className="border-t border-border pt-3">
            <Input label={t.parseText} value={dateStr} onChange={(e) => setDateStr(e.target.value)} placeholder="2026-12-03T10:00:00+01:00" dir="ltr" />
            {dateStr.trim() && isNaN(fromText) && <ErrorText msg={t.invalidDate} />}
            {!isNaN(fromText) && (
              <div className="mt-3">
                <Rows
                  c={c}
                  rows={[
                    [t.seconds, String(Math.floor(fromText / 1000))],
                    [t.milliseconds, String(fromText)],
                    ["ISO 8601", isoIn(fromText, tz)],
                  ]}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Rows({ rows, c }: { rows: [string, string][]; c: ToolProps["c"] }) {
  return (
    <dl className="divide-y divide-border text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="group flex items-center justify-between gap-3 py-1.5">
          <dt className="shrink-0 text-text-secondary">{k}</dt>
          <dd className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 break-words text-end font-mono text-[13px] text-text-primary" dir="ltr">
              {v}
            </span>
            <CopyIcon text={v} c={c} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
