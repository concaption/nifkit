// Matrix helpers for latex-matrix-generator.
export type Env = "pmatrix" | "bmatrix" | "Bmatrix" | "vmatrix" | "Vmatrix" | "matrix" | "smallmatrix";
const DELIMS: Record<Env, [string, string]> = { pmatrix: ["(", ")"], bmatrix: ["[", "]"], Bmatrix: ["\\{", "\\}"], vmatrix: ["|", "|"], Vmatrix: ["\\|", "\\|"], matrix: [".", "."], smallmatrix: [".", "."] };

export const resize = (m: string[][], r: number, c: number) => Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => m[i]?.[j] ?? ""));

/** Parse "1 2 3\n4 5 6", "1,2;3,4" or "[[1,2],[3,4]]" into rows. */
export function parseMatrixText(s: string): string[][] {
  let t = s.trim();
  if (!t) return [];
  if (/^\[\s*\[/.test(t)) t = t.replace(/^\[\s*|\s*\]$/g, "").replace(/\]\s*,\s*\[/g, "\n").replace(/[[\]]/g, "");
  const rows = t.split(/\n|;|\\\\/).map((r) => r.trim()).filter(Boolean);
  return rows.map((r) => r.split(/\s*[,&\t]\s*|\s+/).filter((x) => x !== ""));
}

export function matrixLatex(m: string[][], env: Env, aug: number, I = "  ") {
  const cols = m[0]?.length ?? 0;
  const body = m.map((r) => I + r.map((x) => x.trim() || "0").join(" & ")).join(" \\\\\n");
  if (aug > 0 && aug < cols && env !== "smallmatrix") {
    const [l, r] = DELIMS[env];
    const spec = "c".repeat(aug) + "|" + "c".repeat(cols - aug);
    return `\\left${l}\n\\begin{array}{${spec}}\n${body}\n\\end{array}\n\\right${r}`;
  }
  if (env === "smallmatrix") return `\\left(\\begin{smallmatrix}\n${body}\n\\end{smallmatrix}\\right)`;
  return `\\begin{${env}}\n${body}\n\\end{${env}}`;
}

