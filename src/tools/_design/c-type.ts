// Named modular-scale ratios shared by type tools.
export const RATIOS: { id: string; v: number; key: string }[] = [
  { id: "1.067", v: 1.067, key: "minorSecond" },
  { id: "1.125", v: 1.125, key: "majorSecond" },
  { id: "1.2", v: 1.2, key: "minorThird" },
  { id: "1.25", v: 1.25, key: "majorThird" },
  { id: "1.333", v: 1.333, key: "perfectFourth" },
  { id: "1.414", v: 1.414, key: "augmentedFourth" },
  { id: "1.5", v: 1.5, key: "perfectFifth" },
  { id: "1.618", v: 1.618, key: "goldenRatio" },
  { id: "1.667", v: 1.667, key: "majorSixth" },
  { id: "2", v: 2, key: "octave" },
];
export const SYSTEM_FONTS: { id: string; stack: string }[] = [
  { id: "system-ui", stack: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
  { id: "serif", stack: "Georgia, 'Times New Roman', serif" },
  { id: "mono", stack: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" },
  { id: "humanist", stack: "'Gill Sans', 'Trebuchet MS', Calibri, sans-serif" },
];
