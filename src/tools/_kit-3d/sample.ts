// Sample models made in code (no download): a torus knot and a rounded vase, both closed and watertight.
import { partVolumeArea } from "./math";
import type { MeshPart, ModelData } from "./types";
import { writeStl } from "./writers";

/** Closed tube grid (both directions wrap) -> indexed part with outward winding. */
function wrapGrid(nu: number, nv: number, at: (u: number, v: number) => [number, number, number], name: string): MeshPart {
  const position = new Float32Array(nu * nv * 3);
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const p = at(i / nu, j / nv);
      position.set(p, (i * nv + j) * 3);
    }
  const index = new Uint32Array(nu * nv * 6);
  let k = 0;
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const a = i * nv + j, b = ((i + 1) % nu) * nv + j, c = ((i + 1) % nu) * nv + ((j + 1) % nv), d = i * nv + ((j + 1) % nv);
      index.set([a, b, d, b, c, d], k);
      k += 6;
    }
  const part: MeshPart = { name, position, index };
  if (partVolumeArea(part).volume < 0) for (let t = 0; t < index.length; t += 3) [index[t + 1], index[t + 2]] = [index[t + 2], index[t + 1]];
  return part;
}

/** Torus knot (p, q) sized to about `size` mm across, sitting on z = 0. */
export function torusKnot(size = 60, p = 2, q = 3, tubular = 256, radial = 24): ModelData {
  const R = size / 2 / 1.6, tube = R * 0.28;
  const curve = (t: number): [number, number, number] => {
    const u = t * p * Math.PI * 2;
    const cu = Math.cos(u), su = Math.sin(u), qr = (q / p) * u, cs = Math.cos(qr);
    return [R * (2 + cs) * 0.5 * cu, R * (2 + cs) * 0.5 * su, R * Math.sin(qr) * 0.5];
  };
  const part = wrapGrid(
    tubular,
    radial,
    (u, v) => {
      const P1 = curve(u), P2 = curve(u + 0.001);
      const T = [P2[0] - P1[0], P2[1] - P1[1], P2[2] - P1[2]];
      const N = [P2[0] + P1[0], P2[1] + P1[1], P2[2] + P1[2]];
      const B = [T[1] * N[2] - T[2] * N[1], T[2] * N[0] - T[0] * N[2], T[0] * N[1] - T[1] * N[0]];
      const N2 = [B[1] * T[2] - B[2] * T[1], B[2] * T[0] - B[0] * T[2], B[0] * T[1] - B[1] * T[0]];
      const lb = Math.hypot(B[0], B[1], B[2]), ln = Math.hypot(N2[0], N2[1], N2[2]);
      const a = v * Math.PI * 2, cx = -tube * Math.cos(a), cy = tube * Math.sin(a);
      return [P1[0] + (cx * N2[0]) / ln + (cy * B[0]) / lb, P1[1] + (cx * N2[1]) / ln + (cy * B[1]) / lb, P1[2] + (cx * N2[2]) / ln + (cy * B[2]) / lb];
    },
    "torus knot",
  );
  // Sit on the bed.
  let minZ = Infinity;
  for (let i = 2; i < part.position.length; i += 3) minZ = Math.min(minZ, part.position[i]);
  for (let i = 2; i < part.position.length; i += 3) part.position[i] -= minZ;
  return { parts: [part], unit: "mm", up: "z" };
}

/** A closed, wavy vase-like solid of revolution (for compare demos). */
export function wavyVase(height = 70, radius = 22, seg = 96, rings = 64): ModelData {
  const position: number[] = [];
  const index: number[] = [];
  // rings of the outer profile, plus a centre vertex at the bottom and the top
  const prof = (t: number) => radius * (0.75 + 0.25 * Math.sin(t * Math.PI * 1.6 + 0.4)) + 2 * Math.sin(t * Math.PI * 9) * t;
  for (let r = 0; r <= rings; r++) {
    const t = r / rings;
    for (let s = 0; s < seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      const rr = prof(t) * (1 + 0.04 * Math.sin(a * 6 + t * 8));
      position.push(rr * Math.cos(a), rr * Math.sin(a), t * height);
    }
  }
  const bottom = position.length / 3;
  position.push(0, 0, 0);
  const top = bottom + 1;
  position.push(0, 0, height);
  for (let r = 0; r < rings; r++)
    for (let s = 0; s < seg; s++) {
      const a = r * seg + s, b = r * seg + ((s + 1) % seg), c = (r + 1) * seg + ((s + 1) % seg), d = (r + 1) * seg + s;
      index.push(a, b, d, b, c, d);
    }
  for (let s = 0; s < seg; s++) {
    index.push(bottom, (s + 1) % seg, s);
    index.push(top, rings * seg + s, rings * seg + ((s + 1) % seg));
  }
  const part: MeshPart = { name: "vase", position: Float32Array.from(position), index: Uint32Array.from(index) };
  if (partVolumeArea(part).volume < 0) for (let t = 0; t < part.index!.length; t += 3) [part.index![t + 1], part.index![t + 2]] = [part.index![t + 2], part.index![t + 1]];
  return { parts: [part], unit: "mm", up: "z" };
}

export function sampleStlFile(kind: "knot" | "vase" = "knot"): File {
  const m = kind === "knot" ? torusKnot() : wavyVase();
  const bytes = writeStl(m, `nifkit sample ${kind}`);
  return new File([bytes as BlobPart], kind === "knot" ? "sample-knot.stl" : "sample-vase.stl", { type: "model/stl" });
}
