"use client";
// Shown on a tool page only while offline, for tools that need the network for part of their work.
import { WifiOff } from "@/components/icons";
import { TONE } from "@/components/ui/tones";
import { useIsOffline } from "@/lib/offline";

export default function OfflineNotice({ text }: { text: string }) {
  const off = useIsOffline();
  if (!off) return null;
  return (
    <p role="status" className={`mb-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-[13px] leading-5 ${TONE.warning.border} ${TONE.warning.soft} ${TONE.warning.softText}`}>
      <WifiOff size={15} className={`mt-0.5 shrink-0 ${TONE.warning.icon}`} aria-hidden="true" />
      {text}
    </p>
  );
}

/** A small status badge in the header while the browser is offline. */
export function OfflineBadge({ label, tip }: { label: string; tip: string }) {
  const off = useIsOffline();
  if (!off) return null;
  return (
    <span role="status" title={tip} className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-card px-2 py-0.5 text-xs font-medium text-text-secondary">
      <WifiOff size={13} aria-hidden="true" />
      <span className="hidden sm:inline">{label}</span>
      <span className="sr-only">{tip}</span>
    </span>
  );
}
