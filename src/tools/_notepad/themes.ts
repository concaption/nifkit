// Notepad paper themes. Colours live in globals.css ([data-np-theme]); these are for the picker swatches.
import type { ThemeId } from "./store";

export const THEMES: { id: ThemeId; bg: string; fg: string; accent: string }[] = [
  { id: "default", bg: "var(--color-surface-card)", fg: "var(--color-text-primary)", accent: "var(--color-brand-primary)" },
  { id: "paper", bg: "#ffffff", fg: "#1f2328", accent: "#2563eb" },
  { id: "sepia", bg: "#f5ecd9", fg: "#433422", accent: "#a0522d" },
  { id: "mint", bg: "#eaf5ee", fg: "#1f3a2c", accent: "#2f855a" },
  { id: "night", bg: "#1d2230", fg: "#d6dbe6", accent: "#7aa2f7" },
  { id: "ink", bg: "#0b0b0c", fg: "#e7e7e7", accent: "#fb923c" },
];
