"use client";
// Page side of the open-model engine: one shared worker and one state store for every tool on the page.
// Safety first: nothing downloads without a click, the device (WebGPU, memory) and free disk space are checked
// before a download starts, models too big for the device are flagged, one model is in memory at a time and it is
// freed after 10 idle minutes. Downloads can be paused and resume later, even after the tab was closed.
import { useSyncExternalStore } from "react";
import { CPU_MODEL, DEFAULT_MODEL, modelById, OPEN_MODELS, ROOT, type OpenModel, type OpenModelId } from "./models";
import type { LlmIn, LlmOut, Msg } from "./llm.worker";

export type Phase = "checking" | "absent" | "downloading" | "paused" | "loading" | "warmup" | "saved" | "ready" | "error";
export type OpenErrKind = Extract<LlmOut, { type: "error" }>["kind"] | "nogpu";
export type Hw = { webgpu: boolean; f16: boolean; memGB: number | null };
export type OpenState = {
  model: OpenModelId;
  phase: Phase;
  loaded: number;
  total: number;
  bps: number;
  err: OpenErrKind | null;
  errMsg: string;
  hw: Hw | null;
  /** Models fully downloaded for this device's weights. */
  saved: OpenModelId[];
  /** Free disk space the browser allows, in bytes (null when unknown). */
  free: number | null;
};

const PREF = "nifkit:open:model";
const IDLE_MS = 10 * 60 * 1000;
let state: OpenState = { model: DEFAULT_MODEL, phase: "checking", loaded: 0, total: 0, bps: 0, err: null, errMsg: "", hw: null, saved: [], free: null };
const subs = new Set<() => void>();
const set = (p: Partial<OpenState>) => {
  state = { ...state, ...p };
  subs.forEach((f) => f());
};

let worker: Worker | null = null;
let seq = 0;
const handlers = new Map<number, (m: LlmOut) => void>();
let idle: ReturnType<typeof setTimeout> | null = null;

function w() {
  if (!worker) {
    worker = new Worker(new URL("./llm.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<LlmOut>) => {
      const m = e.data;
      if (m.type === "download") set({ phase: state.phase === "paused" ? "paused" : "downloading", loaded: m.loaded, total: m.total, bps: m.bps });
      else if (m.type === "loading") set({ phase: m.step === "warmup" ? "warmup" : "loading" });
      else if (m.type === "ready") set({ phase: "ready", err: null });
      handlers.get(m.id)?.(m);
    };
    worker.onerror = () => set({ phase: "error", err: "other", errMsg: "worker" });
  }
  return worker;
}
const send = (m: LlmIn) => w().postMessage(m);

/** The weights this device uses: half-precision on GPUs that support it, plain 4-bit otherwise. */
export function target(m: OpenModel, hw: Hw) {
  const device = hw.webgpu ? ("webgpu" as const) : ("wasm" as const);
  const dtype = hw.webgpu && hw.f16 ? ("q4f16" as const) : ("q4" as const);
  return { repo: m.repo, rev: m.rev, device, dtype, mb: dtype === "q4f16" ? m.mbGpu : m.mbCpu };
}

/** Whether a model can run here, and whether it might be too big for the memory the browser reports. */
export function fit(m: OpenModel, hw: Hw | null): "ok" | "tight" | "nogpu" {
  if (!hw) return "ok";
  if (!hw.webgpu && !m.cpuOk) return "nogpu";
  const need = (target(m, hw).mb / 1024) * 2.5;
  return hw.memGB && hw.memGB < need ? "tight" : "ok";
}

async function detect(): Promise<Hw> {
  let webgpu = false,
    f16 = false;
  try {
    const gpu = (navigator as unknown as { gpu?: { requestAdapter(o?: object): Promise<{ features: Set<string> } | null> } }).gpu;
    const a = await gpu?.requestAdapter({ powerPreference: "high-performance" });
    if (a) {
      webgpu = true;
      f16 = a.features.has("shader-f16");
    }
  } catch {}
  const memGB = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? null;
  return { webgpu, f16, memGB };
}

async function modelsDir() {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(ROOT, { create: true });
}
const repoDir = (repo: string) => repo.replace(/[^\w.-]+/g, "__");

async function scanSaved(hw: Hw): Promise<OpenModelId[]> {
  const out: OpenModelId[] = [];
  try {
    const dir = await modelsDir();
    for (const m of OPEN_MODELS) {
      const t = target(m, hw);
      try {
        await (await dir.getDirectoryHandle(repoDir(m.repo))).getFileHandle(`ready-${m.rev.slice(0, 12)}-${t.dtype}`);
        out.push(m.id);
      } catch {}
    }
  } catch {}
  return out;
}

async function freeSpace() {
  try {
    const e = await navigator.storage.estimate();
    return e.quota != null && e.usage != null ? e.quota - e.usage : null;
  } catch {
    return null;
  }
}

let started = false;
/** Detect the device and what is already downloaded. Cheap; runs once per page. */
export function initOpenModel() {
  if (started || typeof window === "undefined") return;
  started = true;
  (async () => {
    const hw = await detect();
    let pref: string | null = null;
    try {
      pref = localStorage.getItem(PREF);
    } catch {}
    const saved = await scanSaved(hw);
    // A remembered model, else one already downloaded, else the best fit for this device.
    const choice = modelById(pref) && fit(modelById(pref)!, hw) !== "nogpu" ? (pref as OpenModelId) : saved[0] ?? (!hw.webgpu || (hw.memGB != null && hw.memGB <= 4) ? CPU_MODEL : DEFAULT_MODEL);
    set({ hw, saved, model: choice, phase: saved.includes(choice) ? "saved" : "absent", free: await freeSpace() });
  })();
}

export function chooseModel(id: OpenModelId) {
  if (id === state.model) return;
  try {
    localStorage.setItem(PREF, id);
  } catch {}
  if (state.phase === "downloading") send({ type: "pause" });
  set({ model: id, phase: state.saved.includes(id) ? "saved" : "absent", loaded: 0, total: 0, bps: 0, err: null });
}

function current() {
  const m = modelById(state.model)!;
  return { m, t: target(m, state.hw ?? { webgpu: false, f16: false, memGB: null }) };
}

/** Download (or resume) and load the chosen model. Resolves when it is ready to answer. */
export async function prepare(): Promise<void> {
  if (!state.hw) return;
  const { m, t } = current();
  if (fit(m, state.hw) === "nogpu") {
    set({ phase: "error", err: "nogpu" });
    throw Object.assign(new Error("nogpu"), { kind: "nogpu" });
  }
  if (!state.saved.includes(m.id)) {
    const free = await freeSpace();
    set({ free });
    if (free != null && free < t.mb * 1024 * 1024 * 1.05) {
      set({ phase: "error", err: "space" });
      throw Object.assign(new Error("space"), { kind: "space" });
    }
    // Ask the browser not to clear the model when space runs low (granted silently for installed or bookmarked sites).
    navigator.storage.persist?.().catch(() => {});
  }
  if (state.phase === "ready") return;
  set({ phase: state.saved.includes(m.id) ? "loading" : "downloading", err: null });
  const id = ++seq;
  await new Promise<void>((res, rej) => {
    handlers.set(id, (msg) => {
      if (state.model !== m.id && (msg.type === "ready" || msg.type === "error")) {
        // The user picked another model meanwhile: this one is no longer shown.
        handlers.delete(id);
        return rej(Object.assign(new Error("switched"), { kind: "paused" }));
      }
      if (msg.type === "ready") {
        handlers.delete(id);
        const saved = state.saved.includes(m.id) ? state.saved : [...state.saved, m.id];
        set({ phase: "ready", saved });
        armIdle();
        res();
      } else if (msg.type === "error") {
        handlers.delete(id);
        set({ phase: msg.kind === "paused" ? "paused" : "error", err: msg.kind === "paused" ? null : msg.kind, errMsg: msg.message });
        rej(Object.assign(new Error(msg.message), { kind: msg.kind }));
      }
    });
    send({ type: "load", id, ...t });
  });
}

export function pause() {
  send({ type: "pause" });
}

function armIdle() {
  if (idle) clearTimeout(idle);
  idle = setTimeout(() => {
    send({ type: "unload" });
    if (state.phase === "ready") set({ phase: "saved" });
  }, IDLE_MS);
}

/** Delete a downloaded model from this browser. */
export async function removeModel(id: OpenModelId) {
  const m = modelById(id)!;
  if (id === state.model) send({ type: "unload" });
  try {
    await (await modelsDir()).removeEntry(repoDir(m.repo), { recursive: true });
  } catch {}
  const saved = state.saved.filter((x) => x !== id);
  set({ saved, ...(id === state.model ? { phase: "absent" as Phase, loaded: 0, total: 0 } : {}), free: await freeSpace() });
}

export type GenReq = { messages: Msg[]; maxNew?: number; temperature?: number; signal?: AbortSignal; onText?: (s: string) => void };
let queue: Promise<unknown> = Promise.resolve();

/** Generate an answer. Requests from several tools on one page run one after another. */
export function generate(r: GenReq): Promise<string> {
  const job = queue.then(async () => {
    if (r.signal?.aborted) throw new DOMException("aborted", "AbortError");
    await prepare();
    const { m, t } = current();
    if (idle) clearTimeout(idle);
    const id = ++seq;
    try {
      return await new Promise<string>((res, rej) => {
        const onAbort = () => send({ type: "stop" });
        r.signal?.addEventListener("abort", onAbort, { once: true });
        handlers.set(id, (msg) => {
          if (msg.type === "text") r.onText?.(clean(msg.text));
          else if (msg.type === "done") {
            handlers.delete(id);
            r.signal?.removeEventListener("abort", onAbort);
            const out = clean(msg.text);
            r.onText?.(out);
            if (r.signal?.aborted) rej(new DOMException("aborted", "AbortError"));
            else res(out);
          } else if (msg.type === "error") {
            handlers.delete(id);
            r.signal?.removeEventListener("abort", onAbort);
            if (msg.kind === "memory") set({ phase: "error", err: "memory", errMsg: msg.message });
            rej(Object.assign(new Error(msg.message), { kind: msg.kind }));
          }
        });
        send({ type: "generate", id, ...t, messages: r.messages, maxNew: r.maxNew ?? 1024, context: m.context, temperature: r.temperature ?? 0.7, noThink: !!m.noThink });
      });
    } finally {
      armIdle();
    }
  });
  queue = job.catch(() => {});
  return job;
}

/** Drop a thinking block if a model writes one anyway. */
function clean(s: string) {
  return s.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").replace(/^\s+/, "");
}

export function useOpenModel(): OpenState {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => state,
    () => state,
  );
}
export const openState = () => state;
