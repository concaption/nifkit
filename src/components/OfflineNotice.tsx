"use client";
// Shown on a tool page only while offline, for tools that need the network for part of their work.
import { WifiOff } from "@/components/icons";
import { useIsOffline } from "@/lib/offline";

export default function OfflineNotice({ text }: { text: string }) {
  const off = useIsOffline();
  if (!off) return null;
  return (
    <p role="status" className="mb-4 flex items-start gap-2 rounded-xl border border-semantic-warning/30 bg-semantic-warning/10 px-3 py-2 text-[13.5px] leading-5 text-text-primary">
      <WifiOff size={16} className="mt-0.5 shrink-0 text-semantic-warning" aria-hidden="true" />
      {text}
    </p>
  );
}

/** A small pill in the header while the browser is offline. */
export function OfflineBadge({ label, tip }: { label: string; tip: string }) {
  const off = useIsOffline();
  if (!off) return null;
  return (
    <span role="status" title={tip} className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-card px-2 py-0.5 text-[12px] font-medium text-text-secondary">
      <WifiOff size={13} aria-hidden="true" />
      <span className="hidden sm:inline">{label}</span>
      <span className="sr-only">{tip}</span>
    </span>
  );
}
