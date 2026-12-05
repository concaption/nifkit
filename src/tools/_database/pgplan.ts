// PostgreSQL EXPLAIN parser: FORMAT JSON or the default text format (with or without ANALYZE).
import { computeSelf, walk, type PlanNode } from "./plan";

export type PgPlan = { roots: PlanNode[]; planningTime?: number; executionTime?: number; totalCost?: number; hasActual: boolean; triggers: string[] };
export type Warn = (key: string, vars?: Record<string, string | number>) => string;

const SKIP = new Set(["Node Type", "Plans", "Startup Cost", "Total Cost", "Plan Rows", "Plan Width", "Actual Startup Time", "Actual Total Time", "Actual Rows", "Actual Loops", "Relation Name", "Alias", "Index Name", "Schema", "Parallel Aware", "Async Capable", "Join Type", "Parent Relationship", "Output"]);

/* eslint-disable @typescript-eslint/no-explicit-any */
function fromJson(p: any, counter: { n: number }): PlanNode {
  const type = String(p["Node Type"] ?? "?");
  const op = p["Join Type"] && /Join|Nested Loop/.test(type) && p["Join Type"] !== "Inner" ? `${type} (${p["Join Type"]})` : type;
  const bits: string[] = [];
  if (p["Index Name"]) bits.push(`using ${p["Index Name"]}`);
  if (p["Relation Name"]) bits.push(`on ${p["Schema"] ? p["Schema"] + "." : ""}${p["Relation Name"]}${p["Alias"] && p["Alias"] !== p["Relation Name"] ? " " + p["Alias"] : ""}`);
  if (p["CTE Name"]) bits.push(`CTE ${p["CTE Name"]}`);
  if (p["Function Name"]) bits.push(`${p["Function Name"]}()`);
  if (p["Subplan Name"]) bits.push(String(p["Subplan Name"]));
  const extra: string[] = [];
  for (const [k, v] of Object.entries(p)) {
    if (SKIP.has(k) || v === null || v === undefined || v === "") continue;
    extra.push(`${k}: ${Array.isArray(v) ? v.join(", ") : typeof v === "object" ? JSON.stringify(v) : v}`);
  }
  const node: PlanNode = {
    id: ++counter.n,
    op,
    detail: bits.join(" ") || undefined,
    cost: num(p["Total Cost"]),
    rows: num(p["Plan Rows"]),
    actualRows: num(p["Actual Rows"]),
    loops: num(p["Actual Loops"]),
    extra,
    warnings: [],
    children: [],
  };
  if (p["Actual Total Time"] !== undefined) node.time = Number(p["Actual Total Time"]) * (Number(p["Actual Loops"]) || 1);
  if (p["Actual Loops"] === 0) node.neverExecuted = true;
  node.children = (p["Plans"] ?? []).map((c: any) => fromJson(c, counter));
  return node;
}

function num(v: unknown) {
  return v === undefined || v === null ? undefined : Number(v);
}

function cleanText(input: string) {
  return input
    .split(/\r?\n/)
    .map((l) => l.replace(/\s*\+\s*$/, "").replace(/^\s*"|"\s*$/g, "").replace(/^\s*\|\s?|\s*\|\s*$/g, ""))
    .filter((l) => l.trim() && !/^\s*-+\s*$/.test(l) && !/^\s*QUERY PLAN\s*$/i.test(l) && !/^\s*\(\d+ rows?\)\s*$/.test(l));
}

function fromText(input: string): { roots: PlanNode[]; planningTime?: number; executionTime?: number; triggers: string[] } {
  const lines = cleanText(input);
  const roots: PlanNode[] = [];
  const stack: { indent: number; node: PlanNode }[] = [];
  let counter = 0;
  let planningTime: number | undefined;
  let executionTime: number | undefined;
  const triggers: string[] = [];
  let last: PlanNode | null = null;
  for (const raw of lines) {
    const pt = /^\s*Planning(?: Time)?:\s*([\d.]+)\s*ms/i.exec(raw);
    if (pt) {
      planningTime = Number(pt[1]);
      continue;
    }
    const et = /^\s*(?:Execution|Total runtime)(?: Time)?:\s*([\d.]+)\s*ms/i.exec(raw);
    if (et) {
      executionTime = Number(et[1]);
      continue;
    }
    if (/^\s*Trigger /.test(raw)) {
      triggers.push(raw.trim());
      continue;
    }
    const arrow = raw.indexOf("->");
    const isNode = arrow >= 0 ? /^\s*->/.test(raw) : !last || /\(cost=|\(actual|never executed/.test(raw) && !/:\s/.test(raw.split("(")[0]);
    if (!isNode) {
      if (last) last.extra.push(raw.trim());
      continue;
    }
    const indent = arrow >= 0 ? arrow : raw.length - raw.trimStart().length - 1;
    const body = (arrow >= 0 ? raw.slice(arrow + 2) : raw).trim();
    const head = body.split(/\s+\((?:cost|actual)=|\s+\(never executed\)/)[0].trim();
    const cost = /\(cost=([\d.]+)\.\.([\d.]+) rows=(\d+) width=(\d+)\)/.exec(body);
    const act = /\(actual(?: time=([\d.]+)\.\.([\d.]+))? rows=([\d.]+) loops=(\d+)\)/.exec(body);
    const hm = /^(.*?)(?:\s+((?:using|on)\s.*))?$/.exec(head)!;
    const node: PlanNode = {
      id: ++counter,
      op: hm[1],
      detail: hm[2],
      cost: cost ? Number(cost[2]) : undefined,
      rows: cost ? Number(cost[3]) : undefined,
      actualRows: act ? Number(act[3]) : undefined,
      loops: act ? Number(act[4]) : undefined,
      time: act && act[2] !== undefined ? Number(act[2]) * Number(act[4]) : undefined,
      neverExecuted: /never executed/.test(body),
      extra: [],
      warnings: [],
      children: [],
    };
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    if (stack.length) stack[stack.length - 1].node.children.push(node);
    else roots.push(node);
    stack.push({ indent, node });
    last = node;
  }
  return { roots, planningTime, executionTime, triggers };
}

function extraVal(n: PlanNode, key: string) {
  const line = n.extra.find((l) => l.startsWith(key + ":"));
  return line ? line.slice(key.length + 1).trim() : undefined;
}

export function analyze(roots: PlanNode[], w: Warn) {
  for (const r of roots) {
    computeSelf(r);
    walk(r, (n) => {
      const est = n.rows;
      const act = n.actualRows;
      if (est !== undefined && act !== undefined && !n.neverExecuted) {
        const ratio = (Math.max(act, 1) / Math.max(est, 1));
        if (ratio >= 10 || ratio <= 0.1) n.warnings.push(w(ratio > 1 ? "wUnder" : "wOver", { est: est.toLocaleString(), act: act.toLocaleString(), x: (ratio > 1 ? ratio : 1 / ratio).toFixed(0) }));
      }
      const removed = Number((extraVal(n, "Rows Removed by Filter") ?? "0").replace(/[^\d]/g, ""));
      const kept = (n.actualRows ?? 0) * (n.loops ?? 1);
      if (/Seq Scan/.test(n.op) && removed > 1000 && removed > kept * 9) n.warnings.push(w("wSeqFilter", { removed: removed.toLocaleString(), kept: kept.toLocaleString() }));
      else if (/Seq Scan/.test(n.op) && (n.actualRows ?? n.rows ?? 0) * (n.loops ?? 1) > 100000) n.warnings.push(w("wBigSeq", { rows: ((n.actualRows ?? n.rows ?? 0) * (n.loops ?? 1)).toLocaleString() }));
      const sortMethod = extraVal(n, "Sort Method") ?? n.extra.find((l) => /Sort Method:/.test(l));
      if (sortMethod && /external|Disk/i.test(sortMethod + " " + (extraVal(n, "Sort Space Type") ?? ""))) n.warnings.push(w("wSortDisk"));
      const batches = /Batches:\s*(\d+)/.exec(n.extra.join(" ")) ?? (extraVal(n, "Hash Batches") ? [0, extraVal(n, "Hash Batches")] : null);
      if (batches && Number(batches[1]) > 1) n.warnings.push(w("wHashBatches", { n: Number(batches[1]) }));
      const heap = Number(extraVal(n, "Heap Fetches") ?? 0);
      if (/Index Only Scan/.test(n.op) && heap > 1000) n.warnings.push(w("wHeapFetches", { n: heap.toLocaleString() }));
      const jf = Number((extraVal(n, "Rows Removed by Join Filter") ?? "0").replace(/[^\d]/g, ""));
      if (jf > 10000) n.warnings.push(w("wJoinFilter", { n: jf.toLocaleString() }));
      if (/Nested Loop/.test(n.op) && n.children[1] && (n.children[1].loops ?? 0) > 10000) n.warnings.push(w("wNestedLoop", { n: (n.children[1].loops ?? 0).toLocaleString() }));
      const lossy = /Heap Blocks:.*lossy=(\d+)/.exec(n.extra.join(" "));
      if (lossy) n.warnings.push(w("wLossy"));
    });
  }
}

export function parsePgPlan(input: string, w: Warn): PgPlan {
  const s = input.trim();
  let roots: PlanNode[] = [];
  let planningTime: number | undefined;
  let executionTime: number | undefined;
  let triggers: string[] = [];
  if (s.startsWith("[") || s.startsWith("{")) {
    let j = JSON.parse(s);
    if (Array.isArray(j) && Array.isArray(j[0])) j = j[0];
    if (!Array.isArray(j)) j = [j];
    if (j[0] && j[0]["QUERY PLAN"]) j = j[0]["QUERY PLAN"];
    const counter = { n: 0 };
    for (const item of j) {
      const plan = item.Plan ?? item;
      roots.push(fromJson(plan, counter));
      if (item["Planning Time"] !== undefined) planningTime = Number(item["Planning Time"]);
      if (item["Execution Time"] !== undefined) executionTime = Number(item["Execution Time"]);
      for (const tr of item.Triggers ?? []) triggers.push(`Trigger ${tr["Trigger Name"]}: time=${tr.Time} calls=${tr.Calls}`);
    }
  } else {
    ({ roots, planningTime, executionTime, triggers } = fromText(s));
  }
  if (!roots.length) throw new Error("empty");
  analyze(roots, w);
  let hasActual = false;
  roots.forEach((r) => walk(r, (n) => (hasActual ||= n.time !== undefined)));
  return { roots, planningTime, executionTime, totalCost: roots[0].cost, hasActual, triggers };
}
