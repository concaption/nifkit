"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Controls, CopyButton, ErrorText, type ToolProps } from "./kit";
import { KV } from "./_utilities-2/ui";
import { allZones, cityOf, fmtOffset, localZone, offsetMin, wall } from "./_utilities-2/tz";
import { dayOfYear, isoWeek } from "./_utilities-2/week";

const p = (n: number, l = 2) => String(n).padStart(l, "0");
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Parse free text: ISO / RFC strings, Unix seconds or milliseconds, "now". */
function parse(s: string): Date | null {
  const t = s.trim();
  if (!t) return null;
  if (/^now$/i.test(t)) return new Date();
  if (/^-?\d+(\.\d+)?$/.test(t)) {
    const n = Number(t);
    // 11+ digit numbers are treated as milliseconds.
    return new Date(Math.abs(n) >= 1e11 ? n : n * 1000);
  }
  const d = new Date(t);
  return isNaN(d.getTime()) ? null : d;
}

export default function Iso8601Formatter({ t, c }: ToolProps) {
  const [text, setText] = useState("");
  const [tz, setTz] = useState("UTC");
  useEffect(() => {
    setText(new Date().toISOString());
    setTz(localZone());
  }, []);
  const zones = useMemo(() => allZones().map((z) => ({ value: z, label: `${cityOf(z) || z} (${fmtOffset(offsetMin(new Date(), z))})`, description: z })), []);
  const d = parse(text);
  const err = text.trim() && !d ? t.invalid : null;

  let rows: [string, string][] = [];
  if (d) {
    const w = wall(d, tz);
    const off = offsetMin(d, tz);
    const ms = d.getUTCMilliseconds();
    const o = off === 0 ? "Z" : fmtOffset(off).slice(3);
    const oc = fmtOffset(off).slice(3).replace(":", "");
    const date = `${w.year}-${p(w.month)}-${p(w.day)}`;
    const time = `${p(w.hour % 24)}:${p(w.minute)}:${p(w.second)}`;
    const local = new Date(w.year, w.month - 1, w.day);
    const iw = isoWeek(local);
    const dow = local.getDay();
    rows = [
      [t.iso, `${date}T${time}${ms ? "." + p(ms, 3) : ""}${o}`],
      [t.isoUtc, d.toISOString()],
      [t.isoBasic, `${date.replace(/-/g, "")}T${time.replace(/:/g, "")}${off === 0 ? "Z" : oc}`],
      [t.rfc3339, `${date} ${time}${o === "Z" ? "+00:00" : o}`],
      [t.rfc2822, `${DOW[dow]}, ${p(w.day)} ${MON[w.month - 1]} ${w.year} ${time} ${off === 0 ? "+0000" : oc}`],
      [t.http, d.toUTCString()],
      [t.unix, String(Math.floor(d.getTime() / 1000))],
      [t.unixMs, String(d.getTime())],
      [t.dateOnly, date],
      [t.timeOnly, `${time}${o}`],
      [t.weekDate, `${iw.year}-W${p(iw.week)}-${dow || 7}`],
      [t.ordinal, `${w.year}-${p(dayOfYear(local), 3)}`],
      [t.readable, d.toLocaleString(undefined, { timeZone: tz, dateStyle: "full", timeStyle: "long" })],
    ];
  }

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-64 flex-[2]">
          <Input label={t.input} value={text} onChange={(e) => setText(e.target.value)} dir="ltr" className="font-mono" placeholder="2026-12-03T10:30:00Z" />
        </div>
        <div className="min-w-56 flex-1">
          <Select label={t.zone} value={tz} onChange={setTz} options={zones} searchable />
        </div>
        <Button size="sm" variant="secondary" onClick={() => setText(new Date().toISOString())}>
          {t.now}
        </Button>
      </Controls>
      <p className="text-sm text-text-tertiary">{t.hint}</p>
      <ErrorText msg={err} />
      {d && <KV rows={rows} action={(v) => <CopyButton text={v} c={c} />} />}
    </div>
  );
}
