import type { CSSProperties } from "react";
import * as Icons from "@/components/icons";
import { IN_SERVER_COMPONENT } from "@/components/icons/create-icon";
import { SpriteIcon, spriteKey } from "@/components/icons/sprite";
import type { IconComponent } from "@/components/icons";
import { BRAND_COLOR, CATEGORY_STYLE } from "@/lib/categories";
import { TOOL_ICONS } from "@/lib/tool-icons";
import type { IconName } from "@/lib/tool-icons/types";
import type { Category } from "@/lib/tools";
import { cn } from "@/lib/utils";

// Tile box classes are @utility shorthands in globals.css (tile-sm/md/lg: size, radius and the shared tile layout),
// so a page of hundreds of cards does not repeat the long class list in its HTML and payload.
const SIZES = { sm: ["tile-sm", 18], md: ["tile-md", 21], lg: ["tile-lg", 26] } as const;

/** The icon a tool's tile shows, and its brand colour when it is a company logo. */
export function toolIconOf(slug: string | undefined, category: Category) {
  const name: IconName = (slug && TOOL_ICONS[slug]) || CATEGORY_STYLE[category].icon;
  const Icon = (Icons as unknown as Record<string, IconComponent>)[name] ?? (Icons as unknown as Record<string, IconComponent>)[CATEGORY_STYLE[category].icon];
  return { Icon, brand: BRAND_COLOR[name] };
}

/** Sprite key of a tool's tile icon (for <IconSprite>), when the tile is drawn with `sprite`. */
export function toolIconKey(slug: string | undefined, category: Category) {
  const { Icon, brand } = toolIconOf(slug, category);
  return spriteKey(Icon, brand ? "d" : "t");
}

/**
 * A tool's thumbnail: a white icon on a tile filled with the category's two-colour gradient (the same look as the
 * OG images), with a soft top highlight (styles restyle it via .tool-tile). Brand logos sit on a neutral tile in their own colour instead.
 *
 * Plain module, no "use client": on server pages (cards, tool headers) it renders as static markup and the icon set
 * stays out of the page's JS. Those icons get data-ssr-icon, so IconStyleSync redraws them when a theme swaps
 * icon drawings; client components that import it (palette, Start page) follow the theme by themselves.
 */
const SSR = IN_SERVER_COMPONENT ? { "data-ssr-icon": "" } : {};
/**
 * `sprite`: draw the icon from the page's <IconSprite> (key from toolIconKey) instead of inline paths. For long
 * server-rendered lists only; the page must render the sprite.
 */
export default function ToolIcon({ slug, category, size = "md", className, sprite }: { slug?: string; category: Category; size?: keyof typeof SIZES; className?: string; sprite?: boolean }) {
  const { Icon, brand } = toolIconOf(slug, category);
  const { color: c1, color2: c2 } = CATEGORY_STYLE[category];
  const [box, px] = SIZES[size];
  if (brand)
    return (
      <span
        aria-hidden="true"
        className={cn("border border-border bg-surface-card shadow-xs", box, className)}
        style={{ color: brand === "currentColor" ? "rgb(var(--fx-text-primary))" : brand }}
      >
        {sprite ? <SpriteIcon icon={Icon} size={px} /> : <Icon size={px} {...SSR} />}
      </span>
    );
  return (
    <span
      aria-hidden="true"
      className={cn("tool-tile text-white", box, className)}
      // The gradient, glow and per-style variants live in globals.css (.tool-tile), driven by these two colours.
      style={{ "--c1": c1, "--c2": c2 } as CSSProperties}
    >
      {sprite ? <SpriteIcon icon={Icon} mode="t" size={px} /> : <Icon size={px} strokeWidth={1.9} {...SSR} />}
    </span>
  );
}
