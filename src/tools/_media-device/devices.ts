"use client";
// Camera / microphone helpers for the device tests: device lists that refresh on plug/unplug, readable
// error messages, and stopping streams.
import { useCallback, useEffect, useState } from "react";

export type DeviceKind = "videoinput" | "audioinput" | "audiooutput";

/** Devices of one kind. Labels are empty until the page has permission, so call refresh() after getUserMedia. */
export function useDevices(kind: DeviceKind) {
  const [list, setList] = useState<MediaDeviceInfo[]>([]);
  const refresh = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      setList(all.filter((d) => d.kind === kind && d.deviceId));
    } catch {
      setList([]);
    }
  }, [kind]);
  useEffect(() => {
    refresh();
    const md = navigator.mediaDevices;
    md?.addEventListener?.("devicechange", refresh);
    return () => md?.removeEventListener?.("devicechange", refresh);
  }, [refresh]);
  return { list, refresh };
}

/** Message key for a getUserMedia failure (looked up in the tool's strings). */
export function mediaErrorKey(e: unknown): string {
  const name = e instanceof DOMException || (e && typeof e === "object" && "name" in e) ? String((e as { name: string }).name) : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "errDenied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "errNotFound";
  if (name === "NotReadableError" || name === "AbortError") return "errBusy";
  return "errOther";
}

export function stopStream(s: MediaStream | null | undefined) {
  s?.getTracks().forEach((t) => t.stop());
}

export const hasMedia = () => typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
