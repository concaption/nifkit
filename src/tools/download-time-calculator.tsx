"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DataTable, Headline, Num } from "./_utilities/ui";
import { nf, parseNum } from "./_utilities/num";

type Mode = "time" | "speed" | "usage";
// Bytes per unit.
const SIZE: Record<string, number> = { B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12, KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3, TiB: 1024 ** 4 };
// Bits per second per unit.
const SPEED: Record<string, number> = { "bit/s": 1, "kbit/s": 1e3, "Mbit/s": 1e6, "Gbit/s": 1e9, "B/s": 8, "kB/s": 8e3, "MB/s": 8e6, "GB/s": 8e9 };
const SPEEDS = [1e6, 5e6, 10e6, 25e6, 50e6, 100e6, 300e6, 500e6, 1e9, 10e9];

/** "2 h 05 min 09 s" style, in the t strings' words. */
function dur(sec: number, t: Record<string, string>): string {
  if (!Number.isFinite(sec)) return "-";
  if (sec < 1) return fmt(t.ms, { n: Math.round(sec * 1000) });
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), s = Math.round(sec % 60);
  const parts = [d && fmt(t.d, { n: d }), h && fmt(t.h, { n: h }), m && fmt(t.m, { n: m }), (s || (!d && !h && !m)) && fmt(t.s, { n: s })].filter(Boolean);
  return parts.slice(0, 3).join(" ");
}
const bytesStr = (b: number) => {
  const u = ["B", "KB", "MB", "GB", "TB", "PB"];
  let i = 0;
  while (b >= 1000 && i < u.length - 1) (b /= 1000), i++;
  return `${nf(b, 2)} ${u[i]}`;
};
const speedStr = (bps: number) => (bps >= 1e9 ? `${nf(bps / 1e9, 2)} Gbit/s` : bps >= 1e6 ? `${nf(bps / 1e6, 2)} Mbit/s` : bps >= 1e3 ? `${nf(bps / 1e3, 2)} kbit/s` : `${nf(bps, 0)} bit/s`);

export default function DownloadTimeCalculator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("time");
  const [size, setSize] = useState("4.7");
  const [sizeU, setSizeU] = useState("GB");
  const [speed, setSpeed] = useState("100");
  const [speedU, setSpeedU] = useState("Mbit/s");
  const [overhead, setOverhead] = useState("10");
  const [hh, setHh] = useState("0");
  const [mm, setMm] = useState("10");
  const [rate, setRate] = useState("5");
  const [rateU, setRateU] = useState("Mbit/s");
  const [hours, setHours] = useState("3");

  const bytes = parseNum(size) * SIZE[sizeU];
  const eff = 1 - Math.min(90, Math.max(0, parseNum(overhead) || 0)) / 100;
  const bps = parseNum(speed) * SPEED[speedU];
  const secs = (bytes * 8) / (bps * eff);
  const target = ((parseNum(hh) || 0) * 3600 + (parseNum(mm) || 0) * 60);
  const needBps = (bytes * 8) / target / eff;
  const rb = parseNum(rate) * SPEED[rateU];
  const perHour = (rb * 3600) / 8;
  const sizeSel = <Select label={t.unit} value={sizeU} onChange={setSizeU} options={Object.keys(SIZE).map((u) => ({ value: u, label: u }))} containerClassName="w-[calc(50%-0.5rem)] sm:w-28" />;

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.mode}>
          <Segmented
            value={mode}
            onChange={setMode}
            label={t.mode}
            options={[
              { value: "time", label: t.modeTime },
              { value: "speed", label: t.modeSpeed },
              { value: "usage", label: t.modeUsage },
            ]}
          />
        </Field>
      </Controls>
      {mode !== "usage" && (
        <Controls>
          <Num label={t.fileSize} value={size} onChange={setSize} className="w-[calc(50%-0.5rem)] sm:w-36" />
          {sizeSel}
          {mode === "time" ? (
            <>
              <Num label={t.speed} value={speed} onChange={setSpeed} className="w-[calc(50%-0.5rem)] sm:w-32" />
              <Select label={t.unit} value={speedU} onChange={setSpeedU} options={Object.keys(SPEED).map((u) => ({ value: u, label: u }))} containerClassName="w-[calc(50%-0.5rem)] sm:w-32" />
            </>
          ) : (
            <>
              <Num label={t.hours} value={hh} onChange={setHh} suffix="h" className="w-[calc(50%-0.5rem)] sm:w-24" />
              <Num label={t.minutes} value={mm} onChange={setMm} suffix="min" className="w-[calc(50%-0.5rem)] sm:w-24" />
            </>
          )}
          <Num label={t.overhead} value={overhead} onChange={setOverhead} suffix="%" hint={t.overheadHint} className="w-[calc(50%-0.5rem)] sm:w-32" />
        </Controls>
      )}
      {mode === "usage" && (
        <Controls>
          <Num label={t.bitrate} value={rate} onChange={setRate} hint={t.bitrateHint} className="w-[calc(50%-0.5rem)] sm:w-32" />
          <Select label={t.unit} value={rateU} onChange={setRateU} options={Object.keys(SPEED).map((u) => ({ value: u, label: u }))} containerClassName="w-[calc(50%-0.5rem)] sm:w-32" />
          <Num label={t.hoursPerDay} value={hours} onChange={setHours} suffix="h" className="w-[calc(50%-0.5rem)] sm:w-32" />
        </Controls>
      )}

      {mode === "time" &&
        (Number.isFinite(secs) && secs > 0 ? (
          <>
            <Headline label={t.downloadTime} value={dur(secs, t)} sub={fmt(t.effective, { s: speedStr(bps * eff), b: `${nf((bps * eff) / 8 / 1e6, 2)} MB/s` })} copy={dur(secs, t)} c={c} />
            <DataTable c={c} title={fmt(t.atSpeeds, { s: bytesStr(bytes) })} head={[t.speed, t.downloadTime]} rows={SPEEDS.map((s) => [speedStr(s), dur((bytes * 8) / (s * eff), t)])} />
          </>
        ) : (
          <p className="text-sm text-semantic-error">{t.invalid}</p>
        ))}
      {mode === "speed" &&
        (Number.isFinite(needBps) && target > 0 && bytes > 0 ? (
          <>
            <Headline label={t.speedNeeded} value={speedStr(needBps)} sub={`${nf(needBps / 8 / 1e6, 2)} MB/s`} copy={speedStr(needBps)} c={c} />
          </>
        ) : (
          <p className="text-sm text-semantic-error">{t.invalid}</p>
        ))}
      {mode === "usage" &&
        (Number.isFinite(perHour) && perHour > 0 ? (
          <>
            <Headline label={t.perHour} value={bytesStr(perHour)} sub={`${nf(perHour / 1024 ** 3, 3)} GiB`} copy={bytesStr(perHour)} c={c} />
            <Stats>
              <Stat label={t.perMinute} value={bytesStr(perHour / 60)} />
              <Stat label={t.perDay} value={bytesStr(perHour * (parseNum(hours) || 0))} hint={fmt(t.atHours, { h: parseNum(hours) || 0 })} />
              <Stat label={t.perMonth} value={bytesStr(perHour * (parseNum(hours) || 0) * 30)} hint={t.days30} />
              <Stat label={t.fullDay} value={bytesStr(perHour * 24)} />
            </Stats>
          </>
        ) : (
          <p className="text-sm text-semantic-error">{t.invalid}</p>
        ))}
      <p className="text-sm text-text-tertiary">{t.note}</p>
    </div>
  );
}
