"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Trash2 } from "@/components/icons";
import { DatePicker, TimePicker } from "@/components/ui/DatePicker";
import { Check, Controls, fmt, type ToolProps } from "./kit";
import { useNow } from "./_utilities-2/hooks";
import { allZones, cityOf, fmtOffset, fromWall, localZone, offsetMin, wall } from "./_utilities-2/tz";

const KEY = "toolkit:world-clock";
const DEFAULTS = ["America/New_York", "Europe/London", "Asia/Dubai", "Asia/Tokyo"];

export default function WorldClock({ t }: ToolProps) {
  const now = useNow(1000);
  const [zones, setZones] = useState<string[]>(DEFAULTS);
  const [pick, setPick] = useState("");
  const [h24, setH24] = useState(false);
  const [plan, setPlan] = useState(false);
  const [planDate, setPlanDate] = useState("");
  const [planTime, setPlanTime] = useState("09:00");
  const [planZone, setPlanZone] = useState("UTC");
  const here = useMemo(() => (typeof window === "undefined" ? "UTC" : localZone()), []);

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (Array.isArray(s)) setZones(s.filter((z) => typeof z === "string"));
    } catch {
      /* storage blocked */
    }
    setPlanZone(localZone());
  }, []);
  const save = (z: string[]) => {
    setZones(z);
    try {
      localStorage.setItem(KEY, JSON.stringify(z));
    } catch {
      /* storage blocked */
    }
  };

  const at = (() => {
    if (!plan || !now) return now;
    const [y, mo, d] = (planDate || `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`).split("-").map(Number);
    const [h, mi] = planTime.split(":").map(Number);
    return fromWall(y, mo, d, h || 0, mi || 0, planZone);
  })();

  const options = useMemo(() => {
    const d = new Date();
    return allZones().map((z) => ({ value: z, label: `${cityOf(z)} (${fmtOffset(offsetMin(d, z))})`, description: z }));
  }, []);

  const rows = [here, ...zones.filter((z) => z !== here)];
  const hereOff = at ? offsetMin(at, here) : 0;

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-64 flex-1">
          <Select label={t.addZone} value={pick} onChange={(v) => (setPick(""), !zones.includes(v) && save([...zones, v]))} options={options} searchable placeholder={t.search} />
        </div>
        <Check label={t.h24} v={h24} set={setH24} />
        <Check label={t.planner} v={plan} set={setPlan} />
        <Button size="sm" variant="ghost" onClick={() => save(DEFAULTS)}>
          {t.reset}
        </Button>
      </Controls>
      {plan && (
        <Controls>
          <DatePicker label={t.date} value={planDate} onChange={setPlanDate} className="w-44" />
          <TimePicker label={t.time} value={planTime} onChange={setPlanTime} className="w-36" />
          <div className="min-w-56 flex-1">
            <Select label={t.inZone} value={planZone} onChange={setPlanZone} options={options} searchable />
          </div>
        </Controls>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((z) => {
          if (!at) return <div key={z} className="panel h-32 animate-pulse" />;
          const w = wall(at, z);
          const off = offsetMin(at, z);
          const diff = (off - hereOff) / 60;
          const time = at.toLocaleTimeString(undefined, { timeZone: z, hour: "2-digit", minute: "2-digit", second: plan ? undefined : "2-digit", hour12: !h24 });
          const date = at.toLocaleDateString(undefined, { timeZone: z, weekday: "short", month: "short", day: "numeric" });
          const night = w.hour < 6 || w.hour >= 21;
          const work = w.hour >= 9 && w.hour < 17;
          return (
            <div key={z} className="panel flex flex-col gap-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium text-text-primary">{cityOf(z)}</p>
                  <p className="truncate text-xs text-text-tertiary" dir="ltr">
                    {z} · {fmtOffset(off)}
                  </p>
                </div>
                {z === here ? (
                  <span className="rounded-full bg-brand-primary-light px-2 py-0.5 text-xs text-brand-primary">{t.you}</span>
                ) : (
                  <IconButton label={fmt(t.removeZone, { z: cityOf(z) })} size="sm" onClick={() => save(zones.filter((x) => x !== z))}>
                    <Trash2 size={15} />
                  </IconButton>
                )}
              </div>
              <p className="font-mono text-3xl font-semibold tabular-nums text-text-primary" dir="ltr">
                {time}
              </p>
              <p className="text-sm text-text-secondary">
                {date}
                {z !== here && <span className="text-text-tertiary"> · {diff === 0 ? t.same : fmt(diff > 0 ? t.ahead : t.behind, { h: Math.abs(diff) })}</span>}
              </p>
              <p className={`text-xs ${work ? "text-semantic-success" : night ? "text-text-muted" : "text-text-tertiary"}`}>{work ? t.workHours : night ? t.night : t.offHours}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
