"use client";
import { useEffect, useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { CopyButton, DownloadButton, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { toCsv } from "./csv";
import { CodeArea, DataTable } from "./_utilities-3/ui";

type Unit = "auto" | "s" | "ms" | "us" | "ns";
type Row = { input: string; ok: true; unit: Exclude<Unit, "auto">; ms: number; frac: string; fromDate: boolean } | { input: string; ok: false };

const SAMPLE = `1700000000
1700000000123
1700000000123456
2024-02-29T12:30:00Z
2025-01-01 09:00
-86400`;

function detect(digits: string): Exclude<Unit, "auto"> {
  const n = digits.replace(/^-/, "").split(".")[0].length;
  return n <= 11 ? "s" : n <= 14 ? "ms" : n <= 17 ? "us" : "ns";
}

function parseLine(line: string, unit: Unit): Row {
  const input = line.trim();
  if (/^-?\d+(\.\d+)?$/.test(input)) {
    const u = unit === "auto" ? detect(input) : unit;
    const [int, dec = ""] = input.split(".");
    const big = BigInt(int);
    const per = { s: 1000n, ms: 1n, us: 1000n, ns: 1000000n }[u];
    let ms: number;
    let frac = "";
    if (u === "s") {
      ms = Number(big * 1000n) + Math.round(Number("0." + (dec || "0")) * 1000);
      frac = dec;
    } else if (u === "ms") ms = Number(big);
    else {
      ms = Number(big / per);
      const rest = big % per;
      frac = (rest < 0n ? -rest : rest).toString().padStart(u === "us" ? 3 : 6, "0");
    }
    if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15) return { input, ok: false };
    return { input, ok: true, unit: u, ms, frac, fromDate: false };
  }
  let s = input;
  if (/^\d{4}-\d{2}-\d{2} \d/.test(s)) s = s.replace(" ", "T");
  const ms = Date.parse(s);
  if (Number.isNaN(ms)) return { input, ok: false };
  return { input, ok: true, unit: "ms", ms, frac: "", fromDate: true };
}

function zoned(ms: number, tz: string) {
  const d = new Date(ms);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZoneName: "longOffset",
  }).formatToParts(d);
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const off = g("timeZoneName").replace("GMT", "") || "+00:00";
  return `${g("year")}-${g("month")}-${g("day")} ${g("hour")}:${g("minute")}:${g("second")} ${off}`;
}

function relative(ms: number, now: number) {
  const diff = (ms - now) / 1000;
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  const steps: [number, Intl.RelativeTimeFormatUnit][] = [
    [60, "second"],
    [3600, "minute"],
    [86400, "hour"],
    [604800, "day"],
    [2629800, "week"],
    [31557600, "month"],
    [Infinity, "year"],
  ];
  const div: Record<string, number> = { second: 1, minute: 60, hour: 3600, day: 86400, week: 604800, month: 2629800, year: 31557600 };
  const unit = steps.find(([lim]) => abs < lim)![1];
  return rtf.format(Math.round(diff / div[unit]), unit);
}

function zones(): string[] {
  try {
    return (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf("timeZone");
  } catch {
    return ["America/New_York", "America/Los_Angeles", "Europe/London", "Europe/Berlin", "Asia/Karachi", "Asia/Kolkata", "Asia/Tokyo", "Australia/Sydney"];
  }
}

export default function EpochBatchConverter({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [unit, setUnit] = useState<Unit>("auto");
  const [tz, setTz] = useState("UTC");
  const [now, setNow] = useState(() => Date.now());
  const localTz = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const tzOptions = useMemo(() => [{ value: "UTC", label: "UTC" }, ...(localTz && localTz !== "UTC" ? [{ value: localTz, label: fmt(t.localZone, { tz: localTz }) }] : []), ...zones().filter((z) => z !== "UTC" && z !== localTz).map((z) => ({ value: z, label: z }))], [localTz, t.localZone]);

  const rows = useMemo(
    () =>
      text
        .split(/\r?\n|,(?=\s*-?\d)/)
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 5000)
        .map((l) => parseLine(l, unit)),
    [text, unit],
  );
  const good = rows.filter((r) => r.ok) as Extract<Row, { ok: true }>[];
  const unitLabel = (u: string) => t[`u_${u}`];

  const table = rows.map((r) => {
    if (!r.ok) return [r.input, "", "", "", "", ""];
    const iso = new Date(r.ms).toISOString();
    return [r.input, r.fromDate ? t.dateInput : unitLabel(r.unit), String(Math.floor(r.ms / 1000)), String(r.ms), iso, zoned(r.ms, tz)];
  });
  const csv = toCsv([[t.colInput, t.colUnit, t.colSeconds, t.colMillis, t.colIso, fmt(t.colZone, { tz })], ...table]);
  const isoCol = good.map((r) => new Date(r.ms).toISOString()).join("\n");
  const secCol = good.map((r) => Math.floor(r.ms / 1000)).join("\n");

  return (
    <div className="space-y-4">
      <Stats>
        <Stat label={t.nowSeconds} value={<span dir="ltr">{Math.floor(now / 1000)}</span>} live />
        <Stat label={t.nowMillis} value={<span dir="ltr">{now}</span>} />
        <Stat label={t.converted} value={`${good.length} / ${rows.length}`} />
      </Stats>
      <div className="panel space-y-4">
        <CodeArea
          id="epoch-in"
          label={t.input}
          value={text}
          onChange={setText}
          rows={8}
          placeholder={t.placeholder}
          actions={
            <>
              <Button size="sm" variant="ghost" onClick={() => setText(String(Math.floor(Date.now() / 1000)))}>
                {t.insertNow}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setText("")}>
                {c.clear}
              </Button>
            </>
          }
        />
        <div className="flex flex-wrap items-end gap-4">
          <Segmented
            label={t.unit}
            showLabel
            value={unit}
            onChange={setUnit}
            options={(["auto", "s", "ms", "us", "ns"] as Unit[]).map((u) => ({ value: u, label: unitLabel(u) }))}
          />
          <div className="w-full sm:w-72">
            <Select label={t.timezone} value={tz} onChange={setTz} options={tzOptions} />
          </div>
        </div>
        <p className="text-xs text-text-tertiary">{t.hint}</p>
      </div>

      {rows.length > 0 && (
        <>
          <div className="flex flex-wrap gap-2">
            <DownloadButton c={c} data={csv} filename="timestamps.csv" type="text/csv;charset=utf-8" label={t.downloadCsv} />
            <CopyButton c={c} text={isoCol} />
            <span className="self-center text-xs text-text-tertiary">{t.copyIsoHint}</span>
            <CopyButton c={c} text={secCol} />
            <span className="self-center text-xs text-text-tertiary">{t.copySecHint}</span>
          </div>
          <DataTable
            caption={t.results}
            head={[t.colInput, t.colUnit, t.colIso, fmt(t.colZone, { tz }), t.colRelative, t.colEpoch]}
            ltrCols={[0, 2, 3, 5]}
            rows={rows.map((r) =>
              r.ok
                ? [
                    r.input,
                    r.fromDate ? t.dateInput : unitLabel(r.unit),
                    new Date(r.ms).toISOString().replace(".000Z", "Z") + (r.frac && !r.fromDate ? ` (+${r.frac})` : ""),
                    zoned(r.ms, tz),
                    relative(r.ms, now),
                    `${Math.floor(r.ms / 1000)} s / ${r.ms} ms`,
                  ]
                : [r.input, <span key="e" className="text-semantic-error-muted-foreground">{t.invalid}</span>, "", "", "", ""],
            )}
          />
        </>
      )}
    </div>
  );
}
