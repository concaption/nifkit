/// <reference lib="webworker" />
// One stage of a local image pipeline: download files, read a tokenizer, decode embedding rows, or hold ONE
// ONNX Runtime session and run it. The page starts a fresh worker for every stage (prompt, denoise, decode) and
// terminates it afterwards: ONNX Runtime's WebGPU backend does not give GPU memory back when a session is
// released, and ending the worker is what frees the device. Files come from the shared resumable OPFS downloader.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { cachedFile, download, hfParts, ROOT } from "../_open-model/resumable";
import { TF_URL } from "../_open-model/models";
import { ORT_URL } from "./models";
import { fromHalfArray, toHalfArray } from "./math";
import { clipIds, clipTokenizer, dequantRows, GEMMA } from "./text";
import { fromHalf } from "./math";

export type Dtype = "float32" | "float16" | "int64";
export type Feed = { t: Dtype; d: Float32Array | BigInt64Array; s: number[] };
export type StageIn =
  | { type: "status"; urls: string[] }
  | { type: "download"; files: [string, number][] }
  | { type: "remove"; urls: string[] }
  | { type: "abort" }
  | { type: "tokenize"; kind: "gemma" | "qwen2"; json: string; config: string; texts: string[]; maxLen?: number; pad?: boolean }
  | { type: "clip"; vocab: string; merges: string; text: string }
  | { type: "embed"; q: string; s: string; ids: number[] }
  | { type: "session"; model: string; external?: { path: string; url: string }[] }
  | { type: "run"; id: number; feeds: Record<string, Feed> };
export type StageOut =
  | { type: "status"; have: boolean[] }
  | { type: "progress"; loaded: number; total: number; bps: number }
  | { type: "downloaded" }
  | { type: "removed" }
  | { type: "tokens"; ids: number[][]; mask: number[][] }
  | { type: "embedded"; data: Float32Array }
  | { type: "ready" }
  | { type: "out"; id: number; outs: Record<string, { d: Float32Array; s: number[] }> }
  | { type: "error"; kind: "network" | "memory" | "space" | "gpu" | "aborted" | "missing" | "other"; message: string };

const post = (m: StageOut, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

let dl = new AbortController();
let ort: any = null;
let session: any = null;

/** A finished file, downloading it first if needed (the page downloads models up front, so this is a re-check). */
async function file(url: string): Promise<File> {
  const f = await cachedFile(url);
  if (f) return f;
  return download(url, dl.signal, () => {});
}

async function runtime() {
  if (!ort) {
    ort = await import(/* webpackIgnore: true */ ORT_URL as string);
    ort.env.wasm.wasmPaths = ORT_URL.slice(0, ORT_URL.lastIndexOf("/") + 1);
    ort.env.logLevel = "error";
  }
  return ort;
}

let T: any = null;
async function tf() {
  if (!T) {
    T = await import(/* webpackIgnore: true */ TF_URL as string);
    T.env.allowLocalModels = false;
    T.env.allowRemoteModels = false;
  }
  return T;
}

async function downloadAll(files: [string, number][]) {
  const total = files.reduce((a, [, s]) => a + s, 0);
  const got = new Map<string, number>();
  let last = 0;
  let speed = { t: performance.now(), bytes: 0, bps: 0 };
  const report = () => {
    const loaded = [...got.values()].reduce((a, b) => a + b, 0);
    const now = performance.now();
    if (now - speed.t > 1000) {
      const bps = ((loaded - speed.bytes) * 1000) / (now - speed.t);
      speed = { t: now, bytes: loaded, bps: speed.bps ? speed.bps * 0.6 + bps * 0.4 : bps };
    }
    if (now - last > 200 || loaded >= total) {
      last = now;
      post({ type: "progress", loaded, total, bps: speed.bps });
    }
  };
  // Small files first, then the big ones two at a time (each is itself fetched in 4 parallel ranges).
  const queue = files.slice().sort((a, b) => a[1] - b[1]);
  for (const [u, s] of queue) if (await cachedFile(u).catch(() => null)) got.set(u, s);
  report();
  const todo = queue.filter(([u]) => !got.has(u));
  await Promise.all(
    Array.from({ length: Math.min(2, todo.length) }, async () => {
      for (let f = todo.shift(); f; f = todo.shift()) {
        const [u] = f;
        await download(u, dl.signal, (_n, l) => {
          got.set(u, l);
          report();
        });
      }
    }),
  );
}

async function removeAll(urls: string[]) {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle(ROOT, { create: true });
  for (const u of urls) {
    const p = hfParts(u);
    if (!p) continue;
    try {
      const dir = await root.getDirectoryHandle(p[0]);
      await dir.removeEntry(p[1]).catch(() => {});
      await dir.removeEntry(p[1] + ".json").catch(() => {});
    } catch {
      // Nothing stored for this repo.
    }
  }
}

function toOrt(o: any, f: Feed) {
  if (f.t === "float16") return new o.Tensor("float16", toHalfArray(f.d as Float32Array), f.s);
  return new o.Tensor(f.t, f.d, f.s);
}
function fromOrt(t: any): Float32Array {
  const d = t.data;
  if (t.type === "float16") return d instanceof Uint16Array ? fromHalfArray(d) : Float32Array.from(d as ArrayLike<number>);
  return d instanceof Float32Array ? new Float32Array(d) : Float32Array.from(d as ArrayLike<number>);
}

function kindOf(e: any): Extract<StageOut, { type: "error" }>["kind"] {
  if (e?.name === "AbortError") return "aborted";
  if (e?.kind) return e.kind;
  const m = String(e?.message ?? e);
  if (/quota/i.test(m)) return "space";
  if (/memory|allocation|RangeError|out of bounds|OOM/i.test(m)) return "memory";
  if (/webgpu|device (was )?lost|GPUDevice|shader/i.test(m)) return "gpu";
  if (/fetch|network|HTTP|Failed to/i.test(m)) return "network";
  return "other";
}

self.onmessage = async (ev: MessageEvent<StageIn>) => {
  const m = ev.data;
  try {
    if (m.type === "abort") {
      dl.abort();
      dl = new AbortController();
    } else if (m.type === "status") {
      post({ type: "status", have: await Promise.all(m.urls.map((u) => cachedFile(u).then((f) => !!f).catch(() => false))) });
    } else if (m.type === "download") {
      await downloadAll(m.files);
      post({ type: "downloaded" });
    } else if (m.type === "remove") {
      await removeAll(m.urls);
      post({ type: "removed" });
    } else if (m.type === "tokenize") {
      const T = await tf();
      const json = JSON.parse(await (await file(m.json)).text());
      const config = JSON.parse(await (await file(m.config)).text());
      const Cls = m.kind === "gemma" ? T.GemmaTokenizer : T.Qwen2Tokenizer;
      const tok = new Cls(json, config);
      const ids: number[][] = [];
      const mask: number[][] = [];
      for (const text of m.texts) {
        const r = tok(text, { add_special_tokens: true, truncation: !!m.maxLen, max_length: m.maxLen, padding: m.pad ? "max_length" : false });
        ids.push(Array.from(r.input_ids.data as ArrayLike<bigint>, Number));
        mask.push(Array.from(r.attention_mask.data as ArrayLike<bigint>, Number));
      }
      post({ type: "tokens", ids, mask });
    } else if (m.type === "clip") {
      const vocab = JSON.parse(await (await file(m.vocab)).text());
      const merges = await (await file(m.merges)).text();
      const ids = clipIds(clipTokenizer(vocab, merges), m.text);
      post({ type: "tokens", ids: [ids], mask: [ids.map(() => 1)] });
    } else if (m.type === "embed") {
      const qf = await file(m.q);
      const sf = await file(m.s);
      const rb = GEMMA.dim / 2;
      const sb = (GEMMA.dim / GEMMA.block) * 2;
      const q = new Uint8Array(m.ids.length * rb);
      const s = new Uint16Array(m.ids.length * (sb / 2));
      for (let i = 0; i < m.ids.length; i++) {
        const id = m.ids[i];
        q.set(new Uint8Array(await qf.slice(id * rb, (id + 1) * rb).arrayBuffer()), i * rb);
        s.set(new Uint16Array(await sf.slice(id * sb, (id + 1) * sb).arrayBuffer()), (i * sb) / 2);
      }
      const data = dequantRows(q, s, m.ids.length, GEMMA.dim, GEMMA.block, fromHalf);
      post({ type: "embedded", data }, [data.buffer]);
    } else if (m.type === "session") {
      const o = await runtime();
      const model = new Uint8Array(await (await file(m.model)).arrayBuffer());
      const externalData = m.external ? await Promise.all(m.external.map(async (e) => ({ path: e.path, data: new Uint8Array(await (await file(e.url)).arrayBuffer()) }))) : undefined;
      session = await o.InferenceSession.create(model, { executionProviders: ["webgpu"], graphOptimizationLevel: "all", ...(externalData ? { externalData } : {}) });
      post({ type: "ready" });
    } else if (m.type === "run") {
      if (!session) throw new Error("no session");
      const o = await runtime();
      const feeds: Record<string, any> = {};
      for (const [k, f] of Object.entries(m.feeds)) feeds[k] = toOrt(o, f);
      const res = await session.run(feeds);
      const outs: Record<string, { d: Float32Array; s: number[] }> = {};
      const transfer: Transferable[] = [];
      for (const k of session.outputNames as string[]) {
        const t = res[k];
        const d = fromOrt(t);
        outs[k] = { d, s: Array.from(t.dims as number[]) };
        transfer.push(d.buffer);
        t.dispose?.();
      }
      for (const t of Object.values(feeds)) t.dispose?.();
      post({ type: "out", id: m.id, outs }, transfer);
    }
  } catch (e: any) {
    post({ type: "error", kind: kindOf(e), message: String(e?.message ?? e) });
  }
};
