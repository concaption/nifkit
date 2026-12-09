// Shared 3D kit: the loader registry. Every format turns dropped files into a LoadedModel (plain ModelData plus,
// optionally, a richer display object such as a textured glTF scene). Built-ins: STL, OBJ (+MTL, textures), PLY,
// 3MF (parsed in a worker) and GLB/glTF (three's loader, main thread). Later tools add formats with
// registerFormat({ id: "pdb", exts: ["pdb"], load }) and get the same viewer, stats and writers.
import { computeStats, yUpToZUp } from "./math";
import type { ModelData, ModelStats } from "./types";

export type LoadedModel = {
  data: ModelData;
  stats: ModelStats;
  /** Display name (file name). */
  name: string;
  /** Format id that loaded it. */
  format: string;
  /** Size of the source file(s) in bytes. */
  bytes: number;
  /** Optional engine object (a three.js Object3D) to show instead of a scene built from `data` (keeps textures). */
  display?: unknown;
};

export type FormatDef = {
  id: string;
  /** Short label ("STL", "glTF"). */
  label: string;
  /** Lowercase extensions without the dot. The first is the main one. */
  exts: string[];
  /** Extensions of helper files that may come with it (mtl, bin, png...). Not loaded on their own. */
  companions?: string[];
  /** Load from the main file; `all` holds every dropped file (for MTL, .bin and textures). */
  load: (main: File, all: File[]) => Promise<Omit<LoadedModel, "stats"> & { stats?: ModelStats }>;
};

const registry: FormatDef[] = [];

export function registerFormat(def: FormatDef) {
  const i = registry.findIndex((f) => f.id === def.id);
  if (i >= 0) registry[i] = def;
  else registry.push(def);
}

export function formats() {
  return registry.slice();
}

export const ext = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";

export function formatFor(file: File) {
  const e = ext(file.name);
  return registry.find((f) => f.exts.includes(e));
}

/** `accept` string for FileDrop: main formats (plus companions when `companions` is true). */
export function acceptFor(ids?: string[], companions = true) {
  const list = registry.filter((f) => !ids || ids.includes(f.id));
  const exts = new Set<string>();
  for (const f of list) {
    f.exts.forEach((e) => exts.add("." + e));
    if (companions) f.companions?.forEach((e) => exts.add("." + e));
  }
  return [...exts].join(",");
}

/** Picks the model file among the dropped files and loads it. Throws Error("unsupported") when none fits. */
export async function loadModel(files: File[], ids?: string[]): Promise<LoadedModel> {
  const allowed = registry.filter((f) => !ids || ids.includes(f.id));
  let main: File | undefined;
  let def: FormatDef | undefined;
  for (const f of files) {
    const d = allowed.find((x) => x.exts.includes(ext(f.name)));
    if (d) {
      main = f;
      def = d;
      break;
    }
  }
  if (!main || !def) throw new Error("unsupported");
  const r = await def.load(main, files);
  if (!r.data.parts.length) throw new Error("no-geometry");
  return { ...r, stats: r.stats ?? (await analyzeInWorker(r.data)) };
}

/* ---------------------------------------------------------------- worker */

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (v: { model?: ModelData; stats: ModelStats }) => void; reject: (e: Error) => void }>();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL("./parse.worker.ts", import.meta.url));
    worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; model?: ModelData; stats: ModelStats; error?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.ok) p.resolve(e.data);
      else p.reject(new Error(e.data.error || "parse"));
    };
    worker.onerror = () => {
      for (const p of pending.values()) p.reject(new Error("parse"));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  }
  return worker;
}

export function parseInWorker(format: string, buffer: ArrayBuffer, name: string, mtl?: string) {
  return new Promise<{ model?: ModelData; stats: ModelStats }>((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, op: "parse", format, buffer, name, mtl }, [buffer]);
  });
}

/** Stats (with the watertight check) computed in the worker. The model is copied, not transferred. */
export async function analyzeInWorker(model: ModelData, check = true): Promise<ModelStats> {
  if (typeof Worker === "undefined") return computeStats(model, { check });
  return new Promise<ModelStats>((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve: (v) => resolve(v.stats), reject });
    getWorker().postMessage({ id, op: "analyze", model: { parts: model.parts }, check });
  });
}

/* ---------------------------------------------------------------- built-in formats */

const byName = (all: File[], name: string) => {
  const n = name.toLowerCase().split(/[\\/]/).pop()!;
  return all.find((f) => f.name.toLowerCase() === n);
};

function workerFormat(id: string, label: string, exts: string[], companions?: string[]): FormatDef {
  return {
    id,
    label,
    exts,
    companions,
    async load(main, all) {
      let mtl: string | undefined;
      if (id === "obj") {
        const m = all.find((f) => ext(f.name) === "mtl");
        if (m) mtl = await m.text();
      }
      const r = await parseInWorker(id, await main.arrayBuffer(), main.name.replace(/\.[^.]+$/, ""), mtl);
      const data = r.model!;
      // Resolve texture names (OBJ map_Kd) against the dropped images.
      for (const p of data.parts) {
        if (!p.map) continue;
        const img = byName(all, p.map);
        if (img) (data.textures ??= {})[p.map] = img;
      }
      if (data.up === "y") {
        yUpToZUp(data);
        return { data, name: main.name, format: id, bytes: all.reduce((s, f) => s + f.size, 0) };
      }
      return { data, stats: r.stats, name: main.name, format: id, bytes: main.size };
    },
  };
}

registerFormat(workerFormat("stl", "STL", ["stl"]));
registerFormat(workerFormat("obj", "OBJ", ["obj"], ["mtl", "png", "jpg", "jpeg", "webp"]));
registerFormat(workerFormat("ply", "PLY", ["ply"]));
registerFormat(workerFormat("3mf", "3MF", ["3mf"]));
registerFormat({
  id: "gltf",
  label: "glTF",
  exts: ["glb", "gltf"],
  companions: ["bin", "png", "jpg", "jpeg", "webp"],
  async load(main, all) {
    const eng = await import("./engine");
    return eng.loadGltf(main, all);
  },
});
