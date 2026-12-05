"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Play, StopCircle } from "@/components/icons";
import { Check, MoreOptions, fmt, type ToolProps } from "./kit";
import { ExportPanel, type Build } from "./_media/gen";
import { audioCtx } from "./_media/audio";

const ROWS = [697, 770, 852, 941];
const COLS = [1209, 1336, 1477, 1633];
const KEYS = ["1", "2", "3", "A", "4", "5", "6", "B", "7", "8", "9", "C", "*", "0", "#", "D"];
const LETTERS: Record<string, string> = { "2": "ABC", "3": "DEF", "4": "GHI", "5": "JKL", "6": "MNO", "7": "PQRS", "8": "TUV", "9": "WXYZ", "0": "+" };
const freqs = (k: string) => {
  const i = KEYS.indexOf(k);
  return [ROWS[Math.floor(i / 4)], COLS[i % 4]] as const;
};
/** Keep only dialable characters; letters map to their keypad digit unless ABCD keys are on. */
function clean(s: string, abcd: boolean) {
  let out = "";
  for (const ch of s.toUpperCase()) {
    if (/[0-9*#]/.test(ch)) out += ch;
    else if (abcd && /[ABCD]/.test(ch)) out += ch;
    else if (/[A-Z]/.test(ch)) out += Object.keys(LETTERS).find((k) => LETTERS[k].includes(ch)) ?? "";
    else if (ch === ",") out += ",";
  }
  return out;
}

function tone(ctx: BaseAudioContext, out: AudioNode, k: string, at: number, len: number | null, vol: number) {
  const [a, b] = freqs(k);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol / 2, at + 0.004);
  if (len != null) {
    g.gain.setValueAtTime(vol / 2, at + len - 0.004);
    g.gain.linearRampToValueAtTime(0, at + len);
  }
  g.connect(out);
  const oscs = [a, b].map((f) => {
    const o = ctx.createOscillator();
    o.frequency.value = f;
    o.connect(g);
    o.start(at);
    if (len != null) o.stop(at + len);
    return o;
  });
  return { g, oscs };
}

export default function DtmfGenerator({ t, c }: ToolProps) {
  const [num, setNum] = useState("+1 555 0123");
  const [toneMs, setToneMs] = useState(100);
  const [gapMs, setGapMs] = useState(80);
  const [vol, setVol] = useState(40);
  const [abcd, setAbcd] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [seqPlaying, setSeqPlaying] = useState(false);
  const held = useRef<ReturnType<typeof tone> | null>(null);
  const seqTimers = useRef<number[]>([]);
  const seqStop = useRef<(() => void) | null>(null);
  const digits = clean(num, abcd);

  const press = (k: string) => {
    release();
    const ctx = audioCtx();
    held.current = tone(ctx, ctx.destination, k, ctx.currentTime, null, vol / 100);
    setActive(k);
  };
  const release = () => {
    const h = held.current;
    held.current = null;
    setActive(null);
    if (!h) return;
    const now = h.g.context.currentTime;
    h.g.gain.cancelScheduledValues(now);
    h.g.gain.setTargetAtTime(0, now, 0.004);
    h.oscs.forEach((o) => o.stop(now + 0.05));
  };

  /** Schedule the whole sequence. A comma is a 2-second pause, like a phone's dial pause. */
  const build: Build = (ctx, out, t0) => {
    let at = t0;
    const nodes: ReturnType<typeof tone>[] = [];
    const marks: [string, number][] = [];
    for (const ch of digits) {
      if (ch === ",") {
        at += 2;
        continue;
      }
      nodes.push(tone(ctx, out, ch, at, toneMs / 1000, vol / 100));
      marks.push([ch, at]);
      at += (toneMs + gapMs) / 1000;
    }
    if (ctx instanceof AudioContext) {
      seqTimers.current = marks.map(([k, when]) => window.setTimeout(() => setActive(k), (when - ctx.currentTime) * 1000));
      seqTimers.current.push(window.setTimeout(() => (setActive(null), setSeqPlaying(false)), (at - ctx.currentTime) * 1000));
    }
    return () => nodes.forEach((n) => n.oscs.forEach((o) => o.stop()));
  };
  const seqLength = () => {
    let s = 0;
    for (const ch of digits) s += ch === "," ? 2 : (toneMs + gapMs) / 1000;
    return Math.max(0.2, s);
  };
  const playSeq = () => {
    stopSeq();
    const ctx = audioCtx();
    seqStop.current = build(ctx, ctx.destination, ctx.currentTime + 0.05, null) || null;
    setSeqPlaying(true);
  };
  const stopSeq = () => {
    seqTimers.current.forEach(clearTimeout);
    seqTimers.current = [];
    try {
      seqStop.current?.();
    } catch {
      /* already stopped */
    }
    seqStop.current = null;
    setSeqPlaying(false);
    setActive(null);
  };
  useEffect(() => () => stopSeq(), []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_1fr]">
        <div className="panel">
          <div className="grid grid-cols-4 gap-2" dir="ltr" role="group" aria-label={t.keypad}>
            {KEYS.map((k) => {
              const letter = /[ABCD]/.test(k);
              if (letter && !abcd) return <span key={k} />;
              return (
                <button
                  key={k}
                  type="button"
                  aria-label={fmt(t.keyLabel, { k })}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
                    press(k);
                    setNum((n) => n + k);
                  }}
                  onPointerUp={release}
                  onPointerCancel={release}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !e.repeat && (press(k), setNum((n) => n + k))}
                  onKeyUp={release}
                  className={`flex aspect-square select-none flex-col items-center justify-center rounded-2xl border text-xl font-semibold transition-colors ${active === k ? "border-brand-primary bg-brand-primary text-brand-on-primary" : "border-border bg-surface-card text-text-primary hover:border-border-hover"}`}
                >
                  {k}
                  <span className={`text-[10px] font-medium ${active === k ? "text-brand-on-primary" : "text-text-tertiary"}`}>{LETTERS[k] ?? " "}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="panel space-y-4">
          <label className="label">
            {t.number}
            <input className="field mt-1.5 font-mono text-lg tracking-wider" dir="ltr" value={num} onChange={(e) => setNum(e.target.value)} onKeyDown={(e) => e.key === "Enter" && digits && (seqPlaying ? stopSeq() : playSeq())} placeholder="+1 555 0123" />
          </label>
          <p className="text-xs text-text-tertiary">{t.numberHint}</p>
          <div className="min-h-5 font-mono text-sm text-text-secondary break-all" dir="ltr" aria-live="polite">
            {digits}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" className="gap-1.5" disabled={!digits} onClick={seqPlaying ? stopSeq : playSeq}>
              {seqPlaying ? <StopCircle size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
              {seqPlaying ? t.stop : t.dial}
            </Button>
            <Button variant="ghost" disabled={!num} onClick={() => setNum("")}>
              {c.clear}
            </Button>
          </div>
          {active && (
            <p className="text-sm text-text-secondary tabular-nums" dir="ltr">
              {active}: {freqs(active)[0]} Hz + {freqs(active)[1]} Hz
            </p>
          )}
        </div>
      </div>
      <div className="panel flex flex-wrap items-end gap-4">
        <div className="min-w-48 flex-1">
          <Slider label={t.volume} value={vol} onChange={setVol} min={0} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.volume} />
        </div>
        <MoreOptions c={c} className="w-full">
        <div className="min-w-48 flex-1">
          <Slider label={t.toneLength} value={toneMs} onChange={setToneMs} min={40} max={500} step={10} showValue formatValue={(v) => `${v} ms`} thumbLabel={t.toneLength} />
        </div>
        <div className="min-w-48 flex-1">
          <Slider label={t.gapLength} value={gapMs} onChange={setGapMs} min={40} max={500} step={10} showValue formatValue={(v) => `${v} ms`} thumbLabel={t.gapLength} />
        </div>
        <Check label={t.abcd} v={abcd} set={setAbcd} />
        </MoreOptions>
      </div>
      {digits && <ExportPanel t={t} c={c} build={build} name={`dtmf-${digits.replace(/[^0-9A-D]/g, "").slice(0, 20) || "tones"}`} fixedDur={seqLength() + 0.1} channels={1} />}
    </div>
  );
}
