"use client";
import type { CSSProperties } from "react";
import * as Icons from "@/components/icons";
import type { IconComponent } from "@/components/icons";
import { BRAND_COLOR, CATEGORY_STYLE } from "@/lib/categories";
import { TOOL_ICONS } from "@/lib/tool-icons";
import type { IconName } from "@/lib/tool-icons/types";
import type { Category } from "@/lib/tools";
import { cn } from "@/lib/utils";

const SIZES = { sm: ["h-9 w-9 rounded-[calc(var(--fx-radius-xl)-2px)]", 18], md: ["h-11 w-11 rounded-xl", 21], lg: ["h-14 w-14 rounded-2xl", 26] } as const;

/**
 * A tool's thumbnail: a white icon on a tile filled with the category's two-colour gradient (the same look as the
 * OG images), with a soft top highlight (styles restyle it via .tool-tile). Brand logos sit on a neutral tile in their own colour instead.
 */
export default function ToolIcon({ slug, category, size = "md", className }: { slug?: string; category: Category; size?: keyof typeof SIZES; className?: string }) {
  const name: IconName = (slug && TOOL_ICONS[slug]) || CATEGORY_STYLE[category].icon;
  const Icon = (Icons as unknown as Record<string, IconComponent>)[name] ?? (Icons as unknown as Record<string, IconComponent>)[CATEGORY_STYLE[category].icon];
  const { color: c1, color2: c2 } = CATEGORY_STYLE[category];
  const brand = BRAND_COLOR[name];
  const [box, px] = SIZES[size];
  if (brand)
    return (
      <span
        aria-hidden="true"
        className={cn("relative grid shrink-0 place-items-center overflow-hidden border border-border bg-surface-card shadow-xs", box, className)}
        style={{ color: brand === "currentColor" ? "rgb(var(--fx-text-primary))" : brand }}
      >
        <Icon size={px} />
      </span>
    );
  return (
    <span
      aria-hidden="true"
      className={cn("tool-tile relative grid shrink-0 place-items-center overflow-hidden text-white", box, className)}
      // The gradient, glow and per-style variants live in globals.css (.tool-tile), driven by these two colours.
      style={{ "--c1": c1, "--c2": c2 } as CSSProperties}
    >
      <Icon size={px} strokeWidth={1.9} />
    </span>
  );
}
