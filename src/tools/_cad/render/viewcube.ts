// View cube: an HTML/CSS 3D cube in the viewport corner that turns with the camera. Clicking a face, edge
// or corner animates to that view (the clicked region's face normals summed give the direction).
import { cubeRegionDir, qConj, qRotate, type Q, type V3 } from "./math";

export type CubeLabels = { top: string; bottom: string; front: string; back: string; left: string; right: string };
export const DEFAULT_CUBE_LABELS: CubeLabels = { top: "Top", bottom: "Bottom", front: "Front", back: "Back", left: "Left", right: "Right" };

/** Cube faces: world normal plus the in-face "right" and "down" axes used to lay out the 3×3 hot zones. */
const FACES: { key: keyof CubeLabels; n: V3; r: V3; d: V3 }[] = [
  { key: "front", n: [0, -1, 0], r: [1, 0, 0], d: [0, 0, -1] },
  { key: "back", n: [0, 1, 0], r: [-1, 0, 0], d: [0, 0, -1] },
  { key: "right", n: [1, 0, 0], r: [0, 1, 0], d: [0, 0, -1] },
  { key: "left", n: [-1, 0, 0], r: [0, -1, 0], d: [0, 0, -1] },
  { key: "top", n: [0, 0, 1], r: [1, 0, 0], d: [0, -1, 0] },
  { key: "bottom", n: [0, 0, -1], r: [1, 0, 0], d: [0, 1, 0] },
];

const SIZE = 76;

export class ViewCube {
  readonly el: HTMLDivElement;
  private cube: HTMLDivElement;
  private faceEls: HTMLDivElement[] = [];

  constructor(host: HTMLElement, private onPick: (dir: V3) => void, labels: CubeLabels = DEFAULT_CUBE_LABELS) {
    const el = document.createElement("div");
    el.className = "cad-viewcube";
    el.setAttribute("dir", "ltr");
    Object.assign(el.style, { position: "absolute", top: "10px", right: "10px", width: `${SIZE}px`, height: `${SIZE}px`, perspective: "none", zIndex: "2", userSelect: "none", touchAction: "none" } as CSSStyleDeclaration);
    const cube = document.createElement("div");
    Object.assign(cube.style, { position: "absolute", inset: "0", transformStyle: "preserve-3d" } as CSSStyleDeclaration);
    el.appendChild(cube);
    this.el = el;
    this.cube = cube;
    const h = SIZE / 2;
    for (const f of FACES) {
      const face = document.createElement("div");
      face.setAttribute("role", "group");
      Object.assign(face.style, {
        position: "absolute", left: "0", top: "0", width: `${SIZE}px`, height: `${SIZE}px`, boxSizing: "border-box",
        display: "grid", gridTemplateColumns: "22% 56% 22%", gridTemplateRows: "22% 56% 22%",
        border: "1px solid rgb(var(--fx-border-strong, 160 160 170))", background: "rgb(var(--fx-surface-card, 255 255 255) / 0.92)",
        color: "rgb(var(--fx-text-secondary, 80 80 90))", font: "600 10px/1 system-ui, sans-serif", letterSpacing: "0.02em",
        backfaceVisibility: "hidden", transform: faceTransform(f.n, f.r, f.d, h),
      } as CSSStyleDeclaration);
      for (let row = -1; row <= 1; row++) {
        for (let col = -1; col <= 1; col++) {
          const z = document.createElement("button");
          z.type = "button";
          const dirs: V3[] = [f.n];
          if (col) dirs.push(scale(f.r, col));
          if (row) dirs.push(scale(f.d, row));
          const dir = cubeRegionDir(dirs);
          const isCenter = !row && !col;
          z.textContent = isCenter ? labels[f.key] : "";
          z.title = isCenter ? labels[f.key] : "";
          z.setAttribute("aria-label", isCenter ? labels[f.key] : `${labels[f.key]} ${row || col ? "edge" : ""}`.trim());
          if (!isCenter) z.tabIndex = -1;
          Object.assign(z.style, { all: "unset", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", whiteSpace: "nowrap" } as CSSStyleDeclaration);
          z.addEventListener("pointerenter", () => (z.style.background = "rgb(var(--fx-brand-primary, 79 70 229) / 0.28)"));
          z.addEventListener("pointerleave", () => (z.style.background = ""));
          z.addEventListener("click", (e) => {
            e.stopPropagation();
            this.onPick(dir);
          });
          face.appendChild(z);
        }
      }
      cube.appendChild(face);
      this.faceEls.push(face);
    }
    host.appendChild(el);
  }

  /** Turn the cube to match a camera orientation (camera quaternion, Z-up world). */
  update(quat: Q) {
    // World -> camera rotation, then camera (x right, y up) -> CSS (x right, y down).
    const inv = qConj(quat);
    const ex = qRotate(inv, [1, 0, 0]), ey = qRotate(inv, [0, 1, 0]), ez = qRotate(inv, [0, 0, 1]);
    // CSS matrix3d is column-major; columns are the images of world axes in CSS space (y and z flipped).
    const m = [ex[0], -ex[1], -ex[2], 0, ey[0], -ey[1], -ey[2], 0, ez[0], -ez[1], -ez[2], 0, 0, 0, 0, 1];
    this.cube.style.transform = `matrix3d(${m.map((v) => (Math.abs(v) < 1e-9 ? 0 : +v.toFixed(6))).join(",")})`;
  }

  dispose() {
    this.el.remove();
  }
}

const scale = (v: V3, s: number): V3 => [v[0] * s, v[1] * s, v[2] * s];

/** CSS transform placing a SIZE×SIZE div as the cube face with world normal n (world Z up, CSS y down). */
function faceTransform(n: V3, r: V3, d: V3, h: number) {
  // Map face-local CSS axes (x right, y down, z out) to world (r, d, n), centred, pushed out by h.
  const m = [r[0], r[1], r[2], 0, d[0], d[1], d[2], 0, n[0], n[1], n[2], 0, n[0] * h, n[1] * h, n[2] * h, 1];
  return `translate(-50%, -50%) translate(${h}px, ${h}px) matrix3d(${m.join(",")})`;
}
