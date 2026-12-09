// Falling-sand cellular sandbox: an original rule set written for Nifkit (no code from any other sandbox).
// One byte per cell for the element, plus a life byte (fire, smoke, steam) and a shade byte for colour noise.
// Rows update bottom to top with an alternating scan direction; a per-tick stamp stops a cell moving twice.
// Pure logic with no DOM, so it runs in node tests.
import { packBytes, rleBytes, unpackBytes, unrleBytes } from "./scene-url";

export const EMPTY = 0,
  SAND = 1,
  WATER = 2,
  STONE = 3,
  WOOD = 4,
  FIRE = 5,
  SMOKE = 6,
  OIL = 7,
  PLANT = 8,
  ACID = 9,
  LAVA = 10,
  STEAM = 11,
  ICE = 12,
  POWDER = 13,
  SALT = 14,
  EMBER = 15;

type Kind = "empty" | "static" | "powder" | "liquid" | "gas";
export type ElementInfo = { id: number; key: string; kind: Kind; density: number; color: [number, number, number]; vary: number; spread?: number };

/** Element table: key matches the `el_<key>` string in the tool's messages. Order is the palette order. */
export const ELEMENTS: ElementInfo[] = [
  { id: SAND, key: "sand", kind: "powder", density: 1.6, color: [218, 186, 112], vary: 22 },
  { id: WATER, key: "water", kind: "liquid", density: 1.0, color: [52, 120, 230], vary: 10, spread: 5 },
  { id: STONE, key: "stone", kind: "static", density: 9, color: [128, 128, 136], vary: 18 },
  { id: WOOD, key: "wood", kind: "static", density: 9, color: [140, 92, 50], vary: 16 },
  { id: FIRE, key: "fire", kind: "gas", density: 0.1, color: [255, 140, 30], vary: 30 },
  { id: SMOKE, key: "smoke", kind: "gas", density: 0.05, color: [110, 110, 118], vary: 14 },
  { id: OIL, key: "oil", kind: "liquid", density: 0.8, color: [96, 66, 40], vary: 8, spread: 4 },
  { id: PLANT, key: "plant", kind: "static", density: 9, color: [60, 168, 70], vary: 26 },
  { id: ACID, key: "acid", kind: "liquid", density: 1.1, color: [150, 236, 60], vary: 16, spread: 4 },
  { id: LAVA, key: "lava", kind: "liquid", density: 2.4, color: [238, 84, 24], vary: 30, spread: 1 },
  { id: STEAM, key: "steam", kind: "gas", density: 0.03, color: [200, 210, 226], vary: 12 },
  { id: ICE, key: "ice", kind: "static", density: 9, color: [170, 216, 242], vary: 12 },
  { id: POWDER, key: "powder", kind: "powder", density: 1.3, color: [70, 70, 76], vary: 14 },
  { id: SALT, key: "salt", kind: "powder", density: 1.5, color: [236, 236, 240], vary: 10 },
];
/** Burning wood or plant: stays put, glows, throws flames, then crumbles. Not in the palette. */
const EMBER_INFO: ElementInfo = { id: EMBER, key: "ember", kind: "static", density: 9, color: [200, 70, 20], vary: 40 };

const KIND: Kind[] = [];
const DENS: number[] = [];
const SPREAD: number[] = [];
KIND[EMPTY] = "empty";
DENS[EMPTY] = 0;
for (const e of [...ELEMENTS, EMBER_INFO]) {
  KIND[e.id] = e.kind;
  DENS[e.id] = e.density;
  SPREAD[e.id] = e.spread ?? 0;
}
export const kindOf = (e: number) => KIND[e] ?? "empty";

/** Starting life for elements that age (ticks). */
function freshLife(e: number, r: number): number {
  if (e === FIRE) return 18 + (r % 40);
  if (e === SMOKE) return 50 + (r % 90);
  if (e === STEAM) return 120 + (r % 120);
  if (e === EMBER) return 90 + (r % 140);
  return 0;
}

export class SandWorld {
  readonly t: Uint8Array;
  readonly life: Uint8Array;
  readonly shade: Uint8Array;
  private stampBuf: Uint8Array;
  private stamp = 1;
  private seed: number;
  tick = 0;

  constructor(
    readonly w: number,
    readonly h: number,
    seed = 12345,
  ) {
    const n = w * h;
    this.t = new Uint8Array(n);
    this.life = new Uint8Array(n);
    this.shade = new Uint8Array(n);
    this.stampBuf = new Uint8Array(n);
    this.seed = seed >>> 0 || 1;
  }

  /** xorshift32: fast and deterministic for tests. */
  rand(): number {
    let x = this.seed;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x >>> 0;
    return this.seed;
  }
  private chance(p: number) {
    return this.rand() < p * 4294967296;
  }

  set(i: number, e: number) {
    const r = this.rand();
    this.t[i] = e;
    this.life[i] = freshLife(e, r);
    this.shade[i] = r >>> 24;
  }

  /** Paint a disc of radius r (cells) along a segment. density < 1 sprays; overwrite replaces existing matter. */
  paint(x0: number, y0: number, x1: number, y1: number, r: number, e: number, overwrite: boolean, density = 1) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(len / Math.max(0.5, r * 0.5)));
    const rr = r * r;
    for (let s = 0; s <= steps; s++) {
      const cx = x0 + ((x1 - x0) * s) / steps,
        cy = y0 + ((y1 - y0) * s) / steps;
      const xa = Math.max(0, Math.floor(cx - r)),
        xb = Math.min(this.w - 1, Math.ceil(cx + r)),
        ya = Math.max(0, Math.floor(cy - r)),
        yb = Math.min(this.h - 1, Math.ceil(cy + r));
      for (let y = ya; y <= yb; y++)
        for (let x = xa; x <= xb; x++) {
          const dx = x + 0.5 - cx,
            dy = y + 0.5 - cy;
          if (dx * dx + dy * dy > Math.max(rr, 0.5)) continue;
          const i = y * this.w + x;
          if (e === EMPTY) {
            this.t[i] = EMPTY;
            continue;
          }
          if (density < 1 && !this.chance(density)) continue;
          if (this.t[i] === EMPTY || (overwrite && this.t[i] !== e)) this.set(i, e);
        }
    }
  }

  clear() {
    this.t.fill(0);
    this.life.fill(0);
  }

  count(): number {
    let n = 0;
    for (let i = 0; i < this.t.length; i++) if (this.t[i]) n++;
    return n;
  }

  countOf(e: number): number {
    let n = 0;
    for (let i = 0; i < this.t.length; i++) if (this.t[i] === e) n++;
    return n;
  }

  private swap(i: number, j: number) {
    const t = this.t,
      l = this.life,
      s = this.shade;
    const a = t[i],
      b = l[i],
      c = s[i];
    t[i] = t[j];
    l[i] = l[j];
    s[i] = s[j];
    t[j] = a;
    l[j] = b;
    s[j] = c;
    this.stampBuf[j] = this.stamp;
    this.stampBuf[i] = this.stamp;
  }

  /** Can element e (denser) move into cell j? Empty, or a lighter fluid. */
  private canEnter(e: number, j: number): boolean {
    const o = this.t[j];
    if (o === EMPTY) return true;
    const k = KIND[o];
    if (k !== "liquid" && k !== "gas") return false;
    if (DENS[e] <= DENS[o]) return false;
    // sinking through a liquid is slower than falling through air
    return k === "gas" || this.chance(0.5);
  }

  step() {
    this.tick++;
    this.stamp = (this.stamp % 255) + 1;
    const { w, h, t } = this;
    for (let y = h - 1; y >= 0; y--) {
      const ltr = this.rand() & 1;
      for (let k = 0; k < w; k++) {
        const x = ltr ? k : w - 1 - k;
        const i = y * w + x;
        const e = t[i];
        if (e === EMPTY || this.stampBuf[i] === this.stamp) continue;
        this.update(i, x, y, e);
      }
    }
  }

  private neighbour(i: number, x: number, y: number): number {
    const r = this.rand() & 7;
    const dx = [-1, 0, 1, -1, 1, -1, 0, 1][r],
      dy = [-1, -1, -1, 0, 0, 1, 1, 1][r];
    const nx = x + dx,
      ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= this.w || ny >= this.h) return -1;
    return i + dy * this.w + dx;
  }

  private explode(x: number, y: number, r: number) {
    for (let yy = Math.max(0, y - r); yy <= Math.min(this.h - 1, y + r); yy++)
      for (let xx = Math.max(0, x - r); xx <= Math.min(this.w - 1, x + r); xx++) {
        if ((xx - x) ** 2 + (yy - y) ** 2 > r * r) continue;
        const j = yy * this.w + xx;
        const o = this.t[j];
        if (o === STONE) continue;
        this.set(j, this.chance(0.6) ? FIRE : SMOKE);
        this.stampBuf[j] = this.stamp;
      }
  }

  /** Element reactions with one random neighbour. Returns true if this cell changed. */
  private react(i: number, x: number, y: number, e: number): boolean {
    // flames lick downward half the time so they catch what they sit on before rising away
    const j = e === FIRE && y + 1 < this.h && this.rand() & 1 ? i + this.w : this.neighbour(i, x, y);
    if (j < 0) return false;
    const o = this.t[j];
    switch (e) {
      case FIRE:
      case EMBER:
      case LAVA: {
        if (o === WOOD && this.chance(e === EMBER ? 0.03 : 0.6)) this.set(j, EMBER);
        else if (o === OIL && this.chance(0.5)) this.set(j, FIRE);
        else if (o === PLANT && this.chance(0.2)) {
          this.set(j, EMBER);
          this.life[j] >>= 2;
        }
        else if (o === POWDER) {
          this.explode(j % this.w, (j / this.w) | 0, 5);
          return true;
        } else if (o === ICE && this.chance(0.08)) this.set(j, WATER);
        else if (o === WATER) {
          if (e === EMBER) {
            if (this.chance(0.2)) {
              this.set(i, SMOKE);
              return true;
            }
            return false;
          }
          if (e === LAVA) {
            this.set(i, STONE);
            this.set(j, STEAM);
            return true;
          }
          if (this.chance(0.3)) {
            this.set(j, STEAM);
            this.set(i, EMPTY);
            return true;
          }
        } else if (e === LAVA && o === SAND && this.chance(0.003)) this.set(j, LAVA);
        else if (e === LAVA && o === EMPTY && this.chance(0.004)) this.set(j, this.chance(0.5) ? FIRE : SMOKE);
        return false;
      }
      case ACID: {
        if (o !== EMPTY && o !== ACID && KIND[o] !== "gas" && this.chance(o === STONE ? 0.01 : 0.08)) {
          this.set(j, this.chance(0.2) ? SMOKE : EMPTY);
          if (this.chance(0.35)) {
            this.set(i, EMPTY);
            return true;
          }
        }
        return false;
      }
      case PLANT:
        if (o === WATER && this.chance(0.04)) this.set(j, PLANT);
        return false;
      case ICE:
        if (o === WATER && this.chance(0.004)) this.set(j, ICE);
        return false;
      case SALT:
        if (o === WATER && this.chance(0.01)) {
          this.set(i, WATER); // salt dissolves
          return true;
        }
        if (o === ICE && this.chance(0.02)) this.set(j, WATER); // and melts ice
        return false;
      case POWDER:
        if ((o === FIRE || o === EMBER || o === LAVA) && this.chance(0.5)) {
          this.explode(x, y, 5);
          return true;
        }
        return false;
      case WATER:
        if (o === SMOKE && this.chance(0.02)) this.set(j, EMPTY); // rain washes smoke out
        return false;
    }
    return false;
  }

  private update(i: number, x: number, y: number, e: number) {
    const k = KIND[e];
    if (k === "static") {
      if (e === EMBER) return this.ember(i, x, y);
      if (e === PLANT || e === ICE) this.react(i, x, y, e);
      return;
    }
    if (e === FIRE || e === LAVA || e === ACID || e === SALT || e === WATER || e === POWDER) {
      if (this.react(i, x, y, e)) {
        this.stampBuf[i] = this.stamp;
        return;
      }
    }
    if (k === "gas") return this.gas(i, x, y, e);
    if (e === LAVA && !this.chance(0.4)) return; // lava is thick
    const { w, h } = this;
    // fall
    if (y + 1 < h && this.canEnter(e, i + w)) return this.swap(i, i + w);
    // slide diagonally
    const d = this.rand() & 1 ? 1 : -1;
    if (y + 1 < h) {
      if (k === "powder" && !this.chance(0.85)) return;
      for (const s of [d, -d]) {
        const nx = x + s;
        if (nx >= 0 && nx < w && this.canEnter(e, i + w + s) && (this.t[i + s] === EMPTY || KIND[this.t[i + s]] !== "static")) return this.swap(i, i + w + s);
      }
    }
    if (k !== "liquid") return;
    // spread sideways: run to the farthest free cell within reach
    const reach = SPREAD[e];
    for (const s of [d, -d]) {
      let last = -1;
      for (let r = 1; r <= reach; r++) {
        const nx = x + s * r;
        if (nx < 0 || nx >= w) break;
        const j = i + s * r;
        const o = this.t[j];
        if (o === EMPTY || (KIND[o] === "gas" && DENS[e] > DENS[o])) {
          last = j;
          // drop into a hole on the way
          if (y + 1 < h && this.t[j + w] === EMPTY) break;
        } else break;
      }
      if (last >= 0) return this.swap(i, last);
    }
  }

  private ember(i: number, x: number, y: number) {
    const l = this.life[i];
    if (l <= 1) {
      this.set(i, this.chance(0.5) ? SMOKE : EMPTY);
      this.stampBuf[i] = this.stamp;
      return;
    }
    this.life[i] = l - 1;
    if (this.react(i, x, y, EMBER)) return;
    if (y > 0 && this.t[i - this.w] === EMPTY && this.chance(0.25)) {
      this.set(i - this.w, FIRE);
      this.life[i - this.w] = 8 + (this.rand() % 16);
      this.stampBuf[i - this.w] = this.stamp;
    }
  }

  private gas(i: number, x: number, y: number, e: number) {
    const l = this.life[i];
    if (l <= 1) {
      if (e === FIRE) this.set(i, this.chance(0.35) ? SMOKE : EMPTY);
      else if (e === STEAM) this.set(i, this.chance(0.55) ? WATER : EMPTY);
      else this.t[i] = EMPTY;
      this.stampBuf[i] = this.stamp;
      return;
    }
    this.life[i] = l - 1;
    const { w } = this;
    // steam condenses on a ceiling
    if (e === STEAM && y === 0 && this.chance(0.02)) {
      this.set(i, WATER);
      return;
    }
    const rise = e === FIRE ? 0.4 : 0.8;
    const d = this.rand() & 1 ? 1 : -1;
    if (y > 0 && this.chance(rise)) {
      if (this.t[i - w] === EMPTY) return this.swap(i, i - w);
      const nx = x + d;
      if (nx >= 0 && nx < w && this.t[i - w + d] === EMPTY) return this.swap(i, i - w + d);
    }
    const nx = x + d;
    if (nx >= 0 && nx < w && this.t[i + d] === EMPTY) return this.swap(i, i + d);
  }

  /** Copy the grid into another world size, anchored at the bottom centre (for resizes). */
  resizedTo(w: number, h: number): SandWorld {
    const out = new SandWorld(w, h, this.seed);
    const ox = Math.floor((w - this.w) / 2),
      oy = h - this.h;
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const nx = x + ox,
          ny = y + oy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const a = y * this.w + x,
          b = ny * w + nx;
        out.t[b] = this.t[a];
        out.life[b] = this.life[a];
        out.shade[b] = this.shade[a];
      }
    return out;
  }
}

/* ---------------------------------------------------------------- colours */

/** 16 shades per element as packed RGBA (little-endian ABGR) for an ImageData Uint32 view. */
export function buildPalette(bg: readonly number[], dark: boolean): Uint32Array {
  const pal = new Uint32Array(256 * 16);
  const pack = (r: number, g: number, b: number) => ((255 << 24) | (clamp(b) << 16) | (clamp(g) << 8) | clamp(r)) >>> 0;
  for (let s = 0; s < 16; s++) pal[EMPTY * 16 + s] = pack(bg[0], bg[1], bg[2]);
  for (const e of [...ELEMENTS, EMBER_INFO])
    for (let s = 0; s < 16; s++) {
      const v = ((s - 7.5) / 7.5) * e.vary;
      let [r, g, b] = e.color;
      if (!dark && (e.id === STEAM || e.id === SALT)) [r, g, b] = [r - 40, g - 36, b - 30];
      pal[e.id * 16 + s] = pack(r + v, g + v, b + v);
    }
  return pal;
}
const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

/** Fire colour by remaining life: white-yellow when fresh, deep red when dying. */
export function fireColor(life: number): number {
  const k = Math.min(1, life / 40);
  const r = 255,
    g = 60 + k * 170,
    b = 10 + k * k * 120;
  return ((255 << 24) | (clamp(b) << 16) | (clamp(g) << 8) | r) >>> 0;
}

/** Write the world into a Uint32 pixel buffer (w*h). Gases fade with life over the background. */
export function renderSand(world: SandWorld, px: Uint32Array, pal: Uint32Array) {
  const { t, shade, life } = world;
  const n = t.length;
  for (let i = 0; i < n; i++) {
    const e = t[i];
    if (e === FIRE) px[i] = fireColor(life[i]);
    else if (e === EMBER) px[i] = fireColor(8 + ((shade[i] + world.tick * 7) & 15));
    else px[i] = pal[e * 16 + (shade[i] >> 4)];
  }
}

/* ---------------------------------------------------------------- scenes */

export type SandScene = { v: 1; w: number; h: number; cells: string };


export const MAX_SIDE = 640;

export function sandScene(w: SandWorld): SandScene {
  // gases and embers are saved as what they settle into, so scenes reload calm
  const cells = w.t.slice();
  for (let i = 0; i < cells.length; i++) if (cells[i] === FIRE || cells[i] === SMOKE || cells[i] === STEAM) cells[i] = EMPTY;
  else if (cells[i] === EMBER) cells[i] = WOOD;
  return { v: 1, w: w.w, h: w.h, cells: packBytes(rleBytes(cells)) };
}

export function worldFromSandScene(s: SandScene, seed = 1): SandWorld | null {
  if (!s || s.v !== 1 || typeof s.cells !== "string") return null;
  const w = Math.round(s.w),
    h = Math.round(s.h);
  if (!(w >= 8 && h >= 8 && w <= MAX_SIDE && h <= MAX_SIDE)) return null;
  let cells: Uint8Array;
  try {
    cells = unrleBytes(unpackBytes(s.cells), w * h);
  } catch {
    return null;
  }
  const world = new SandWorld(w, h, seed);
  const valid = new Set([EMPTY, ...ELEMENTS.map((e) => e.id)]);
  for (let i = 0; i < cells.length; i++) if (valid.has(cells[i]) && cells[i]) world.set(i, cells[i]);
  return world;
}

export type StarterId = "empty" | "beach" | "volcano" | "bonfire" | "hourglass";

/** Fill a world with a small starter scene drawn from the same paint calls a user would make. */
export function starter(world: SandWorld, id: StarterId) {
  const { w, h } = world;
  world.clear();
  const P = (x0: number, y0: number, x1: number, y1: number, r: number, e: number, d = 1) => world.paint(x0 * w, y0 * h, x1 * w, y1 * h, r, e, true, d);
  const R = Math.max(2, w / 40);
  if (id === "beach") {
    for (let y = 0.7; y < 1; y += 0.02) P(0, y + (y - 0.7) * 0, 0.55 - (y - 0.7) * 0.8, y, R * 0.6, SAND);
    for (let y = 0.72; y < 1; y += 0.02) P(0.62 - (0.72 - y) * 0.6, y, 1, y, R * 0.6, WATER);
    P(0.2, 0.55, 0.2, 0.68, R * 0.3, WOOD);
    P(0.12, 0.5, 0.28, 0.5, R * 0.5, PLANT);
  } else if (id === "volcano") {
    for (let k = 0; k < 30; k++) {
      const y = 1 - k / 60;
      const half = 0.45 * (1 - k / 30);
      P(0.5 - half, y, 0.5 - 0.04, y, R * 0.5, STONE);
      P(0.5 + 0.04, y, 0.5 + half, y, R * 0.5, STONE);
    }
    P(0.5, 0.6, 0.5, 0.98, R * 0.7, LAVA);
    P(0.02, 0.95, 0.15, 0.95, R * 0.8, WATER);
    P(0.85, 0.95, 0.98, 0.95, R * 0.8, WATER);
  } else if (id === "bonfire") {
    P(0, 0.97, 1, 0.97, R * 0.6, SAND);
    for (let k = 0; k < 5; k++) P(0.38 + k * 0.06, 0.93, 0.44 + k * 0.03, 0.8, R * 0.35, WOOD);
    P(0.5, 0.78, 0.5, 0.78, R * 0.6, FIRE);
    P(0.1, 0.93, 0.1, 0.75, R * 0.3, WOOD);
    P(0.05, 0.75, 0.16, 0.7, R * 0.6, PLANT);
    P(0.8, 0.9, 0.95, 0.9, R * 0.8, OIL);
  } else if (id === "hourglass") {
    for (let k = 0; k <= 40; k++) {
      const y = 0.05 + (k / 40) * 0.9;
      const half = 0.03 + Math.abs(y - 0.5) * 0.6;
      P(0.5 - half - 0.02, y, 0.5 - half - 0.02, y, R * 0.3, STONE);
      P(0.5 + half + 0.02, y, 0.5 + half + 0.02, y, R * 0.3, STONE);
    }
    for (let y = 0.1; y < 0.42; y += 0.015) {
      const half = Math.max(0, Math.abs(y - 0.5) * 0.6 - 0.01);
      P(0.5 - half, y, 0.5 + half, y, R * 0.3, SAND);
    }
  }
}
