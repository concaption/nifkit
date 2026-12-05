// Saved state in localStorage (worksheets, settings, history, memory). Every access is guarded.
import type { ResultFormat } from "./format";
import type { Angle, NumMode } from "./math";
import type { Line } from "./worksheet";

export type Mode = "scientific" | "graphing" | "matrix" | "equations" | "statistics" | "programmer" | "units";
export const MODES: Mode[] = ["scientific", "graphing", "matrix", "equations", "statistics", "programmer", "units"];

export type Settings = { num: NumMode; precision: number; angle: Angle; fmt: ResultFormat; digits: number };
export const DEFAULT_SETTINGS: Settings = { num: "float", precision: 64, angle: "rad", fmt: "decimal", digits: 12 };

export type Sheet = { id: string; name: string; lines: Line[]; updated: number };
export type HistoryItem = { id: string; expr: string; result: string; at: number; source: Mode };

export type Saved = {
  v: 1;
  sheets: Sheet[];
  activeSheet: string;
  settings: Settings;
  history: HistoryItem[];
  memory: number;
  mode: Mode;
};

const KEY = "nifkit:advanced-calculator";
const SUB = "nifkit:advanced-calculator:";

export const uid = () => Math.random().toString(36).slice(2, 10);

export function sampleLines(): Line[] {
  return [
    "# Worksheet: type on any line, results appear on the right",
    "a = 5",
    "b = a^2 + 3",
    "f(x) = x^2 + 1",
    "f(b) / 2",
    "sqrt(-4) + ans",
    "5 km/h to m/s",
    "derivative(x^3 * sin(x), x)",
    "integrate(x^2 * e^x, x)",
    "solve(x^2 - 5x + 6 = 0, x)",
    "",
  ].map((src) => ({ id: uid(), src }));
}

export function newSheet(name: string, lines?: Line[]): Sheet {
  return { id: uid(), name, lines: lines ?? [{ id: uid(), src: "" }], updated: Date.now() };
}

export function load(): Partial<Saved> | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    return v && v.v === 1 ? v : null;
  } catch {
    return null;
  }
}

export function save(s: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
}

/** Small per-panel state (matrix grids, graph functions, data lists). */
export function loadPart<T>(name: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(SUB + name);
    return raw ? ({ ...fallback, ...JSON.parse(raw) } as T) : fallback;
  } catch {
    return fallback;
  }
}
export function savePart(name: string, value: unknown) {
  try {
    localStorage.setItem(SUB + name, JSON.stringify(value));
  } catch {}
}
