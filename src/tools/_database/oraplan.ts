// Oracle DBMS_XPLAN.DISPLAY / DISPLAY_CURSOR output parser (BASIC, TYPICAL, ALL, ALLSTATS LAST).
import { computeSelf, walk, type PlanNode } from "./plan";
import type { Warn } from "./pgplan";

export type OraPlan = { roots: PlanNode[]; hasActual: boolean; planHash?: string; notes: string[]; totalCost?: number; elapsed?: number };

/** "14", "1234K", "2M", "1G" -> number. */
function qty(s: string | undefined): number | undefined {
  if (!s) return undefined;
  const m = /^([\d.]+)\s*([KMGTP]?)$/i.exec(s.trim());
  if (!m) return undefined;
  const mult: Record<string, number> = { "": 1, K: 1e3, M: 1e6, G: 1e9, T: 1e12, P: 1e15 };
  return Number(m[1]) * mult[m[2].toUpperCase()];
}

/** "00:00:01" or "00:00:00.12" -> milliseconds. */
function hms(s: string | undefined): number | undefined {
  if (!s) return undefined;
  const m = /^(\d+):(\d+):([\d.]+)$/.exec(s.trim());
  if (!m) return undefined;
  return (Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000;
}

export function parseOraPlan(text: string, w: Warn): OraPlan {
  const lines = text.split(/\r?\n/);
  const hi = lines.findIndex((l) => /\|\s*Id\s*\|/.test(l) && /Operation/.test(l));
  if (hi < 0) throw new Error("no table");
  const headerCells = lines[hi].split("|");
  const names = headerCells.map((h) => h.trim());
  const col = (n: string) => names.findIndex((x) => x.toLowerCase() === n.toLowerCase());
  const iId = col("Id");
  const iOp = col("Operation");
  const iName = col("Name");
  const iRows = col("Rows") >= 0 ? col("Rows") : col("E-Rows");
  const iBytes = col("Bytes") >= 0 ? col("Bytes") : col("E-Bytes");
  const iCost = names.findIndex((x) => /^Cost/i.test(x));
  const iTime = col("Time") >= 0 ? col("Time") : col("E-Time");
  const iARows = col("A-Rows");
  const iATime = col("A-Time");
  const iStarts = col("Starts");
  const iBuffers = col("Buffers");
  const iTemp = names.findIndex((x) => /TempSpc|Used-Tmp/i.test(x));
  const iUsedMem = col("Used-Mem");

  const rows: { id: number; depth: number; node: PlanNode }[] = [];
  let i = hi + 1;
  for (; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*-{5,}\s*$/.test(l)) {
      if (rows.length) break;
      continue;
    }
    if (!l.includes("|")) {
      if (rows.length) break;
      continue;
    }
    const cells = l.split("|");
    const idCell = cells[iId] ?? "";
    const idm = /(\*?)\s*(\d+)/.exec(idCell);
    if (!idm) continue;
    const rawOp = cells[iOp] ?? "";
    const depth = Math.max(0, rawOp.length - rawOp.trimStart().length - 1);
    const cost = /^\s*([\d.]+[KMG]?)/i.exec(cells[iCost] ?? "");
    const extra: string[] = [];
    if (iBytes >= 0 && cells[iBytes]?.trim()) extra.push(`Bytes: ${cells[iBytes].trim()}`);
    if (iBuffers >= 0 && cells[iBuffers]?.trim()) extra.push(`Buffers: ${cells[iBuffers].trim()}`);
    if (iTemp >= 0 && cells[iTemp]?.trim()) extra.push(`Temp: ${cells[iTemp].trim()}`);
    if (iUsedMem >= 0 && cells[iUsedMem]?.trim()) extra.push(`Used memory: ${cells[iUsedMem].trim()}`);
    if (iTime >= 0 && cells[iTime]?.trim()) extra.push(`Estimated time: ${cells[iTime].trim()}`);
    if (iCost >= 0 && /\(\s*\d+\)/.test(cells[iCost] ?? "")) extra.push(`CPU: ${/\((\s*\d+)\)/.exec(cells[iCost])![1].trim()}%`);
    const starts = iStarts >= 0 ? qty(cells[iStarts]) : undefined;
    const node: PlanNode = {
      id: Number(idm[2]),
      op: rawOp.trim(),
      detail: iName >= 0 ? cells[iName]?.trim() || undefined : undefined,
      cost: cost ? qty(cost[1]) : undefined,
      rows: iRows >= 0 ? qty(cells[iRows]) : undefined,
      actualRows: iARows >= 0 ? qty(cells[iARows]) : undefined,
      loops: starts,
      time: iATime >= 0 ? hms(cells[iATime]) : undefined,
      extra,
      warnings: [],
      children: [],
      neverExecuted: starts === 0,
    };
    rows.push({ id: node.id, depth, node });
  }
  if (!rows.length) throw new Error("no rows");
  // Normalise depth (the first row has the minimum indent).
  const minDepth = Math.min(...rows.map((r) => r.depth));
  const roots: PlanNode[] = [];
  const stack: { depth: number; node: PlanNode }[] = [];
  for (const r of rows) {
    const d = r.depth - minDepth;
    while (stack.length && stack[stack.length - 1].depth >= d) stack.pop();
    if (stack.length) stack[stack.length - 1].node.children.push(r.node);
    else roots.push(r.node);
    stack.push({ depth: d, node: r.node });
  }

  // Predicate Information and Note sections.
  const byId = new Map(rows.map((r) => [r.id, r.node]));
  const notes: string[] = [];
  let section = "";
  const preds = new Map<number, string[]>();
  let cur: string[] | undefined;
  for (; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*Predicate Information/i.test(l)) section = "pred";
    else if (/^\s*Note\s*$/i.test(l)) section = "note";
    else if (/^\s*(Column Projection|Query Block Name|Outline Data|Hint Report)/i.test(l)) section = "other";
    else if (/^\s*-+\s*$/.test(l) || !l.trim()) continue;
    else if (section === "pred") {
      const m = /^\s*(\d+)\s*-\s*(.*)$/.exec(l);
      if (m) {
        cur = preds.get(Number(m[1])) ?? [];
        preds.set(Number(m[1]), cur);
        cur.push(m[2].trim());
      } else cur?.push(l.trim());
    } else if (section === "note") notes.push(l.replace(/^\s*-\s*/, "").trim());
  }
  for (const [id, p] of preds) {
    const n = byId.get(id);
    if (n) n.extra = [...p, ...n.extra];
  }

  for (const r of roots) {
    computeSelf(r);
    walk(r, (n) => {
      const op = n.op.toUpperCase();
      if (op.includes("CARTESIAN")) n.warnings.push(w("wCartesian"));
      if (/TABLE ACCESS (STORAGE )?FULL/.test(op) && (n.actualRows ?? n.rows ?? 0) * Math.max(1, n.loops ?? 1) > 100000) n.warnings.push(w("wFullScan", { rows: Math.round(n.actualRows ?? n.rows ?? 0).toLocaleString() }));
      if (/TABLE ACCESS (STORAGE )?FULL/.test(op) && (n.loops ?? 1) > 10) n.warnings.push(w("wFullScanRepeated", { n: n.loops ?? 0 }));
      if (/INDEX FULL SCAN|INDEX SKIP SCAN/.test(op)) n.warnings.push(w("wIndexFull"));
      if (n.rows !== undefined && n.actualRows !== undefined && !n.neverExecuted) {
        const est = n.rows * Math.max(1, n.loops ?? 1);
        const ratio = Math.max(n.actualRows, 1) / Math.max(est, 1);
        if (ratio >= 10 || ratio <= 0.1) n.warnings.push(w(ratio > 1 ? "wUnder" : "wOver", { est: Math.round(est).toLocaleString(), act: Math.round(n.actualRows).toLocaleString(), x: (ratio > 1 ? ratio : 1 / ratio).toFixed(0) }));
      }
      if (n.extra.some((x) => /^Temp:/.test(x))) n.warnings.push(w("wTemp"));
      if (n.extra.some((x) => /filter\(.*(UPPER|LOWER|TO_CHAR|TRUNC|NVL|SUBSTR|INTERNAL_FUNCTION)\(/i.test(x)) && /FULL/.test(op)) n.warnings.push(w("wFunctionFilter"));
    });
  }
  let hasActual = false;
  roots.forEach((r) => walk(r, (n) => (hasActual ||= n.time !== undefined)));
  const planHash = /Plan hash value:\s*(\d+)/.exec(text)?.[1];
  return { roots, hasActual, planHash, notes, totalCost: roots[0].cost, elapsed: roots[0].time };
}
