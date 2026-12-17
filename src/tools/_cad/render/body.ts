// One kernel body on screen: shaded faces (per-face colour attribute for highlights), crisp feature edges
// (LineSegments2, per-segment colours) plus a dashed hidden-edge pass, and a BVH for face picking.
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  GreaterDepth,
  Group,
  Mesh,
  MeshBasicMaterial,
  SRGBColorSpace,
  MeshStandardMaterial,
  type Plane,
} from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { MeshBVH } from "three-mesh-bvh";
import type { BodyMesh } from "../kernel/protocol";
import { paintFace, toLinear, unshareFaceVertices, type V3 } from "./math";
import type { CadTheme } from "./theme";
import type { DisplayMode } from "./viewport";

export const EDGE_PX = 1.25;

export type BodyStyle = { color?: string; visible?: boolean; opacity?: number };

export class BodyView {
  readonly key: string;
  readonly group = new Group();
  mesh: BodyMesh;
  /** Display copies (faces may have been unshared). */
  index!: Uint32Array;
  positions!: Float32Array;
  colors!: Float32Array;
  geom!: BufferGeometry;
  bvh!: MeshBVH;
  faces!: Mesh;
  edges!: LineSegments2;
  hidden!: LineSegments2;
  edgeColors!: Float32Array;
  readonly faceMat: MeshStandardMaterial;
  readonly lineMat: LineMaterial;
  readonly hiddenMat: LineMaterial;
  readonly hlMat: MeshBasicMaterial;
  style: BodyStyle = {};
  base: V3 = [0.8, 0.8, 0.8];
  edgeBase: V3 = [0, 0, 0];

  constructor(m: BodyMesh, preview = false) {
    this.key = m.body;
    this.mesh = m;
    this.faceMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    this.hlMat = new MeshBasicMaterial({ vertexColors: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    this.lineMat = new LineMaterial({ linewidth: EDGE_PX, vertexColors: true, worldUnits: false });
    this.hiddenMat = new LineMaterial({ linewidth: 1, vertexColors: false, worldUnits: false, dashed: true, dashScale: 1, dashSize: 3, gapSize: 3, transparent: true, opacity: 0.55, depthWrite: false });
    this.hiddenMat.depthFunc = GreaterDepth;
    this.faceMat.userData.preview = preview;
    if (preview) {
      this.faceMat.transparent = true;
      this.faceMat.opacity = 0.45;
      this.faceMat.depthWrite = false;
    }
    this.build(m);
  }

  /** (Re)build from a mesh; keeps materials and the group so swaps never flicker. */
  build(m: BodyMesh) {
    this.mesh = m;
    this.disposeGeometry();
    this.group.clear();
    const u = unshareFaceVertices(m.positions, m.normals, m.index, m.faceRanges);
    this.positions = u.positions;
    this.index = u.index;
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(u.positions, 3));
    if (u.normals.length === u.positions.length) g.setAttribute("normal", new BufferAttribute(u.normals, 3));
    g.setIndex(new BufferAttribute(u.index, 1));
    if (u.normals.length !== u.positions.length) g.computeVertexNormals();
    this.colors = new Float32Array(u.positions.length);
    const ca = new BufferAttribute(this.colors, 3);
    ca.setUsage(35048 /* DynamicDrawUsage */);
    g.setAttribute("color", ca);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    this.geom = g;
    this.bvh = new MeshBVH(g, { maxLeafSize: 12 });
    this.faces = new Mesh(g, this.faceMat);
    this.faces.name = `body:${m.body}`;
    this.faces.renderOrder = 0;

    const lg = new LineSegmentsGeometry();
    lg.setPositions(m.edgePositions.length ? m.edgePositions : new Float32Array(6));
    this.edgeColors = new Float32Array(Math.max(6, m.edgePositions.length));
    lg.setColors(this.edgeColors);
    this.edges = new LineSegments2(lg, this.lineMat);
    this.edges.renderOrder = 1;
    this.edges.visible = m.edgePositions.length > 0;
    this.hidden = new LineSegments2(lg, this.hiddenMat);
    this.hidden.computeLineDistances();
    this.hidden.renderOrder = 2;
    this.hidden.visible = false;
    this.group.add(this.faces, this.edges, this.hidden);
  }

  /** Base colours from the theme and the body style; resets every highlight. */
  repaint(theme: CadTheme) {
    this.base = toLinear(this.style.color ? hexToV3(this.style.color) : theme.body);
    this.edgeBase = toLinear(theme.edge);
    fill3(this.colors, this.base);
    (this.geom.getAttribute("color") as BufferAttribute).needsUpdate = true;
    fill3(this.edgeColors, this.edgeBase);
    this.flushEdgeColors();
  }

  /** rgb is linear (use toLinear on theme colours). */
  paintFace(face: number, rgb: V3) {
    const attr = this.geom.getAttribute("color") as BufferAttribute;
    const [start, count] = paintFace(this.colors, this.index, this.mesh.faceRanges, face, rgb);
    if (count) attr.addUpdateRange(start * 3, count * 3);
    attr.needsUpdate = true;
  }

  paintEdge(edge: number, rgb: V3) {
    const r = this.mesh.edgeRanges;
    const s = r[2 * edge], c = r[2 * edge + 1];
    for (let i = s * 6; i < (s + c) * 6; i += 3) {
      this.edgeColors[i] = rgb[0];
      this.edgeColors[i + 1] = rgb[1];
      this.edgeColors[i + 2] = rgb[2];
    }
  }

  /** Push edge colour changes to the GPU (LineSegmentsGeometry keeps them in one interleaved buffer). */
  flushEdgeColors() {
    const start = this.edges.geometry.getAttribute("instanceColorStart") as unknown as { data: { array: Float32Array; needsUpdate: boolean } } | undefined;
    if (start?.data && start.data.array.length === this.edgeColors.length) {
      start.data.array.set(this.edgeColors);
      start.data.needsUpdate = true;
    } else (this.edges.geometry as LineSegmentsGeometry).setColors(this.edgeColors);
  }

  applyMode(mode: DisplayMode, theme: CadTheme) {
    const vis = this.style.visible !== false;
    this.group.visible = vis;
    const op = this.style.opacity ?? 1;
    const fm = this.faceMat;
    this.faces.visible = mode !== "wireframe";
    this.faces.material = mode === "hiddenLine" ? this.hlMat : fm;
    if (mode === "hiddenLine") {
      // Faces become the background colour: they only hide what is behind them.
      this.hlMat.color.setRGB(...theme.bg, SRGBColorSpace);
    }
    const xray = mode === "xray";
    const transparent = xray || op < 1 || fm.userData.preview === true;
    if (fm.transparent !== transparent) fm.needsUpdate = true;
    fm.transparent = transparent || fm.opacity < 1;
    fm.opacity = xray ? Math.min(op, 0.3) : fm.userData.preview ? 0.45 : op;
    fm.depthWrite = !xray && !fm.userData.preview && op >= 1;
    this.edges.visible = mode !== "shaded" && this.mesh.edgePositions.length > 0;
    this.hidden.visible = mode === "hiddenLine" && this.mesh.edgePositions.length > 0;
    this.hiddenMat.color.setRGB(...theme.hiddenEdge, SRGBColorSpace);
  }

  setResolution(w: number, h: number) {
    this.lineMat.resolution.set(w, h);
    this.hiddenMat.resolution.set(w, h);
  }

  setClipping(planes: Plane[]) {
    for (const m of [this.faceMat, this.hlMat, this.lineMat, this.hiddenMat]) {
      if ((m.clippingPlanes?.length ?? 0) !== planes.length) m.needsUpdate = true;
      m.clippingPlanes = planes;
    }
  }

  private disposeGeometry() {
    this.geom?.dispose();
    this.edges?.geometry.dispose();
  }

  dispose() {
    this.disposeGeometry();
    for (const m of [this.faceMat, this.hlMat, this.lineMat, this.hiddenMat]) m.dispose();
    this.group.removeFromParent();
  }
}

function fill3(a: Float32Array, c: V3) {
  for (let i = 0; i + 2 < a.length; i += 3) {
    a[i] = c[0];
    a[i + 1] = c[1];
    a[i + 2] = c[2];
  }
}

export function hexToV3(s: string): V3 {
  const m = s.trim().match(/^#?([0-9a-f]{6})$/i);
  if (!m) return [0.8, 0.8, 0.8];
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
