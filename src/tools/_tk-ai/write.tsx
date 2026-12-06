"use client";
// Pieces shared by the AI writing tools: a list of generated options with length checks and copy buttons.
import { type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";
import { CopyButton, fmt, type Common } from "../kit";

type T = Record<string, string>;
export type Limit = { good: number; max: number; unit: "chars" | "px" };

/** Rendered width in CSS px of `s` in the given font, to mirror search result truncation. */
export function textPx(s: string, font: string): number {
  if (typeof document === "undefined") return s.length * 9;
  const ctx = (textPx as unknown as { ctx?: CanvasRenderingContext2D | null }).ctx ?? ((textPx as unknown as { ctx?: CanvasRenderingContext2D | null }).ctx = document.createElement("canvas").getContext("2d"));
  if (!ctx) return s.length * 9;
  ctx.font = font;
  return Math.round(ctx.measureText(s).width);
}

export function lengthTone(n: number, l: Limit): "success" | "warning" | "error" {
  return n <= l.good ? "success" : n <= l.max ? "warning" : "error";
}

export function LengthBadge({ n, l, t }: { n: number; l: Limit; t: T }) {
  const tone = lengthTone(n, l);
  return (
    <Badge variant={tone} size="sm">
      <span dir="ltr">{fmt(l.unit === "px" ? t.lenPx : t.lenChars, { n, max: l.max })}</span>
    </Badge>
  );
}

/** One generated option: text, length badges, an optional second line and a copy button. */
export function Candidate({ text, sub, badges, c, copy, selected, onSelect }: { text: string; sub?: ReactNode; badges?: ReactNode; c: Common; copy?: string; selected?: boolean; onSelect?: () => void }) {
  return (
    <li
      className={cn(
        "flex items-start gap-3 rounded-xl border bg-surface-card px-3 py-2.5 transition-colors",
        selected ? "border-brand-primary" : "border-border",
        onSelect && "cursor-pointer hover:border-border-hover",
      )}
      onClick={onSelect}
    >
      <div className="min-w-0 flex-1">
        <p className="text-[15px] text-text-primary" dir="auto">
          {text}
        </p>
        {sub && (
          <p className="mt-0.5 text-sm text-text-secondary" dir="auto">
            {sub}
          </p>
        )}
        {badges && <div className="mt-1.5 flex flex-wrap gap-1.5">{badges}</div>}
      </div>
      <span onClick={(e) => e.stopPropagation()}>
        <CopyButton text={copy ?? text} c={c} />
      </span>
    </li>
  );
}
