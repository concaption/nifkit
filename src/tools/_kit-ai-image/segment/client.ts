// Page side of the segment worker: one request at a time per kind, promises instead of messages. A decode asked for
// while another is running replaces the waiting one (hover previews and fast clicking never queue up).
import type { Device } from "../local";
import type { Pt, SegIn, SegModelId, SegOut, Variant } from "./model";

type Decoded = Extract<SegOut, { type: "decoded" }>;
type Err = Error & { kind?: string };

export class Segmenter {
  private w: Worker;
  private n = 0;
  private wait = new Map<number, { ok: (v: SegOut) => void; no: (e: Err) => void; onProgress?: (l: number, t: number) => void; onLoading?: () => void }>();
  private decoding = false;
  private next: { points: Pt[]; box: [number, number, number, number] | null; ok: (v: Decoded | null) => void; no: (e: Err) => void } | null = null;

  constructor() {
    this.w = new Worker(new URL("./segment.worker.ts", import.meta.url), { type: "module" });
    this.w.onmessage = (e: MessageEvent<SegOut>) => {
      const m = e.data;
      const p = this.wait.get(m.id);
      if (!p) return;
      if (m.type === "download") return p.onProgress?.(m.loaded, m.total);
      if (m.type === "loading") return p.onLoading?.();
      this.wait.delete(m.id);
      if (m.type === "error") p.no(Object.assign(new Error(m.message), { kind: m.kind }));
      else p.ok(m);
    };
    this.w.onerror = (e) => {
      for (const p of this.wait.values()) p.no(Object.assign(new Error(e.message || "worker"), { kind: "other" }));
      this.wait.clear();
    };
  }

  private ask(msg: Omit<SegIn, "id"> & { type: Exclude<SegIn["type"], "pause"> }, onProgress?: (l: number, t: number) => void, onLoading?: () => void): Promise<SegOut> {
    const id = ++this.n;
    return new Promise((ok, no) => {
      this.wait.set(id, { ok, no, onProgress, onLoading });
      this.w.postMessage({ ...msg, id });
    });
  }

  async load(model: SegModelId, variant: Variant, onProgress: (l: number, t: number) => void, onLoading: () => void): Promise<Device> {
    const r = await this.ask({ type: "load", model, variant } as never, onProgress, onLoading);
    return (r as Extract<SegOut, { type: "ready" }>).device;
  }

  /** Encode a photo (RGBA, at most ENCODE_MAX on the long side). Resolves with the time it took. */
  async encode(rgba: Uint8ClampedArray, w: number, h: number): Promise<number> {
    const buf = rgba.slice().buffer;
    const id = ++this.n;
    const r = await new Promise<SegOut>((ok, no) => {
      this.wait.set(id, { ok, no });
      this.w.postMessage({ type: "encode", id, w, h, rgba: buf } satisfies SegIn, [buf]);
    });
    return (r as Extract<SegOut, { type: "encoded" }>).ms;
  }

  /** Masks for these prompts, or null when a newer request replaced this one before it ran. */
  decode(points: Pt[], box: [number, number, number, number] | null): Promise<Decoded | null> {
    return new Promise((ok, no) => {
      if (this.decoding) {
        this.next?.ok(null);
        this.next = { points, box, ok, no };
        return;
      }
      this.run(points, box, ok, no);
    });
  }

  private run(points: Pt[], box: [number, number, number, number] | null, ok: (v: Decoded | null) => void, no: (e: Err) => void) {
    this.decoding = true;
    this.ask({ type: "decode", points, box } as never)
      .then((r) => ok(r as Decoded), no)
      .finally(() => {
        this.decoding = false;
        const n = this.next;
        this.next = null;
        if (n) this.run(n.points, n.box, n.ok, n.no);
      });
  }

  pause() {
    this.w.postMessage({ type: "pause" } satisfies SegIn);
  }

  terminate() {
    this.w.terminate();
    for (const p of this.wait.values()) p.no(Object.assign(new Error("closed"), { kind: "paused" }));
    this.wait.clear();
  }
}
