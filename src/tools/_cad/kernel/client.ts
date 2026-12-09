// Page side of the kernel worker: promises instead of messages. CONTRACT (day 1): the public methods below are
// what lanes C (viewport), D (store/ui) and E (IO/landings) call. Lane A implements the worker side.
// Cancellation: regen() takes a generation number; a newer regen makes older ones resolve to null (stale).
// stop() terminates and respawns the worker (OCCT calls cannot be interrupted, plan 2.1); the next call reloads
// the engine from the browser's cache.
import type { LoadTimings } from "./engine";
import type { BodyKey, EdgeRef, FaceRef, RefResolution, VertexRef } from "../core/doc/schema";
import type {
  BenchResult, BodyMesh, ExportFormat, ImportFormat, KernelIn, KernelOut, Measure, MeasureResult, MeshQuality, PickDescribe, RegenRequest, RegenResult,
} from "./protocol";

type Wait = { ok: (m: KernelOut) => void; no: (e: Error) => void; onProgress?: (l: number, t: number) => void };
type Req = KernelIn extends infer T ? (T extends { id: number } ? Omit<T, "id"> : never) : never;
type Out<T extends KernelOut["type"]> = Extract<KernelOut, { type: T }>;

export class KernelError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

export class KernelClient {
  private w!: Worker;
  private n = 0;
  private gen = 0;
  private wait = new Map<number, Wait>();
  private base?: string;

  constructor() {
    this.spawn();
  }

  private spawn() {
    this.w = new Worker(new URL("./kernel.worker.ts", import.meta.url), { type: "module" });
    this.w.onmessage = (e: MessageEvent<KernelOut>) => {
      const m = e.data;
      const p = this.wait.get(m.id);
      if (!p) return;
      if (m.type === "progress") return p.onProgress?.(m.loaded, m.total);
      this.wait.delete(m.id);
      if (m.type === "error") p.no(new KernelError(m.message, m.code));
      else p.ok(m);
    };
    this.w.onerror = (e) => {
      for (const p of this.wait.values()) p.no(new KernelError(e.message || "kernel worker failed", "engine"));
      this.wait.clear();
    };
  }

  private ask<T extends KernelOut["type"]>(msg: Req, transfer: Transferable[] = [], onProgress?: (l: number, t: number) => void): Promise<Out<T>> {
    const id = ++this.n;
    return new Promise((ok, no) => {
      this.wait.set(id, { ok: ok as (m: KernelOut) => void, no, onProgress });
      this.w.postMessage({ ...msg, id } as KernelIn, transfer);
    });
  }

  /** Download (first time) and start the engine. Progress counts decompressed bytes (OCCT_WASM_BYTES). */
  async load(onProgress: (l: number, t: number) => void, base?: string): Promise<LoadTimings> {
    this.base = base;
    return (await this.ask<"ready">({ type: "load", base }, [], onProgress)).t;
  }

  async bench(): Promise<BenchResult> {
    return (await this.ask<"bench">({ type: "bench" })).r;
  }

  /** Regenerate from req.fromIndex. Resolves null when a newer regen superseded this one. */
  async regen(req: RegenRequest): Promise<RegenResult | null> {
    const generation = ++this.gen;
    const r = await this.ask<"regen" | "stale">({ type: "regen", generation, req });
    if (r.type === "stale" || generation !== this.gen) return null;
    return r.r;
  }

  async tessellate(body: BodyKey, quality: MeshQuality): Promise<BodyMesh> {
    return (await this.ask<"mesh">({ type: "tessellate", body, quality })).mesh;
  }

  /** Name + signature for a picked face/edge/vertex: turns a GPU pick into a TopoRef. */
  async describe(pick: PickDescribe) {
    const r = await this.ask<"describe">({ type: "describe", pick });
    return { name: r.name, aliases: r.aliases, sig: r.sig };
  }

  async resolve(ref: FaceRef | EdgeRef | VertexRef): Promise<RefResolution> {
    return (await this.ask<"resolve">({ type: "resolve", ref })).res;
  }

  async measure(m: Measure): Promise<MeasureResult> {
    return (await this.ask<"measure">({ type: "measure", m })).r;
  }

  async export(bodies: BodyKey[], format: ExportFormat, tolerance?: number): Promise<Blob> {
    const r = await this.ask<"export">({ type: "export", bodies, format, tolerance });
    return new Blob([r.bytes], { type: r.mime });
  }

  /** The bytes are transferred (the caller's buffer becomes empty). */
  async import(name: string, format: ImportFormat, bytes: ArrayBuffer) {
    const r = await this.ask<"import">({ type: "import", name, format, bytes }, [bytes]);
    return { key: r.key, faces: r.faces, solids: r.solids, bbox: r.bbox };
  }

  async reset(): Promise<void> {
    await this.ask<"ok">({ type: "reset" });
  }

  /** Abort a long OCCT call: kill the worker, fail pending calls, start a fresh one and reload the engine. */
  async stop(onProgress: (l: number, t: number) => void = () => {}): Promise<void> {
    this.w.terminate();
    for (const p of this.wait.values()) p.no(new KernelError("stopped", "engine"));
    this.wait.clear();
    this.gen++;
    this.spawn();
    await this.load(onProgress, this.base);
  }

  dispose() {
    this.w.terminate();
    this.wait.clear();
  }
}
