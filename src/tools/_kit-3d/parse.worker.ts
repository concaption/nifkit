// Shared 3D kit worker: parses model files and runs the mesh checks off the main thread.
// Messages: { id, op: "parse", format, buffer, name, mtl? } and { id, op: "analyze", model, check? }.
import { computeStats } from "./math";
import { parseStl } from "./parsers/stl";
import { parse3mf } from "./parsers/threemf";
import { parseObj, parsePly } from "./parsers/three-based";
import type { ModelData } from "./types";

type Req =
  | { id: number; op: "parse"; format: string; buffer: ArrayBuffer; name: string; mtl?: string }
  | { id: number; op: "analyze"; model: ModelData; check?: boolean };

function transfers(m: ModelData) {
  const out: ArrayBuffer[] = [];
  for (const p of m.parts) for (const a of [p.position, p.index, p.normal, p.color, p.uv]) if (a && !out.includes(a.buffer as ArrayBuffer)) out.push(a.buffer as ArrayBuffer);
  return out;
}

const parsers: Record<string, (buf: ArrayBuffer, name: string, mtl?: string) => ModelData> = {
  stl: (b, n) => ({ ...parseStl(b, n), up: "z" }),
  "3mf": (b, n) => ({ ...parse3mf(b, n), up: "z" }),
  ply: (b, n) => ({ ...parsePly(b, n), up: "z" }),
  obj: (b, n, mtl) => ({ ...parseObj(new TextDecoder().decode(b), n, mtl), up: "y" }),
};

self.onmessage = (e: MessageEvent<Req>) => {
  const r = e.data;
  try {
    if (r.op === "parse") {
      const fn = parsers[r.format];
      if (!fn) throw new Error("unsupported");
      const model = fn(r.buffer, r.name, r.mtl);
      const stats = computeStats(model);
      (self as unknown as Worker).postMessage({ id: r.id, ok: true, model, stats }, transfers(model));
    } else {
      const stats = computeStats(r.model, { check: r.check !== false });
      (self as unknown as Worker).postMessage({ id: r.id, ok: true, stats });
    }
  } catch (err) {
    (self as unknown as Worker).postMessage({ id: r.id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
