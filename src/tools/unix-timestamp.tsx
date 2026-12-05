"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Pause, Play } from "@/components/icons";
import { DateTimePicker } from "@/components/ui/DatePicker";
import { CopyButton, Controls, ErrorText, Panel, fmt, type ToolProps } from "./kit";
import { KVList } from "./_developer-3/ui";

type Unit = "auto" | "s" | "ms" | "us" | "ns";

const pad = (n: number, l = 2) => String(n).padStart(l, "0");

function zones(): string[] {
  const I = Intl as unknown as { supportedValuesOf?: (k: string) => string[] };
  try {
    // Chromium's list omits "UTC" itself; keep it first so the default selection shows.
    const list = I.supportedValuesOf ? I.supportedValuesOf("timeZone") : [];
    return ["UTC", ...list.filter((z) => z !== "UTC")];
  } catch {
    return ["UTC"];
  }
}

/** Offset (ms) of a time zone from UTC at an instant. */
function tzOffset(ms: number, tz: string) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(ms));
  const g = (k: string) => +(parts.find((p) => p.type === k)?.value ?? 0);
  return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour") % 24, g("minute"), g("second")) - Math.floor(ms / 1000) * 1000;
}

/** Epoch ms of a wall-clock time in a zone ("local", "UTC" or an IANA name). */
function wallToEpoch(y: number, mo: number, d: number, h: number, mi: number, s: number, tz: string) {
  if (tz === "local") return new Date(y, mo - 1, d, h, mi, s).getTime();
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  if (tz === "UTC") return guess;
  let ms = guess - tzOffset(guess, tz);
  ms = guess - tzOffset(ms, tz);
  return ms;
}

function isoWeek(d: Date) {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = x.getUTCDay() || 7;
  x.setUTCDate(x.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(x.getUTCFullYear(), 0, 1));
  return Math.ceil(((x.getTime() - y0.getTime()) / 86400000 + 1) / 7);
}

function offsetStr(min: number) {
  const s = min >= 0 ? "+" : "-";
  const a = Math.abs(min);
  return `${s}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

const SNIPPETS: [string, string][] = [
  ["JavaScript", "Math.floor(Date.now() / 1000)"],
  ["Python", "import time; int(time.time())"],
  ["Go", "time.Now().Unix()"],
  ["Java", "Instant.now().getEpochSecond()"],
  ["C#", "DateTimeOffset.UtcNow.ToUnixTimeSeconds()"],
  ["PHP", "time()"],
  ["Ruby", "Time.now.to_i"],
  ["Rust", "SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs()"],
  ["Bash", "date +%s"],
  ["PostgreSQL", "SELECT extract(epoch FROM now())::bigint;"],
  ["MySQL", "SELECT UNIX_TIMESTAMP();"],
  ["SQLite", "SELECT strftime('%s','now');"],
];

export default function UnixTimestamp({ t, c }: ToolProps) {
  const [now, setNow] = useState(() => Date.now());
  const [running, setRunning] = useState(true);
  const [ts, setTs] = useState(() => String(Math.floor(Date.now() / 1000)));
  const [unit, setUnit] = useState<Unit>("auto");
  const [zone, setZone] = useState("UTC");
  const [wall, setWall] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  });
  const [wallZone, setWallZone] = useState("local");
  const zoneList = useMemo(zones, []);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [running]);

  // ---- timestamp -> date
  const raw = ts.trim().replace(/[_,\s]/g, "");
  let ms: number | null = null;
  let detected: Unit = "s";
  if (/^-?\d+(\.\d+)?$/.test(raw)) {
    const digits = raw.replace(/^-/, "").split(".")[0].length;
    detected = unit !== "auto" ? unit : digits > 17 ? "ns" : digits > 14 ? "us" : digits > 11 ? "ms" : "s";
    const n = Number(raw);
    ms = detected === "s" ? n * 1000 : detected === "ms" ? n : detected === "us" ? n / 1000 : n / 1e6;
    if (!isFinite(ms) || Math.abs(ms) > 8.64e15) ms = null;
  }
  const d = ms === null ? null : new Date(ms);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  const rel = (diff: number) => {
    const a = Math.abs(diff) / 1000;
    const [v, u]: [number, Intl.RelativeTimeFormatUnit] = a < 60 ? [diff / 1000, "second"] : a < 3600 ? [diff / 60000, "minute"] : a < 86400 ? [diff / 3600000, "hour"] : a < 86400 * 30 ? [diff / 86400000, "day"] : a < 86400 * 365 ? [diff / (86400000 * 30.44), "month"] : [diff / (86400000 * 365.25), "year"];
    return rtf.format(Math.round(v), u);
  };
  const inZone = (x: Date, tz: string) => new Intl.DateTimeFormat(undefined, { timeZone: tz, dateStyle: "full", timeStyle: "long" }).format(x);
  const dayOfYear = d ? Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000) + 1 : 0;

  const rows = d
    ? [
        { label: t.utc, value: d.toUTCString(), highlight: true },
        { label: t.local, value: inZone(d, Intl.DateTimeFormat().resolvedOptions().timeZone) },
        { label: fmt(t.inZone, { zone }), value: inZone(d, zone) },
        { label: "ISO 8601", value: d.toISOString() },
        { label: t.isoLocal, value: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${offsetStr(-d.getTimezoneOffset())}` },
        { label: t.relative, value: rel(d.getTime() - now) },
        { label: t.seconds, value: String(Math.floor(d.getTime() / 1000)) },
        { label: t.milliseconds, value: String(Math.round(d.getTime())) },
        { label: t.dayOfYear, value: String(dayOfYear) },
        { label: t.isoWeek, value: String(isoWeek(d)) },
      ]
    : [];

  // ---- date -> timestamp
  const wm = wall.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
  const wallMs = wm ? wallToEpoch(+wm[1], +wm[2], +wm[3], +wm[4], +wm[5], +(wm[6] ?? 0), wallZone) : null;

  const zoneOpts = zoneList.map((z) => ({ value: z, label: z.replace(/_/g, " ") }));

  return (
    <div className="space-y-4">
      <Panel className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs text-text-tertiary">{t.now}</div>
          <div dir="ltr" className="font-mono text-3xl font-semibold tabular-nums text-text-primary">
            {Math.floor(now / 1000)}
          </div>
          <div dir="ltr" className="font-mono text-xs tabular-nums text-text-tertiary">
            {now} ms · {new Date(now).toISOString()}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => setRunning((r) => !r)}>
            {running ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
            {running ? t.pause : t.resume}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setTs(String(Math.floor(now / 1000)))}>
            {t.useNow}
          </Button>
          <CopyButton text={String(Math.floor(now / 1000))} c={c} />
        </div>
      </Panel>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text-primary">{t.toDate}</h2>
        <Controls>
          <div className="min-w-56 flex-1">
            <Input label={t.timestamp} value={ts} onChange={(e) => setTs(e.target.value)} dir="ltr" inputMode="numeric" className="font-mono" />
          </div>
          <Select
            label={t.unit}
            value={unit}
            onChange={(v) => setUnit(v as Unit)}
            containerClassName="w-full sm:w-48"
            options={[
              { value: "auto", label: unit === "auto" && d ? fmt(t.autoDetected, { unit: t[`u_${detected}`] }) : t.auto },
              { value: "s", label: t.u_s },
              { value: "ms", label: t.u_ms },
              { value: "us", label: t.u_us },
              { value: "ns", label: t.u_ns },
            ]}
          />
          <Select label={t.zone} value={zone} onChange={setZone} options={zoneOpts} containerClassName="w-full sm:w-64" searchable />
        </Controls>
        {!d && ts.trim() && <ErrorText msg={t.invalid} />}
        {d && <KVList rows={rows} c={c} />}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text-primary">{t.toTimestamp}</h2>
        <Controls>
          <div className="min-w-56 flex-1">
            <DateTimePicker label={t.dateTime} seconds value={wall} onChange={setWall} />
          </div>
          <Select label={t.zone} value={wallZone} onChange={setWallZone} options={[{ value: "local", label: t.localZone }, ...zoneOpts]} containerClassName="w-full sm:w-64" searchable />
        </Controls>
        {wallMs !== null && !isNaN(wallMs) && (
          <KVList
            c={c}
            rows={[
              { label: t.seconds, value: String(Math.floor(wallMs / 1000)), highlight: true },
              { label: t.milliseconds, value: String(wallMs) },
              { label: "ISO 8601", value: new Date(wallMs).toISOString() },
            ]}
          />
        )}
      </section>

      <details className="panel">
        <summary className="cursor-pointer text-sm font-medium text-text-primary">{t.snippets}</summary>
        <KVList className="mt-3" c={c} rows={SNIPPETS.map(([l, v]) => ({ label: l, value: v }))} />
      </details>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
