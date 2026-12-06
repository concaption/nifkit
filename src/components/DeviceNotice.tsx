"use client";
// Tool-page notice for tools that need (or are much easier on) a desktop or laptop (lib/device-meta.ts).
// The server-rendered text always explains the limit; after mount, phones and tablets (or browsers missing the
// API the tool needs) get a stronger warning and a "Copy link" button to open the page on a computer later.
import { useEffect, useState } from "react";
import { Check, Copy, Monitor } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import type { DeviceClass, DeviceWhy } from "@/lib/device-meta";
import { TONE } from "@/components/ui/tones";
import { cn } from "@/lib/utils";

type Ui = { title: string; why: string; onPhone: string; copy: string; copied: string };

function cannotRun(why: DeviceWhy): boolean {
  const n = navigator as Navigator & { gpu?: unknown; usb?: unknown; hid?: unknown; serial?: unknown };
  const touchOnly = matchMedia("(pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches;
  if (why === "screen" && !n.mediaDevices?.getDisplayMedia) return true;
  if (why === "gpu" && !n.gpu) return true;
  if (why === "hardware" && !n.usb && !n.hid && !n.serial) return true;
  return touchOnly;
}

/** workspace: full editors hide site chrome, so there the notice only appears on devices that can't run the tool well. */
export default function DeviceNotice({ d, why, ui, workspace }: { d: DeviceClass; why: DeviceWhy; ui: Ui; workspace?: boolean }) {
  const [phone, setPhone] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => setPhone(cannotRun(why)), [why]);
  const strong = phone && d === "only";
  if (workspace && !phone) return null;
  return (
    <div
      role={strong ? "alert" : undefined}
      className={cn(
        !workspace && "zen-hide",
        "mb-3 flex flex-wrap items-start gap-x-3 gap-y-2 rounded-xl border px-3 py-2 text-[13px]",
        // Shared semantic tones (ui/tones.ts): "only" is a warning, "best" is neutral; on a device that cannot run
        // the tool the warning gets a solid border.
        d === "only" ? [TONE.warning.soft, TONE.warning.softText, strong ? "border-semantic-warning" : TONE.warning.border] : [TONE.neutral.soft, TONE.neutral.softText, TONE.neutral.border],
      )}
    >
      <Monitor size={15} aria-hidden="true" className={cn("mt-0.5 shrink-0", d === "only" ? TONE.warning.icon : TONE.neutral.icon)} />
      <p className="min-w-0 flex-1">
        <span className="font-semibold">{ui.title}.</span> {ui.why}
        {phone && <span className="mt-1 block font-medium">{ui.onPhone}</span>}
      </p>
      {phone && (
        <Button
          variant="secondary"
          size="sm"
          className="gap-1.5"
          onClick={() => {
            navigator.clipboard?.writeText(location.href).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            });
          }}
        >
          {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          {copied ? ui.copied : ui.copy}
        </Button>
      )}
    </div>
  );
}
