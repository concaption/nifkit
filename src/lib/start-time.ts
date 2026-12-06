// Shared timing hooks for the Start page: every clock, day roll-over and countdown on the page ticks through these,
// so all of them pause while the tab is hidden (no timers, no renders) and re-sync the moment it is visible again.
// Ticks are aligned to the step boundary (a minute clock flips on the minute, not up to 59 s late) and only
// re-render when the shown value can have changed.
import { useEffect, useState, useSyncExternalStore } from "react";

function subVisible(cb: () => void) {
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
}
/** False while the tab is hidden (true on the server). */
export function usePageVisible(): boolean {
  return useSyncExternalStore(subVisible, () => document.visibilityState !== "hidden", () => true);
}

const RM = "(prefers-reduced-motion: reduce)";
function subMotion(cb: () => void) {
  const m = matchMedia(RM);
  m.addEventListener?.("change", cb);
  return () => m.removeEventListener?.("change", cb);
}
/** True when the user asked for less motion (live: follows the system setting). */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subMotion, () => matchMedia(RM).matches, () => false);
}

/**
 * The current time, refreshed on every `step` ms boundary while the tab is visible and `active` is true.
 * Paused while hidden; on return it re-syncs at once. Renders only when the time moved into a new step.
 */
export function useNow(step: number, active = true): Date {
  const visible = usePageVisible();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!visible || !active || step <= 0) return;
    let t = 0;
    const tick = () => {
      const d = new Date();
      setNow((p) => (Math.floor(p.getTime() / step) === Math.floor(d.getTime() / step) ? p : d));
      // A few ms past the boundary so the new value is already there when the timer fires.
      t = window.setTimeout(tick, step - (d.getTime() % step) + 20);
    };
    tick();
    return () => window.clearTimeout(t);
  }, [visible, active, step]);
  return now;
}

/** Local "YYYY-MM-DD". */
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Today's local date key; rolls over at midnight while the tab is open (checked each minute while visible). */
export function useToday(): string {
  const visible = usePageVisible();
  const [day, setDay] = useState(() => dayKey(new Date()));
  useEffect(() => {
    if (!visible) return;
    let t = 0;
    // Same string, so React skips the render: the widget renders only when the day changes.
    const tick = () => {
      const d = new Date();
      setDay(dayKey(d));
      t = window.setTimeout(tick, 60_000 - (d.getTime() % 60_000) + 20);
    };
    tick();
    return () => window.clearTimeout(t);
  }, [visible]);
  return day;
}

const FMT = new Map<string, Intl.DateTimeFormat>();
/** A cached Intl.DateTimeFormat (building one is slow and was done on every clock tick). Bounded. */
export function dtf(locale: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(opts)}`;
  let f = FMT.get(key);
  if (!f) {
    if (FMT.size >= 64) FMT.clear();
    f = new Intl.DateTimeFormat(locale, opts);
    FMT.set(key, f);
  }
  return f;
}
