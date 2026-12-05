"use client";
// Talks to the service worker's offline mode (public/sw.js) and tracks the connection.
import { track } from "@/lib/analytics";
import { useEffect, useState } from "react";

export type OfflineState = { enabled: boolean; video: boolean; v: string; busy: boolean; done: number; total: number; error: string };
export type OfflineManifest = { bytes: number; videoBytes: number };

const post = async (msg: Record<string, unknown>) => {
  if (!("serviceWorker" in navigator)) return false;
  const reg = await navigator.serviceWorker.getRegistration();
  const sw = reg?.active ?? navigator.serviceWorker.controller;
  sw?.postMessage(msg);
  return !!sw;
};

export const enableOffline = (locale: string, video: boolean) => {
  // Ask the browser not to evict the download under storage pressure (granted silently or not at all).
  navigator.storage?.persist?.().catch(() => {});
  track("Offline Mode On", { video });
  return post({ type: "offline-enable", locale, video });
};
export const disableOffline = () => post({ type: "offline-disable" });

/** Live offline-mode state from the worker. `null` while unknown, `false` when there is no worker (dev, old browsers). */
export function useOfflineMode(): OfflineState | null | false {
  const [s, setS] = useState<OfflineState | null | false>(null);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return setS(false);
    const on = (e: MessageEvent) => e.data?.type === "offline-state" && setS(e.data as OfflineState);
    navigator.serviceWorker.addEventListener("message", on);
    let alive = true;
    navigator.serviceWorker.getRegistration().then((reg) => {
      if (!alive) return;
      if (!reg) return setS(false);
      post({ type: "offline-get" });
    });
    return () => {
      alive = false;
      navigator.serviceWorker.removeEventListener("message", on);
    };
  }, []);
  return s;
}

/** Download size of offline mode, read from the build's manifest. */
export function useOfflineManifest(): OfflineManifest | null {
  const [m, setM] = useState<OfflineManifest | null>(null);
  useEffect(() => {
    fetch("/offline.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setM({ bytes: j.bytes, videoBytes: j.videoBytes }))
      .catch(() => {});
  }, []);
  return m;
}

/** True while the browser reports no connection. */
export function useIsOffline() {
  const [off, setOff] = useState(false);
  useEffect(() => {
    const sync = () => setOff(!navigator.onLine);
    sync();
    addEventListener("online", sync);
    addEventListener("offline", sync);
    return () => {
      removeEventListener("online", sync);
      removeEventListener("offline", sync);
    };
  }, []);
  return off;
}
