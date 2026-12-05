import type { Rect } from "./addr";

export type Err = { e: string };
export type Scalar = number | string | boolean | Err | null;

export const isErr = (v: unknown): v is Err => typeof v === "object" && v !== null && "e" in v;

export const ERR = {
  div0: { e: "#DIV/0!" },
  value: { e: "#VALUE!" },
  ref: { e: "#REF!" },
  name: { e: "#NAME?" },
  num: { e: "#NUM!" },
  na: { e: "#N/A" },
  circ: { e: "#CIRC!" },
  syntax: { e: "#ERROR!" },
} as const satisfies Record<string, Err>;

export type HAlign = "left" | "center" | "right";
export type VAlign = "top" | "middle" | "bottom";

/** Cell formatting. Every field optional; objects are treated as immutable. Border fields hold a colour. */
export interface Style {
  b?: boolean;
  i?: boolean;
  u?: boolean;
  s?: boolean; // strikethrough
  color?: string;
  fill?: string;
  ha?: HAlign;
  va?: VAlign;
  wrap?: boolean;
  nf?: string;
  bt?: string;
  br?: string;
  bb?: string;
  bl?: string;
}

/** A stored cell: literal value `v`, or formula `f` (without "="). `cv` = cached value from an imported file. */
export interface Cell {
  v?: Scalar;
  f?: string;
  s?: Style;
  cv?: Scalar;
}

export interface Filter {
  /** Header row of the filtered range. */
  r: number;
  r2: number;
  c1: number;
  c2: number;
  /** Column -> allowed display texts. Missing column = no condition. */
  crit: Record<number, string[]>;
}

/** Plain-data workbook used for files, the worker and the recovery copy. */
export type CellData = [r: number, c: number, v: Scalar, f: string | null, s: number, cv?: Scalar];
export interface SheetData {
  name: string;
  cells: CellData[];
  colW: [number, number][];
  rowH: [number, number][];
  merges: Rect[];
  freezeR: number;
  freezeC: number;
  filter?: Filter | null;
}
export interface BookData {
  sheets: SheetData[];
  styles: Style[];
  active?: number;
}

export function sameStyle(a?: Style, b?: Style) {
  if (a === b) return true;
  if (!a || !b) return isEmptyStyle(a) && isEmptyStyle(b);
  const ka = Object.keys(a).filter((k) => a[k as keyof Style] !== undefined);
  const kb = Object.keys(b).filter((k) => b[k as keyof Style] !== undefined);
  return ka.length === kb.length && ka.every((k) => a[k as keyof Style] === b[k as keyof Style]);
}

export function isEmptyStyle(s?: Style) {
  return !s || Object.values(s).every((v) => v === undefined || v === false || v === "");
}

/** Drop empty fields so styles compare and serialise cleanly. */
export function cleanStyle(s: Style): Style | undefined {
  const o: Style = {};
  for (const [k, v] of Object.entries(s)) if (v !== undefined && v !== false && v !== "" && !(k === "nf" && v === "General")) (o as Record<string, unknown>)[k] = v;
  return Object.keys(o).length ? o : undefined;
}
