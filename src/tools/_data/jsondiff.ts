// Structural JSON diff. Object key order never matters; array order optionally ignored.
import { deepEq } from "./jsonpath";

export type Change =
  | { op: "add"; path: string[]; value: unknown }
  | { op: "remove"; path: string[]; value: unknown }
  | { op: "change"; path: string[]; from: unknown; to: unknown };

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v);
}

export function diffJson(a: unknown, b: unknown, o: { ignoreArrayOrder?: boolean } = {}): Change[] {
  const out: Change[] = [];
  const walk = (x: unknown, y: unknown, p: string[]) => {
    if (deepEq(x, y)) return;
    const xo = x !== null && typeof x === "object";
    const yo = y !== null && typeof y === "object";
    if (!xo || !yo || Array.isArray(x) !== Array.isArray(y)) {
      out.push({ op: "change", path: p, from: x, to: y });
      return;
    }
    if (Array.isArray(x) && Array.isArray(y)) {
      if (o.ignoreArrayOrder) {
        const pool = new Map<string, number[]>();
        y.forEach((v, i) => {
          const k = stable(v);
          pool.set(k, [...(pool.get(k) ?? []), i]);
        });
        const removed: [number, unknown][] = [];
        x.forEach((v, i) => {
          const list = pool.get(stable(v));
          if (list?.length) list.shift();
          else removed.push([i, v]);
        });
        for (const [i, v] of removed.reverse()) out.push({ op: "remove", path: [...p, String(i)], value: v });
        const added = [...pool.values()].flat().sort((m, n) => m - n);
        for (const i of added) out.push({ op: "add", path: [...p, "-"], value: y[i] });
        return;
      }
      const n = Math.min(x.length, y.length);
      for (let i = 0; i < n; i++) walk(x[i], y[i], [...p, String(i)]);
      for (let i = n; i < y.length; i++) out.push({ op: "add", path: [...p, String(i)], value: y[i] });
      for (let i = x.length - 1; i >= n; i--) out.push({ op: "remove", path: [...p, String(i)], value: x[i] });
      return;
    }
    const xa = x as Record<string, unknown>;
    const ya = y as Record<string, unknown>;
    for (const k of Object.keys(xa)) {
      if (!Object.prototype.hasOwnProperty.call(ya, k)) out.push({ op: "remove", path: [...p, k], value: xa[k] });
      else walk(xa[k], ya[k], [...p, k]);
    }
    for (const k of Object.keys(ya)) if (!Object.prototype.hasOwnProperty.call(xa, k)) out.push({ op: "add", path: [...p, k], value: ya[k] });
  };
  walk(a, b, []);
  return out;
}

export function pointer(path: string[]) {
  return path.length ? "/" + path.map((s) => s.replace(/~/g, "~0").replace(/\//g, "~1")).join("/") : "";
}

export function dotPath(path: string[]) {
  return path.reduce((acc, s) => (/^\d+$/.test(s) || s === "-" ? `${acc}[${s}]` : /^[A-Za-z_$][\w$]*$/.test(s) ? `${acc}.${s}` : `${acc}[${JSON.stringify(s)}]`), "$");
}

export function toPatch(changes: Change[]) {
  return changes.map((c) =>
    c.op === "change" ? { op: "replace", path: pointer(c.path), value: c.to } : c.op === "add" ? { op: "add", path: pointer(c.path), value: c.value } : { op: "remove", path: pointer(c.path) },
  );
}
