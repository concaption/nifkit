// Promise wrapper for the fallback CAS worker, with a timeout that kills runaway computations.
export type CasAnswer = { tex: string; text: string; decimals?: string[] };
type Pending = { resolve: (a: CasAnswer) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> };

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, Pending>();

function get(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./cas.worker.ts", import.meta.url));
  worker.onmessage = (e: MessageEvent<{ id: number; error?: string } & CasAnswer>) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    clearTimeout(p.timer);
    if (e.data.error) p.reject(new Error(e.data.error));
    else p.resolve(e.data);
  };
  return worker;
}

export function cas(op: "simplify" | "expand" | "factor" | "solve" | "system", expr: string, v?: string, timeoutMs = 10000): Promise<CasAnswer> {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      worker?.terminate();
      worker = null;
      for (const [, p] of pending) p.reject(new Error("timeout"));
      pending.clear();
      reject(new Error("timeout"));
    }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    get().postMessage({ id, op, expr, v });
  });
}
