// Plain-text table engine: parse CSV / TSV / Markdown / JSON / existing pipe tables,
// then draw them in a chosen border style with display-width aware padding.
import { guessDelim, parseCsv } from "../csv";
import { padTo, strWidth } from "./width";

export type InputKind = "csv" | "tsv" | "markdown" | "json" | "pipe";
export type Align = "auto" | "left" | "center" | "right";
export type TableStyle = "ascii" | "unicode" | "rounded" | "double" | "heavy" | "markdown" | "rstGrid" | "rstSimple" | "compact";

const BORDER_ONLY = /^[\s+\-=|:─━═│┃║┌┐└┘├┤┬┴┼╭╮╰╯╔╗╚╝╠╣╦╩╬┏┓┗┛┣┫┳┻╋╞╡╪╟╢╫]*$/;

function parsePipe(text: string): string[][] {
  const rows: string[][] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || BORDER_ONLY.test(line)) continue;
    const norm = line.replace(/[│┃║]/g, "|");
    let cells = norm.split(/(?<!\\)\|/);
    if (norm.startsWith("|")) cells = cells.slice(1);
    if (norm.endsWith("|") && !norm.endsWith("\\|")) cells = cells.slice(0, -1);
    rows.push(cells.map((c) => c.trim().replace(/\\\|/g, "|")));
  }
  return rows;
}

function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function parseJson(text: string): string[][] {
  let data = JSON.parse(text) as unknown;
  if (data && !Array.isArray(data) && typeof data === "object") {
    // An object of arrays ({"rows": [...]}) or a single record.
    const arr = Object.values(data as Record<string, unknown>).find(Array.isArray);
    data = arr ?? [data];
  }
  if (!Array.isArray(data)) throw new Error("json");
  if (data.every(Array.isArray)) return (data as unknown[][]).map((r) => r.map(cellText));
  const keys: string[] = [];
  for (const r of data) if (r && typeof r === "object") for (const k of Object.keys(r)) if (!keys.includes(k)) keys.push(k);
  if (!keys.length) return [["value"], ...data.map((v) => [cellText(v)])];
  return [keys, ...data.map((r) => keys.map((k) => cellText(r && typeof r === "object" ? (r as Record<string, unknown>)[k] : undefined)))];
}

export function detectKind(text: string): InputKind {
  const s = text.trim();
  if (/^[[{]/.test(s)) {
    try {
      JSON.parse(s);
      return "json";
    } catch {
      /* not JSON */
    }
  }
  const lines = s.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length > 1 && /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$/.test(lines[1].trim())) return "markdown";
  if (lines.length && lines.every((l) => /^[|│┃║+┌╭╔┏├└╰╚┗╠╞╟=-]/.test(l.trim()))) return "pipe";
  return guessDelim(s) === "\t" ? "tsv" : "csv";
}

export function parseInput(text: string, kind: InputKind | "auto"): { rows: string[][]; kind: InputKind } {
  const k = kind === "auto" ? detectKind(text) : kind;
  let rows: string[][];
  if (k === "json") rows = parseJson(text.trim());
  else if (k === "markdown" || k === "pipe") rows = parsePipe(text);
  else rows = parseCsv(text.replace(/\s+$/, ""), k === "tsv" ? "\t" : guessDelim(text) === "\t" ? "," : guessDelim(text));
  rows = rows.filter((r) => r.some((c) => c.trim() !== ""));
  const width = Math.max(0, ...rows.map((r) => r.length));
  return { rows: rows.map((r) => Array.from({ length: width }, (_, i) => (r[i] ?? "").replace(/\r?\n/g, " "))), kind: k };
}

const NUM = /^[-+]?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?%?$|^[-+]?[$€£¥]\s?\d/;
export function isNumericCol(rows: string[][], col: number, header: boolean): boolean {
  const body = (header ? rows.slice(1) : rows).map((r) => r[col].trim()).filter(Boolean);
  return body.length > 0 && body.every((v) => NUM.test(v) && /\d/.test(v));
}

interface Frame {
  top?: [string, string, string, string];
  head?: [string, string, string, string];
  mid?: [string, string, string, string];
  bottom?: [string, string, string, string];
  v: [string, string, string];
}
// [left, fill, cross, right] for horizontal rules; [left, inner, right] for content rows.
const FRAMES: Record<Exclude<TableStyle, "markdown" | "rstSimple">, Frame> = {
  ascii: { top: ["+", "-", "+", "+"], head: ["+", "-", "+", "+"], mid: ["+", "-", "+", "+"], bottom: ["+", "-", "+", "+"], v: ["|", "|", "|"] },
  unicode: { top: ["┌", "─", "┬", "┐"], head: ["├", "─", "┼", "┤"], mid: ["├", "─", "┼", "┤"], bottom: ["└", "─", "┴", "┘"], v: ["│", "│", "│"] },
  rounded: { top: ["╭", "─", "┬", "╮"], head: ["├", "─", "┼", "┤"], mid: ["├", "─", "┼", "┤"], bottom: ["╰", "─", "┴", "╯"], v: ["│", "│", "│"] },
  double: { top: ["╔", "═", "╦", "╗"], head: ["╠", "═", "╬", "╣"], mid: ["╠", "═", "╬", "╣"], bottom: ["╚", "═", "╩", "╝"], v: ["║", "║", "║"] },
  heavy: { top: ["┏", "━", "┳", "┓"], head: ["┣", "━", "╋", "┫"], mid: ["┣", "━", "╋", "┫"], bottom: ["┗", "━", "┻", "┛"], v: ["┃", "┃", "┃"] },
  rstGrid: { top: ["+", "-", "+", "+"], head: ["+", "=", "+", "+"], mid: ["+", "-", "+", "+"], bottom: ["+", "-", "+", "+"], v: ["|", "|", "|"] },
  compact: { head: ["", "-", "  ", ""], v: ["", "  ", ""] },
};

export interface RenderOpts {
  style: TableStyle;
  header: boolean;
  aligns: Align[];
  rowLines: boolean;
  padding: number;
}

export function resolveAligns(rows: string[][], aligns: Align[], header: boolean): ("left" | "center" | "right")[] {
  const n = rows[0]?.length ?? 0;
  return Array.from({ length: n }, (_, i) => {
    const a = aligns[i] ?? "auto";
    return a === "auto" ? (isNumericCol(rows, i, header) ? "right" : "left") : a;
  });
}

export function renderTable(rows: string[][], o: RenderOpts): string {
  if (!rows.length || !rows[0].length) return "";
  const cols = rows[0].length;
  const al = resolveAligns(rows, o.aligns, o.header);
  const esc = o.style === "markdown" ? rows.map((r) => r.map((c) => c.replace(/\|/g, "\\|"))) : rows;
  const w = Array.from({ length: cols }, (_, i) => Math.max(o.style === "markdown" ? 3 : 1, ...esc.map((r) => strWidth(r[i]))));
  const pad = " ".repeat(Math.max(0, o.padding));
  const head = o.header ? esc[0] : null;
  const body = o.header ? esc.slice(1) : esc;

  if (o.style === "markdown") {
    const h = head ?? Array.from({ length: cols }, (_, i) => `Column ${i + 1}`);
    const ww = w.map((x, i) => Math.max(x, strWidth(h[i])));
    const line2 = (r: string[]) => "| " + r.map((c, i) => padTo(c, ww[i], al[i])).join(" | ") + " |";
    const sep2 = "| " + ww.map((x, i) => (al[i] === "center" ? ":" + "-".repeat(x - 2) + ":" : al[i] === "right" ? "-".repeat(x - 1) + ":" : "-".repeat(x))).join(" | ") + " |";
    return [line2(h), sep2, ...body.map(line2)].join("\n");
  }

  if (o.style === "rstSimple") {
    const rule = w.map((x) => "=".repeat(x)).join("  ");
    const line = (r: string[]) => r.map((c, i) => padTo(c, w[i], al[i])).join("  ").replace(/\s+$/, "");
    return [rule, ...(head ? [line(head), rule] : []), ...body.map(line), rule].join("\n");
  }

  const f = FRAMES[o.style];
  const p = o.style === "compact" ? "" : pad;
  const rule = (r?: [string, string, string, string]) => (r ? r[0] + w.map((x) => r[1].repeat(x + p.length * 2)).join(r[2].length > 1 ? r[2].replace(/ /g, r[1]) : r[2]) + r[3] : null);
  const line = (r: string[]) => (f.v[0] + r.map((c, i) => p + padTo(c, w[i], al[i]) + p).join(f.v[1]) + f.v[2]).replace(o.style === "compact" ? /\s+$/ : /$^/, "");
  const out: (string | null)[] = [rule(f.top)];
  if (head) out.push(line(head), rule(f.head));
  body.forEach((r, i) => {
    out.push(line(r));
    if (o.rowLines && i < body.length - 1) out.push(rule(f.mid));
  });
  out.push(rule(f.bottom));
  return out.filter((x): x is string => x !== null).join("\n");
}
