export type WpCat = "gradients" | "patterns" | "doodles" | "scenes" | "generative";

export type Wallpaper = {
  id: string;
  cat: WpCat;
  /** Always dark, so text over it turns light. */
  dark: boolean;
  /** The CSS `background` shorthand (every tiled layer centred; the last layer is a plain colour). */
  bg: () => string;
};

/** [id, dark (1) or light (0), css or a maker that builds it on first use] */
export type Entry = [string, 0 | 1, string | (() => string)];
