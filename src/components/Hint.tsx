"use client";
// A tip or notice the person can hide. Hiding collapses it smoothly and is remembered for this tool
// (lib/tool-chrome.ts useHint); "Show hidden tips again" in the help dialog brings it back.
// Without `id` it cannot be hidden (use that for warnings that must stay).
import { useState, type ReactNode } from "react";
import { Info } from "@/components/icons";
import { CloseButton } from "@/components/ui/IconButton";
import { TONE } from "@/components/ui/tones";
import { useHint } from "@/lib/tool-chrome";
import { cn } from "@/lib/utils";

type Tone = "neutral" | "info" | "warning" | "brand";

export default function Hint({
  id,
  tone = "neutral",
  icon,
  dismissLabel,
  children,
  className,
}: {
  /** Stable id within the tool; omit for notices that must not be hidden. */
  id?: string;
  tone?: Tone;
  icon?: ReactNode;
  dismissLabel?: string;
  children: ReactNode;
  className?: string;
}) {
  const [hidden, hide] = useHint(id ?? "");
  const [leaving, setLeaving] = useState(false);
  if (id && hidden) return null;
  const T = TONE[tone];
  return (
    <div
      className={cn("grid transition-[grid-template-rows,opacity,margin] duration-200 ease-out motion-reduce:transition-none", leaving ? "pointer-events-none !mb-0 !mt-0 grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100", className)}
      onTransitionEnd={(e) => e.propertyName === "grid-template-rows" && leaving && hide()}
    >
      <div className="min-h-0 overflow-hidden">
        <div className={cn("flex items-start gap-2.5 rounded-xl border py-2 ps-3 text-[13px] leading-5", id ? "pe-1.5" : "pe-3", T.soft, T.softText, T.border)}>
          <span className={cn("mt-0.5 shrink-0", T.icon)}>{icon ?? <Info size={15} aria-hidden="true" />}</span>
          <div className="min-w-0 flex-1 py-px">{children}</div>
          {id && (
            <CloseButton
              label={dismissLabel}
              size="sm"
              className="-my-0.5 shrink-0 opacity-70 hover:opacity-100"
              onClick={() => (matchMedia("(prefers-reduced-motion: reduce)").matches ? hide() : setLeaving(true))}
            />
          )}
        </div>
      </div>
    </div>
  );
}
