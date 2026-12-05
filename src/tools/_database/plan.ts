// Execution-plan node model shared by the plan parsers and the plan tree view.
export type PlanNode = {
  id: number;
  op: string;
  detail?: string;
  cost?: number; // inclusive
  selfCost?: number;
  rows?: number; // estimated (per loop)
  actualRows?: number; // per loop (Postgres) or total (Oracle)
  loops?: number;
  time?: number; // inclusive, ms, all loops
  selfTime?: number;
  extra: string[];
  warnings: string[];
  neverExecuted?: boolean;
  children: PlanNode[];
};

export function walk(n: PlanNode, f: (n: PlanNode, depth: number) => void, depth = 0) {
  f(n, depth);
  n.children.forEach((c) => walk(c, f, depth + 1));
}

/** Fill selfCost / selfTime from the inclusive numbers. */
export function computeSelf(n: PlanNode) {
  n.children.forEach(computeSelf);
  if (n.cost !== undefined) n.selfCost = Math.max(0, n.cost - n.children.reduce((s, c) => s + (c.cost ?? 0), 0));
  if (n.time !== undefined) n.selfTime = Math.max(0, n.time - n.children.reduce((s, c) => s + (c.time ?? 0), 0));
}

