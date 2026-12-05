// Main-thread client for io.worker.ts, with a same-thread fallback when workers are unavailable.
import type { OutFormat } from "./io-core";
import type { BookData } from "./types";

type Reply = { id: number; book?: BookData; buf?: ArrayBuffer; error?: string };
let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { res: (r: Reply) => void; rej: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (worker) return worker;
  try {
    worker = new Worker(new URL("./io.worker.ts", import.meta.url));
    worker.onmessage = (e: MessageEvent<Reply>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.error) p.rej(new Error(e.data.error));
      else p.res(e.data);
    };
    worker.onerror = () => {
      pending.forEach((p) => p.rej(new Error("worker")));
      pending.clear();
      worker = null;
    };
  } catch {
    worker = null;
  }
  return worker;
}

function call(msg: Record<string, unknown>, transfer: Transferable[] = []): Promise<Reply> {
  const w = getWorker();
  if (!w) return Promise.reject(new Error("no-worker"));
  const id = ++seq;
  return new Promise((res, rej) => {
    pending.set(id, { res, rej });
    w.postMessage({ ...msg, id }, transfer);
  });
}

export async function readFile(file: File): Promise<BookData> {
  const buf = await file.arrayBuffer();
  try {
    const r = await call({ op: "read", name: file.name, buf }, [buf]);
    return r.book!;
  } catch (e) {
    if ((e as Error).message !== "no-worker" && (e as Error).message !== "worker") throw e;
    const { readWorkbook } = await import("./io-core");
    return readWorkbook(await file.arrayBuffer(), file.name);
  }
}

export async function writeFile(book: BookData, fmt: OutFormat): Promise<Uint8Array> {
  try {
    const r = await call({ op: "write", book, fmt });
    return new Uint8Array(r.buf!);
  } catch (e) {
    if ((e as Error).message !== "no-worker" && (e as Error).message !== "worker") throw e;
    const { writeWorkbook } = await import("./io-core");
    return writeWorkbook(book, fmt);
  }
}
