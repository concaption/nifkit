// OBJ (+MTL colours and texture names) and PLY readers built on the three.js loaders (MIT). They only need three's
// core, so they run in the parse worker. Output is the kit's plain ModelData.
import { BufferGeometry, Mesh, Points, type Material, type Object3D } from "three";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { PLYLoader } from "three/examples/jsm/loaders/PLYLoader.js";
import type { MeshPart, ModelData } from "../types";

type MtlEntry = { kd?: [number, number, number]; d?: number; map?: string };

/** Minimal MTL reader: diffuse colour, opacity and diffuse texture name per material. */
export function parseMtl(text: string): Record<string, MtlEntry> {
  const out: Record<string, MtlEntry> = {};
  let cur: MtlEntry | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === "#") continue;
    const [key, ...rest] = line.split(/\s+/);
    const k = key.toLowerCase();
    if (k === "newmtl") out[rest.join(" ")] = cur = {};
    else if (!cur) continue;
    else if (k === "kd") cur.kd = [+rest[0], +rest[1], +rest[2]];
    else if (k === "d") cur.d = +rest[0];
    else if (k === "tr") cur.d = 1 - +rest[0];
    // Texture name is the last token (options like -s 1 1 1 come first); keep only the file name.
    else if (k === "map_kd") cur.map = rest[rest.length - 1]?.split(/[\\/]/).pop();
  }
  return out;
}

function partFromGeometry(g: BufferGeometry, name: string, kind: "mesh" | "points"): MeshPart {
  const pos = g.getAttribute("position");
  const part: MeshPart = { name, position: new Float32Array(pos.array as ArrayLike<number>), kind };
  const n = g.getAttribute("normal");
  if (n && kind === "mesh") part.normal = new Float32Array(n.array as ArrayLike<number>);
  const c = g.getAttribute("color");
  if (c) {
    if (c.itemSize === 3) part.color = new Float32Array(c.array as ArrayLike<number>);
    else {
      // rgba -> rgb
      const a = c.array as ArrayLike<number>;
      const out = new Float32Array((a.length / c.itemSize) * 3);
      for (let i = 0, j = 0; i < a.length; i += c.itemSize, j += 3) {
        out[j] = a[i];
        out[j + 1] = a[i + 1];
        out[j + 2] = a[i + 2];
      }
      part.color = out;
    }
    if (c.normalized || (part.color && part.color.some((v) => v > 1))) for (let i = 0; i < part.color!.length; i++) part.color![i] /= 255;
  }
  const uv = g.getAttribute("uv");
  if (uv) part.uv = new Float32Array(uv.array as ArrayLike<number>);
  if (g.index) part.index = new Uint32Array(g.index.array as ArrayLike<number>);
  return part;
}

export function parsePly(buf: ArrayBuffer, name = "model"): ModelData {
  const g = new PLYLoader().parse(buf);
  const points = !g.index;
  // PLY files without faces are point clouds.
  const part = partFromGeometry(g, name, points ? "points" : "mesh");
  return { parts: [part], notes: [points ? "points" : "mesh"] };
}

/** OBJ text (+ optional MTL text). Groups by object and material. */
export function parseObj(text: string, name = "model", mtl?: string): ModelData {
  const group = new OBJLoader().parse(text);
  const mats = mtl ? parseMtl(mtl) : {};
  const parts: MeshPart[] = [];
  group.traverse((o: Object3D) => {
    const isMesh = (o as Mesh).isMesh, isPts = (o as Points).isPoints;
    if (!isMesh && !isPts) return;
    const mesh = o as Mesh;
    const g = mesh.geometry as BufferGeometry;
    const materials = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as Material[];
    // OBJLoader puts multi-material meshes into geometry groups; split them into parts.
    const ranges = g.groups.length ? g.groups : [{ start: 0, count: g.getAttribute("position").count, materialIndex: 0 }];
    for (const r of ranges) {
      const sub = new BufferGeometry();
      for (const key of ["position", "normal", "color", "uv"]) {
        const a = g.getAttribute(key);
        if (!a) continue;
        const arr = (a.array as Float32Array).slice(r.start * a.itemSize, (r.start + r.count) * a.itemSize);
        sub.setAttribute(key, new (a.constructor as typeof import("three").BufferAttribute)(arr, a.itemSize));
      }
      const matName = materials[r.materialIndex ?? 0]?.name ?? "";
      const p = partFromGeometry(sub, [mesh.name, matName].filter(Boolean).join(" / ") || name, isPts ? "points" : "mesh");
      const m = mats[matName];
      if (m?.kd) p.baseColor = m.kd;
      if (m?.d !== undefined && m.d < 1) p.opacity = m.d;
      if (m?.map) p.map = m.map;
      if (p.position.length) parts.push(p);
    }
  });
  if (!parts.length) throw new Error("no-geometry");
  return { parts, notes: [`${parts.length} part${parts.length === 1 ? "" : "s"}`] };
}
