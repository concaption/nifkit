// Small stroke glyphs (24 x 24 grid) that diagrams draw inside their own SVG: timeline events, gantt milestones,
// flowchart badges. Drawn for this kit; plain paths so exported SVGs need no icon font.

export const GLYPHS = {
  star: "M12 3.5l2.5 5.3 5.8.7-4.3 4 1.1 5.8L12 16.5l-5.1 2.8 1.1-5.8-4.3-4 5.8-.7z",
  flag: "M6 21V4M6 4h11l-2.2 4L17 12H6",
  check: "M5 12.5l4.5 4.5L19 7.5",
  bolt: "M13 2.5L5 13.5h6l-1 8 8-11h-6z",
  heart: "M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0112 7.2a4.2 4.2 0 017.5 2.6C19.5 15.4 12 20 12 20z",
  trophy: "M8 4h8v5a4 4 0 01-8 0zM8 6H5.5a2.5 2.5 0 002.7 3M16 6h2.5a2.5 2.5 0 01-2.7 3M12 13v4M8.5 20h7",
  person: "M12 11.5a3.75 3.75 0 100-7.5 3.75 3.75 0 000 7.5zM4.5 20.5a7.5 7.5 0 0115 0",
  book: "M4.5 5.5A2 2 0 016.5 3.5h12.5v14H6.5a2 2 0 00-2 2zM4.5 19.5v-14M8.5 7.5h6",
  home: "M3.5 11l8.5-7 8.5 7M6 9.5V20h12V9.5",
  calendar: "M4.5 6h15v14h-15zM4.5 10h15M8.5 3.5v4M15.5 3.5v4",
  idea: "M9.5 18h5M10.5 21h3M12 3.5a5.5 5.5 0 00-3.5 9.8c.6.6 1 1.4 1 2.2h5c0-.8.4-1.6 1-2.2A5.5 5.5 0 0012 3.5z",
  alert: "M12 4l8.5 15h-17zM12 10v4M12 16.8v.2",
  rocket: "M14.5 4.5c2.5-1 4.5-1 5-.5s.5 2.5-.5 5l-6 6-4-4zM9 11l-3.5.5L4 14l3.5 1M13 15l-.5 3.5L10 20l-1-3.5M15 9.5h.01",
  globe: "M12 3.5a8.5 8.5 0 100 17 8.5 8.5 0 000-17zM3.5 12h17M12 3.5c2.3 2.4 3.4 5.2 3.4 8.5s-1.1 6.1-3.4 8.5c-2.3-2.4-3.4-5.2-3.4-8.5s1.1-6.1 3.4-8.5z",
  code: "M8.5 7.5L4 12l4.5 4.5M15.5 7.5L20 12l-4.5 4.5M13.5 5l-3 14",
  money: "M12 3.5v17M16 7.5c-.8-1.2-2.3-2-4-2-2.2 0-4 1.2-4 3s1.8 2.6 4 3.5c2.2.9 4 1.7 4 3.5s-1.8 3-4 3c-1.7 0-3.2-.8-4-2",
} as const;

export type GlyphId = keyof typeof GLYPHS;
export const GLYPH_IDS = Object.keys(GLYPHS) as GlyphId[];

/** An SVG <path> for a glyph centred at (cx, cy) with the given size in px. */
export function glyph(id: string, cx: number, cy: number, size: number, color: string, width = 2): string {
  const d = (GLYPHS as Record<string, string>)[id];
  if (!d) return "";
  const k = size / 24;
  return `<path d="${d}" transform="translate(${(cx - size / 2).toFixed(2)} ${(cy - size / 2).toFixed(2)}) scale(${k.toFixed(4)})" fill="none" stroke="${color}" stroke-width="${(width / k).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`;
}
