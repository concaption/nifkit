/// <reference lib="webworker" />
// Kernel worker: owns the OpenCascade engine and replicad. The page never touches geometry directly.
import * as replicad from "replicad";
import { loadEngine, OCCT_BASE_DEFAULT, type LoadTimings } from "./engine";
import type { BenchResult, KernelIn, KernelOut } from "./protocol";

const post = (m: KernelOut) => (self as unknown as Worker).postMessage(m);
let heap = () => 0;
let ready: Promise<LoadTimings> | null = null;

/** A ~200-face part: plate with an n x n grid of bosses, rims filleted. Mirrors a typical regen load. */
function part200(n = 8) {
  const t0 = performance.now();
  const plate = replicad.makeBaseBox(10 * n + 10, 10 * n + 10, 6);
  const bosses = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) bosses.push(replicad.makeCylinder(3, 6, [10 * i - 5 * (n - 1), 10 * j - 5 * (n - 1), 6]));
  // makeCompound is typed AnyShape; a compound of solids is a valid boolean tool.
  const fused = plate.fuse(replicad.makeCompound(bosses) as Parameters<typeof plate.fuse>[0]);
  const t1 = performance.now();
  const shape = fused.fillet(0.8, (e) => e.inPlane("XY", 12));
  const t2 = performance.now();
  return { shape, faces: [...shape.faces].length, fuseMs: t1 - t0, filletMs: t2 - t1 };
}

async function bench(): Promise<BenchResult> {
  const heapAfterLoad = heap();
  const a = performance.now();
  const box = replicad.makeBaseBox(30, 20, 10).fillet(2);
  const filletMs = performance.now() - a;
  const step = box.blobSTEP();
  const smoke = { filletMs, stepBytes: step.size, volume: replicad.measureVolume(box) };
  const p1 = part200();
  const p2 = part200(); // regen: same inputs again (warm allocator, warm caches)
  const m0 = performance.now();
  const mesh = p2.shape.mesh({ tolerance: 0.05, angularTolerance: 0.3 });
  const meshMs = performance.now() - m0;
  return {
    smoke,
    part: { faces: p1.faces, fuseMs: p1.fuseMs, filletMs: p1.filletMs, regenFuseMs: p2.fuseMs, regenFilletMs: p2.filletMs, meshMs, triangles: mesh.triangles.length / 3 },
    heapAfterLoad,
    heapAfterPart: heap(),
  };
}

self.onmessage = async (e: MessageEvent<KernelIn>) => {
  const m = e.data;
  try {
    if (m.type === "load") {
      if (!ready) {
        ready = (async () => {
          const { oc, t } = await loadEngine(m.base || OCCT_BASE_DEFAULT, (loaded, total) => post({ id: m.id, type: "progress", loaded, total }));
          replicad.setOC(oc as never);
          heap = () => oc.wasmMemory?.buffer.byteLength ?? 0;
          return t;
        })();
      }
      post({ id: m.id, type: "ready", t: await ready });
    } else if (m.type === "bench") {
      await ready;
      post({ id: m.id, type: "bench", r: await bench() });
    } else {
      // Phase 1 ops (regen, tessellate, describe, resolve, measure, export, import, reset): lane A implements.
      post({ id: m.id, type: "error", message: `kernel op "${m.type}" is not implemented yet`, code: "not-implemented" });
    }
  } catch (err) {
    ready = null;
    post({ id: m.id, type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
