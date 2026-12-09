// Viewport public API. CONTRACT (day 1, lane C implements `CadViewport` in render/CadViewport.ts; plan 2.5, 2.6).
// The viewport knows meshes and names, never the document. Lane D wires it to the store; lane B draws sketches
// through `sketchOverlay` (render/sketch-overlay.ts, owned by lane B).
import type { BodyKey, TopoName, Vec2, Vec3 } from "../core/doc/schema";
import type { BodyMesh } from "../kernel/protocol";

export type DisplayMode = "shaded" | "shadedEdges" | "wireframe" | "hiddenLine" | "xray";
export type StdView = "front" | "back" | "left" | "right" | "top" | "bottom" | "iso";
export type PickKind = "face" | "edge" | "vertex";

/** What is under the cursor (GPU id pass, priority vertex > edge > face within the pixel radius). */
export type Hit = { body: BodyKey; kind: PickKind; index: number; name: TopoName; point?: Vec3; normal?: Vec3 };

export type Highlight = { body: BodyKey; kind: PickKind; index: number; state: "hover" | "selected" | "error" | "ghost" };

/** Sketch plane frame, world space. */
export type PlaneFrame = { origin: Vec3; x: Vec3; y: Vec3; normal: Vec3 };

export type ViewportEvents = {
  hover: (hit: Hit | null) => void;
  pick: (hit: Hit | null, e: { shift: boolean; ctrl: boolean; alt: boolean }) => void;
  /** Pointer position on the active sketch plane (only while a sketch plane is active). */
  planePointer: (p: Vec2, e: PointerEvent) => void;
  contextMenu: (hit: Hit | null, client: { x: number; y: number }) => void;
};

export interface Viewport {
  /** Mount into a container (canvas fills it, resizes with it). Always LTR. */
  mount(el: HTMLElement): void;
  dispose(): void;

  setBodies(meshes: BodyMesh[]): void;
  removeBodies(keys: BodyKey[]): void;
  setBodyStyle(key: BodyKey, s: { color?: string; visible?: boolean; opacity?: number }): void;
  /** Feature-dialog live preview body (drawn translucent on top). null clears. */
  setPreview(meshes: BodyMesh[] | null): void;

  setHighlights(h: Highlight[]): void;
  /** Pixel radius for picking (larger on touch). */
  setPickRadius(px: number): void;
  /** Restrict picking (e.g. a fillet dialog only accepts edges). */
  setPickFilter(kinds: PickKind[] | null): void;

  setDisplayMode(m: DisplayMode): void;
  setProjection(p: "ortho" | "persp"): void;
  view(v: StdView, animate?: boolean): void;
  fit(target?: BodyKey[]): void;
  /** Align the camera to a sketch plane and route pointer events to `planePointer`. null exits. */
  setSketchPlane(frame: PlaneFrame | null): void;
  /** A three.js Group placed in sketch-plane coordinates; lane B's sketch overlay adds its objects here. */
  readonly sketchOverlay: unknown;

  /** Up to 3 clip planes with caps. */
  setSections(planes: { origin: Vec3; normal: Vec3 }[]): void;
  /** Temporary measure graphics (line between points, label). */
  setMeasure(m: { p1: Vec3; p2: Vec3; label: string } | null): void;
  screenshot(scale?: number): Promise<Blob>;
  /** Request a frame (render on demand). */
  invalidate(): void;

  on<K extends keyof ViewportEvents>(type: K, fn: ViewportEvents[K]): () => void;
}
