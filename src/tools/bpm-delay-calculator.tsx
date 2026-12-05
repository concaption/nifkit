"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { MousePointerClick } from "@/components/icons";
import { cn } from "@/lib/utils";
import { CopyButton, Controls, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { NOTE_DIVS, msToHz, noteMs, tapBpm, type NoteKind } from "./_media-device/stats";

const KINDS: NoteKind[] = ["straight", "dotted", "triplet"];
const r2 = (x: number) => (x >= 100 ? x.toFixed(1) : x.toFixed(2));

export default function BpmDelayCalculator({ t, c }: ToolProps) {
  const [bpm, setBpm] = useState<number | null>(120);
  const [unit, setUnit] = useState<"ms" | "hz">("ms");
  const [taps, setTaps] = useState<number[]>([]);
  const [flash, setFlash] = useState(false);
  const b = typeof bpm === "number" && bpm > 0 ? bpm : 0;

  const tap = (stamp: number) => {
    // A gap of more than 2 s starts a fresh count.
    const next = taps.length && stamp - taps[taps.length - 1] > 2000 ? [stamp] : [...taps, stamp];
    setTaps(next);
    const v = tapBpm(next);
    if (v) setBpm(Math.round(v * 10) / 10);
    setFlash(true);
    window.setTimeout(() => setFlash(false), 90);
  };

  // T key taps from anywhere on the page (not while typing in a field).
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.repeat || e.key.toLowerCase() !== "t" || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable=true]")) return;
      e.preventDefault();
      tap(e.timeStamp);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const val = (div: number, kind: NoteKind) => (b ? noteMs(b, div, kind) : 0);
  const show = (ms: number) => (!ms ? "-" : unit === "ms" ? r2(ms) : r2(msToHz(ms)));
  const beat = b ? 60000 / b : 0;
  const bar = beat * 4;

  // Reverb: a pre-delay of a 1/64 or 1/32 note, and a decay that ends on a note boundary.
  const pre = [64, 32].map((d) => ({ d, ms: val(d, "straight") }));
  const reverbs = [
    { id: "hall", div: 1, mul: 2 },
    { id: "large", div: 1, mul: 1 },
    { id: "medium", div: 2, mul: 1 },
    { id: "small", div: 4, mul: 1 },
    { id: "tight", div: 8, mul: 1 },
  ].map((r) => {
    const total = val(r.div, "straight") * r.mul;
    return { ...r, pre: pre[r.div >= 4 ? 0 : 1].ms, decay: total - pre[r.div >= 4 ? 0 : 1].ms, total };
  });

  const table = NOTE_DIVS.map((d) => [`1/${d}`, ...KINDS.map((k) => show(val(d, k)))].join("\t")).join("\n");
  const copyText = `${fmt(t.copyHead, { bpm: b, unit: unit === "ms" ? "ms" : "Hz" })}\n${["", ...KINDS.map((k) => t[`k_${k}`])].join("\t")}\n${table}`;

  return (
    <div className="space-y-4">
      <Controls>
        <NumberField label={t.bpm} value={bpm} onChange={setBpm} min={20} max={400} step={1} allowEmpty suffix="BPM" />
        <Button
          variant="secondary"
          className={cn("min-w-32 gap-1.5 transition-colors", flash && "border-brand-primary bg-brand-primary-light")}
          onPointerDown={(e) => {
            if (e.button === 0) tap(e.timeStamp);
          }}
          onKeyDown={(e) => {
            if ((e.key === " " || e.key === "Enter") && !e.repeat) {
              e.preventDefault();
              tap(e.timeStamp);
            }
          }}
          aria-label={t.tapLabel}
        >
          <MousePointerClick size={15} aria-hidden="true" />
          {taps.length > 1 ? fmt(t.taps, { n: taps.length }) : t.tap}
        </Button>
        <Segmented
          showLabel
          label={t.unit}
          value={unit}
          onChange={setUnit}
          options={[
            { value: "ms", label: t.u_ms },
            { value: "hz", label: t.u_hz },
          ]}
        />
      </Controls>
      <p className="text-xs text-text-tertiary">{t.tapHint}</p>

      <Stats>
        <Stat label={t.beat} value={b ? `${r2(beat)} ms` : "-"} hint={b ? `${r2(msToHz(beat))} Hz` : undefined} />
        <Stat label={t.bar} value={b ? `${(bar / 1000).toFixed(3)} s` : "-"} hint={t.barHint} />
        <Stat label={t.perMinute} value={b ? fmt(t.barsPerMin, { n: (b / 4).toFixed(2) }) : "-"} />
        <Stat label={t.samples} value={b ? Math.round((beat / 1000) * 48000).toLocaleString() : "-"} hint={t.samplesHint} />
      </Stats>

      <Panel className="space-y-3 p-0 sm:p-0">
        <div className="flex items-center justify-between gap-2 px-4 pt-4">
          <p className="text-sm font-medium text-text-primary">{unit === "ms" ? t.delayMs : t.delayHz}</p>
          <CopyButton text={copyText} c={c} />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[22rem] text-sm tabular-nums">
            <thead>
              <tr className="border-b border-border text-xs text-text-tertiary">
                <th className="px-4 py-2 text-start font-medium">{t.note}</th>
                {KINDS.map((k) => (
                  <th key={k} className="px-4 py-2 text-end font-medium">
                    {t[`k_${k}`]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {NOTE_DIVS.map((d) => (
                <tr key={d} className={cn("border-b border-border last:border-0", d === 4 && "bg-brand-primary-light/50")}>
                  <th scope="row" className="px-4 py-2 text-start font-medium text-text-primary">
                    <span dir="ltr">1/{d}</span> <span className="text-xs font-normal text-text-tertiary">{t[`n_${d}`]}</span>
                  </th>
                  {KINDS.map((k) => (
                    <td key={k} className="px-4 py-2 text-end text-text-primary" dir="ltr">
                      {show(val(d, k))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel className="space-y-3 p-0 sm:p-0">
        <div className="px-4 pt-4">
          <p className="text-sm font-medium text-text-primary">{t.reverbTitle}</p>
          <p className="text-xs text-text-tertiary">{t.reverbHint}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[22rem] text-sm tabular-nums">
            <thead>
              <tr className="border-b border-border text-xs text-text-tertiary">
                <th className="px-4 py-2 text-start font-medium">{t.size}</th>
                <th className="px-4 py-2 text-end font-medium">{t.predelay}</th>
                <th className="px-4 py-2 text-end font-medium">{t.decay}</th>
                <th className="px-4 py-2 text-end font-medium">{t.total}</th>
              </tr>
            </thead>
            <tbody>
              {reverbs.map((r) => (
                <tr key={r.id} className="border-b border-border last:border-0">
                  <th scope="row" className="px-4 py-2 text-start font-medium text-text-primary">
                    {t[`rv_${r.id}`]}
                  </th>
                  <td className="px-4 py-2 text-end" dir="ltr">{b ? `${r2(r.pre)} ms` : "-"}</td>
                  <td className="px-4 py-2 text-end" dir="ltr">{b ? `${r2(r.decay)} ms` : "-"}</td>
                  <td className="px-4 py-2 text-end text-text-tertiary" dir="ltr">{b ? `${r2(r.total)} ms` : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <p className="text-xs text-text-tertiary">{t.footer}</p>
    </div>
  );
}
