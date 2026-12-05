// Main-thread client for cas.worker.ts. Each call has a time limit; a stuck worker is replaced.
import type { CasItem, CasOp } from "./cas.worker";

export type { CasItem, CasOp };

type Pending = { res: (v: CasItem[]) => void; rej: (e: Error) => void; timer: number };
let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, Pending>();

function reset(reason: string) {
  worker?.terminate();
  worker = null;
  pending.forEach((p) => {
    clearTimeout(p.timer);
    p.rej(new Error(reason));
  });
  pending.clear();
}

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./cas.worker.ts", import.meta.url));
  worker.onmessage = (e: MessageEvent<{ id: number; items?: CasItem[]; error?: string }>) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    clearTimeout(p.timer);
    if (e.data.error) p.rej(new Error(e.data.error));
    else p.res(e.data.items ?? []);
  };
  worker.onerror = () => reset("worker failed");
  return worker;
}

/** Warm the worker (and its library download) ahead of the first request. */
export function warmCas() {
  try {
    getWorker().postMessage({ id: -1, op: "evaluate", args: ["1"] });
  } catch {}
}

export function cas(op: CasOp, args: (string | number)[], ms = 12000): Promise<CasItem[]> {
  let w: Worker;
  try {
    w = getWorker();
  } catch {
    return Promise.reject(new Error("worker failed"));
  }
  const id = ++seq;
  return new Promise((res, rej) => {
    const timer = window.setTimeout(() => {
      pending.delete(id);
      // The worker may be stuck in a long loop: replace it.
      reset("took too long");
      rej(new Error("took too long"));
    }, ms);
    pending.set(id, { res, rej, timer });
    w.postMessage({ id, op, args });
  });
}

/** Does a CAS result look like a long rational approximation (e.g. 13166920117/134475749)? Then prefer decimals. */
export function isUglyExact(text: string) {
  return /\d{7,}\s*\/\s*\d{7,}/.test(text);
}
