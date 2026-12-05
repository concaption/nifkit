// Symbolic algebra off the main thread (nerdamer-prime), so a hard integral never freezes the page.
// Messages: { id, op, args } -> { id, items } | { id, error }.
/* eslint-disable @typescript-eslint/no-explicit-any */
export type CasOp = "simplify" | "expand" | "factor" | "diff" | "integrate" | "defint" | "limit" | "solve" | "system" | "evaluate";
export type CasItem = { text: string; tex: string; decimal?: string; unevaluated?: boolean };
type Msg = { id: number; op: CasOp; args: (string | number)[] };

const ctx = self as unknown as { onmessage: ((e: MessageEvent<Msg>) => void) | null; postMessage: (m: unknown) => void };
let nerd: any = null;

function item(e: any): CasItem {
  const text = e.toString();
  let tex = "";
  try {
    tex = e.toTeX();
  } catch {}
  let decimal: string | undefined;
  try {
    const d = e.evaluate().text("decimals", 16);
    if (d && d !== text && !/[a-df-hj-z]/i.test(d.replace(/\bi\b/g, ""))) decimal = d;
  } catch {}
  return { text, tex, decimal, unevaluated: /\b(integrate|limit|defint)\(/.test(text) };
}

ctx.onmessage = async (e) => {
  const { id, op, args } = e.data;
  try {
    if (!nerd) nerd = (await import("nerdamer-prime")).default;
    const n = nerd;
    const s = (i: number) => String(args[i]);
    let items: CasItem[];
    switch (op) {
      case "simplify":
        items = [item(n(`simplify(${s(0)})`))];
        break;
      case "expand":
        items = [item(n(`expand(${s(0)})`))];
        break;
      case "factor":
        items = [item(n(`factor(${s(0)})`))];
        break;
      case "diff":
        items = [item(n.diff(s(0), s(1), Number(args[2]) || 1))];
        break;
      case "integrate":
        items = [item(n(`integrate(${s(0)}, ${s(1)})`))];
        break;
      case "defint":
        items = [item(n(`defint(${s(0)}, ${s(2)}, ${s(3)}, ${s(1)})`))];
        break;
      case "limit":
        items = [item(n(`limit(${s(0)}, ${s(1)}, ${s(2)})`))];
        break;
      case "evaluate":
        items = [item(n(s(0)))];
        break;
      case "solve": {
        const r = n.solve(s(0), s(1));
        const els: any[] = r?.symbol?.elements ?? [];
        items = els.map((x) => item(n(x.toString())));
        break;
      }
      case "system": {
        const eqs = s(0).split("\n").map((x) => x.trim()).filter(Boolean);
        const r = n.solveEquations(eqs);
        items = [];
        if (Array.isArray(r)) {
          for (const pair of r as any[]) {
            if (Array.isArray(pair)) {
              const v = n(String(pair[1]));
              const it = item(v);
              items.push({ ...it, text: `${pair[0]} = ${it.text}`, tex: `${pair[0]} = ${it.tex}` });
            }
          }
        }
        break;
      }
      default:
        throw new Error("unknown op");
    }
    ctx.postMessage({ id, items });
  } catch (err) {
    ctx.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
