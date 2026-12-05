"use client";
import { useEffect, useState } from "react";

/** Current time, refreshed every `ms` milliseconds. Null until mounted (avoids hydration mismatch). */
export function useNow(ms = 1000): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** Keep the screen awake while `on` (where supported). */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let dead = false;
    navigator.wakeLock
      .request("screen")
      .then((l) => {
        if (dead) void l.release();
        else lock = l;
      })
      .catch(() => {});
    return () => {
      dead = true;
      void lock?.release();
    };
  }, [on]);
}

/** Put text in the tab title while `text` is set; restore afterwards. */
export function useTitle(text: string | null) {
  useEffect(() => {
    if (!text) return;
    const old = document.title;
    document.title = text;
    return () => {
      document.title = old;
    };
  }, [text]);
}
