/// <reference lib="webworker" />
// Resumable, parallel downloads of model files into the browser's private file system (OPFS), used by the
// worker as transformers.js's `fetch` and cache. A file is fetched in 16 MB ranges, 4 at a time; every finished
// range is written straight to disk and noted in a small manifest, so a dropped connection, a pause or a closed
// tab resumes where it stopped instead of starting over. Finished files are served from disk on later visits.
// Layout: <OPFS>/nifkit-models/<repo with / as __>/<file with / as __>(.json manifest)
/* eslint-disable @typescript-eslint/no-explicit-any */

import { ROOT } from "./models";
export { ROOT };
const CHUNK = 16 * 1024 * 1024;
const PARALLEL = 4;
const TRIES = 7;

type Manifest = { url: string; size: number; etag?: string; done: number[]; complete: boolean };
export type Progress = (file: string, loaded: number, total: number) => void;

const safe = (s: string) => s.replace(/[^\w.-]+/g, "__");
/** "https://huggingface.co/<org>/<name>/resolve/<rev>/<path>" -> [repo dir, file name], or null for other hosts. */
export function hfParts(url: string): [string, string] | null {
  const m = url.match(/^https:\/\/huggingface\.co\/([^/]+\/[^/]+)\/resolve\/([^/]+)\/(.+)$/);
  return m ? [safe(m[1]), safe(`${m[2].slice(0, 12)}_${m[3]}`)] : null;
}

async function dirFor(repo: string) {
  const root = await navigator.storage.getDirectory();
  return (await root.getDirectoryHandle(ROOT, { create: true })).getDirectoryHandle(repo, { create: true });
}
async function readJson<T>(dir: FileSystemDirectoryHandle, name: string): Promise<T | null> {
  try {
    return JSON.parse(await (await (await dir.getFileHandle(name)).getFile()).text()) as T;
  } catch {
    return null;
  }
}
async function writeJson(dir: FileSystemDirectoryHandle, name: string, v: unknown) {
  const h = await (await dir.getFileHandle(name, { create: true })).createSyncAccessHandle();
  try {
    const b = new TextEncoder().encode(JSON.stringify(v));
    h.truncate(0);
    h.write(b, { at: 0 });
    h.flush();
  } finally {
    h.close();
  }
}

/** A finished file from disk, or null. */
async function finished(dir: FileSystemDirectoryHandle, name: string): Promise<File | null> {
  const m = await readJson<Manifest>(dir, name + ".json");
  if (!m?.complete) return null;
  try {
    const f = await (await dir.getFileHandle(name)).getFile();
    return f.size === m.size ? f : null;
  } catch {
    return null;
  }
}

/**
 * The finished file for a URL. A request for the unpinned "main" revision (transformers.js probes
 * tokenizer_config.json that way, ignoring the pinned revision) is answered with the same file of any downloaded
 * revision, so a downloaded model loads with no network at all.
 */
export async function cachedFile(url: string): Promise<File | null> {
  const p = hfParts(url);
  if (!p) return null;
  const dir = await dirFor(p[0]);
  const f = await finished(dir, p[1]);
  if (f || !/\/resolve\/main\//.test(url)) return f;
  const tail = p[1].slice(p[1].indexOf("_"));
  for await (const name of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) {
    if (name.endsWith(tail) && name !== p[1]) {
      const g = await finished(dir, name);
      if (g) return g;
    }
  }
  return null;
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((res, rej) => {
    const t = setTimeout(res, ms);
    signal.addEventListener("abort", () => (clearTimeout(t), rej(signal.reason)), { once: true });
  });
const online = (signal: AbortSignal) =>
  navigator.onLine
    ? Promise.resolve()
    : new Promise<void>((res, rej) => {
        const on = () => (self.removeEventListener("online", on), res());
        self.addEventListener("online", on);
        signal.addEventListener("abort", () => (self.removeEventListener("online", on), rej(signal.reason)), { once: true });
      });

/**
 * Download (or finish downloading) one file to disk. Resolves with the finished file. A Web Lock per file keeps two
 * tabs from writing the same file; the second one waits, then finds it finished.
 */
export function download(url: string, signal: AbortSignal, onProgress: Progress): Promise<File> {
  if (!navigator.locks) return downloadNow(url, signal, onProgress);
  return navigator.locks.request(`nifkit-model:${url}`, { signal }, () => downloadNow(url, signal, onProgress)) as unknown as Promise<File>;
}

async function downloadNow(url: string, signal: AbortSignal, onProgress: Progress): Promise<File> {
  const p = hfParts(url)!;
  const [repo, name] = p;
  const dir = await dirFor(repo);
  let m = await readJson<Manifest>(dir, name + ".json");
  const have = await cachedFile(url);
  if (have) return have;

  // The resolve URL redirects to a signed CDN address; reuse it for every range until it stops working.
  let direct = url;
  const get = async (from: number, to: number) => {
    for (let i = 0; ; i++) {
      await online(signal);
      try {
        const r = await fetch(direct, { headers: { Range: `bytes=${from}-${to}` }, signal, cache: "no-store" });
        if (r.status === 206 || (r.status === 200 && from === 0)) {
          if (r.url && r.url !== direct) direct = r.url;
          return r;
        }
        if (direct !== url && (r.status === 403 || r.status === 410 || r.status === 400)) direct = url; // signature expired
        else if (r.status === 404 || r.status === 401) throw Object.assign(new Error(`HTTP ${r.status}`), { fatal: true });
        else throw new Error(`HTTP ${r.status}`);
      } catch (e: any) {
        if (signal.aborted || e?.fatal || i >= TRIES) throw e;
        if (direct !== url) direct = url;
        await sleep(Math.min(30000, 1000 * 2 ** i), signal);
      }
    }
  };

  // Size and version from the first range (a 1-byte probe when resuming, so nothing is fetched twice).
  const probe = !!m?.done.length;
  const first = await get(0, probe ? 0 : CHUNK - 1);
  const size = Number(first.headers.get("content-range")?.match(/\/(\d+)$/)?.[1] ?? first.headers.get("content-length") ?? 0);
  const etag = first.headers.get("etag") ?? undefined;
  if (!m || m.size !== size || (etag && m.etag && m.etag !== etag)) m = { url, size, etag, done: [], complete: false };
  const parts = Math.max(1, Math.ceil(size / CHUNK));
  const done = new Set(m.done);

  const fh = await dir.getFileHandle(name, { create: true });
  const h = await fh.createSyncAccessHandle();
  let loaded = 0;
  for (const i of done) loaded += Math.min(CHUNK, size - i * CHUNK);
  onProgress(name, loaded, size);
  let saving: Promise<void> = Promise.resolve();
  const note = () => {
    // Manifest writes are small; chain them so they never overlap.
    saving = saving.then(() => writeJson(dir, name + ".json", { ...m!, done: [...done] }));
    return saving;
  };
  try {
    if (h.getSize() !== size) h.truncate(size);
    const put = async (i: number, r: Response) => {
      const buf = new Uint8Array(await r.arrayBuffer());
      if (first.status === 200 && buf.byteLength === size) {
        // The server ignored the range: the whole file came in one go.
        h.write(buf, { at: 0 });
        for (let k = 0; k < parts; k++) done.add(k);
        loaded = size;
      } else {
        h.write(buf, { at: i * CHUNK });
        done.add(i);
        loaded += buf.byteLength;
      }
      onProgress(name, loaded, size);
      await note();
    };
    if (!probe && !done.has(0)) await put(0, first);
    else await first.body?.cancel().catch(() => {});
    const queue: number[] = [];
    for (let i = 0; i < parts; i++) if (!done.has(i)) queue.push(i);
    await Promise.all(
      Array.from({ length: Math.min(PARALLEL, queue.length) }, async () => {
        for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
          const from = i * CHUNK;
          await put(i, await get(from, Math.min(size, from + CHUNK) - 1));
        }
      }),
    );
    h.flush();
  } finally {
    h.close();
  }
  await saving;
  m = { ...m, done: [], complete: true };
  await writeJson(dir, name + ".json", m);
  return fh.getFile();
}

/** What transformers.js sees: a fetch that downloads Hugging Face files resumably, and a cache backed by OPFS. */
export function install(T: any, getSignal: () => AbortSignal, onProgress: Progress) {
  const plain = T.env.fetch ?? fetch;
  T.env.fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const range = init?.headers ? new Headers(init.headers).get("Range") : null;
    if (!hfParts(url) || (init?.method && init.method !== "GET")) return plain(input, init);
    if (range) {
      // A size / existence probe (bytes=0-0): answer from disk when the file is there, so loading a downloaded model
      // needs no network round trips (and works offline).
      const f = await cachedFile(url).catch(() => null);
      if (f && /^bytes=0-0$/.test(range)) return new Response(f.slice(0, 1), { status: 206, headers: { "content-range": `bytes 0-0/${f.size}`, "content-length": "1" } });
      return plain(input, init);
    }
    const f = await download(url, getSignal(), onProgress);
    return new Response(f, { status: 200, headers: { "content-length": String(f.size) } });
  };
  T.env.useBrowserCache = false;
  T.env.useCustomCache = true;
  T.env.customCache = {
    async match(key: string | Request) {
      const url = typeof key === "string" ? key : key.url;
      const f = await cachedFile(url).catch(() => null);
      return f ? new Response(f, { status: 200, headers: { "content-length": String(f.size) } }) : undefined;
    },
    async put() {
      // Files are written to disk while they download (see download()); nothing to do here.
    },
  };
}
