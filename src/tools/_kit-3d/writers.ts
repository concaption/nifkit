// Shared 3D kit writers: binary STL, ASCII-free OBJ, binary PLY and 3MF from ModelData (pure; 3MF lazily loads the
// zip code). GLB is written by the engine (it needs three's exporter). Positions are written as they are: scale the
// model first (scaleModel) to get millimetres.
import { forEachTriangle, indexedWelded, triangleCount } from "./math";
import type { MeshPart, ModelData } from "./types";

const meshes = (m: ModelData) => m.parts.filter((p) => p.kind !== "points");

export function writeStl(m: ModelData, header = "nifkit binary STL"): Uint8Array {
  const parts = meshes(m);
  let n = 0;
  for (const p of parts) n += triangleCount(p);
  const out = new Uint8Array(84 + n * 50);
  const dv = new DataView(out.buffer);
  const h = new TextEncoder().encode(header.slice(0, 79));
  out.set(h, 0);
  dv.setUint32(80, n, true);
  let o = 84;
  for (const p of parts) {
    const a = p.position;
    forEachTriangle(p, (i, j, k) => {
      const ax = a[3 * i], ay = a[3 * i + 1], az = a[3 * i + 2];
      const bx = a[3 * j], by = a[3 * j + 1], bz = a[3 * j + 2];
      const cx = a[3 * k], cy = a[3 * k + 1], cz = a[3 * k + 2];
      let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
      let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      const vals = [nx, ny, nz, ax, ay, az, bx, by, bz, cx, cy, cz];
      for (let q = 0; q < 12; q++) dv.setFloat32(o + q * 4, vals[q], true);
      o += 50;
    });
  }
  return out;
}

const f6 = (v: number) => {
  const s = v.toFixed(6);
  return s.indexOf(".") >= 0 ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
};

export function writeObj(m: ModelData, comment = "nifkit OBJ"): string {
  const lines: string[] = [`# ${comment}`];
  let base = 1;
  m.parts.forEach((p, idx) => {
    lines.push(`o ${(p.name || `part_${idx + 1}`).replace(/\s+/g, "_")}`);
    if (p.kind === "points") {
      for (let i = 0; i < p.position.length; i += 3) lines.push(`v ${f6(p.position[i])} ${f6(p.position[i + 1])} ${f6(p.position[i + 2])}`);
      const n = p.position.length / 3;
      for (let i = 0; i < n; i++) lines.push(`p ${base + i}`);
      base += n;
      return;
    }
    const w = p.index ? { position: p.position, index: p.index } : indexedWelded(p);
    const pos = w.position;
    const col = p.index && p.color ? p.color : undefined;
    for (let i = 0; i < pos.length; i += 3) {
      const v = `v ${f6(pos[i])} ${f6(pos[i + 1])} ${f6(pos[i + 2])}`;
      lines.push(col ? `${v} ${f6(col[i])} ${f6(col[i + 1])} ${f6(col[i + 2])}` : v);
    }
    const ix = w.index;
    for (let i = 0; i < ix.length; i += 3) lines.push(`f ${ix[i] + base} ${ix[i + 1] + base} ${ix[i + 2] + base}`);
    base += pos.length / 3;
  });
  return lines.join("\n") + "\n";
}

/** Binary little-endian PLY: vertices with optional colour, faces when the part is a mesh. */
export function writePly(m: ModelData): Uint8Array {
  // Merge parts into one vertex list (meshes welded per part).
  const verts: number[] = [];
  const cols: number[] = [];
  const faces: number[] = [];
  let hasColor = false;
  let base = 0;
  for (const p of m.parts) {
    if (p.color) hasColor = true;
    if (p.kind === "points") {
      for (let i = 0; i < p.position.length; i++) verts.push(p.position[i]);
      const n = p.position.length / 3;
      for (let i = 0; i < n * 3; i++) cols.push(p.color ? p.color[i] : (p.baseColor?.[i % 3] ?? 0.8));
      base += n;
      continue;
    }
    const keepSoup = !!p.color && !p.index;
    const w = keepSoup ? null : p.index ? { position: p.position, index: p.index } : indexedWelded(p);
    const pos = w ? w.position : p.position;
    for (let i = 0; i < pos.length; i++) verts.push(pos[i]);
    const n = pos.length / 3;
    for (let i = 0; i < n * 3; i++) cols.push(p.color && (keepSoup || p.index) ? p.color[i] : (p.baseColor?.[i % 3] ?? 0.8));
    if (w) for (let i = 0; i < w.index.length; i++) faces.push(w.index[i] + base);
    else forEachTriangle(p, (a, b, c) => faces.push(a + base, b + base, c + base));
    base += n;
  }
  const nv = verts.length / 3, nf = faces.length / 3;
  const head =
    `ply\nformat binary_little_endian 1.0\ncomment nifkit\nelement vertex ${nv}\nproperty float x\nproperty float y\nproperty float z\n` +
    (hasColor ? "property uchar red\nproperty uchar green\nproperty uchar blue\n" : "") +
    (nf ? `element face ${nf}\nproperty list uchar int vertex_indices\n` : "") +
    "end_header\n";
  const hb = new TextEncoder().encode(head);
  const vs = hasColor ? 15 : 12;
  const out = new Uint8Array(hb.length + nv * vs + nf * 13);
  out.set(hb, 0);
  const dv = new DataView(out.buffer);
  let o = hb.length;
  for (let i = 0; i < nv; i++) {
    dv.setFloat32(o, verts[3 * i], true);
    dv.setFloat32(o + 4, verts[3 * i + 1], true);
    dv.setFloat32(o + 8, verts[3 * i + 2], true);
    if (hasColor) for (let k = 0; k < 3; k++) dv.setUint8(o + 12 + k, Math.max(0, Math.min(255, Math.round(cols[3 * i + k] * 255))));
    o += vs;
  }
  for (let i = 0; i < nf; i++) {
    dv.setUint8(o, 3);
    dv.setInt32(o + 1, faces[3 * i], true);
    dv.setInt32(o + 5, faces[3 * i + 1], true);
    dv.setInt32(o + 9, faces[3 * i + 2], true);
    o += 13;
  }
  return out;
}

const hex = (c: [number, number, number]) =>
  "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, "0")).join("").toUpperCase() + "FF";

/** 3MF model XML (millimetres), one object per mesh part, base material per part colour. */
export function build3mfXml(m: ModelData, title = "nifkit"): string {
  const parts = meshes(m);
  const colored = parts.some((p) => p.baseColor);
  const out: string[] = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">`,
    `<metadata name="Title">${title.replace(/[<&"]/g, "")}</metadata>`,
    `<metadata name="Application">nifkit</metadata>`,
    `<resources>`,
  ];
  if (colored) {
    out.push(`<basematerials id="1">`);
    parts.forEach((p, i) => out.push(`<base name="${esc(p.name || `part ${i + 1}`)}" displaycolor="${hex(p.baseColor ?? [0.8, 0.8, 0.8])}"/>`));
    out.push(`</basematerials>`);
  }
  const ids: number[] = [];
  parts.forEach((p: MeshPart, i) => {
    const id = i + 2;
    ids.push(id);
    const w = indexedWelded(p);
    out.push(`<object id="${id}" type="model" name="${esc(p.name || `part ${i + 1}`)}"${colored ? ` pid="1" pindex="${i}"` : ""}><mesh><vertices>`);
    const pos = w.position;
    const vb: string[] = [];
    for (let k = 0; k < pos.length; k += 3) vb.push(`<vertex x="${f6(pos[k])}" y="${f6(pos[k + 1])}" z="${f6(pos[k + 2])}"/>`);
    out.push(vb.join(""));
    out.push(`</vertices><triangles>`);
    const tb: string[] = [];
    const ix = w.index;
    for (let k = 0; k < ix.length; k += 3) tb.push(`<triangle v1="${ix[k]}" v2="${ix[k + 1]}" v3="${ix[k + 2]}"/>`);
    out.push(tb.join(""));
    out.push(`</triangles></mesh></object>`);
  });
  out.push(`</resources><build>`);
  for (const id of ids) out.push(`<item objectid="${id}"/>`);
  out.push(`</build></model>`);
  return out.join("\n");
}

function esc(s: string) {
  return s.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);
}

export async function write3mf(m: ModelData, title?: string): Promise<Uint8Array> {
  const { zipSync, strToU8 } = await import("three/examples/jsm/libs/fflate.module.js");
  const types = `<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`;
  return zipSync(
    {
      "[Content_Types].xml": strToU8(types),
      "_rels/.rels": strToU8(rels),
      "3D/3dmodel.model": strToU8(build3mfXml(m, title)),
    },
    { level: 6 },
  );
}
