// 3MF reader: zip + XML parsed with a small tag scanner (no DOMParser, so it runs in workers and Node).
// Handles objects, components (also across model files, Production extension), build items with transforms,
// base materials and colour groups (per object and per triangle), and the model unit.
import { strFromU8, unzipSync } from "three/examples/jsm/libs/fflate.module.js";
import type { MeshPart, ModelData, Unit } from "../types";

type Mat = number[]; // 12 numbers, 3MF row-major 4x3
const IDENT: Mat = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];

function mul(a: Mat, b: Mat): Mat {
  // apply a then b
  const r = new Array(12);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j] + (i === 3 ? b[9 + j] : 0);
  return r;
}

function parseTransform(s?: string): Mat {
  if (!s) return IDENT;
  const n = s.trim().split(/\s+/).map(Number);
  return n.length === 12 && n.every(Number.isFinite) ? n : IDENT;
}

type Tag = { name: string; attrs: Record<string, string>; close: boolean; self: boolean };

function* tags(xml: string): Generator<Tag> {
  const re = /<(\/?)([A-Za-z_][\w.:-]*)([^>]*?)(\/?)>/g;
  const ar = /([\w.:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const attrs: Record<string, string> = {};
    if (m[3]) {
      ar.lastIndex = 0;
      let a: RegExpExecArray | null;
      while ((a = ar.exec(m[3]))) attrs[a[1].replace(/^.*:/, "")] = a[3] ?? a[4];
    }
    yield { name: m[2].replace(/^.*:/, "").toLowerCase(), attrs, close: m[1] === "/", self: m[4] === "/" };
  }
}

function hexColor(s?: string): [number, number, number] | undefined {
  const m = /^#?([0-9a-f]{6})/i.exec(s ?? "");
  if (!m) return undefined;
  const v = parseInt(m[1], 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

type Obj = {
  id: string;
  name?: string;
  pid?: string;
  pindex?: number;
  vertices?: number[];
  tris?: number[];
  triProps?: (string | undefined)[][]; // [pid, p1, p2, p3] per triangle when present
  components: { objectid: string; transform: Mat; path?: string }[];
};

type ModelFile = { unit: string; objects: Map<string, Obj>; build: { objectid: string; transform: Mat; path?: string }[]; groups: Map<string, [number, number, number][]> };

function parseModelXml(xml: string): ModelFile {
  const objects = new Map<string, Obj>();
  const build: ModelFile["build"] = [];
  const groups = new Map<string, [number, number, number][]>();
  let unit = "millimeter";
  let obj: Obj | null = null;
  let group: [number, number, number][] | null = null;
  for (const t of tags(xml)) {
    if (t.close) {
      if (t.name === "object") obj = null;
      if (t.name === "basematerials" || t.name === "colorgroup") group = null;
      continue;
    }
    switch (t.name) {
      case "model":
        if (t.attrs.unit) unit = t.attrs.unit;
        break;
      case "basematerials":
      case "colorgroup":
        group = [];
        groups.set(t.attrs.id, group);
        if (t.self) group = null;
        break;
      case "base":
        group?.push(hexColor(t.attrs.displaycolor) ?? [0.8, 0.8, 0.8]);
        break;
      case "color":
        group?.push(hexColor(t.attrs.color) ?? [0.8, 0.8, 0.8]);
        break;
      case "object":
        obj = { id: t.attrs.id, name: t.attrs.name, pid: t.attrs.pid, pindex: t.attrs.pindex ? +t.attrs.pindex : undefined, components: [] };
        objects.set(obj.id, obj);
        if (t.self) obj = null;
        break;
      case "vertex":
        if (obj) (obj.vertices ??= []).push(+t.attrs.x, +t.attrs.y, +t.attrs.z);
        break;
      case "triangle":
        if (obj) {
          (obj.tris ??= []).push(+t.attrs.v1, +t.attrs.v2, +t.attrs.v3);
          if (t.attrs.pid || t.attrs.p1) {
            obj.triProps ??= [];
            obj.triProps[obj.tris.length / 3 - 1] = [t.attrs.pid, t.attrs.p1, t.attrs.p2, t.attrs.p3];
          }
        }
        break;
      case "component":
        obj?.components.push({ objectid: t.attrs.objectid, transform: parseTransform(t.attrs.transform), path: t.attrs.path });
        break;
      case "item":
        build.push({ objectid: t.attrs.objectid, transform: parseTransform(t.attrs.transform), path: t.attrs.path });
        break;
    }
  }
  return { unit, objects, build, groups };
}

const UNIT_SCALE: Record<string, [number, Unit]> = {
  micron: [0.001, "mm"],
  millimeter: [1, "mm"],
  centimeter: [1, "cm"],
  meter: [1, "m"],
  inch: [1, "in"],
  foot: [12, "in"],
};

export function parse3mf(buf: ArrayBuffer, name = "model"): ModelData {
  const files = unzipSync(new Uint8Array(buf));
  const keys = Object.keys(files);
  const find = (p: string) => keys.find((k) => k.replace(/^\//, "").toLowerCase() === p.replace(/^\//, "").toLowerCase());
  let root = "3D/3dmodel.model";
  const relsKey = find("_rels/.rels");
  if (relsKey) {
    const rels = strFromU8(files[relsKey]);
    const m = /Target="([^"]+)"[^>]*Type="[^"]*3dmodel"|Type="[^"]*3dmodel"[^>]*Target="([^"]+)"/i.exec(rels);
    if (m) root = m[1] ?? m[2];
  }
  const rootKey = find(root) ?? keys.find((k) => k.toLowerCase().endsWith(".model"));
  if (!rootKey) throw new Error("no-model");
  const cache = new Map<string, ModelFile>();
  const load = (path: string): ModelFile | undefined => {
    const k = find(path);
    if (!k) return undefined;
    let f = cache.get(k);
    if (!f) {
      f = parseModelXml(strFromU8(files[k]));
      cache.set(k, f);
    }
    return f;
  };
  const main = load(rootKey)!;
  const [scale, unit] = UNIT_SCALE[main.unit] ?? [1, "mm"];
  const parts: MeshPart[] = [];

  const emit = (file: ModelFile, o: Obj, m: Mat) => {
    if (!o.vertices || !o.tris || !o.tris.length) return;
    const vs = o.vertices;
    const nv = vs.length / 3;
    const position = new Float32Array(vs.length);
    for (let i = 0; i < nv; i++) {
      const x = vs[3 * i], y = vs[3 * i + 1], z = vs[3 * i + 2];
      position[3 * i] = (x * m[0] + y * m[3] + z * m[6] + m[9]) * scale;
      position[3 * i + 1] = (x * m[1] + y * m[4] + z * m[7] + m[10]) * scale;
      position[3 * i + 2] = (x * m[2] + y * m[5] + z * m[8] + m[11]) * scale;
    }
    // Mirrored transforms flip the winding.
    const det = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
    const tris = Uint32Array.from(o.tris);
    if (det < 0) for (let i = 0; i < tris.length; i += 3) [tris[i + 1], tris[i + 2]] = [tris[i + 2], tris[i + 1]];
    const objColor = o.pid ? file.groups.get(o.pid)?.[o.pindex ?? 0] : undefined;
    const part: MeshPart = { name: o.name || `${name} ${parts.length + 1}`, position, index: tris };
    if (objColor) part.baseColor = objColor;
    // Per-triangle colours: expand to a triangle soup with vertex colours.
    if (o.triProps?.some(Boolean)) {
      const nt = tris.length / 3;
      const pos = new Float32Array(nt * 9);
      const col = new Float32Array(nt * 9);
      const base = objColor ?? [0.8, 0.8, 0.8];
      let differs = false;
      for (let t = 0; t < nt; t++) {
        const pr = o.triProps[t];
        const g = pr?.[0] ? file.groups.get(pr[0]) : o.pid ? file.groups.get(o.pid) : undefined;
        for (let v = 0; v < 3; v++) {
          const vi = tris[3 * t + v];
          pos.set(position.subarray(3 * vi, 3 * vi + 3), t * 9 + v * 3);
          const pi = pr?.[1 + v] ?? pr?.[1];
          const c = g && pi !== undefined ? g[+pi] : base;
          col.set(c ?? base, t * 9 + v * 3);
          if (c && (c[0] !== base[0] || c[1] !== base[1] || c[2] !== base[2])) differs = true;
        }
      }
      if (differs) {
        part.position = pos;
        part.index = undefined;
        part.color = col;
      }
    }
    parts.push(part);
  };

  const walk = (file: ModelFile, id: string, m: Mat, depth: number) => {
    const o = file.objects.get(id);
    if (!o || depth > 16) return;
    emit(file, o, m);
    for (const c of o.components) {
      const f = c.path ? load(c.path) : file;
      if (f) walk(f, c.objectid, mul(c.transform, m), depth + 1);
    }
  };
  const items = main.build.length ? main.build : [...main.objects.keys()].map((objectid) => ({ objectid, transform: IDENT, path: undefined }));
  for (const it of items) {
    const f = it.path ? load(it.path) : main;
    if (f) walk(f, it.objectid, it.transform, 0);
  }
  if (!parts.length) throw new Error("no-geometry");
  return { parts, unit, notes: [`${parts.length} object${parts.length === 1 ? "" : "s"}`] };
}
