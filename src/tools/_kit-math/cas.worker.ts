// Fallback CAS for inputs the step engine does not cover (roots of variables, trig, logs, non-linear systems).
// nerdamer-prime (MIT), loaded on first use, off the main thread. Messages: { id, op, expr, v } -> { id, tex, text } | { id, error }.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Msg = { id: number; op: "simplify" | "expand" | "factor" | "solve" | "system"; expr: string; v?: string };
const ctx = self as unknown as { onmessage: ((e: MessageEvent<Msg>) => void) | null; postMessage: (m: unknown) => void };
let nerd: any = null;

const tex = (e: any) => {
  try {
    return e.toTeX();
  } catch {
    return "";
  }
};

ctx.onmessage = async (e) => {
  const { id, op, expr, v } = e.data;
  try {
    if (!nerd) {
      nerd = (await import("nerdamer-prime")).default;
    }
    const n = nerd;
    if (op === "solve") {
      const r = n.solve(expr, v || "x");
      const els: any[] = r?.symbol?.elements ?? [];
      const items = els.map((x) => n(x.toString()));
      const name = v || "x";
      ctx.postMessage({
        id,
        tex: items.length ? items.map((x) => `${name} = ${tex(x)}`).join(",\\quad ") : "\\varnothing",
        text: items.map((x) => `${name} = ${x.toString()}`).join(", "),
        decimals: items.map((x) => {
          try {
            return x.evaluate().text("decimals", 10);
          } catch {
            return "";
          }
        }),
      });
      return;
    }
    if (op === "system") {
      const eqs = expr.split(/[\n;]/).map((x) => x.trim()).filter(Boolean);
      const r = n.solveEquations(eqs);
      const pairs: [string, any][] = Array.isArray(r) ? (r as any[]).filter(Array.isArray).map((p) => [String(p[0]), n(String(p[1]))]) : [];
      ctx.postMessage({ id, tex: pairs.length ? pairs.map(([k, x]) => `${k} = ${tex(x)}`).join(",\\quad ") : "\\varnothing", text: pairs.map(([k, x]) => `${k} = ${x.toString()}`).join(", ") });
      return;
    }
    const r = n(`${op}(${expr})`);
    let dec = "";
    try {
      const d = r.evaluate().text("decimals", 12);
      if (d !== r.toString() && !/[a-z]/i.test(d)) dec = d;
    } catch {}
    ctx.postMessage({ id, tex: tex(r), text: r.toString(), decimals: dec ? [dec] : [] });
  } catch (err) {
    ctx.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
