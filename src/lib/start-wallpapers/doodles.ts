// Doodle wallpapers: little hand-drawn line icons scattered at different angles on a soft colour, the
// "chat app wallpaper" look. Each glyph is drawn once (24-unit box) and placed with <use>, so a tile stays small.
import { f, i, rng, tile, wrap } from "./svg";
import type { Entry } from "./types";

const c = (x: number, y: number, r: number) => `<circle cx='${x}' cy='${y}' r='${r}'/>`;
const p = (d: string) => `<path d='${d}'/>`;

/** Glyphs, each in a 24 x 24 box, stroked (no fill). */
const G: Record<string, string> = {
  // space
  star: p("M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6-4.5-4.1 6-.7z"),
  sparkle: p("M12 3c.6 4.8 2.6 7.6 9 9-6.4 1.4-8.4 4.2-9 9-.6-4.8-2.6-7.6-9-9 6.4-1.4 8.4-4.2 9-9z"),
  moon: p("M15.5 3.5A8.5 8.5 0 1 0 20.5 15 7 7 0 0 1 15.5 3.5z"),
  planet: c(12, 12, 5.5) + p("M6.5 15.8c-3.3 2.1-4.6 3.8-3.5 4.6 1.6 1.2 7.4-1.4 12.3-5.4s7.6-8.2 6.2-9.4c-.9-.7-3 .1-5.4 1.6"),
  rocket: p("M12 2.5c3 2.3 4.5 6 4.5 10.5l-1.8 3.5H9.3L7.5 13c0-4.5 1.5-8.2 4.5-10.5zM9.3 13.5 6.5 17l.5 2.5 2.3-2.5M14.7 13.5l2.8 3.5-.5 2.5-2.3-2.5M11 19l1 3 1-3") + c(12, 9.5, 1.8),
  comet: c(16.5, 7.5, 3) + p("M14.2 10.2 4 20.5M13.6 7.8 6 12.5M16.6 10.6 12 18.5"),
  ufo: p("M4 14c0-2.2 3.6-4 8-4s8 1.8 8 4-3.6 3-8 3-8-.8-8-3zM8 10.6a4 4 0 0 1 8 0M8.5 18.5l-1 2.5M15.5 18.5l1 2.5"),
  // coffee
  cup: p("M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M9 3.5c-1 1 1 2 0 3.5M12.5 3.5c-1 1 1 2 0 3.5"),
  bean: p("M12 3.5c4.5 0 7 4 6 9s-5 8-9 7-6-5-4.5-10S8 3.5 12 3.5zM10.5 5c2.5 3-1.5 7.5 2 13.5"),
  donut: c(12, 12, 8) + c(12, 12, 3) + p("M8 7.5l1 .8M15.5 7l-.8 1M17 13.5l-1 .4M7 14.5l.9.7"),
  cookie: c(12, 12, 8) + c(9, 9, 1) + c(14.5, 10, 1) + c(10, 15, 1) + c(15, 15, 1),
  cake: p("M4 18.5h16V12L4 8.5zM4 13l16 3") + c(16.5, 8, 1.5),
  // school
  pencil: p("M4 20l1.2-4.6L15.6 5a2 2 0 0 1 2.9 0l.5.5a2 2 0 0 1 0 2.9L8.6 18.8zM14 6.6l3.4 3.4"),
  book: p("M3.5 5.5c3-1.3 5.8-1.3 8.5.8v13c-2.7-2-5.5-2-8.5-.8zM20.5 5.5c-3-1.3-5.8-1.3-8.5.8v13c2.7-2 5.5-2 8.5-.8z"),
  ruler: p("M3 15.5 15.5 3 21 8.5 8.5 21zM7 11.5l2 2M10 8.5l1.5 1.5M13 5.5l2 2"),
  apple: p("M12 7.5c-2-1.8-7-1.5-7 4 0 4.5 3 8.5 5 8.5 1 0 1.3-.5 2-.5s1 .5 2 .5c2 0 5-4 5-8.5 0-5.5-5-5.8-7-4zM12 7.5c0-2 .8-3.6 2.5-4.5"),
  cap: p("M2.5 9.5 12 5l9.5 4.5L12 14zM6.5 11.5V16c3 2.5 8 2.5 11 0v-4.5M21.5 9.5v5"),
  clip: p("M8.5 12.5l5.8-5.8a3 3 0 0 1 4.3 4.3l-7.6 7.6a5 5 0 0 1-7-7l7.4-7.4"),
  // music
  notes: p("M9 17.5V6l10-2.5v12") + c(6.5, 17.5, 2.5) + c(16.5, 15.5, 2.5),
  note: p("M13 17V4c1.5 2.5 5 3 5 6") + c(10.5, 17, 2.5),
  phones: p("M4 15v-3a8 8 0 0 1 16 0v3M4 14h3v6H5.5A1.5 1.5 0 0 1 4 18.5zM20 14h-3v6h1.5a1.5 1.5 0 0 0 1.5-1.5z"),
  vinyl: c(12, 12, 8.5) + c(12, 12, 2.5) + p("M7.5 9a5.5 5.5 0 0 1 3-2.6"),
  mic: p("M9 4.5a3 3 0 0 1 6 0V11a3 3 0 0 1-6 0zM6 11a6 6 0 0 0 12 0M12 17v3.5M9 20.5h6"),
  play: p("M8 5.5v13l10.5-6.5z"),
  // nature
  leaf: p("M5 19C5 10 10 5 19.5 4.5 19.5 14 15 19 5 19zM5 19 14 10"),
  flower: c(12, 12, 2.2) + c(12, 6.6, 3.2) + c(17.1, 10.3, 3.2) + c(15.2, 16.4, 3.2) + c(8.8, 16.4, 3.2) + c(6.9, 10.3, 3.2),
  mushroom: p("M4 12a8 7 0 0 1 16 0zM9.5 12v5.5a2.5 2.5 0 0 0 5 0V12") + c(10, 8.5, 1),
  pine: p("M12 3 6.5 11h3L5.5 17h13l-4-6h3zM12 17v4"),
  sprout: p("M12 21v-8M12 13C12 9 9.5 7 5.5 7c0 4 2.5 6 6.5 6zM12 11c0-3.5 2-5.5 6.5-5.5 0 3.5-2.5 5.5-6.5 5.5z"),
  // ocean
  fish: p("M3 12c3-4.5 9-6 14-2l3.5-3v10L17 14c-5 4-11 2.5-14-2z") + c(7.5, 11, 0.9),
  wave: p("M2.5 14c2-3 4-3 5.5-1s3.5 2 5 0 3.5-3 5.5-1 2.5 1.5 3 1M2.5 18.5c2-2 4-2 5.5-.7s3.5 1.4 5 0 3.5-2 5.5-.7"),
  shell: p("M12 20.5 4.5 9.5a8 7 0 0 1 15 0zM12 20.5 8.5 6.2M12 20.5V5M12 20.5l3.5-14.3"),
  anchor: c(12, 5, 2) + p("M12 7v13.5M7.5 10.5h9M4.5 13.5a7.5 7.5 0 0 0 15 0"),
  starfish: p("M12 3.5l2.2 5.7 6.2.4-4.8 3.9 1.6 6-5.2-3.4-5.2 3.4 1.6-6-4.8-3.9 6.2-.4z"),
  bubbles: c(9, 14, 4) + c(16, 7.5, 2.5) + c(17, 16, 1.5),
  // food
  pizza: p("M4 5.5c5-2 11-2 16 0L12 21zM5.5 8.5c4-1.2 9-1.2 13 0") + c(10, 11, 1.2) + c(14, 13, 1),
  icecream: p("M7.5 10.5 12 21l4.5-10.5M6.5 10.5a5.5 5.5 0 1 1 11 0z"),
  cherry: c(7.5, 17, 3) + c(16, 16, 3) + p("M7.5 14c1-5 4-8.5 8-10.5M16 13c-.5-4-1.5-7-.5-9.5"),
  burger: p("M4 10.5a8 6 0 0 1 16 0zM3.5 13.5h17M4 16.5h16v1a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5z"),
  carrot: p("M14.5 9.5 4 20.5l10.8-8a2.8 2.8 0 0 0-.3-3zM15 9c0-2 1-4 2.5-5M15.5 9.5c2 0 4-1 5-2.5"),
  egg: p("M6 8c2-4 8-4 11-1s4 8 0 10-8 3-11 0-2-6 0-9z") + c(11.5, 12, 3),
  // tech
  laptop: p("M5 6.5h14v9H5zM2.5 18.5h19"),
  code: p("M8.5 7 3.5 12l5 5M15.5 7l5 5-5 5M13.5 5l-3 14"),
  cursor: p("M5 3.5 19 11l-6 1.8L10 19z"),
  battery: p("M3 8h15v8H3zM20.5 10.5v3M5.5 10.5v3M8.5 10.5v3"),
  wifi: p("M3 9.5a13 13 0 0 1 18 0M6 13a8.5 8.5 0 0 1 12 0M9 16.5a4 4 0 0 1 6 0") + c(12, 19.5, 0.8),
  gear: c(12, 12, 3) + c(12, 12, 6.5) + p("M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"),
  phone: p("M8 2.5h8a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5zM11 18.5h2"),
  // weather
  cloud: p("M7 18.5a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 11.3 1.6 3.8 3.8 0 0 1-.3 7.4z"),
  sun: c(12, 12, 4) + p("M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"),
  umbrella: p("M3 12a9 8 0 0 1 18 0c-1.5-1.2-3-1.2-4.5 0-1.5-1.2-3-1.2-4.5 0-1.5-1.2-3-1.2-4.5 0-1.5-1.2-3-1.2-4.5 0zM12 12v6.5a2 2 0 0 1-4 0"),
  drop: p("M12 3.5c3 4 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2.5-6 5.5-10z"),
  bolt: p("M13.5 2.5 5.5 13.5h6l-1 8 8-11h-6z"),
  snow: p("M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 6.5l2.5-2M9.5 19.5l2.5-2 2.5 2"),
  rainbow: p("M3 18a9 9 0 0 1 18 0M6.5 18a5.5 5.5 0 0 1 11 0M10 18a2 2 0 0 1 4 0"),
  // love
  heart: p("M12 20s-7.5-4.6-7.5-10A4 4 0 0 1 12 7.2 4 4 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"),
  hearts: p("M9 18s-5.5-3.3-5.5-7.3A3 3 0 0 1 9 8.6a3 3 0 0 1 5.5 2.1c0 4-5.5 7.3-5.5 7.3zM17 9.5s-3-1.8-3-4a1.6 1.6 0 0 1 3-.9 1.6 1.6 0 0 1 3 .9c0 2.2-3 4-3 4z"),
  envelope: p("M3.5 6.5h17v11h-17zM3.5 7l8.5 6.5L20.5 7"),
  smile: c(12, 12, 8.5) + p("M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5v1M15 9.5v1"),
  // shapes
  squiggle: p("M3 12c2-4 4-4 5 0s3 4 5 0 3-4 5 0 2 3 3 2"),
  zigzag: p("M3 15l3-6 3 6 3-6 3 6 3-6 3 6"),
  spiral: p("M12 12c0-1 1.5-1.2 2-.3.8 1.4-.6 3-2.3 2.9-2.4-.2-3.3-2.8-2.3-4.7 1.4-2.6 5-2.9 6.9-.9 2.4 2.5 1.5 6.6-1.4 8.1"),
  ring: c(12, 12, 6),
  tri: p("M12 5l7 12H5z"),
  plus: p("M12 6v12M6 12h12"),
  cross: p("M7 7l10 10M17 7 7 17"),
};

const THEMES: Record<string, string[]> = {
  space: ["planet", "rocket", "star", "moon", "comet", "ufo", "sparkle"],
  coffee: ["cup", "bean", "donut", "cookie", "cake", "heart", "sparkle"],
  school: ["pencil", "book", "ruler", "apple", "cap", "clip", "star"],
  music: ["notes", "note", "phones", "vinyl", "mic", "play", "sparkle"],
  nature: ["leaf", "flower", "mushroom", "pine", "sprout", "sun", "drop"],
  ocean: ["fish", "wave", "shell", "anchor", "starfish", "bubbles"],
  food: ["pizza", "icecream", "cherry", "burger", "carrot", "egg", "donut"],
  tech: ["laptop", "code", "cursor", "battery", "wifi", "gear", "phone"],
  weather: ["cloud", "sun", "umbrella", "drop", "bolt", "snow", "rainbow"],
  love: ["heart", "hearts", "envelope", "smile", "sparkle", "flower"],
  stars: ["star", "sparkle", "moon", "comet", "ring"],
  shapes: ["squiggle", "zigzag", "spiral", "ring", "tri", "plus", "cross"],
  everything: ["cup", "rocket", "leaf", "notes", "fish", "pizza", "laptop", "cloud", "heart", "pencil", "star", "phones", "umbrella", "apple", "planet", "smile"],
};

/**
 * One doodle tile: glyphs from a theme on a jittered 6 x 6 grid (varied angle and size), small dots between them,
 * repeated on every side so glyphs crossing an edge continue on the next tile.
 */
function doodle(theme: string, bg: string, ink: string, opacity: number, seed: number): string {
  const T = 300;
  const n = 6;
  const cell = T / n;
  const r = rng(seed);
  const names = THEMES[theme];
  const ids = "abcdefghijklmnopqrs";
  const defs = names.map((g, k) => `<g id='${ids[k]}'>${G[g]}</g>`).join("");
  let body = "";
  let last = -1;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let k = Math.floor(r() * names.length);
      if (k === last) k = (k + 1) % names.length;
      last = k;
      const px = (x + 0.5 + (y % 2) * 0.4) * cell + (r() - 0.5) * 16;
      const py = (y + 0.5) * cell + (r() - 0.5) * 16;
      const s = 1 + r() * 0.4;
      body += `<use href='#${ids[k]}' transform='translate(${f(px)} ${f(py)}) rotate(${i((r() - 0.5) * 70)}) scale(${f(s)}) translate(-12 -12)'/>`;
    }
  let dots = "";
  for (let k = 0; k < 10; k++) dots += `M${i(r() * T)} ${i(r() * T)}h0`;
  body += `<path d='${dots}' stroke-width='3'/>`;
  return tile(T, T, `<defs>${defs}</defs><g fill='none' stroke='${ink}' stroke-opacity='${opacity}' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'>${wrap(body, T)}</g>`, bg);
}

/** [id, dark, theme, background, ink, ink opacity, seed] */
const LIST: [string, 0 | 1, string, string, string, number, number][] = [
  ["doodle-space", 1, "space", "#141b33", "#ffffff", 0.22, 1],
  ["doodle-space-pastel", 0, "space", "#ebe7ff", "#6b5fd3", 0.32, 2],
  ["doodle-coffee", 0, "coffee", "#f4e9dc", "#8a5a3c", 0.3, 3],
  ["doodle-coffee-night", 1, "coffee", "#2a1f1a", "#e0bb93", 0.25, 4],
  ["doodle-school", 0, "school", "#fdf6d8", "#6a6a5a", 0.3, 5],
  ["doodle-chalkboard", 1, "school", "#25382f", "#ffffff", 0.3, 6],
  ["doodle-music", 0, "music", "#ffe9ef", "#c2456b", 0.3, 7],
  ["doodle-music-night", 1, "music", "#1d1430", "#d38cff", 0.3, 8],
  ["doodle-nature", 0, "nature", "#eaf5e1", "#4f8a4b", 0.32, 9],
  ["doodle-nature-night", 1, "nature", "#13261c", "#8fd19e", 0.25, 10],
  ["doodle-ocean", 0, "ocean", "#dff3fb", "#2f7fa6", 0.3, 11],
  ["doodle-ocean-deep", 1, "ocean", "#0b2a3d", "#7fd3f0", 0.25, 12],
  ["doodle-food", 0, "food", "#fff1df", "#d9692f", 0.3, 13],
  ["doodle-tech", 0, "tech", "#eef1f6", "#4b5d78", 0.3, 14],
  ["doodle-terminal", 1, "tech", "#0f1720", "#4ade80", 0.25, 15],
  ["doodle-weather", 0, "weather", "#e6f0ff", "#5a7fb8", 0.32, 16],
  ["doodle-love", 0, "love", "#ffe8ec", "#e05a7a", 0.3, 17],
  ["doodle-love-night", 1, "love", "#2a1220", "#ff8fab", 0.28, 18],
  ["doodle-stars", 0, "stars", "#fff8e6", "#c99512", 0.32, 19],
  ["doodle-stars-night", 1, "stars", "#0d1124", "#ffd86b", 0.3, 20],
  ["doodle-shapes", 0, "shapes", "#f3efff", "#7c5cff", 0.3, 21],
  ["doodle-shapes-mono", 0, "shapes", "#f5f5f4", "#57534e", 0.25, 22],
  ["doodle-shapes-night", 1, "shapes", "#18181b", "#a1a1aa", 0.25, 23],
  ["doodle-chat", 0, "everything", "#ece5dd", "#8c7a68", 0.22, 24],
  ["doodle-chat-night", 1, "everything", "#0b141a", "#8696a0", 0.16, 25],
];

export const DOODLES: Entry[] = LIST.map(([id, dark, theme, bg, ink, op, seed]) => [id, dark, () => doodle(theme, bg, ink, op, seed)]);
