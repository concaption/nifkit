/// <reference lib="webworker" />
// Runs 1-bit GGUF models (PrismML Bonsai 27B) with bitgpu, a WebGPU runtime for 1-bit and ternary LLMs (MIT,
// https://github.com/stfurkan/bitgpu), loaded from jsDelivr at a pinned version. Same message protocol as
// llm.worker.ts, so the page side (client.ts) treats both engines alike.
// The 3.8 GB weights download resumably into OPFS (resumable.ts) and then stream from disk straight into GPU
// buffers, so the file never sits in memory whole. bitgpu's manifest and lookup tables (small, from its GitHub
// release) and the tokenizer files are kept too, so a downloaded model loads with no network. WebGPU only.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { BITGPU, modelById, ROOT } from "./models";
import { download } from "./resumable";
import type { LlmIn, LlmOut, Msg } from "./llm.worker";

const post = (m: LlmOut) => (self as unknown as Worker).postMessage(m);
const SMALL_CACHE = "nifkit-bitgpu";

let lib: { createEngine: any; createChat: any; WebGPUUnavailableError: any; GpuOutOfMemoryError: any } | null = null;
let cur: { key: string; p: Promise<{ engine: any; chat: any }> } | null = null;
let dl = new AbortController();
let gen: AbortController | null = null;
let progressId = 0;
const files = new Map<string, { loaded: number; total: number }>();
let speed = { t: 0, bytes: 0, bps: 0, last: 0 };

function onProgress(file: string, loaded: number, total: number) {
  files.set(file, { loaded, total });
  let a = 0,
    b = 0;
  for (const v of files.values()) {
    a += v.loaded;
    b += v.total;
  }
  const now = performance.now();
  if (!speed.t) speed = { t: now, bytes: a, bps: 0, last: 0 };
  else if (now - speed.t > 1000) {
    const bps = ((a - speed.bytes) * 1000) / (now - speed.t);
    speed = { t: now, bytes: a, bps: speed.bps ? speed.bps * 0.6 + bps * 0.4 : bps, last: speed.last };
  }
  if (now - speed.last > 200 || a === b) {
    speed.last = now;
    post({ id: progressId, type: "download", loaded: a, total: b, bps: speed.bps });
  }
}

async function runtime() {
  if (!lib) {
    const [e, c] = await Promise.all([import(/* webpackIgnore: true */ BITGPU.engineUrl as string), import(/* webpackIgnore: true */ BITGPU.chatUrl as string)]);
    lib = { createEngine: e.createEngine, WebGPUUnavailableError: e.WebGPUUnavailableError, GpuOutOfMemoryError: e.GpuOutOfMemoryError, createChat: c.createChat };
  }
  return lib;
}

/** A small pinned file (manifest, lookup tables) from the network once, then from Cache Storage. */
async function small(url: string): Promise<Response> {
  const cache = await caches.open(SMALL_CACHE);
  const hit = await cache.match(url);
  if (hit) return hit;
  const r = await fetch(url, { signal: dl.signal });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
  await cache.put(url, r.clone());
  return r;
}

/** bitgpu's files for a model repo. */
function filesFor(repo: string) {
  const hit = Object.entries(BITGPU.models).find(([mid]) => modelById(mid)?.repo === repo);
  if (!hit) throw new Error(`no bitgpu files for ${repo}`);
  return hit[1];
}

/** A pinned Hugging Face file, downloaded resumably into OPFS (or read from there). */
const hfFile = (repo: string, rev: string, path: string) => download(`https://huggingface.co/${repo}/resolve/${rev}/${path}`, dl.signal, onProgress);

function load(id: number, t: { repo: string; rev: string; dtype: string }) {
  const key = `${t.repo}|${t.rev}`;
  progressId = id;
  if (cur?.key === key) return cur.p;
  const prev = cur;
  cur = {
    key,
    p: (async () => {
      if (prev) await prev.p.then((m) => m.engine.dispose?.()).catch(() => {});
      const f = filesFor(t.repo);
      files.clear();
      speed = { t: 0, bytes: 0, bps: 0, last: 0 };
      if (dl.signal.aborted) dl = new AbortController();
      // Weights first (the long part, with progress), then the small files.
      const data = await hfFile(t.repo, t.rev, f.data);
      const [tokJson, tokCfg] = await Promise.all([hfFile(f.tokRepo, f.tokRev, "tokenizer.json"), hfFile(f.tokRepo, f.tokRev, "tokenizer_config.json")]);
      const [manifest, aux] = await Promise.all([small(f.manifestUrl).then((r) => r.json()), small(f.auxUrl).then((r) => r.arrayBuffer())]);
      post({ id, type: "loading", step: "memory" });
      const L = await runtime();
      const engine = await L.createEngine({
        manifest,
        aux,
        dataUrl: `https://huggingface.co/${t.repo}/resolve/${t.rev}/${f.data}`,
        // Stream the weights from disk into GPU buffers; nothing is fetched again.
        fetchStream: async () => data.stream(),
        kvCache: "q8",
        // The 1-bit hybrid 27B has no integer kernels; f16 activations (falls back to f32 without shader-f16).
        activation: "f16",
        maxSeqLen: 4096,
        onProgress: (p: { phase: string }) => p.phase === "pipelines" && post({ id, type: "loading", step: "warmup" }),
        onDeviceLost: () => {
          if (cur?.key === key) cur = null;
        },
      });
      const chat = await L.createChat(engine, { tokenizer: { json: JSON.parse(await tokJson.text()), config: JSON.parse(await tokCfg.text()) } });
      // Mark the model as fully downloaded for this device type (read by the page to skip the download button).
      const root = await navigator.storage.getDirectory();
      const dir = await (await root.getDirectoryHandle(ROOT, { create: true })).getDirectoryHandle(t.repo.replace(/[^\w.-]+/g, "__"), { create: true });
      const h = await (await dir.getFileHandle(`ready-${t.rev.slice(0, 12)}-${t.dtype}`, { create: true })).createSyncAccessHandle();
      h.close();
      return { engine, chat };
    })(),
  };
  const mine = cur;
  mine.p.catch(() => {
    if (cur === mine) cur = null;
  });
  return mine.p;
}

function errKind(e: unknown): Extract<LlmOut, { type: "error" }>["kind"] {
  const m = String((e as Error)?.message ?? e);
  const name = String((e as Error)?.name ?? "");
  if (dl.signal.aborted && /abort/i.test(m + name)) return "paused";
  if (/QuotaExceeded|quota|no space/i.test(m + name)) return "space";
  if ((lib && e instanceof lib.GpuOutOfMemoryError) || /out of memory|allocation|device (was )?lost|createBuffer|maxBufferSize|maxStorageBufferBindingSize/i.test(m)) return "memory";
  if (/fetch|network|Failed to load|HTTP \d|ERR_/i.test(m)) return "network";
  return "other";
}

/** Keep the system prompt and the latest turns that fit the window (oldest turns go first). */
function trim(chat: any, msgs: Msg[], limit: number): Msg[] | null {
  const sys = msgs.filter((m) => m.role === "system");
  let rest = msgs.filter((m) => m.role !== "system");
  while (rest.length > 1 && chat.countTokens([...sys, ...rest]) > limit) rest = rest.slice(rest[0].role === "user" && rest[1]?.role === "assistant" ? 2 : 1);
  return chat.countTokens([...sys, ...rest]) > limit ? null : [...sys, ...rest];
}

let lastText = 0;
self.onmessage = async (ev: MessageEvent<LlmIn>) => {
  const m = ev.data;
  if (m.type === "stop") return gen?.abort();
  if (m.type === "pause") {
    dl.abort(new DOMException("paused", "AbortError"));
    return;
  }
  if (m.type === "unload") {
    const c = cur;
    cur = null;
    await c?.p.then((x) => x.engine.dispose?.()).catch(() => {});
    return;
  }
  try {
    if (dl.signal.aborted) dl = new AbortController();
    const { chat, engine } = await load(m.id, m);
    post({ id: m.id, type: "ready" });
    if (m.type === "load") return;
    const f = filesFor(m.repo);
    const win = Number(engine.capabilities?.maxSeqLen ?? m.context);
    const room = Math.min(m.maxNew, 2048);
    const msgs = trim(chat, m.messages, win - Math.min(room, 512));
    if (!msgs) return post({ id: m.id, type: "error", kind: "tooLong", message: String(chat.countTokens(m.messages)) });
    let text = "";
    gen = new AbortController();
    const res = await chat.send(msgs, {
      maxTokens: room,
      temperature: Math.max(0, m.temperature),
      topP: f.topP,
      topK: f.topK,
      repetitionPenalty: 1.05,
      think: false,
      signal: gen.signal,
      onOverflow: ({ maxSeqLen }: { maxSeqLen: number }) => trim(chat, msgs, maxSeqLen - 256),
      onText: (d: string) => {
        text += d;
        const now = performance.now();
        if (now - lastText > 60) {
          lastText = now;
          post({ id: m.id, type: "text", text });
        }
      },
    });
    gen = null;
    post({ id: m.id, type: "done", text: res?.text ?? text });
  } catch (e) {
    gen = null;
    post({ id: m.id, type: "error", kind: errKind(e), message: String((e as Error)?.message ?? e).slice(0, 300) });
  }
};
