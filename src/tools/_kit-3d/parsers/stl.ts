// STL reader (binary and ASCII, several solids per ASCII file). Pure, worker and Node safe.
import type { MeshPart, ModelData } from "../types";

export function isBinaryStl(buf: ArrayBuffer) {
  if (buf.byteLength < 84) return false;
  const dv = new DataView(buf);
  const n = dv.getUint32(80, true);
  if (84 + n * 50 === buf.byteLength) return true;
  // Not an exact binary size: ASCII if it starts with "solid" and contains "facet".
  const head = new TextDecoder().decode(new Uint8Array(buf, 0, Math.min(1024, buf.byteLength)));
  if (/^\s*solid/i.test(head) && /facet|endsolid/i.test(head)) return false;
  return 84 + n * 50 <= buf.byteLength;
}

export function parseStl(buf: ArrayBuffer, name = "model"): ModelData {
  return isBinaryStl(buf) ? parseBinary(buf, name) : parseAscii(new TextDecoder().decode(buf), name);
}

function parseBinary(buf: ArrayBuffer, name: string): ModelData {
  const dv = new DataView(buf);
  const n = dv.getUint32(80, true);
  const position = new Float32Array(n * 9);
  const normal = new Float32Array(n * 9);
  // "COLOR=" header (Materialise Magics style): per-facet colours in the attribute word.
  const header = new TextDecoder().decode(new Uint8Array(buf, 0, 80));
  const ci = header.indexOf("COLOR=");
  let color: Float32Array | undefined;
  let def: [number, number, number] | undefined;
  if (ci >= 0 && ci + 9 < 80) {
    color = new Float32Array(n * 9);
    def = [dv.getUint8(ci + 6) / 255, dv.getUint8(ci + 7) / 255, dv.getUint8(ci + 8) / 255];
  }
  let any = false;
  for (let t = 0; t < n; t++) {
    const o = 84 + t * 50;
    const nx = dv.getFloat32(o, true), ny = dv.getFloat32(o + 4, true), nz = dv.getFloat32(o + 8, true);
    for (let v = 0; v < 3; v++) {
      const vo = o + 12 + v * 12;
      const k = t * 9 + v * 3;
      position[k] = dv.getFloat32(vo, true);
      position[k + 1] = dv.getFloat32(vo + 4, true);
      position[k + 2] = dv.getFloat32(vo + 8, true);
      normal[k] = nx;
      normal[k + 1] = ny;
      normal[k + 2] = nz;
    }
    if (color && def) {
      const attr = dv.getUint16(o + 48, true);
      let r = def[0], g = def[1], b = def[2];
      if ((attr & 0x8000) === 0) {
        r = (attr & 31) / 31;
        g = ((attr >> 5) & 31) / 31;
        b = ((attr >> 10) & 31) / 31;
        any = true;
      }
      for (let v = 0; v < 3; v++) {
        color[t * 9 + v * 3] = r;
        color[t * 9 + v * 3 + 1] = g;
        color[t * 9 + v * 3 + 2] = b;
      }
    }
  }
  const part: MeshPart = { name, position, normal: validNormals(normal) ? normal : undefined };
  if (color && any) part.color = color;
  return { parts: [part], notes: ["binary"] };
}

function validNormals(n: Float32Array) {
  // Many exporters write zero normals; let the viewer compute them then.
  for (let i = 0; i < Math.min(n.length, 900); i += 3) if (n[i] !== 0 || n[i + 1] !== 0 || n[i + 2] !== 0) return true;
  return false;
}

function parseAscii(text: string, name: string): ModelData {
  const parts: MeshPart[] = [];
  const solidRe = /solid([^\n]*)\n?([\s\S]*?)endsolid/gi;
  const vRe = /vertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/g;
  let m: RegExpExecArray | null;
  const blocks: [string, string][] = [];
  while ((m = solidRe.exec(text))) blocks.push([m[1].trim(), m[2]]);
  if (!blocks.length) blocks.push(["", text]);
  for (const [label, body] of blocks) {
    const vals: number[] = [];
    vRe.lastIndex = 0;
    let v: RegExpExecArray | null;
    while ((v = vRe.exec(body))) vals.push(+v[1], +v[2], +v[3]);
    const usable = vals.length - (vals.length % 9);
    if (!usable) continue;
    parts.push({ name: label || name, position: Float32Array.from(vals.slice(0, usable)) });
  }
  if (!parts.length) throw new Error("no-geometry");
  return { parts, notes: ["ascii"] };
}
