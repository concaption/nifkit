// Solid wallpapers: plain colours in a curated palette, an AMOLED set of near blacks, and two-tone (duotone)
// compositions. Duotone shapes stay away from the centre so the clock and search pill sit on one calm colour.
import { scene } from "./svg";
import type { Entry } from "./types";

/** A two-tone picture: one shape (SVG body, 1600 x 1000 drawing) over a base colour. */
const duo = (base: string, body: string) => scene("", body, base);

/** [id, dark, css or maker, tags] */
export const SOLIDS: Entry[] = [
  // Plain colours, light
  ["solid-warm-white", 0, "#faf7f2", "solid plain minimal clean warm white"],
  ["solid-paper", 0, "#f4efe6", "solid plain minimal paper cream calm"],
  ["solid-sand", 0, "#e9dcc6", "solid plain minimal sand beige warm"],
  ["solid-sage", 0, "#cdd6c3", "solid plain minimal sage calm nature"],
  ["solid-mist", 0, "#d8e2ea", "solid plain minimal mist blue calm cool"],
  ["solid-blush", 0, "#f2ddd6", "solid plain minimal blush soft"],
  ["solid-butter", 0, "#f5eac6", "solid plain minimal butter soft warm"],
  ["solid-lilac", 0, "#ddd6ea", "solid plain minimal lilac soft"],
  // Plain colours, dark
  ["solid-slate", 1, "#3f4955", "solid plain minimal slate cool"],
  ["solid-forest", 1, "#22382e", "solid plain minimal forest deep nature"],
  ["solid-navy", 1, "#1a2540", "solid plain minimal navy deep"],
  ["solid-plum", 1, "#3d2942", "solid plain minimal plum deep"],
  ["solid-terracotta", 1, "#a85d42", "solid plain minimal terracotta earthy warm"],
  ["solid-graphite", 1, "#2a2c30", "solid plain minimal graphite neutral"],
  // AMOLED near blacks
  ["solid-black", 1, "#000", "solid plain amoled black oled true black minimal"],
  ["solid-black-glow", 1, "radial-gradient(55% 45% at 50% 45%, #141414, transparent 75%), #000", "solid amoled black oled glow minimal"],
  ["solid-black-blue", 1, "#05080f", "solid plain amoled near black blue midnight minimal"],
  ["solid-black-green", 1, "#040b08", "solid plain amoled near black green minimal"],
  ["solid-black-brown", 1, "#0c0806", "solid plain amoled near black brown espresso minimal"],
  // Duotones, light
  ["duo-diagonal-clay", 0, () => duo("#f2ece1", "<path d='M1600 360V1000H920Z' fill='#dca487'/>"), "duotone two tone diagonal split minimal warm"],
  ["duo-horizon-sage", 0, () => duo("#e4e9dc", "<rect y='740' width='1600' height='260' fill='#b4c3a6'/>"), "duotone two tone horizon split minimal calm"],
  ["duo-sun-butter", 0, () => duo("#f6eedb", "<circle cx='1330' cy='830' r='200' fill='#ecbd6e'/>"), "duotone two tone circle sun minimal warm"],
  ["duo-arch-blush", 0, () => duo("#f4e4dd", "<path d='M90 1000V720A170 170 0 0 1 430 720V1000Z' fill='#dba497'/>"), "duotone two tone arch minimal soft"],
  ["duo-band-mist", 0, () => duo("#e7edf2", "<rect x='190' width='170' height='1000' fill='#c3d3e0'/>"), "duotone two tone band stripe minimal cool"],
  ["duo-quarter-olive", 0, () => duo("#efe8dc", "<path d='M0 1000V540A460 460 0 0 1 460 1000Z' fill='#a8b79d'/>"), "duotone two tone quarter circle minimal calm"],
  // Duotones, dark
  ["duo-diagonal-night", 1, () => duo("#1b2333", "<path d='M0 0H900L0 640Z' fill='#2a3850'/>"), "duotone two tone diagonal split minimal night"],
  ["duo-horizon-dusk", 1, () => duo("#2b2838", "<rect y='770' width='1600' height='230' fill='#b5745e'/>"), "duotone two tone horizon split minimal dusk"],
  ["duo-moon-navy", 1, () => duo("#131b2e", "<circle cx='1260' cy='250' r='130' fill='#e8e1cf'/>"), "duotone two tone circle moon minimal night"],
  ["duo-arch-forest", 1, () => duo("#1e2c25", "<path d='M1250 1000V690A140 140 0 0 1 1530 690V1000Z' fill='#33503f'/>"), "duotone two tone arch minimal nature"],
  ["duo-band-plum", 1, () => duo("#2c1f32", "<path d='M-100 230L1700 -80V60L-100 370Z' fill='#4a3352'/>"), "duotone two tone band diagonal stripe minimal"],
  ["duo-quarter-slate", 1, () => duo("#252a32", "<path d='M1600 0V520A520 520 0 0 1 1080 0Z' fill='#3a4352'/>"), "duotone two tone quarter circle minimal cool"],
];

/** English display names (merged into en.json ui.wallpapers). */
export const SOLIDS_NAMES: Record<string, string> = {
  "solid-warm-white": "Warm white",
  "solid-paper": "Paper",
  "solid-sand": "Sand",
  "solid-sage": "Sage",
  "solid-mist": "Mist blue",
  "solid-blush": "Blush",
  "solid-butter": "Butter",
  "solid-lilac": "Lilac",
  "solid-slate": "Slate",
  "solid-forest": "Forest",
  "solid-navy": "Navy",
  "solid-plum": "Plum",
  "solid-terracotta": "Terracotta",
  "solid-graphite": "Graphite",
  "solid-black": "True black",
  "solid-black-glow": "Black glow",
  "solid-black-blue": "Black blue",
  "solid-black-green": "Black green",
  "solid-black-brown": "Black brown",
  "duo-diagonal-clay": "Clay diagonal",
  "duo-horizon-sage": "Sage horizon",
  "duo-sun-butter": "Butter sun",
  "duo-arch-blush": "Blush arch",
  "duo-band-mist": "Mist band",
  "duo-quarter-olive": "Olive quarter",
  "duo-diagonal-night": "Night diagonal",
  "duo-horizon-dusk": "Dusk horizon",
  "duo-moon-navy": "Navy moon",
  "duo-arch-forest": "Forest arch",
  "duo-band-plum": "Plum band",
  "duo-quarter-slate": "Slate quarter",
};
