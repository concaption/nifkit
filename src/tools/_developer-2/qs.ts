// Query string helpers for pack developer-2.
import type { KV } from "./request";

export function safeDecode(s: string, plus: boolean) {
  const x = plus ? s.replace(/\+/g, " ") : s;
  try {
    return { v: decodeURIComponent(x), bad: false };
  } catch {
    return { v: x, bad: true };
  }
}

/** Raw query part of a URL or query string (no leading ?, no #fragment). */
export function queryOf(input: string) {
  let s = input.trim();
  const hash = s.indexOf("#");
  if (hash >= 0) s = s.slice(0, hash);
  const q = s.indexOf("?");
  if (q >= 0) return s.slice(q + 1);
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return "";
  return s;
}

export type Pair = { key: string; value: string; rawKey: string; rawValue: string; hasEq: boolean; bad: boolean };

export function parsePairs(qs: string, plus: boolean): Pair[] {
  return qs
    .split(/[&;]/)
    .filter((p) => p !== "")
    .map((p) => {
      const eq = p.indexOf("=");
      const rawKey = eq < 0 ? p : p.slice(0, eq);
      const rawValue = eq < 0 ? "" : p.slice(eq + 1);
      const k = safeDecode(rawKey, plus);
      const v = safeDecode(rawValue, plus);
      return { key: k.v, value: v.v, rawKey, rawValue, hasEq: eq >= 0, bad: k.bad || v.bad };
    });
}

export function encodeStrict(s: string) {
  return encodeURIComponent(s).replace(/[!'()*]/g, (ch) => "%" + ch.charCodeAt(0).toString(16).toUpperCase());
}

export function buildQuery(rows: KV[], o: { plus: boolean; strict: boolean; skipEmpty: boolean; sort: boolean; keepBrackets: boolean }) {
  let list = rows.filter((r) => r.on && r.key.trim() !== "");
  if (o.skipEmpty) list = list.filter((r) => r.value !== "");
  if (o.sort) list = [...list].sort((a, b) => a.key.localeCompare(b.key));
  const enc = (s: string, isKey: boolean) => {
    let e = o.strict ? encodeStrict(s) : encodeURIComponent(s);
    if (o.plus) e = e.replace(/%20/g, "+");
    if (isKey && o.keepBrackets) e = e.replace(/%5B/gi, "[").replace(/%5D/gi, "]");
    return e;
  };
  return list.map((r) => `${enc(r.key.trim(), true)}=${enc(r.value, false)}`).join("&");
}

/** a[b][c]=1, a[]=1 style keys into nested objects and arrays. */
export function nest(pairs: { key: string; value: string }[]) {
  const root: Record<string, unknown> = {};
  for (const { key, value } of pairs) {
    const m = key.match(/^([^[\]]+)((?:\[[^[\]]*\])*)$/);
    const path = m ? [m[1], ...[...m[2].matchAll(/\[([^[\]]*)\]/g)].map((x) => x[1])] : [key];
    let cur: Record<string, unknown> | unknown[] = root;
    path.forEach((seg, i) => {
      const last = i === path.length - 1;
      const nextIsArr = !last && (path[i + 1] === "" || /^\d+$/.test(path[i + 1]));
      if (Array.isArray(cur)) {
        const idx = seg === "" ? cur.length : Number(seg);
        if (last) cur[idx] = value;
        else {
          if (cur[idx] === undefined || typeof cur[idx] !== "object") cur[idx] = nextIsArr ? [] : {};
          cur = cur[idx] as Record<string, unknown> | unknown[];
        }
      } else {
        const obj = cur as Record<string, unknown>;
        if (last) {
          if (seg in obj && !m?.[2]) obj[seg] = Array.isArray(obj[seg]) ? [...(obj[seg] as unknown[]), value] : [obj[seg], value];
          else obj[seg] = value;
        } else {
          if (obj[seg] === undefined || typeof obj[seg] !== "object") obj[seg] = nextIsArr ? [] : {};
          cur = obj[seg] as Record<string, unknown> | unknown[];
        }
      }
    });
  }
  return root;
}

export function flat(pairs: { key: string; value: string }[]) {
  const o: Record<string, string | string[]> = {};
  for (const { key, value } of pairs) {
    const cur = o[key];
    o[key] = cur === undefined ? value : Array.isArray(cur) ? [...cur, value] : [cur, value];
  }
  return o;
}
