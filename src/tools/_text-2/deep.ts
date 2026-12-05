// Deep, key-order-insensitive comparison of parsed data (YAML/JSON-like), producing path-level changes.
import type { Change } from "./ui";

export function show(v: unknown): string {
  if (v === undefined) return "";
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "string") return JSON.stringify(v);
  try {
    const s = JSON.stringify(v);
    return s.length > 300 ? s.slice(0, 300) + "..." : s;
  } catch {
    return String(v);
  }
}

function canon(v: unknown): string {
  if (v instanceof Date) return "D" + v.toISOString();
  if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return "{" + Object.keys(o).sort().map((k) => JSON.stringify(k) + ":" + canon(o[k])).join(",") + "}";
  }
  return typeof v + ":" + String(v);
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date);
const key = (path: string, k: string) => (/^[A-Za-z_$][\w$-]*$/.test(k) ? (path ? `${path}.${k}` : k) : `${path}[${JSON.stringify(k)}]`);

export function deepDiff(a: unknown, b: unknown, opts: { arrayOrder?: boolean; typeNote?: string } = {}, path = "", out: Change[] = []): Change[] {
  if (isObj(a) && isObj(b)) {
    for (const k of Object.keys(a)) {
      if (!(k in b)) out.push({ k: "del", path: key(path, k), a: show(a[k]) });
      else deepDiff(a[k], b[k], opts, key(path, k), out);
    }
    for (const k of Object.keys(b)) if (!(k in a)) out.push({ k: "add", path: key(path, k), b: show(b[k]) });
    return out;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (opts.arrayOrder === false) {
      // multiset compare
      const ca = new Map<string, unknown[]>();
      for (const x of a) {
        const k = canon(x);
        ca.set(k, [...(ca.get(k) ?? []), x]);
      }
      const added: unknown[] = [];
      for (const x of b) {
        const k = canon(x);
        const l = ca.get(k);
        if (l?.length) l.pop();
        else added.push(x);
      }
      for (const l of ca.values()) for (const x of l) out.push({ k: "del", path: `${path}[]`, a: show(x) });
      for (const x of added) out.push({ k: "add", path: `${path}[]`, b: show(x) });
      return out;
    }
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i++) {
      const p = `${path}[${i}]`;
      if (i >= a.length) out.push({ k: "add", path: p, b: show(b[i]) });
      else if (i >= b.length) out.push({ k: "del", path: p, a: show(a[i]) });
      else deepDiff(a[i], b[i], opts, p, out);
    }
    return out;
  }
  if (canon(a) !== canon(b)) {
    const ta = a === null ? "null" : Array.isArray(a) ? "array" : typeof a;
    const tb = b === null ? "null" : Array.isArray(b) ? "array" : typeof b;
    out.push({ k: "chg", path: path || "(root)", a: show(a), b: show(b), note: ta !== tb && opts.typeNote ? `${opts.typeNote}: ${ta} -> ${tb}` : undefined });
  }
  return out;
}
