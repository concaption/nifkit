// In-browser pdfLaTeX: SwiftLaTeX's pdfTeX compiled to WebAssembly (EPL-2.0 / GPL-2.0 with Classpath exception for the
// glue, AGPL for the SwiftLaTeX build), loaded on demand. Nothing is bundled into Nifkit:
//   - engine (worker script ~90 KB + wasm ~1.8 MB): pinned commit on jsDelivr, raw GitHub as a fallback.
//   - TeX Live files (format ~10 MB, then each .sty/.cls/font the document asks for): fetched by the engine from a
//     SwiftLaTeX-compatible TeX Live server (texlive.texlyre.org). Only file names go out; the document stays local.
// The worker script is fetched as text, patched so it finds its wasm from a blob: URL, and started as a blob worker.
export const ENGINE_COMMIT = "34edceddc82a8ff0a592ab62bebf060810b8302d";
const SOURCES = [
  `https://cdn.jsdelivr.net/gh/swimmingbrain/texbrain@${ENGINE_COMMIT}/static/swiftlatex/`,
  `https://raw.githubusercontent.com/swimmingbrain/texbrain/${ENGINE_COMMIT}/static/swiftlatex/`,
];
export const TEXLIVE_URL = "https://texlive.texlyre.org/";
export const ENGINE_BYTES = 1_874_530; // worker + wasm
export const FORMAT_BYTES = 10_360_227;

export type ProjectFile = { path: string; data: string | Uint8Array };
export type CompileResult = { ok: boolean; pdf?: Uint8Array; log: string; passes: number };
type Msg = { cmd?: string; result?: string; log?: string; status?: number; pdf?: ArrayBuffer };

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

async function fetchAsset(name: string, onBytes: (n: number) => void) {
  let last: unknown;
  for (const base of SOURCES) {
    try {
      return await fetchWithProgress(base + name, onBytes);
    } catch (e) {
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error("download failed");
}

export class TexEngine {
  private worker: Worker | null = null;
  private wasmUrl: string | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private waiters: ((m: Msg) => void)[] = [];
  ready = false;

  /** Download (first time) and start the engine. `onProgress` gets 0..1 of the engine download. */
  async load(onProgress?: (f: number) => void) {
    if (this.ready) return;
    let got = 0;
    const tick = (n: number) => {
      got += n;
      onProgress?.(Math.min(1, got / ENGINE_BYTES));
    };
    const [js, wasm] = await Promise.all([fetchAsset("swiftlatexpdftex.js", tick), fetchAsset("swiftlatexpdftex.wasm", tick)]);
    let src = new TextDecoder().decode(js);
    if (!src.includes("var Module={};")) throw new Error("Unexpected engine build");
    src = src.replace("var Module={};", "var Module={locateFile:function(){return self.__wasmUrl}};");
    this.wasmUrl = URL.createObjectURL(new Blob([wasm], { type: "application/wasm" }));
    const blobUrl = URL.createObjectURL(new Blob([`self.__wasmUrl=${JSON.stringify(this.wasmUrl)};\n`, src], { type: "text/javascript" }));
    const w = new Worker(blobUrl);
    URL.revokeObjectURL(blobUrl);
    this.worker = w;
    w.onmessage = (e: MessageEvent<Msg>) => this.waiters.shift()?.(e.data);
    const first = await new Promise<Msg>((res, rej) => {
      this.waiters.push(res);
      w.onerror = (e) => rej(new Error(e.message || "engine failed to start"));
    });
    if (first.result !== "ok") throw new Error("engine failed to start");
    w.postMessage({ cmd: "settexliveurl", url: TEXLIVE_URL });
    this.ready = true;
    onProgress?.(1);
  }

  private next(): Promise<Msg> {
    return new Promise((res) => this.waiters.push(res));
  }

  private async request(msg: Record<string, unknown>, transfer: Transferable[] = []) {
    const p = this.next();
    this.worker!.postMessage(msg, transfer);
    return p;
  }

  /** Write every file, compile `main` (re-running up to 3 passes for references, TOC and BibTeX). */
  compile(files: ProjectFile[], main: string, onPass?: (n: number) => void): Promise<CompileResult> {
    const job = this.queue.then(async () => {
      if (!this.worker) throw new Error("engine not loaded");
      const w = this.worker;
      w.postMessage({ cmd: "flushcache" });
      const dirs = new Set<string>();
      for (const f of files) {
        const parts = f.path.split("/").slice(0, -1);
        for (let i = 1; i <= parts.length; i++) dirs.add(parts.slice(0, i).join("/"));
      }
      for (const d of [...dirs].sort()) await this.request({ cmd: "mkdir", url: d });
      for (const f of files) {
        if (typeof f.data === "string") await this.request({ cmd: "writefile", url: f.path, src: f.data });
        else {
          const copy = f.data.slice().buffer;
          await this.request({ cmd: "writebinaryfile", url: f.path, src: copy }, [copy]);
        }
      }
      w.postMessage({ cmd: "setmainfile", url: main });
      let res: Msg = {};
      let passes = 0;
      for (; passes < 4; ) {
        passes++;
        onPass?.(passes);
        res = await this.request({ cmd: "compilelatex" });
        while (res.cmd && res.cmd !== "compile") res = await this.next();
        const log = res.log ?? "";
        if (res.result !== "ok") break;
        if (!/Rerun to get|undefined references|Label\(s\) may have changed|No file [^\s]+\.(toc|bbl|aux|lof|lot)|Citation .* undefined/.test(log)) break;
        if (passes >= 3) break;
      }
      const log = res.log ?? "";
      if (/Engine crashed/.test(log)) this.terminate();
      return { ok: res.result === "ok", pdf: res.pdf ? new Uint8Array(res.pdf) : undefined, log, passes };
    });
    this.queue = job.catch(() => undefined);
    return job;
  }

  terminate() {
    this.worker?.terminate();
    this.worker = null;
    this.ready = false;
    this.waiters = [];
    if (this.wasmUrl) URL.revokeObjectURL(this.wasmUrl);
    this.wasmUrl = null;
  }
}

export type LogIssue = { kind: "error" | "warning" | "badbox"; message: string; line: number | null; file: string | null };

/** Pull errors and warnings out of a TeX log, with line numbers when the log gives them. */
export function parseLog(log: string): LogIssue[] {
  // Only the LaTeX part; BibTeX output is appended after "Transcript written on".
  const cut = log.indexOf("Transcript written on");
  const tex = cut >= 0 ? log.slice(0, cut) : log;
  const lines = tex.split("\n");
  const out: LogIssue[] = [];
  const fileStack: string[] = [];
  const fileAt = () => fileStack[fileStack.length - 1] || null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    for (const m of l.matchAll(/\(([^()\s]+\.(?:tex|sty|cls|bbl))/g)) fileStack.push(m[1].startsWith("/") ? "" : m[1].replace(/^\.\//, ""));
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
      out.push({ kind: "error", message: l.slice(2).trim() + (ctx.length ? ` (${ctx.join(" ")})` : ""), line, file: fileAt() });
      continue;
    }
    let m = l.match(/^(?:LaTeX|Package (\S+)|Class (\S+)) Warning: (.*)$/);
    if (m) {
      let msg = m[3];
      for (let j = i + 1; j < lines.length && /^\(\S+\)\s/.test(lines[j]); j++) msg += " " + lines[j].replace(/^\(\S+\)\s+/, "");
      const ln = msg.match(/on input line (\d+)/);
      out.push({ kind: "warning", message: (m[1] ? `${m[1]}: ` : m[2] ? `${m[2]}: ` : "") + msg.trim(), line: ln ? +ln[1] : null, file: fileAt() });
      continue;
    }
    m = l.match(/^(Overfull|Underfull) \\[hv]box .*?(?:at lines? (\d+))?/);
    if (m) out.push({ kind: "badbox", message: l.trim(), line: m[2] ? +m[2] : null, file: fileAt() });
  }
  return out;
}
