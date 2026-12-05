"use client";
import { Cloud, CreditCard, Globe } from "@/components/icons";
import type { Runtime } from "@/lib/tool-meta";
import { useUi } from "./UiProvider";

/** Small "Uses the web" / "Cloud" / "Paid" badges for cards. Free + local is the default and shows nothing. */
export default function ToolAttrBadges({ runtime, paid }: { runtime: Runtime; paid: boolean }) {
  const ui = useUi();
  if (runtime === "local" && !paid) return null;
  return (
    <span className="mt-2 flex gap-1.5">
      {runtime === "web" && (
        <span className="inline-flex items-center gap-1 rounded-md bg-orange-500/10 px-1.5 py-0.5 text-[11px] font-medium text-orange-700 dark:text-orange-400">
          <Globe size={12} aria-hidden="true" />
          {ui.web}
        </span>
      )}
      {runtime === "cloud" && (
        <span className="inline-flex items-center gap-1 rounded-md bg-surface-section px-1.5 py-0.5 text-[11px] font-medium text-text-secondary">
          <Cloud size={12} aria-hidden="true" />
          {ui.cloud}
        </span>
      )}
      {paid && (
        <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
          <CreditCard size={12} aria-hidden="true" />
          {ui.paid}
        </span>
      )}
    </span>
  );
}
