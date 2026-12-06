// In-browser LaTeX: SwiftLaTeX's pdfTeX, XeTeX and dvipdfmx compiled to WebAssembly (EPL-2.0 / GPL-2.0 with Classpath
// exception for the glue, AGPL for the SwiftLaTeX builds), loaded on demand. Nothing is bundled into Nifkit:
//   - pdfTeX (worker script ~90 KB + wasm ~1.8 MB): pinned commit of swimmingbrain/texbrain on jsDelivr, raw GitHub
//     as a fallback.
//   - XeTeX (~3.1 MB) + dvipdfmx (~0.8 MB): pinned commit of TeXlyre/texlyre on jsDelivr, raw GitHub as a fallback.
//   - TeX Live files (formats, then each .sty/.cls/font the document asks for): fetched by the engine from a
//     SwiftLaTeX-compatible TeX Live server (texlive.texlyre.org). Only file names go out; the document stays local.
// The worker script is fetched as text, patched (wasm from a blob: URL, TeX Live requests through a cache) and started
// as a blob worker.
//
// Offline: engine files are kept in Cache Storage ("nifkit-tex-engines"); every TeX Live answer (file or "not found")
// is kept in IndexedDB ("nifkit-texlive") by the worker itself and preloaded into the worker when it starts, so a
// document that compiled once compiles again with the network off. This does not depend on the site's service worker.
import { staleKeys } from "../_storage/prune";

export const ENGINE_COMMIT = "34edceddc82a8ff0a592ab62bebf060810b8302d";
export const TEXLYRE_COMMIT = "870994cbea1a1281f02cf202344ef961312be599";
const PDFTEX_SOURCES = [
  `https://cdn.jsdelivr.net/gh/swimmingbrain/texbrain@${ENGINE_COMMIT}/static/swiftlatex/`,
  `https://raw.githubusercontent.com/swimmingbrain/texbrain/${ENGINE_COMMIT}/static/swiftlatex/`,
];
const TEXLYRE_SOURCES = [
  `https://cdn.jsdelivr.net/gh/TeXlyre/texlyre@${TEXLYRE_COMMIT}/public/core/swiftlatex/`,
  `https://raw.githubusercontent.com/TeXlyre/texlyre/${TEXLYRE_COMMIT}/public/core/swiftlatex/`,
];
export const TEXLIVE_URL = "https://texlive.texlyre.org/";
export const ENGINE_BYTES = 1_874_530; // pdfTeX worker + wasm
export const FORMAT_BYTES = 10_360_227; // pdflatex format
export const XETEX_ENGINE_BYTES = 90_170 + 3_073_718 + 77_085 + 700_674; // XeTeX + dvipdfmx, worker + wasm each
export const XETEX_FORMAT_BYTES = 22_791_842;

export type EngineKind = "pdftex" | "xetex";
export const ENGINE_SIZES: Record<EngineKind, { engine: number; format: number }> = {
  pdftex: { engine: ENGINE_BYTES, format: FORMAT_BYTES },
  xetex: { engine: XETEX_ENGINE_BYTES, format: XETEX_FORMAT_BYTES },
};

type Part = { sources: string[]; js: string; wasm: string; bytes: number; prefix: string };
const PARTS = {
  pdftex: { sources: PDFTEX_SOURCES, js: "swiftlatexpdftex.js", wasm: "swiftlatexpdftex.wasm", bytes: ENGINE_BYTES, prefix: "pdftex/" },
  xetex: { sources: TEXLYRE_SOURCES, js: "swiftlatexxetex.js", wasm: "swiftlatexxetex.wasm", bytes: 90_170 + 3_073_718, prefix: "xetex/" },
  dvipdfm: { sources: TEXLYRE_SOURCES, js: "swiftlatexdvipdfm.js", wasm: "swiftlatexdvipdfm.wasm", bytes: 77_085 + 700_674, prefix: "xetex/" },
} satisfies Record<string, Part>;

export type ProjectFile = { path: string; data: string | Uint8Array };
export type CompileResult = { ok: boolean; pdf?: Uint8Array; log: string; passes: number };
type Msg = { cmd?: string; result?: string; log?: string; status?: number; pdf?: ArrayBuffer; nifkit?: string; n?: number };

export class CancelledError extends Error {
  constructor() {
    super("cancelled");
    this.name = "CancelledError";
  }
}

export async function fetchWithProgress(url: string, onBytes: (n: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(url, { mode: "cors" });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    n += value.length;
    onBytes(value.length);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out.buffer;
}

const ENGINE_CACHE = "nifkit-tex-engines";
async function engineCache(): Promise<Cache | null> {
  try {
    return typeof caches === "undefined" ? null : await caches.open(ENGINE_CACHE);
  } catch {
    return null;
  }
}

/** Drop engine files of earlier pinned commits (their URLs differ), so an engine update does not keep two copies. */
async function pruneEngineCache(cache: Cache) {
  try {
    const keep = Object.values(PARTS).flatMap((p) => [p.sources[0] + p.js, p.sources[0] + p.wasm]);
    const have = (await cache.keys()).map((r) => r.url);
    for (const url of staleKeys(have, keep)) await cache.delete(url);
  } catch {
    // ignore
  }
}

/** One engine file: from Cache Storage when we have it, otherwise downloaded (with progress) and kept. */
async function fetchAsset(sources: string[], name: string, onBytes: (n: number) => void) {
  const cache = await engineCache();
  // The key is the first (canonical) URL, so a fallback download still counts as cached next time.
  const key = sources[0] + name;
  if (cache) {
    try {
      const hit = await cache.match(key);
      if (hit) {
        const buf = await hit.arrayBuffer();
        onBytes(buf.byteLength);
        return buf;
      }
    } catch {
      // fall through to the network
    }
  }
  let last: unknown;
  for (const base of sources) {
    try {
      const buf = await fetchWithProgress(base + name, onBytes);
      if (cache) void cache.put(key, new Response(buf.slice(0))).then(() => pruneEngineCache(cache), () => undefined);
      return buf;
    } catch (e) {
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error("download failed");
}

// Runs inside the worker before SwiftLaTeX's glue. Replaces the engine's synchronous TeX Live request with one that
// answers from memory (preloaded from IndexedDB) and records every new answer to IndexedDB.
const PRELUDE = String.raw`(function(){
var DBN="nifkit-texlive",ST="files",mem=new Map(),dbp=null,RX=self.XMLHttpRequest;
function db(){if(!dbp)dbp=new Promise(function(res,rej){var r=indexedDB.open(DBN,1);r.onupgradeneeded=function(){r.result.createObjectStore(ST)};r.onsuccess=function(){var d=r.result;d.onversionchange=function(){d.close();dbp=null};res(d)};r.onerror=function(){dbp=null;rej(r.error)}});return dbp}
function keyOf(u){var i=u.indexOf("://");if(i<0)return u;var p=u.indexOf("/",i+3);return p<0?u:u.slice(p+1)}
var pend=0,flushers=[];function done(){pend--;if(pend<=0){pend=0;var f=flushers;flushers=[];f.forEach(function(x){x()})}}
function save(k,rec){pend++;db().then(function(d){var tx=d.transaction(ST,"readwrite");tx.objectStore(ST).put(rec,k);tx.oncomplete=tx.onerror=tx.onabort=done}).catch(done)}
function T(){this.status=0;this.response=null;this._f=null;this.timeout=0;this.responseType=""}
T.prototype.open=function(m,u){this._u=u;this._k=keyOf(u)};
T.prototype.getResponseHeader=function(h){return /^fileid$/i.test(h)?this._f:null};
T.prototype.send=function(){var h=mem.get(this._k);if(h){this.status=h.s;this.response=h.d;this._f=h.f;return}
var x=new RX();x.open("GET",this._u,false);x.timeout=this.timeout;x.responseType=this.responseType;x.send();
this.status=x.status;this.response=x.response;this._f=x.getResponseHeader("fileid");
if(x.status===200||x.status===301){var rec={s:x.status,f:this._f,d:x.status===200?x.response:null};mem.set(this._k,rec);save(this._k,rec);
if(x.status===200&&x.response)self.postMessage({nifkit:"fetched",n:x.response.byteLength})}};
self.__TexXHR=T;
self.addEventListener("message",function(e){var d=e.data;if(!d||!d.nifkit)return;e.stopImmediatePropagation();
if(d.nifkit==="flush"){if(pend<=0)self.postMessage({nifkit:"flushed"});else flushers.push(function(){self.postMessage({nifkit:"flushed"})});return}
if(d.nifkit==="preload"){db().then(function(h){return new Promise(function(res){var n=0,c=h.transaction(ST).objectStore(ST).openCursor(IDBKeyRange.bound(d.prefix,d.prefix+"￿"));
c.onsuccess=function(){var k=c.result;if(k){if(!mem.has(k.key)){mem.set(k.key,k.value);n++}k.continue()}else res(n)};c.onerror=function(){res(n)}})}).catch(function(){return 0}).then(function(n){self.postMessage({nifkit:"preloaded",n:n})})}});
})();
`;

/** One SwiftLaTeX worker (pdfTeX, XeTeX or dvipdfmx). */
class SwiftWorker {
  private worker: Worker | null = null;
  private wasmUrl: string | null = null;
  private waiters: { res: (m: Msg) => void; rej: (e: Error) => void }[] = [];
  /** Called for each TeX Live file the worker downloads (bytes). */
  onFetched: ((n: number) => void) | null = null;
  ready = false;
  private cached = false;

  constructor(private part: Part) {}

  async load(tick: (n: number) => void) {
    if (this.ready) return;
    const { sources, js, wasm: wasmName, prefix } = this.part;
    const [jsBuf, wasm] = await Promise.all([fetchAsset(sources, js, tick), fetchAsset(sources, wasmName, tick)]);
    let src = new TextDecoder().decode(jsBuf);
    if (!src.includes("var Module={};")) throw new Error("Unexpected engine build");
    src = src.replace("var Module={};", "var Module={locateFile:function(){return self.__wasmUrl}};");
    const patched = src.split('new XMLHttpRequest;xhr.open("GET",remote_url,false)').join('new self.__TexXHR;xhr.open("GET",remote_url,false)');
    const cached = patched !== src;
    this.cached = cached;
    this.wasmUrl = URL.createObjectURL(new Blob([wasm], { type: "application/wasm" }));
    const blobUrl = URL.createObjectURL(new Blob([`self.__wasmUrl=${JSON.stringify(this.wasmUrl)};\n`, cached ? PRELUDE : "", patched], { type: "text/javascript" }));
    const w = new Worker(blobUrl);
    URL.revokeObjectURL(blobUrl);
    this.worker = w;
    w.onmessage = (e: MessageEvent<Msg>) => {
      if (e.data?.nifkit === "fetched") return this.onFetched?.(e.data.n ?? 0);
      this.waiters.shift()?.res(e.data);
    };
    const first = await new Promise<Msg>((res, rej) => {
      this.waiters.push({ res, rej });
      w.onerror = (e) => rej(new Error(e.message || "engine failed to start"));
    });
    w.onerror = null;
    if (first.result !== "ok") throw new Error("engine failed to start");
    if (cached) await this.request({ nifkit: "preload", prefix });
    w.postMessage({ cmd: "settexliveurl", url: TEXLIVE_URL });
    this.ready = true;
  }

  next(): Promise<Msg> {
    return new Promise((res, rej) => this.waiters.push({ res, rej }));
  }

  request(msg: Record<string, unknown>, transfer: Transferable[] = []) {
    if (!this.worker) return Promise.reject(new CancelledError());
    const p = this.next();
    this.worker.postMessage(msg, transfer);
    return p;
  }

  /** Wait until every TeX Live file the worker fetched is written to IndexedDB (the worker cannot commit while it compiles). */
  async flush() {
    if (this.worker && this.cached) await this.request({ nifkit: "flush" });
  }

  post(msg: Record<string, unknown>) {
    this.worker?.postMessage(msg);
  }

  /** Clear the work folder and write every project file into it. */
  async writeProject(files: ProjectFile[], binaryCmd: "writebinaryfile" | "writefile", only?: (f: ProjectFile) => boolean) {
    this.post({ cmd: "flushcache" });
    const list = only ? files.filter(only) : files;
    const dirs = new Set<string>();
    for (const f of list) {
      const parts = f.path.split("/").slice(0, -1);
      for (let i = 1; i <= parts.length; i++) dirs.add(parts.slice(0, i).join("/"));
    }
    for (const d of [...dirs].sort()) await this.request({ cmd: "mkdir", url: d });
    for (const f of list) {
      if (typeof f.data === "string") await this.request({ cmd: "writefile", url: f.path, src: f.data });
      else {
        const copy = f.data.slice().buffer;
        await this.request({ cmd: binaryCmd, url: f.path, src: binaryCmd === "writefile" ? new Uint8Array(copy) : copy }, binaryCmd === "writefile" ? [] : [copy]);
      }
    }
  }

  terminate() {
    this.worker?.terminate();
    this.worker = null;
    this.ready = false;
    const w = this.waiters;
    this.waiters = [];
    for (const x of w) x.rej(new CancelledError());
    if (this.wasmUrl) URL.revokeObjectURL(this.wasmUrl);
    this.wasmUrl = null;
  }
}

const RERUN = /Rerun to get|undefined references|Label\(s\) may have changed|No file [^\s]+\.(toc|bbl|aux|lof|lot|nav|snm)|Citation .* undefined/;

export class TexEngine {
  private tex: SwiftWorker;
  private dvi: SwiftWorker | null;
  private queue: Promise<unknown> = Promise.resolve();
  readonly kind: EngineKind;
  /** Bytes of TeX Live files downloaded by this engine (not counting cached ones). */
  fetchedBytes = 0;

  constructor(kind: EngineKind = "pdftex") {
    this.kind = kind;
    this.tex = new SwiftWorker(kind === "xetex" ? PARTS.xetex : PARTS.pdftex);
    this.dvi = kind === "xetex" ? new SwiftWorker(PARTS.dvipdfm) : null;
    const add = (n: number) => (this.fetchedBytes += n);
    this.tex.onFetched = add;
    if (this.dvi) this.dvi.onFetched = add;
  }

  get ready() {
    return this.tex.ready && (!this.dvi || this.dvi.ready);
  }

  /** Download (first time, then from cache) and start the engine. `onProgress` gets 0..1 of the engine files. */
  async load(onProgress?: (f: number) => void) {
    if (this.ready) return;
    const total = ENGINE_SIZES[this.kind].engine;
    let got = 0;
    const tick = (n: number) => {
      got += n;
      onProgress?.(Math.min(1, got / total));
    };
    try {
      await Promise.all([this.tex.load(tick), this.dvi?.load(tick)]);
    } catch (e) {
      this.terminate();
      throw e;
    }
    onProgress?.(1);
  }

  /** Write every file, compile `main` (re-running up to 3 passes for references, TOC and BibTeX). */
  compile(files: ProjectFile[], main: string, onPass?: (n: number) => void, maxPasses = 3): Promise<CompileResult> {
    const job = this.queue.then(async () => {
      if (!this.tex.ready) throw new Error("engine not loaded");
      const w = this.tex;
      await w.writeProject(files, this.kind === "xetex" ? "writefile" : "writebinaryfile");
      w.post({ cmd: "setmainfile", url: main });
      let res: Msg = {};
      let passes = 0;
      for (; passes < 4; ) {
        passes++;
        onPass?.(passes);
        res = await w.request({ cmd: "compilelatex" });
        while (res.cmd && res.cmd !== "compile") res = await w.next();
        if (res.result !== "ok") break;
        if (!RERUN.test(res.log ?? "") || passes >= maxPasses) break;
      }
      let log = res.log ?? "";
      if (/Engine crashed/.test(log)) this.terminate();
      else await w.flush();
      if (res.result !== "ok" || !res.pdf) return { ok: false, log, passes };
      if (!this.dvi) return { ok: true, pdf: new Uint8Array(res.pdf), log, passes };
      // XeTeX writes .xdv; dvipdfmx turns it into a PDF (it needs the images too).
      const base = main.replace(/\.tex$/i, "").split("/").pop()!;
      const xdv = new Uint8Array(res.pdf);
      const d = this.dvi;
      await d.writeProject([...files.filter((f) => typeof f.data !== "string"), { path: base + ".xdv", data: xdv }], "writefile");
      d.post({ cmd: "setmainfile", url: base + ".xdv" });
      let r2 = await d.request({ cmd: "compilepdf" });
      while (r2.cmd && r2.cmd !== "compile") r2 = await d.next();
      log += "\n" + (r2.log ?? "");
      await d.flush();
      return { ok: r2.result === "ok" && !!r2.pdf, pdf: r2.pdf ? new Uint8Array(r2.pdf) : undefined, log, passes };
    });
    this.queue = job.catch(() => undefined);
    return job;
  }

  /** Stop everything at once (a running compile rejects with CancelledError). Call load() again to reuse. */
  terminate() {
    this.tex.terminate();
    this.dvi?.terminate();
    this.queue = Promise.resolve();
  }
}

// ---- TeX Live cache (IndexedDB, filled by the workers) --------------------------------------------------------------
function texDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open("nifkit-texlive", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("files");
    r.onsuccess = () => {
      r.result.onversionchange = () => r.result.close();
      res(r.result);
    };
    r.onerror = () => rej(r.error);
  });
}

export type CacheInfo = { files: number; bytes: number; engines: EngineKind[] };

/** What is stored for offline use: TeX Live files (count, bytes) and which engines are cached. */
export async function texCacheInfo(): Promise<CacheInfo> {
  const out: CacheInfo = { files: 0, bytes: 0, engines: [] };
  try {
    const db = await texDb();
    await new Promise<void>((res) => {
      const c = db.transaction("files").objectStore("files").openCursor();
      c.onsuccess = () => {
        const k = c.result;
        if (!k) return res();
        const v = k.value as { s: number; d: ArrayBuffer | null };
        if (v.s === 200) {
          out.files++;
          out.bytes += v.d?.byteLength ?? 0;
        }
        k.continue();
      };
      c.onerror = () => res();
    });
    db.close();
  } catch {
    // storage blocked
  }
  const cache = await engineCache();
  if (cache) {
    for (const kind of ["pdftex", "xetex"] as EngineKind[]) {
      const parts = kind === "pdftex" ? [PARTS.pdftex] : [PARTS.xetex, PARTS.dvipdfm];
      let all = true;
      for (const p of parts) for (const n of [p.js, p.wasm]) if (!(await cache.match(p.sources[0] + n).catch(() => undefined))) all = false;
      if (all) out.engines.push(kind);
    }
  }
  return out;
}

/** Forget every cached engine and TeX Live file. */
export async function clearTexCache() {
  try {
    if (typeof caches !== "undefined") await caches.delete(ENGINE_CACHE);
  } catch {
    // ignore
  }
  await new Promise<void>((res) => {
    const r = indexedDB.deleteDatabase("nifkit-texlive");
    r.onsuccess = r.onerror = r.onblocked = () => res();
  });
}

/** `system`: the message points into a TeX Live file (a package or class), not into the project. */
export type LogIssue = { kind: "error" | "warning" | "badbox"; message: string; line: number | null; file: string | null; system?: boolean };

/** Pull errors and warnings out of a TeX log, with line numbers when the log gives them. */
export function parseLog(log: string): LogIssue[] {
  // Only the LaTeX part; BibTeX / dvipdfmx output is appended after "Transcript written on".
  const cut = log.indexOf("Transcript written on");
  const tex = cut >= 0 ? log.slice(0, cut) : log;
  const lines = tex.split("\n");
  const out: LogIssue[] = [];
  // TeX prints "(file" when it opens a file and ")" when it closes it; track that to know which file a message is in.
  const stack: string[] = [];
  const fileAt = () => {
    for (let i = stack.length - 1; i >= 0; i--) if (stack[i] !== "\u0000") return stack[i];
    return null;
  };
  const scan = (l: string) => {
    // Skip parentheses inside the message text of warnings/errors (they are not file opens).
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (ch === "(") {
        const m = l.slice(i + 1).match(/^"?([^()\s"]+\.[A-Za-z0-9]+)"?/);
        if (m && !/^\d/.test(m[1])) {
          const p = m[1];
          // Our project files are relative (./x.tex or x.tex); TeX Live files are absolute or bare system names.
          stack.push(p.startsWith("/") ? "" : p.replace(/^\.\//, ""));
          i += m[0].length;
        } else stack.push("\u0000");
      } else if (ch === ")") {
        if (stack.length) stack.pop();
      }
    }
  };
  const where = () => {
    const f = fileAt();
    return f === "" ? { file: null, system: true } : { file: f };
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith("! ")) {
      let line: number | null = null;
      const ctx: string[] = [];
      for (let j = i + 1; j < Math.min(lines.length, i + 12); j++) {
        const m = lines[j].match(/^l\.(\d+)\s?(.*)$/);
        if (m) {
          line = +m[1];
          if (m[2]) ctx.push(m[2].trim());
          break;
        }
      }
      out.push({ kind: "error", message: l.slice(2).trim() + (ctx.length ? ` (${ctx.join(" ")})` : ""), line, ...where() });
      continue;
    }
    let m = l.match(/^(?:LaTeX|Package (\S+)|Class (\S+)) Warning: (.*)$/);
    if (m) {
      let msg = m[3];
      let j = i + 1;
      for (; j < lines.length && /^\(\S+\)\s/.test(lines[j]); j++) msg += " " + lines[j].replace(/^\(\S+\)\s+/, "");
      const ln = msg.match(/on input line (\d+)/);
      out.push({ kind: "warning", message: (m[1] ? `${m[1]}: ` : m[2] ? `${m[2]}: ` : "") + msg.trim(), line: ln ? +ln[1] : null, ...where() });
      i = j - 1;
      continue;
    }
    m = l.match(/^(Overfull|Underfull) \\[hv]box .*?(?:at lines? (\d+))?/);
    if (m) {
      out.push({ kind: "badbox", message: l.trim(), line: m[2] ? +m[2] : null, ...where() });
      continue;
    }
    scan(l);
  }
  return out;
}
