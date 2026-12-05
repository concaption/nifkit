"use client";
import { useEffect, useMemo, useState } from "react";
import { Clock, Trash2 } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { DatePicker, TimePicker } from "@/components/ui/DatePicker";
import { CopyButton, Panel, Segmented, fmt, type ToolProps } from "./kit";

const FALLBACK = ["UTC", "America/Los_Angeles", "America/Denver", "America/Chicago", "America/New_York", "America/Sao_Paulo", "Europe/London", "Europe/Paris", "Europe/Berlin", "Europe/Moscow", "Africa/Cairo", "Africa/Lagos", "Asia/Dubai", "Asia/Karachi", "Asia/Kolkata", "Asia/Dhaka", "Asia/Bangkok", "Asia/Shanghai", "Asia/Singapore", "Asia/Tokyo", "Australia/Sydney", "Pacific/Auckland"];
const STORE = "toolkit:tz-targets";

function allZones(): string[] {
  try {
    const z = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone");
    if (z?.length) return z.includes("UTC") ? z : ["UTC", ...z];
  } catch {}
  return FALLBACK;
}

const localZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
};

/** Wall-clock parts of instant `ts` in `zone`. */
function parts(ts: number, zone: string) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
  const o: Record<string, number> = {};
  for (const p of f.formatToParts(new Date(ts))) if (p.type !== "literal") o[p.type] = +p.value;
  return { y: o.year, mo: o.month, d: o.day, h: o.hour % 24, mi: o.minute, s: o.second };
}
/** Offset of `zone` from UTC at instant `ts`, in minutes. */
function offsetMin(ts: number, zone: string) {
  const p = parts(ts, zone);
  return Math.round((Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - Math.floor(ts / 1000) * 1000) / 60000);
}
/** The instant when the clock in `zone` reads the given wall time. */
function fromWall(y: number, mo: number, d: number, h: number, mi: number, zone: string) {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let ts = guess - offsetMin(guess, zone) * 60000;
  ts = guess - offsetMin(ts, zone) * 60000;
  return ts;
}
const gmt = (m: number) => `UTC${m >= 0 ? "+" : "-"}${String(Math.floor(Math.abs(m) / 60)).padStart(2, "0")}:${String(Math.abs(m) % 60).padStart(2, "0")}`;
const pad = (n: number) => String(n).padStart(2, "0");
const city = (z: string) => z.split("/").pop()!.replace(/_/g, " ");

export default function TimezoneConverter({ t, c }: ToolProps) {
  const zones = useMemo(allZones, []);
  const [src, setSrc] = useState("UTC");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [targets, setTargets] = useState<string[]>(["UTC", "America/New_York", "Europe/London", "Asia/Kolkata", "Asia/Tokyo"]);
  const [h12, setH12] = useState(false);

  // Initialise on the client: local zone, now, saved targets.
  useEffect(() => {
    const z = localZone();
    setSrc(z);
    const p = parts(Date.now(), z);
    setDate(`${p.y}-${pad(p.mo)}-${pad(p.d)}`);
    setTime(`${pad(p.h)}:${pad(p.mi)}`);
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) || "null");
      if (Array.isArray(saved) && saved.every((x) => typeof x === "string")) setTargets(saved);
    } catch {}
  }, []);
  const saveTargets = (l: string[]) => {
    setTargets(l);
    try {
      localStorage.setItem(STORE, JSON.stringify(l));
    } catch {}
  };

  const now = () => {
    const p = parts(Date.now(), src);
    setDate(`${p.y}-${pad(p.mo)}-${pad(p.d)}`);
    setTime(`${pad(p.h)}:${pad(p.mi)}`);
  };

  const opts = useMemo(() => zones.map((z) => ({ value: z, label: z.replace(/_/g, " ") })), [zones]);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const tm = /^(\d{1,2}):(\d{2})/.exec(time);
  const ts = m && tm ? fromWall(+m[1], +m[2], +m[3], +tm[1], +tm[2], src) : NaN;
  const srcDay = m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : 0;
  const check = Number.isFinite(ts) ? parts(ts, src) : null;
  const gap = check && tm && (check.h !== +tm[1] || check.mi !== +tm[2]);

  const row = (z: string) => {
    const p = parts(ts, z);
    const off = offsetMin(ts, z);
    const dayDiff = Math.round((Date.UTC(p.y, p.mo - 1, p.d) - srcDay) / 86400000);
    const timeStr = new Date(ts).toLocaleTimeString(undefined, { timeZone: z, hour: "2-digit", minute: "2-digit", hour12: h12 });
    const dateStr = new Date(ts).toLocaleDateString(undefined, { timeZone: z, weekday: "short", month: "short", day: "numeric", year: "numeric" });
    let abbr = "";
    try {
      abbr = new Intl.DateTimeFormat("en-US", { timeZone: z, timeZoneName: "short" }).formatToParts(new Date(ts)).find((x) => x.type === "timeZoneName")?.value ?? "";
    } catch {}
    const work = p.h >= 9 && p.h < 18;
    const night = p.h < 7 || p.h >= 22;
    return { p, off, dayDiff, timeStr, dateStr, abbr, work, night };
  };

  return (
    <div className="space-y-4">
      <Panel className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_1fr_1fr_auto]">
        <Select className="py-2.5 text-sm" label={t.from} value={src} onChange={setSrc} options={opts} searchable />
        <DatePicker id="tz-date" label={t.date} value={date} onChange={setDate} />
        <TimePicker id="tz-time" label={t.time} value={time} onChange={setTime} />
        <Button type="button" variant="secondary" className="gap-1.5" onClick={now}>
          <Clock size={15} aria-hidden="true" />
          {t.now}
        </Button>
      </Panel>
      {gap && <p className="text-sm text-semantic-warning">{t.dstGap}</p>}
      {Number.isFinite(ts) && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-text-primary">{t.results}</h2>
            <div className="flex items-center gap-2">
              <Segmented
                value={h12 ? "12" : "24"}
                onChange={(v) => setH12(v === "12")}
                label={t.results}
                options={[
                  { value: "24", label: t.use24 },
                  { value: "12", label: t.use12 },
                ]}
              />
              <CopyButton
                c={c}
                text={targets
                  .map((z) => {
                    const r = row(z);
                    return `${city(z)}: ${r.timeStr}, ${r.dateStr} (${gmt(r.off)})`;
                  })
                  .join("\n")}
              />
            </div>
          </div>
          {targets.map((z) => {
            const r = row(z);
            return (
              <Panel key={z} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto_10rem_auto]">
                <div className="min-w-0">
                  <div className="truncate font-medium text-text-primary">{city(z)}</div>
                  <div className="truncate text-xs text-text-tertiary" dir="ltr">
                    {z} · {r.abbr && r.abbr !== gmt(r.off) ? `${r.abbr} · ` : ""}
                    {gmt(r.off)}
                  </div>
                </div>
                <div className="text-end">
                  <div className="text-[22px] font-semibold tabular-nums text-text-primary" dir="ltr">
                    {r.timeStr}
                  </div>
                  <div className="text-xs text-text-secondary">
                    {r.dateStr}
                    {r.dayDiff !== 0 && <span className="ms-1 font-medium text-brand-primary">({r.dayDiff > 0 ? `+${r.dayDiff}` : r.dayDiff})</span>}
                  </div>
                </div>
                <div className="sm:justify-self-center">
                  <Badge variant={r.work ? "success" : r.night ? "default" : "warning"}>{r.work ? t.workHours : r.night ? t.night : t.offHours}</Badge>
                </div>
                <IconButton className="justify-self-end" label={fmt(t.removeZone, { zone: city(z) })} variant="danger" onClick={() => saveTargets(targets.filter((x) => x !== z))}>
                  <Trash2 size={15} aria-hidden="true" />
                </IconButton>
              </Panel>
            );
          })}
        </div>
      )}
      <Panel className="max-w-md">
        <Select className="py-2.5 text-sm" label={t.addZone} value="" placeholder={t.addZonePlaceholder} onChange={(z) => z && !targets.includes(z) && saveTargets([...targets, z])} options={opts} searchable />
      </Panel>
    </div>
  );
}
