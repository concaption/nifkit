// Icon sprite for server-rendered lists (tool cards on home, category and tag pages). A list of hundreds of cards
// would otherwise carry every icon's full path data twice per card (in the HTML and again in the RSC payload).
// Instead the page emits one hidden <svg> with a <symbol> per distinct icon and mode (IconSprite), and each card
// draws <svg><use href="#i-…"/></svg> (SpriteIcon).
//
// Theme icon styles (Ocean, Forest, Mono): on server pages only the icons that were marked for IconStyleSync follow
// them (tool tiles, and the card star and badges); other server-drawn icons keep the default drawings. The sprite
// keeps that: symbols of modes "t" and "r" are marked data-ssr-icon and IconStyleSync restyles them once (every
// <use> follows); "d" symbols are left alone. That is also why one glyph can have a symbol per mode.
//
// Plain module, no "use client": it renders in server components and in client components alike.
import type { SVGProps } from "react";
import type { IconComponent, IconGlyph } from "./create-icon";
import SpriteSymbols from "./sprite-symbols";

/**
 * How the glyph is stroked, matching createIcon, and whether themes restyle it:
 * "d" = default (1.45 px screen-constant line, no strokeWidth prop), keeps the default drawing,
 * "r" = the same line, follows the theme's icon style,
 * "t" = tool tiles (strokeWidth 1.9 in the 24-unit grid, scales with the size), follows the theme's icon style.
 */
export type SpriteMode = "d" | "r" | "t";

type Entry = { name: string; glyph: IconGlyph; mode: SpriteMode };
const ENTRIES = new Map<string, Entry>();
const slug = (s: string) => s.replace(/[^a-zA-Z0-9-]/g, "-");

/** The sprite key (and symbol id suffix) for an icon in a mode, or null for icons without a glyph (brand logos). */
export function spriteKey(Icon: IconComponent, mode: SpriteMode): string | null {
  if (!Icon.glyph || !Icon.iconName) return null;
  const key = `${slug(Icon.iconName)}-${mode}`;
  if (!ENTRIES.has(key)) ENTRIES.set(key, { name: Icon.iconName, glyph: Icon.glyph, mode });
  return key;
}

/**
 * One icon drawn from the page's sprite. The page must render <IconSprite> with this icon's key (see spriteKey).
 * Icons without a glyph (brand logos) fall back to the full component. Line colour, weight and caps come from
 * the symbol; fill stays on this element so classes like `fill-current` still work.
 */
export function SpriteIcon({ icon: Icon, mode = "d", size = 24, ...rest }: { icon: IconComponent; mode?: SpriteMode; size?: number } & Omit<SVGProps<SVGSVGElement>, "ref" | "mode">) {
  const key = spriteKey(Icon, mode);
  if (!key) return <Icon size={size} {...(mode === "t" ? { strokeWidth: 1.9 } : {})} {...rest} />;
  return (
    <svg width={size} height={size} fill="none" aria-hidden="true" {...rest}>
      <use href={`#i-${key}`} />
    </svg>
  );
}

/** The hidden sprite: one <symbol> per key, drawn the way createIcon draws that icon in that mode (SpriteSymbols). */
export function IconSprite({ keys }: { keys: Iterable<string | null | undefined> }) {
  const list = [...new Set([...keys].filter((k): k is string => !!k && ENTRIES.has(k)))].sort();
  if (!list.length) return null;
  return (
    <SpriteSymbols
      entries={list.map((k) => {
        const { name, glyph, mode } = ENTRIES.get(k)!;
        return [k, name, mode === "t" ? 1 : mode === "r" ? 2 : 0, glyph];
      })}
    />
  );
}
