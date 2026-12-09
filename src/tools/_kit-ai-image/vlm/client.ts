// Page side of the chat-with-image worker: promises and callbacks instead of messages.
import type { Device } from "../local";
import type { Turn, VlmId, VlmIn, VlmOut, VlmVariant } from "./model";

type Err = Error & { kind?: string };
type Waiter = { ok: (v: VlmOut) => void; no: (e: Err) => void; onProgress?: (l: number, t: number) => void; onLoading?: () => void; onText?: (s: string) => void };

export class VisionChat {
  private w: Worker;
  private n = 0;
  private wait = new Map<number, Waiter>();

  constructor() {
    this.w = new Worker(new URL("./vlm.worker.ts", import.meta.url), { type: "module" });
    this.w.onmessage = (e: MessageEvent<VlmOut>) => {
      const m = e.data;
      const p = this.wait.get(m.id);
      if (!p) return;
      if (m.type === "download") return p.onProgress?.(m.loaded, m.total);
      if (m.type === "loading") return p.onLoading?.();
      if (m.type === "text") return p.onText?.(m.text);
      this.wait.delete(m.id);
      if (m.type === "error") p.no(Object.assign(new Error(m.message), { kind: m.kind }));
      else p.ok(m);
    };
    this.w.onerror = (e) => {
      for (const p of this.wait.values()) p.no(Object.assign(new Error(e.message || "worker"), { kind: "other" }));
      this.wait.clear();
    };
  }

  private send(msg: VlmIn, w: Omit<Waiter, "ok" | "no">): Promise<VlmOut> {
    return new Promise((ok, no) => {
      this.wait.set((msg as { id: number }).id, { ok, no, ...w });
      this.w.postMessage(msg);
    });
  }

  async load(model: VlmId, variant: VlmVariant, onProgress: (l: number, t: number) => void, onLoading: () => void): Promise<Device> {
    const r = await this.send({ type: "load", id: ++this.n, model, variant }, { onProgress, onLoading });
    return (r as Extract<VlmOut, { type: "ready" }>).device;
  }

  async generate(turns: Turn[], images: { id: string; blob: Blob }[], detail: boolean, maxNew: number, onText: (s: string) => void) {
    const r = await this.send({ type: "generate", id: ++this.n, turns, images, detail, maxNew }, { onText });
    return r as Extract<VlmOut, { type: "done" }>;
  }

  stop() {
    this.w.postMessage({ type: "stop" } satisfies VlmIn);
  }
  pause() {
    this.w.postMessage({ type: "pause" } satisfies VlmIn);
  }
  forget(images: string[]) {
    this.w.postMessage({ type: "forget", images } satisfies VlmIn);
  }
  terminate() {
    this.w.terminate();
    for (const p of this.wait.values()) p.no(Object.assign(new Error("closed"), { kind: "paused" }));
    this.wait.clear();
  }
}
