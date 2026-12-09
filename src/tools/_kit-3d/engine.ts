// Shared 3D kit: the three.js side (lazy loaded by Viewer3D and the glTF format, never imported at a tool's top).
// ViewerEngine draws a model with orbit controls, fit, grid/axes/bed, lighting presets, shading modes, wireframe,
// normals, section plane, back-face highlight, bounding box and point-to-point measuring, and takes screenshots.
import {
  AmbientLight,
  AxesHelper,
  Box3,
  Box3Helper,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  GridHelper,
  Group,
  HemisphereLight,
  Line,
  LineBasicMaterial,
  LineSegments,
  LoadingManager,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshNormalMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PMREMGenerator,
  Plane,
  Points,
  PointsMaterial,
  Raycaster,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { VertexNormalsHelper } from "three/examples/jsm/helpers/VertexNormalsHelper.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { bounds, yUpToZUp, zUpToYUp } from "./math";
import type { MeshPart, ModelData, Vec3 } from "./types";
import type { LoadedModel } from "./formats";

import type { ViewOptions, ViewPreset } from "./engine-defaults";
export type { LightPreset, Shading, ViewOptions, ViewPreset } from "./engine-defaults";
export { DEFAULT_VIEW } from "./engine-defaults";

/* ---------------------------------------------------------------- data <-> three */

function geometryOf(p: MeshPart) {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(p.position, 3));
  if (p.index) g.setIndex(new BufferAttribute(p.index, 1));
  if (p.color) g.setAttribute("color", new BufferAttribute(p.color, 3));
  if (p.uv) g.setAttribute("uv", new BufferAttribute(p.uv, 2));
  if (p.kind !== "points") {
    if (p.normal && p.normal.length === p.position.length) g.setAttribute("normal", new BufferAttribute(p.normal, 3));
    else g.computeVertexNormals();
  }
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** Three.js group for a ModelData (positions as they are, Z up). */
export function buildObject(data: ModelData): Group {
  const group = new Group();
  const urls: string[] = [];
  const texCache = new Map<string, Texture>();
  const box = bounds(data);
  const diag = Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]) || 1;
  for (const p of data.parts) {
    const g = geometryOf(p);
    if (p.kind === "points") {
      const m = new PointsMaterial({ size: diag / 400, vertexColors: !!p.color, color: p.color ? 0xffffff : new Color(...(p.baseColor ?? [0.55, 0.62, 0.72])) });
      const pts = new Points(g, m);
      pts.name = p.name;
      group.add(pts);
      continue;
    }
    const m = new MeshStandardMaterial({
      color: p.color ? 0xffffff : p.baseColor ? new Color(...p.baseColor) : 0xffffff,
      vertexColors: !!p.color,
      roughness: 0.55,
      metalness: 0.05,
      side: DoubleSide,
      transparent: p.opacity !== undefined && p.opacity < 1,
      opacity: p.opacity ?? 1,
    });
    m.userData.hasOwnColor = !!(p.color || p.baseColor || p.map);
    if (p.map && data.textures?.[p.map]) {
      let tex = texCache.get(p.map);
      if (!tex) {
        const url = URL.createObjectURL(data.textures[p.map]);
        urls.push(url);
        tex = new TextureLoader().load(url, () => group.dispatchEvent({ type: "texture" } as never));
        tex.colorSpace = SRGBColorSpace;
        texCache.set(p.map, tex);
      }
      m.map = tex;
    }
    const mesh = new Mesh(g, m);
    mesh.name = p.name;
    group.add(mesh);
  }
  group.userData.revoke = () => urls.forEach((u) => URL.revokeObjectURL(u));
  return group;
}

/** World-space ModelData (Z up) from a three.js object, e.g. a loaded glTF scene (Y up). */
export function objectToData(root: Object3D, yUp: boolean): ModelData {
  root.updateMatrixWorld(true);
  const parts: MeshPart[] = [];
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh && !(o as Points).isPoints) return;
    const g = mesh.geometry as BufferGeometry;
    const pos = g.getAttribute("position");
    if (!pos) return;
    const position = new Float32Array(pos.count * 3);
    const v = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      position[3 * i] = v.x;
      position[3 * i + 1] = v.y;
      position[3 * i + 2] = v.z;
    }
    const part: MeshPart = { name: mesh.name || `part ${parts.length + 1}`, position, kind: (o as Points).isPoints ? "points" : "mesh" };
    if (g.index) part.index = Uint32Array.from(g.index.array as ArrayLike<number>);
    if (mesh.matrixWorld.determinant() < 0 && part.index) {
      const ix = part.index;
      for (let t = 0; t < ix.length; t += 3) [ix[t + 1], ix[t + 2]] = [ix[t + 2], ix[t + 1]];
    }
    const col = g.getAttribute("color");
    if (col) {
      const c = new Float32Array(col.count * 3);
      for (let i = 0; i < col.count; i++) {
        c[3 * i] = col.getX(i);
        c[3 * i + 1] = col.getY(i);
        c[3 * i + 2] = col.getZ(i);
      }
      part.color = c;
    }
    const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as MeshStandardMaterial | undefined;
    if (mat?.color) part.baseColor = [mat.color.r, mat.color.g, mat.color.b];
    parts.push(part);
  });
  const data: ModelData = { parts, unit: "m", up: "z" };
  if (yUp) yUpToZUp(data);
  return data;
}

export async function loadGltf(main: File, all: File[]): Promise<Omit<LoadedModel, "stats">> {
  const urls: string[] = [];
  const manager = new LoadingManager();
  manager.setURLModifier((url) => {
    const name = decodeURIComponent(url.split(/[\\/]/).pop() ?? "").toLowerCase();
    const f = all.find((x) => x.name.toLowerCase() === name);
    if (!f) return url;
    const u = URL.createObjectURL(f);
    urls.push(u);
    return u;
  });
  const loader = new GLTFLoader(manager);
  loader.setMeshoptDecoder(MeshoptDecoder);
  const isGlb = /\.glb$/i.test(main.name);
  const src = isGlb ? await main.arrayBuffer() : await main.text();
  if (/KHR_draco_mesh_compression/.test(isGlb ? new TextDecoder().decode(new Uint8Array(src as ArrayBuffer, 0, Math.min(65536, (src as ArrayBuffer).byteLength))) : (src as string))) throw new Error("draco");
  const gltf = await new Promise<{ scene: Group }>((res, rej) => loader.parse(src, "", (g) => res(g as unknown as { scene: Group }), (e) => rej(e instanceof Error ? e : new Error("parse"))));
  // Let textures finish before revoking.
  setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), 30000);
  const data = objectToData(gltf.scene, true);
  if (!data.parts.length) throw new Error("no-geometry");
  // Display: the original scene turned to Z up.
  const wrap = new Group();
  gltf.scene.rotation.x = Math.PI / 2;
  wrap.add(gltf.scene);
  return { data, name: main.name, format: "gltf", bytes: all.reduce((s, f) => s + f.size, 0), display: wrap };
}

/** Binary glTF from ModelData. Expects metres and Z up; writes Y up as glTF requires. */
export async function writeGlb(data: ModelData): Promise<ArrayBuffer> {
  const yup: ModelData = {
    ...data,
    parts: data.parts.map((p) => ({ ...p, position: zUpToYUp(p.position), normal: p.normal ? zUpToYUp(p.normal) : undefined })),
  };
  const obj = buildObject(yup);
  // Clean materials for export.
  obj.traverse((o) => {
    const m = (o as Mesh).material as MeshStandardMaterial | undefined;
    if (m) m.side = 0 as never;
  });
  const out = await new GLTFExporter().parseAsync(obj, { binary: true });
  obj.userData.revoke?.();
  return out as ArrayBuffer;
}

/* ---------------------------------------------------------------- viewer */

type CapUniforms = { uCap: { value: Color }; uCapOn: { value: number } };

function addCap(m: Material, u: CapUniforms) {
  m.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.uCap = u.uCap;
    shader.uniforms.uCapOn = u.uCapOn;
    shader.fragmentShader = "uniform vec3 uCap;\nuniform float uCapOn;\n" + shader.fragmentShader.replace("#include <dithering_fragment>", "#include <dithering_fragment>\nif (uCapOn > 0.5 && !gl_FrontFacing) gl_FragColor = vec4(uCap, 1.0);");
  };
  m.customProgramCacheKey = () => "nifkit-cap";
  m.userData.cap = true;
}

function niceStep(x: number) {
  const p = Math.pow(10, Math.floor(Math.log10(x)));
  const f = x / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
}

export class ViewerEngine {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(40, 1, 0.01, 1000);
  readonly controls: OrbitControls;
  private host: HTMLElement;
  private root = new Group();
  private helpers = new Group();
  private lights = new Group();
  private model: Object3D | null = null;
  private meshes: Mesh[] = [];
  private originals = new Map<Mesh, Material | Material[]>();
  private overlays: Object3D[] = [];
  private opts: ViewOptions;
  private box = new Box3();
  private frame = 0;
  private ro: ResizeObserver;
  private plane = new Plane(new Vector3(0, 0, -1), 0);
  private cap: CapUniforms = { uCap: { value: new Color("#e8a33d") }, uCapOn: { value: 0 } };
  private env: Texture | null = null;
  private pmrem: PMREMGenerator;
  private mats: Record<string, Material> = {};
  private measurePts: Vector3[] = [];
  private measureObj = new Group();
  private labels: { el: HTMLDivElement; at: Vector3 }[] = [];
  private down: Vector2 | null = null;
  private syncing = false;
  /** True when the normals overlay was skipped because the model is too dense. */
  normalsSkipped = false;
  onMeasure?: (d: number | null) => void;
  onCamera?: (pos: Vec3, target: Vec3) => void;

  constructor(host: HTMLElement, opts: ViewOptions) {
    this.host = host;
    this.opts = opts;
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.localClippingEnabled = true;
    const canvas = this.renderer.domElement;
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.touchAction = "none";
    host.appendChild(canvas);
    this.pmrem = new PMREMGenerator(this.renderer);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.addEventListener("change", () => {
      this.request();
      if (!this.syncing) this.onCamera?.(this.camera.position.toArray() as Vec3, this.controls.target.toArray() as Vec3);
    });
    this.scene.add(this.lights, this.root, this.helpers, this.measureObj);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointerup", this.onUp);
    this.buildMaterials();
    this.applyLights();
    this.resize();
  }

  private buildMaterials() {
    const clay = new MeshStandardMaterial({ color: this.opts.modelColor, roughness: 0.6, metalness: 0.05, side: DoubleSide });
    const normals = new MeshNormalMaterial({ side: DoubleSide });
    const xray = new MeshStandardMaterial({ color: this.opts.modelColor, transparent: true, opacity: 0.28, depthWrite: false, side: DoubleSide, roughness: 0.4 });
    const unlit = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });
    for (const m of [clay, normals, xray, unlit]) addCap(m, this.cap);
    this.mats = { clay, normals, xray, unlit, wire: new MeshBasicMaterial({ color: 0x1f2937, wireframe: true, transparent: true, opacity: 0.25, depthTest: true }) };
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.request();
  }

  request = () => {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.render();
    });
  };

  render() {
    this.renderer.render(this.scene, this.camera);
    this.placeLabels();
  }

  /** Shows a model (null clears). `display` replaces the scene built from data (textured glTF, custom materials). */
  setModel(m: { data: ModelData; display?: unknown } | null, { keepCamera = false, view = "iso" as ViewPreset } = {}) {
    this.clearModel();
    if (!m) {
      this.request();
      return;
    }
    const obj = (m.display as Object3D | undefined) ?? buildObject(m.data);
    if (!m.display) obj.userData.own = true;
    this.model = obj;
    this.root.add(obj);
    obj.addEventListener("texture" as never, this.request as never);
    // Sit on the bed: centre in x/y, lowest point at z = 0.
    obj.position.set(0, 0, 0);
    obj.updateMatrixWorld(true);
    const b = new Box3().setFromObject(obj);
    const c = b.getCenter(new Vector3());
    obj.position.set(-c.x, -c.y, -b.min.z);
    obj.updateMatrixWorld(true);
    this.box.setFromObject(obj);
    obj.traverse((o) => {
      if ((o as Mesh).isMesh) {
        this.meshes.push(o as Mesh);
        this.originals.set(o as Mesh, (o as Mesh).material);
        const mats = Array.isArray((o as Mesh).material) ? ((o as Mesh).material as Material[]) : [(o as Mesh).material as Material];
        for (const mm of mats) if (!mm.userData.cap) addCap(mm, this.cap);
      }
    });
    this.clearMeasure();
    this.apply(this.opts, true);
    if (!keepCamera) this.fit(view);
  }

  private clearModel() {
    for (const o of this.overlays) {
      o.parent?.remove(o);
      (o as Mesh).geometry?.dispose?.();
    }
    this.overlays = [];
    if (this.model) {
      this.root.remove(this.model);
      if (this.model.userData.own) {
        this.model.traverse((o) => {
          const mesh = o as Mesh;
          mesh.geometry?.dispose?.();
          const orig = this.originals.get(mesh) ?? mesh.material;
          for (const mm of Array.isArray(orig) ? orig : orig ? [orig] : []) {
            (mm as MeshStandardMaterial).map?.dispose();
            mm.dispose();
          }
        });
        this.model.userData.revoke?.();
      }
    }
    this.model = null;
    this.meshes = [];
    this.originals.clear();
  }

  /** Model bounding box in world space (after placement). */
  get bounds() {
    return this.box.clone();
  }

  setOptions(o: ViewOptions) {
    this.apply(o, false);
  }

  private apply(o: ViewOptions, force: boolean) {
    const prev = this.opts;
    this.opts = o;
    const size = this.box.isEmpty() ? new Vector3(1, 1, 1) : this.box.getSize(new Vector3());
    const diag = Math.max(size.length(), 1e-6);
    if (force || prev.light !== o.light) this.applyLights();
    if (force || prev.modelColor !== o.modelColor) {
      (this.mats.clay as MeshStandardMaterial).color.set(o.modelColor);
      (this.mats.xray as MeshStandardMaterial).color.set(o.modelColor);
    }
    // Materials per shading mode.
    for (const mesh of this.meshes) {
      const orig = this.originals.get(mesh)!;
      const own = Array.isArray(orig) || !!(orig as Material).userData.hasOwnColor || !this.model?.userData.own;
      let mat: Material | Material[] = orig;
      if (o.ownMaterials) mat = orig;
      else if (o.unlit) mat = this.mats.unlit;
      else if (o.shading === "normals") mat = this.mats.normals;
      else if (o.shading === "xray") mat = this.mats.xray;
      else if (o.shading === "clay" || !own) mat = this.mats.clay;
      mesh.material = mat;
    }
    // Section plane.
    const on = o.section !== "off" && !this.box.isEmpty();
    if (on) {
      const ax = o.section === "x" ? 0 : o.section === "y" ? 1 : 2;
      const lo = this.box.min.getComponent(ax), hi = this.box.max.getComponent(ax);
      const at = lo + (hi - lo) * Math.min(1, Math.max(0, o.sectionPos));
      const n = new Vector3();
      n.setComponent(ax, o.sectionFlip ? 1 : -1);
      this.plane.set(n, o.sectionFlip ? -at : at);
    }
    const planes = on ? [this.plane] : [];
    const all = new Set<Material>(Object.values(this.mats));
    for (const v of this.originals.values()) for (const mm of Array.isArray(v) ? v : [v]) all.add(mm);
    for (const mm of all) {
      if (mm.clippingPlanes?.length !== planes.length) mm.needsUpdate = true;
      mm.clippingPlanes = planes;
      if (mm.side !== DoubleSide) {
        mm.side = DoubleSide;
        mm.needsUpdate = true;
      }
    }
    this.cap.uCapOn.value = on || o.backfaces ? 1 : 0;
    this.cap.uCap.value.set(on ? "#e8a33d" : "#e5484d");
    // Overlays and helpers are rebuilt on every change (cheap: they share the model geometry).
    for (const ov of this.overlays) ov.parent?.remove(ov);
    this.overlays = [];
    this.helpers.traverse((h) => {
      if (h === this.helpers) return;
      (h as VertexNormalsHelper).dispose?.();
    });
    this.helpers.clear();
    if (o.wireframe)
      for (const mesh of this.meshes) {
        const w = new Mesh(mesh.geometry, this.mats.wire);
        w.renderOrder = 1;
        mesh.add(w);
        this.overlays.push(w);
      }
    this.normalsSkipped = false;
    if (o.normals) {
      let verts = 0;
      for (const mesh of this.meshes) verts += (mesh.geometry as BufferGeometry).getAttribute("position").count;
      if (verts <= 150000) for (const mesh of this.meshes) this.helpers.add(new VertexNormalsHelper(mesh, diag * 0.02, 0x2f9e44));
      else this.normalsSkipped = true;
    }
    if (o.grid) {
      const extent = Math.max(size.x, size.y, o.bed ? Math.max(o.bed[0], o.bed[1]) : 0) * 1.6 || 1;
      const step = niceStep(extent / 12);
      const n = Math.max(2, Math.ceil(extent / step / 2) * 2);
      const grid = new GridHelper(n * step, n, 0x888888, 0x888888);
      grid.rotation.x = Math.PI / 2;
      for (const gm of (Array.isArray(grid.material) ? grid.material : [grid.material]) as Material[]) {
        gm.transparent = true;
        gm.opacity = 0.28;
        gm.depthWrite = false;
      }
      this.helpers.add(grid);
    }
    if (o.axes) this.helpers.add(new AxesHelper(diag * 0.6));
    if (o.bbox && !this.box.isEmpty()) this.helpers.add(new Box3Helper(this.box, 0x3b82f6));
    if (o.bed) {
      const [w, d, h] = o.bed;
      const fits = size.x <= w + 1e-6 && size.y <= d + 1e-6 && size.z <= h + 1e-6;
      const pts: number[] = [];
      const c = [
        [-w / 2, -d / 2],
        [w / 2, -d / 2],
        [w / 2, d / 2],
        [-w / 2, d / 2],
      ];
      for (let i = 0; i < 4; i++) {
        const a = c[i], b = c[(i + 1) % 4];
        pts.push(a[0], a[1], 0, b[0], b[1], 0, a[0], a[1], h, b[0], b[1], h, a[0], a[1], 0, a[0], a[1], h);
      }
      const g = new BufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute(pts, 3));
      this.helpers.add(new LineSegments(g, new LineBasicMaterial({ color: fits ? 0x22c55e : 0xef4444, transparent: true, opacity: 0.8 })));
    }
    // Labels: bounding box size.
    this.setLabels(o);
    if (!o.measure && prev.measure) this.clearMeasure();
    this.request();
  }

  private applyLights() {
    this.lights.clear();
    this.scene.environment = null;
    const preset = this.opts.light;
    if (preset === "studio") {
      if (!this.env) this.env = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = this.env;
      this.scene.environmentIntensity = 0.75;
      const key = new DirectionalLight(0xffffff, 1.4);
      key.position.set(1, -1.5, 2);
      this.lights.add(key, new AmbientLight(0xffffff, 0.15));
    } else if (preset === "soft") {
      const hemi = new HemisphereLight(0xffffff, 0x8899aa, 2.2);
      hemi.position.set(0, 0, 1);
      const fill = new DirectionalLight(0xffffff, 0.6);
      fill.position.set(-1, -1, 1);
      this.lights.add(hemi, fill);
    } else {
      const key = new DirectionalLight(0xffffff, 3.2);
      key.position.set(2, -0.6, 1.2);
      const rim = new DirectionalLight(0x9db8ff, 1.2);
      rim.position.set(-1.5, 2, 0.6);
      this.lights.add(key, rim, new AmbientLight(0xffffff, 0.08));
    }
    // Lights follow the camera direction loosely: attach to camera space for consistent look.
    this.request();
  }

  fit(view: ViewPreset = "iso") {
    const b = this.box.isEmpty() ? new Box3(new Vector3(-1, -1, 0), new Vector3(1, 1, 1)) : this.box;
    const center = b.getCenter(new Vector3());
    const r = Math.max(b.getSize(new Vector3()).length() / 2, 1e-4);
    const dist = r / Math.sin((this.camera.fov * Math.PI) / 360) * 1.08;
    const dirs: Record<ViewPreset, Vec3> = {
      iso: [0.9, -1.25, 0.85],
      front: [0, -1, 0.0001],
      back: [0, 1, 0.0001],
      left: [-1, 0, 0.0001],
      right: [1, 0, 0.0001],
      top: [0.0001, -0.0001, 1],
      bottom: [0.0001, -0.0001, -1],
    };
    const d = new Vector3(...dirs[view]).normalize();
    this.camera.position.copy(center).addScaledVector(d, dist);
    this.camera.near = dist / 200;
    this.camera.far = dist * 50;
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(center);
    this.controls.update();
    this.request();
  }

  setCamera(pos: Vec3, target: Vec3) {
    this.syncing = true;
    this.camera.position.set(...pos);
    this.controls.target.set(...target);
    this.controls.update();
    this.syncing = false;
    this.request();
  }

  async screenshot(scale = 2): Promise<Blob | null> {
    const prev = this.renderer.getPixelRatio();
    this.renderer.setPixelRatio(Math.min(4, prev * scale));
    this.resize();
    this.renderer.render(this.scene, this.camera);
    const blob = await new Promise<Blob | null>((res) => this.renderer.domElement.toBlob(res, "image/png"));
    this.renderer.setPixelRatio(prev);
    this.resize();
    return blob;
  }

  /* ------------------------------------------------ measuring */

  private onDown = (e: PointerEvent) => {
    this.down = new Vector2(e.clientX, e.clientY);
  };

  private onUp = (e: PointerEvent) => {
    if (!this.opts.measure || !this.down) return;
    const moved = Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y);
    this.down = null;
    if (moved > 5) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const hits = ray.intersectObjects(this.meshes, false).filter((h) => this.opts.section === "off" || this.plane.distanceToPoint(h.point) >= -1e-6);
    if (!hits.length) return;
    if (this.measurePts.length >= 2) this.measurePts = [];
    this.measurePts.push(hits[0].point.clone());
    this.drawMeasure();
  };

  clearMeasure() {
    this.measurePts = [];
    this.drawMeasure();
  }

  private drawMeasure() {
    this.measureObj.traverse((o) => (o as Mesh).geometry?.dispose?.());
    this.measureObj.clear();
    const diag = Math.max(this.box.getSize(new Vector3()).length(), 1e-6);
    const mat = new MeshBasicMaterial({ color: 0xf43f5e, depthTest: false });
    for (const p of this.measurePts) {
      const s = new Mesh(new SphereGeometry(diag * 0.008, 16, 12), mat);
      s.position.copy(p);
      s.renderOrder = 10;
      this.measureObj.add(s);
    }
    let d: number | null = null;
    if (this.measurePts.length === 2) {
      const g = new BufferGeometry().setFromPoints(this.measurePts);
      const line = new Line(g, new LineBasicMaterial({ color: 0xf43f5e, depthTest: false }));
      line.renderOrder = 10;
      this.measureObj.add(line);
      d = this.measurePts[0].distanceTo(this.measurePts[1]);
    }
    this.onMeasure?.(d);
    this.setLabels(this.opts);
    this.request();
  }

  /* ------------------------------------------------ labels */

  private setLabels(o: ViewOptions) {
    for (const l of this.labels) l.el.remove();
    this.labels = [];
    const add = (text: string, at: Vector3, tone: "box" | "measure") => {
      const el = document.createElement("div");
      el.className =
        "pointer-events-none absolute start-0 top-0 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium shadow-xs tabular-nums " +
        (tone === "measure" ? "bg-semantic-error text-white" : "bg-surface-card/90 text-text-primary border border-border");
      el.dir = "ltr";
      el.textContent = text;
      this.host.appendChild(el);
      this.labels.push({ el, at });
    };
    if (o.bbox && !this.box.isEmpty()) {
      const b = this.box, s = b.getSize(new Vector3());
      add(`X ${o.formatLength(s.x)}`, new Vector3((b.min.x + b.max.x) / 2, b.min.y, b.min.z), "box");
      add(`Y ${o.formatLength(s.y)}`, new Vector3(b.max.x, (b.min.y + b.max.y) / 2, b.min.z), "box");
      add(`Z ${o.formatLength(s.z)}`, new Vector3(b.max.x, b.min.y, (b.min.z + b.max.z) / 2), "box");
    }
    if (this.measurePts.length === 2) {
      const mid = this.measurePts[0].clone().add(this.measurePts[1]).multiplyScalar(0.5);
      add(o.formatLength(this.measurePts[0].distanceTo(this.measurePts[1])), mid, "measure");
    }
  }

  private placeLabels() {
    if (!this.labels.length) return;
    const w = this.host.clientWidth, h = this.host.clientHeight;
    const rtl = getComputedStyle(this.host).direction === "rtl";
    for (const l of this.labels) {
      const p = l.at.clone().project(this.camera);
      const x = ((p.x + 1) / 2) * w, y = ((1 - p.y) / 2) * h;
      const hidden = p.z > 1 || x < 0 || y < 0 || x > w || y > h;
      l.el.style.visibility = hidden ? "hidden" : "visible";
      // Logical start-0 flips in RTL, so mirror x there.
      l.el.style.transform = `translate(${rtl ? -(w - x) : x}px, ${y}px) translate(${rtl ? "50%" : "-50%"}, -50%)`;
    }
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.ro.disconnect();
    this.renderer.domElement.removeEventListener("pointerdown", this.onDown);
    this.renderer.domElement.removeEventListener("pointerup", this.onUp);
    this.clearModel();
    for (const l of this.labels) l.el.remove();
    this.controls.dispose();
    for (const m of Object.values(this.mats)) m.dispose();
    this.env?.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

/** True when WebGL2 (or WebGL1) is available. */
export function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export type { Points };

/** Turns a display object a quarter turn about a world axis (used when the user re-orients a textured model). */
export function rotateDisplay(obj: unknown, axis: "x" | "y" | "z") {
  const o = obj as Object3D;
  const v = new Vector3(axis === "x" ? 1 : 0, axis === "y" ? 1 : 0, axis === "z" ? 1 : 0);
  o.rotateOnWorldAxis(v, Math.PI / 2);
  o.updateMatrixWorld(true);
}
