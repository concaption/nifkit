"use client";
// A playable on-screen piano keyboard for the audio kit: any range, mouse, pen and multi-touch (each finger is its
// own voice, and sliding across keys plays a glissando), velocity from where the key is struck (lower = louder),
// optional labels under each key, and highlighted keys for notes playing from elsewhere (MIDI, playback, lessons).
// Always laid out left to right (low to high), also on RTL pages.
import { useRef, type PointerEvent as RPointerEvent } from "react";
import { cn } from "@/lib/utils";
import { isBlack } from "./notes";

export type PianoKeyboardProps = {
  from: number;
  to: number;
  /** Notes shown as pressed. */
  active: ReadonlySet<number>;
  /** Notes shown with a secondary highlight (a hint, a scale, the next note to play). */
  marked?: ReadonlySet<number>;
  label: (midi: number) => string | null;
  /** Accessible name of each key ("C4"). */
  keyName: (midi: number) => string;
  onDown: (midi: number, velocity: number) => void;
  onUp: (midi: number) => void;
  /** Accessible name of the whole keyboard. */
  ariaLabel: string;
  /** Minimum white-key width in px; the keyboard scrolls sideways inside its own box when it does not fit. */
  minWhite?: number;
  height?: number;
  className?: string;
};

export function PianoKeyboard({ from, to, active, marked, label, keyName, onDown, onUp, ariaLabel, minWhite = 26, height = 180, className }: PianoKeyboardProps) {
  const whites: number[] = [];
  for (let m = from; m <= to; m++) if (!isBlack(m)) whites.push(m);
  const wCount = whites.length;
  const byPointer = useRef(new Map<number, number>());

  const keyAt = (x: number, y: number): { midi: number; vel: number } | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-midi]");
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (y - r.top) / Math.max(1, r.height)));
    return { midi: Number(el.dataset.midi), vel: 0.35 + 0.65 * frac };
  };

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const k = keyAt(e.clientX, e.clientY);
    if (!k) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* not capturable */
    }
    byPointer.current.set(e.pointerId, k.midi);
    onDown(k.midi, k.vel);
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const cur = byPointer.current.get(e.pointerId);
    if (cur == null) return;
    const k = keyAt(e.clientX, e.clientY);
    if (!k || k.midi === cur) return;
    onUp(cur);
    byPointer.current.set(e.pointerId, k.midi);
    onDown(k.midi, k.vel);
  };
  const up = (e: RPointerEvent<HTMLDivElement>) => {
    const cur = byPointer.current.get(e.pointerId);
    if (cur == null) return;
    byPointer.current.delete(e.pointerId);
    onUp(cur);
  };

  const whiteIndex = (m: number) => whites.indexOf(m);
  const pct = 100 / wCount;

  return (
    <div className={cn("overflow-x-auto overscroll-x-contain rounded-xl border border-border bg-surface-section p-1.5", className)} dir="ltr">
      <div
        role="group"
        aria-label={ariaLabel}
        className="relative select-none touch-none"
        style={{ minWidth: wCount * minWhite, height }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onContextMenu={(e) => e.preventDefault()}
      >
        {whites.map((m, i) => {
          const on = active.has(m);
          const mk = marked?.has(m);
          const l = label(m);
          return (
            <div
              key={m}
              data-midi={m}
              role="button"
              aria-label={keyName(m)}
              aria-pressed={on}
              className={cn(
                "absolute bottom-0 top-0 flex flex-col items-center justify-end rounded-b-md border border-border pb-2 text-[11px] font-medium transition-colors duration-75 motion-reduce:transition-none",
                on ? "bg-brand-primary text-brand-on-primary" : mk ? "bg-brand-primary-light text-text-primary" : "bg-white text-neutral-500",
              )}
              style={{ left: `${i * pct}%`, width: `calc(${pct}% - 2px)`, marginInlineStart: 1 }}
            >
              {m === 60 && !l && <span aria-hidden="true" className={cn("mb-1 h-1.5 w-1.5 rounded-full", on ? "bg-brand-on-primary" : "bg-neutral-300")} />}
              {l && <span className="pointer-events-none truncate px-0.5">{l}</span>}
            </div>
          );
        })}
        {Array.from({ length: to - from + 1 }, (_, k) => from + k)
          .filter(isBlack)
          .map((m) => {
            const left = whiteIndex(m - 1);
            if (left < 0) return null;
            const on = active.has(m);
            const mk = marked?.has(m);
            const l = label(m);
            return (
              <div
                key={m}
                data-midi={m}
                role="button"
                aria-label={keyName(m)}
                aria-pressed={on}
                className={cn(
                  "absolute top-0 z-10 flex flex-col items-center justify-end rounded-b-md pb-1.5 text-[10px] font-medium shadow-card transition-colors duration-75 motion-reduce:transition-none",
                  on ? "bg-brand-primary text-brand-on-primary" : mk ? "bg-brand-primary-strong text-white" : "bg-neutral-900 text-neutral-300",
                )}
                style={{ left: `calc(${(left + 1) * pct}% - ${pct * 0.3}%)`, width: `${pct * 0.6}%`, height: "62%" }}
              >
                {l && <span className="pointer-events-none truncate px-0.5">{l}</span>}
              </div>
            );
          })}
      </div>
    </div>
  );
}
