"use client";
// Small UI pieces shared by the design-2 pack.
import { type ReactNode } from "react";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { ColorField as KitColorField, CopyButton, DownloadButton, PaneHeader, type Common } from "../kit";
import { parseColor, toHex, type RGB } from "../color";

export const hex6 = (c: RGB | null) => (c ? toHex({ ...c, a: 1 }) : "#000000");

/** Colour swatch picker + free text (kit ColorField `acceptCss`, parsed with the shared parseColor). */
export function ColorField({ label, value, onChange, className }: { label: string; value: string; onChange: (v: string) => void; className?: string }) {
  return <KitColorField acceptCss parse={(v) => { const c = parseColor(v); return c ? hex6(c) : null; }} label={label} value={value} onChange={onChange} className={className} />;
}

/** Code output with copy and optional download. */
export function CodeOut({ code, c, label, filename, className, maxH = "max-h-96", children }: { code: string; c: Common; label?: ReactNode; filename?: string; className?: string; maxH?: string; children?: ReactNode }) {
  return (
    <div className={cn("min-w-0", className)}>
      <PaneHeader label={label ?? c.output}>
        {children}
        {filename && <DownloadButton data={code} filename={filename} c={c} />}
        <CopyButton text={code} c={c} />
      </PaneHeader>
      <pre dir="ltr" className={cn("overflow-auto whitespace-pre-wrap break-all subpanel font-mono text-[13px] leading-5 text-text-primary", maxH)}>
        <code>{code}</code>
      </pre>
    </div>
  );
}

/** Slider with a label and a unit-suffixed value. */
export function Sl({ label, v, set, min, max, step = 1, unit = "", className }: { label: string; v: number; set: (n: number) => void; min: number; max: number; step?: number; unit?: string; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <Slider label={label} value={v} onChange={set} min={min} max={max} step={step} showValue formatValue={(n) => `${+n.toFixed(2)}${unit}`} thumbLabel={label} />
    </div>
  );
}

/** Checkerboard background for transparent previews. */
export const CHECKER = {
  backgroundColor: "#ffffff",
  backgroundImage: "linear-gradient(45deg,#e5e5e5 25%,transparent 25%),linear-gradient(-45deg,#e5e5e5 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e5e5e5 75%),linear-gradient(-45deg,transparent 75%,#e5e5e5 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0,0 8px,8px -8px,-8px 0",
} as const;
