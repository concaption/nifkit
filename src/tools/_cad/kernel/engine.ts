// OpenCascade geometry engine for the CAD tools: pinned files, LGPL notice, and the loader the kernel
// worker uses. The engine (replicad-opencascadejs, LGPL-2.1-only) is fetched as separate, unmodified files
// and never bundled into Nifkit code. replicad itself (MIT) is bundled into the worker chunk.

export const OCCT_PKG = "replicad-opencascadejs@1.2.1";
export const OCCT_BASE_DEFAULT = `https://cdn.jsdelivr.net/npm/${OCCT_PKG}/dist/`;
export const OCCT_FILES = { js: "replicad_single.js", wasm: "replicad_single.wasm" } as const;
/** Decompressed wasm size (progress denominator: fetch streams decompressed bytes). */
export const OCCT_WASM_BYTES = 22_942_327;
/** What jsDelivr actually transfers (brotli). Shown to the user before the download. */
export const OCCT_TRANSFER_BYTES = 5_667_965 + 20_299;

export const LGPL_NOTICE = {
  component: "OpenCascade Technology (via replicad-opencascadejs 1.2.1)",
  licence: "GNU Lesser General Public License v2.1",
  licenceUrl: "https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html",
  source: "https://github.com/sgenoud/replicad/tree/main/packages/replicad-opencascadejs",
  upstream: "https://github.com/Open-Cascade-SAS/OCCT",
  note: "Loaded as separate, unmodified files. You can point Nifkit at your own build of the engine.",
};

/** localStorage key for a user-supplied engine URL (LGPL: the user may swap in their own build). */
export const ENGINE_URL_KEY = "nifkit-cad-engine-url";

export type LoadTimings = { downloadMs: number; compileMs: number; initMs: number; totalMs: number; heapBytes: number };

type OcModule = { wasmMemory?: WebAssembly.Memory } & Record<string, unknown>;
type Factory = (opts: Record<string, unknown>) => Promise<OcModule>;

/**
 * Load the engine inside a worker. Streams the wasm (so the browser can reuse its compiled-code cache on the
 * next visit), reports decompressed bytes for progress, and returns the emscripten module plus timings.
 */
export async function loadEngine(base: string, onProgress: (loaded: number, total: number) => void): Promise<{ oc: OcModule; t: LoadTimings }> {
  const t0 = performance.now();
  const jsUrl = new URL(OCCT_FILES.js, base).href;
  const wasmUrl = new URL(OCCT_FILES.wasm, base).href;
  const [mod, res] = await Promise.all([
    import(/* webpackIgnore: true */ jsUrl) as Promise<{ default: Factory }>,
    fetch(wasmUrl, { mode: "cors", credentials: "omit" }),
  ]);
  if (!res.ok || !res.body) throw new Error(`engine download failed (${res.status})`);
  // Count bytes on a clone; compile from the original response so the compiled-code cache stays eligible.
  const counter = res.clone().body!.getReader();
  let loaded = 0;
  let downloadMs = 0;
  const counted = (async () => {
    for (;;) {
      const { done, value } = await counter.read();
      if (done) break;
      loaded += value.byteLength;
      onProgress(loaded, OCCT_WASM_BYTES);
    }
    downloadMs = performance.now() - t0;
  })();
  const compiled = WebAssembly.compileStreaming(res);
  const [module] = await Promise.all([compiled, counted]);
  const tCompiled = performance.now();
  const oc = await mod.default({
    locateFile: (f: string) => new URL(f, base).href,
    instantiateWasm: (imports: WebAssembly.Imports, ok: (i: WebAssembly.Instance, m: WebAssembly.Module) => void) => {
      WebAssembly.instantiate(module, imports).then((inst) => ok(inst, module));
      return {};
    },
    print: () => {},
    printErr: () => {},
  });
  const t1 = performance.now();
  return {
    oc,
    t: {
      downloadMs,
      compileMs: Math.max(0, tCompiled - t0 - downloadMs), // compile overlaps the download; this is the tail after the last byte
      initMs: t1 - tCompiled,
      totalMs: t1 - t0,
      heapBytes: oc.wasmMemory?.buffer.byteLength ?? 0,
    },
  };
}
