"use client";
// The <symbol>s of the page's icon sprite (IconSprite in ./sprite). A client component so the RSC payload carries
// each glyph as compact data (its path strings) instead of the full element tree; the HTML is the same markup a
// server component would have drawn.
import { glyphBody, type IconGlyph } from "./create-icon";

/** [key, icon name, mode (0 default, 1 tile, 2 default line that follows the theme), glyph] */
export type SpriteEntry = [string, string, 0 | 1 | 2, IconGlyph];

// The two line settings of ./sprite (SpriteMode), matching createIcon.
const D = { width: 1.45, effect: "non-scaling-stroke" };
const T = { width: 1.9, effect: undefined };

export default function SpriteSymbols({ entries }: { entries: SpriteEntry[] }) {
  return (
    <svg aria-hidden="true" focusable="false" width="0" height="0" style={{ position: "absolute" }} data-icon-sprite="">
      {entries.map(([k, name, t, glyph]) => {
        const s = t === 1 ? T : D;
        return (
          <symbol
            key={k}
            id={`i-${k}`}
            viewBox="0 0 24 24"
            data-icon={name}
            // Theme restyle target (IconStyleSync), like a full server icon marked by ToolIcon.
            data-ssr-icon={t ? "" : undefined}
            // drawGlyph reads data-sw as "scaling line" (tiles).
            data-sw={t === 1 ? "" : undefined}
            stroke="currentColor"
            strokeWidth={s.width}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {glyphBody(glyph, "currentColor", s, `i-m-${k}`)}
          </symbol>
        );
      })}
    </svg>
  );
}
