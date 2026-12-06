"use client";
import { useEffect, useMemo, useState } from "react";
import { X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { DatePicker } from "@/components/ui/DatePicker";
import { Controls, DownloadButton, Panel, fmt, type ToolProps } from "./kit";
import { toCsv } from "./csv";
import { ymd } from "./_outreach/records";
import { Table } from "./_outreach/ui";

const QUICK = ["America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "America/Toronto", "Europe/London", "Europe/Berlin", "Asia/Dubai", "Asia/Kolkata", "Asia/Singapore", "Australia/Sydney"];

function zones(): string[] {
  try {
    const list = (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf("timeZone");
    return list.includes("UTC") ? list : ["UTC", ...list];
  } catch {
    return [...QUICK, "UTC"];
  }
}

/** Offset of a zone from UTC, in ms, at instant `ms`. */
function offset(ms: number, tz: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(ms))
      .map((x) => [x.type, Number(x.value)]),
  );
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

/** Wall-clock time in a zone -> UTC ms. */
function zoned(date: string, minutes: number, tz: string) {
  const [y, m, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  let ms = guess - offset(guess, tz);
  ms = guess - offset(ms, tz);
  return ms;
}

const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const SLOTS = Array.from({ length: 48 }, (_, i) => i * 30);

export default function SendTimePlanner({ t, c }: ToolProps) {
  const all = useMemo(zones, []);
  const [mine, setMine] = useState("UTC");
  const [date, setDate] = useState(() => ymd(new Date()));
  const [from, setFrom] = useState(8 * 60);
  const [to, setTo] = useState(11 * 60);
  const [list, setList] = useState<string[]>(["America/New_York", "America/Los_Angeles", "Europe/London"]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setMine(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const opts = (all.includes(mine) ? all : [mine, ...all]).map((z) => ({ value: z, label: z.replace(/_/g, " ") }));
  const timeOpts = SLOTS.map((m) => ({ value: String(m), label: hhmm(m) })).concat([{ value: "1440", label: "24:00" }]);

  const rows = useMemo(() => {
    const myMidnight = zoned(date, 0, mine);
    const end = to > from ? to : to + 1440;
    return list.map((z) => {
      const s = zoned(date, from, z);
      const e = s + (end - from) * 60_000;
      const sMin = Math.round((s - myMidnight) / 60_000);
      const eMin = sMin + (end - from);
      const tf = (ms: number) => new Intl.DateTimeFormat(undefined, { timeZone: mine, hour: "2-digit", minute: "2-digit" }).format(new Date(ms));
      const dayShift = Math.floor(sMin / 1440);
      const off = offset(s, z) / 60_000;
      const local = new Intl.DateTimeFormat(undefined, { timeZone: z, weekday: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(now));
      const nowMin = (() => {
        const p = new Intl.DateTimeFormat("en-US", { timeZone: z, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(now));
        return Number(p.find((x) => x.type === "hour")?.value) * 60 + Number(p.find((x) => x.type === "minute")?.value);
      })();
      const open = to > from ? nowMin >= from && nowMin < to : nowMin >= from || nowMin < to;
      return { z, s, e, sMin, eMin, start: tf(s), end: tf(e), dayShift, utc: `UTC${off >= 0 ? "+" : "-"}${hhmm(Math.abs(off))}`, local, open };
    });
  }, [list, date, from, to, mine, now]);

  // Coverage per 30-minute slot of your day (windows repeat daily, so they wrap around midnight).
  const coverage = useMemo(() => {
    const cov = SLOTS.map(() => 0);
    for (const r of rows) {
      for (let m = r.sMin; m < r.eMin; m += 30) cov[(((Math.floor(m / 30) % 48) + 48) % 48)]++;
    }
    return cov;
  }, [rows]);
  const best = Math.max(0, ...coverage);
  const bestRanges = useMemo(() => {
    if (!best) return [];
    const out: string[] = [];
    let i = 0;
    while (i < 48) {
      if (coverage[i] === best) {
        let j = i;
        while (j < 48 && coverage[j] === best) j++;
        out.push(`${hhmm(SLOTS[i])} - ${hhmm(j === 48 ? 1440 : SLOTS[j])}`);
        i = j;
      } else i++;
    }
    return out;
  }, [coverage, best]);

  const csv = toCsv([[t.zone, t.offset, t.window, t.yourTime, t.dayCol], ...rows.map((r) => [r.z, r.utc, `${hhmm(from)}-${hhmm(to % 1440)}`, `${r.start}-${r.end}`, r.dayShift])]);
  const seg = (a: number, b: number) => {
    const out: [number, number][] = [];
    for (let m = a; m < b; ) {
      const w = ((m % 1440) + 1440) % 1440;
      const len = Math.min(b - m, 1440 - w);
      out.push([w, len]);
      m += len;
    }
    return out;
  };

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-full sm:w-64">
          <Select label={t.yourZone} value={mine} onChange={setMine} options={opts} searchable />
        </div>
        <DatePicker label={t.date} value={date} onChange={(v) => setDate(v || ymd(new Date()))} className="w-full sm:w-44" />
        <div className="w-full sm:w-32">
          <Select label={t.from} value={String(from)} onChange={(v) => setFrom(Number(v))} options={timeOpts.slice(0, 48)} />
        </div>
        <div className="w-full sm:w-32">
          <Select label={t.to} value={String(to)} onChange={(v) => setTo(Number(v))} options={timeOpts.slice(1)} />
        </div>
        <div className="w-full sm:w-64">
          <Select label={t.add} value="" placeholder={t.addPlaceholder} onChange={(v) => v && !list.includes(v) && setList((l) => [...l, v])} options={opts} searchable />
        </div>
      </Controls>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-text-tertiary">{t.quick}</span>
        {QUICK.filter((z) => !list.includes(z)).map((z) => (
          <Button key={z} type="button" size="sm" variant="ghost" onClick={() => setList((l) => [...l, z])}>
            + {z.split("/").pop()!.replace(/_/g, " ")}
          </Button>
        ))}
      </div>
      <p className="text-xs text-text-tertiary">{fmt(t.explain, { from: hhmm(from), to: hhmm(to % 1440) })}</p>

      {rows.length > 0 && (
        <>
          <Panel className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-text-primary">{fmt(t.timeline, { zone: mine })}</h3>
              <DownloadButton data={csv} filename={`send-times-${date}.csv`} type="text/csv" c={c} label="CSV" />
            </div>
            <div className="space-y-2" dir="ltr">
              <div className="relative ms-28 h-4 text-[10px] text-text-tertiary sm:ms-40">
                {[0, 6, 12, 18].map((h) => (
                  <span key={h} className="absolute" style={{ left: `${(h / 24) * 100}%` }}>
                    {hhmm(h * 60)}
                  </span>
                ))}
              </div>
              {rows.map((r) => (
                <div key={r.z} className="flex items-center gap-2">
                  <span className="w-26 shrink-0 truncate text-xs text-text-secondary sm:w-38" title={r.z}>
                    {r.z.split("/").pop()!.replace(/_/g, " ")}
                  </span>
                  <div className="relative h-5 flex-1 rounded-sm bg-surface-section">
                    {seg(r.sMin, r.eMin).map(([s, l], i) => (
                      <div key={i} className="absolute inset-y-0 rounded-sm bg-brand-primary/70" style={{ left: `${(s / 1440) * 100}%`, width: `${(l / 1440) * 100}%` }} />
                    ))}
                  </div>
                </div>
              ))}
              <div className="flex items-center gap-2">
                <span className="w-26 shrink-0 text-xs font-medium text-text-primary sm:w-38">{t.overlap}</span>
                <div className="flex h-5 flex-1 overflow-hidden rounded-sm bg-surface-section">
                  {coverage.map((n, i) => (
                    <div key={i} className="h-full flex-1" style={{ background: n ? `rgb(var(--fx-brand-primary) / ${0.15 + (0.85 * n) / Math.max(1, rows.length)})` : undefined }} title={`${hhmm(SLOTS[i])}: ${n}/${rows.length}`} />
                  ))}
                </div>
              </div>
            </div>
            <p className="text-sm text-text-primary">
              {best ? fmt(best === rows.length ? t.bestAll : t.bestSome, { n: best, total: rows.length, ranges: bestRanges.join(", ") }) : t.noOverlap}
            </p>
          </Panel>

          <Table
            head={[t.zone, t.offset, t.localNow, t.yourTime, ""]}
            rows={rows.map((r) => [
              <span key="z" className="whitespace-nowrap">{r.z.replace(/_/g, " ")}</span>,
              <span key="o" dir="ltr">{r.utc}</span>,
              <span key="l" className="whitespace-nowrap">
                {r.local} {r.open && <span className="text-semantic-success">({t.openNow})</span>}
              </span>,
              <span key="y" className="whitespace-nowrap" dir="ltr">
                {r.start} - {r.end} {r.dayShift !== 0 && <span className="text-text-tertiary">({r.dayShift > 0 ? `+${r.dayShift}` : r.dayShift} {t.dayUnit})</span>}
              </span>,
              <IconButton key="x" label={c.remove} size="sm" variant="ghost" onClick={() => setList((l) => l.filter((x) => x !== r.z))}>
                <X size={14} />
              </IconButton>,
            ])}
          />
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.tip}</p>
    </div>
  );
}
