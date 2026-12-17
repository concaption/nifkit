// Test environment for the CAD kernel (lane A): loads the real OpenCascade engine in Node and lets tests import
// the kernel's TypeScript modules directly. The engine is NOT an npm dependency (LGPL, fetched at runtime in the
// app), so tests fetch the same pinned files from jsDelivr once and cache them in node_modules/.cache.
// Override with NIFKIT_OCCT_DIR=<dir containing replicad_single.js + replicad_single.wasm>.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PKG = "replicad-opencascadejs@1.2.1";
const FILES = ["replicad_single.js", "replicad_single.wasm"];

register("./cad-ts-hooks.mjs", import.meta.url);

async function engineDir() {
  if (process.env.NIFKIT_OCCT_DIR) return process.env.NIFKIT_OCCT_DIR;
  const dir = join(ROOT, "node_modules/.cache/nifkit-occt", PKG);
  for (const f of FILES) {
    const p = join(dir, f);
    if (existsSync(p)) continue;
    mkdirSync(dirname(p), { recursive: true });
    const res = await fetch(`https://cdn.jsdelivr.net/npm/${PKG}/dist/${f}`);
    if (!res.ok) throw new Error(`could not fetch ${f} (${res.status}); set NIFKIT_OCCT_DIR`);
    writeFileSync(p, Buffer.from(await res.arrayBuffer()));
  }
  return dir;
}

let cached;
/** Start the engine once per process and hand it to replicad. Returns the kernel modules under test. */
export async function loadKernel() {
  if (cached) return cached;
  cached = (async () => {
    const dir = await engineDir();
    const factory = (await import(pathToFileURL(join(dir, "replicad_single.js")).href)).default;
    const oc = await factory({ wasmBinary: readFileSync(join(dir, "replicad_single.wasm")), print: () => {}, printErr: () => {} });
    const replicad = await import("replicad");
    replicad.setOC(oc);
    const src = (p) => pathToFileURL(join(ROOT, "src/tools/_cad", p)).href;
    const regen = await import(src("kernel/regen.ts"));
    const io = await import(src("kernel/io.ts"));
    const measure = await import(src("kernel/measure.ts"));
    const tess = await import(src("kernel/tessellate.ts"));
    return { oc, replicad, regen, io, measure, tess };
  })();
  return cached;
}
