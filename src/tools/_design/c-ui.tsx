"use client";
// Group C helpers: simple data table, size presets and image export for generated art.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function DataTable({ head, rows, className }: { head: ReactNode[]; rows: ReactNode[][]; className?: string }) {
  return (
    <div className={cn("overflow-x-auto rounded-2xl border border-border bg-surface-card", className)}>
      <table className="w-full text-[13px] tabular-nums">
        <thead className="bg-surface-section text-text-secondary">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="whitespace-nowrap px-3 py-2 text-start font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-border">
              {r.map((cell, j) => (
                <td key={j} className="px-3 py-1.5 align-middle">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Common canvas sizes for wallpapers and backgrounds. */
export const SIZE_PRESETS: { id: string; w: number; h: number }[] = [
  { id: "1920x1080", w: 1920, h: 1080 },
  { id: "2560x1440", w: 2560, h: 1440 },
  { id: "3840x2160", w: 3840, h: 2160 },
  { id: "1440x900", w: 1440, h: 900 },
  { id: "1080x1920", w: 1080, h: 1920 },
  { id: "1170x2532", w: 1170, h: 2532 },
  { id: "1080x1080", w: 1080, h: 1080 },
  { id: "1200x630", w: 1200, h: 630 },
  { id: "1500x500", w: 1500, h: 500 },
  { id: "2048x2048", w: 2048, h: 2048 },
];

/** Trim trailing zeros. */
export const num = (n: number, d = 4) => (Number.isFinite(n) ? String(+n.toFixed(d)) : "-");
