export type WpCat =
  | "gradients"
  | "solids"
  | "textures"
  | "patterns"
  | "geometric"
  | "doodles"
  | "scenes"
  | "city"
  | "space"
  | "festive"
  | "dynamic"
  | "live"
  | "photos"
  | "generative";

export type Wallpaper = {
  id: string;
  cat: WpCat;
  /** Text over it turns light. For dynamic wallpapers this can change with the time (read it when painting). */
  dark: boolean;
  /** The CSS `background` shorthand (every tiled layer centred; the last layer is a plain colour). */
  bg: () => string;
  /** Search words (English): subject, style, mood. Colour words are added from the CSS automatically. */
  tags?: string[];
  /** A live (animated) renderer id from ./live; `bg` is then its static fallback (reduced motion, first paint). */
  live?: string;
  /** Recomputed over time (time of day, theme, moon, season, photo of the day): never memoize `bg`/`dark`. */
  dynamic?: boolean;
};

/**
 * [id, dark (1) or light (0), css or a maker that builds it on first use, optional space-separated search tags]
 * Ids are stored in user settings: never rename or remove one.
 */
export type Entry = [string, 0 | 1, string | (() => string), string?];
