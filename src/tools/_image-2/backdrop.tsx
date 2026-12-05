"use client";
import { useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { Check } from "../kit";
import type { Backdrop } from "./mockup";
import { Grow, Swatches } from "./ui";

// Ready-made backdrops: none, three solids, five soft gradients. The custom dot picks any solid colour.
const GRADS: [string, string][] = [
  ["#c7d2fe", "#fbcfe8"],
  ["#a5b4fc", "#5eead4"],
  ["#fde68a", "#fca5a5"],
  ["#60a5fa", "#1e3a8a"],
  ["#e0e7ff", "#f5d0fe"],
];
const SOLIDS = ["#ffffff", "#eef1f5", "#111827"];

const key = (b: Backdrop) => (b.mode === "none" ? "none" : b.mode === "solid" ? b.c1 : `${b.c1},${b.c2}`);

/** Backdrop state + its controls (swatches, padding, shadow), shared by every mockup tool. */
export function useBackdrop(t: Record<string, string>, init: Partial<Backdrop> = {}) {
  const [b, setB] = useState<Backdrop>({ mode: "gradient", c1: "#c7d2fe", c2: "#fbcfe8", pad: 8, shadow: true, ...init });
  const grads = GRADS.some(([a, z]) => a === b.c1 && z === b.c2) || b.mode !== "gradient" ? GRADS : [[b.c1, b.c2] as [string, string], ...GRADS.slice(0, 4)];
  const colors = [
    { value: "none", label: t.bgNone, css: "repeating-conic-gradient(#d4d4d8 0 25%, #ffffff 0 50%) 0 0 / 10px 10px" },
    ...SOLIDS.map((s) => ({ value: s, label: s })),
    ...grads.map(([a, z]) => ({ value: `${a},${z}`, label: `${a} ${z}`, css: `linear-gradient(135deg, ${a}, ${z})` })),
  ];
  const pick = (v: string) =>
    setB((cur) => (v === "none" ? { ...cur, mode: "none" } : v.includes(",") ? { ...cur, mode: "gradient", c1: v.split(",")[0], c2: v.split(",")[1] } : { ...cur, mode: "solid", c1: v }));
  const controls = (
    <>
      <div className="w-full">
        <Swatches label={t.backdrop} value={key(b)} onChange={pick} colors={colors} />
      </div>
      {b.mode !== "none" && (
        <Grow>
          <Slider label={t.padding} value={b.pad} onChange={(pad) => setB((cur) => ({ ...cur, pad }))} min={0} max={30} showValue formatValue={(v) => `${v}%`} thumbLabel={t.padding} />
        </Grow>
      )}
      <Check label={t.shadow} v={b.shadow} set={(shadow) => setB((cur) => ({ ...cur, shadow }))} />
    </>
  );
  return [b, controls] as const;
}
