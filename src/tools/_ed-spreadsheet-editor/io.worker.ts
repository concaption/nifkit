// Off-main-thread file parsing and xlsx/ods writing. Messages: { id, op: "read", name, buf } | { id, op: "write", book, fmt }.
import { readWorkbook, writeWorkbook, type OutFormat } from "./io-core";
import type { BookData } from "./types";

type Msg = { id: number; op: "read"; name: string; buf: ArrayBuffer } | { id: number; op: "write"; book: BookData; fmt: OutFormat };
const ctx = self as unknown as { onmessage: ((e: MessageEvent<Msg>) => void) | null; postMessage: (m: unknown, t?: Transferable[]) => void };

ctx.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.op === "read") ctx.postMessage({ id: m.id, book: await readWorkbook(m.buf, m.name) });
    else {
      const out = await writeWorkbook(m.book, m.fmt);
      const buf = out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
      ctx.postMessage({ id: m.id, buf }, [buf]);
    }
  } catch (err) {
    ctx.postMessage({ id: m.id, error: err instanceof Error ? err.message : String(err) });
  }
};
