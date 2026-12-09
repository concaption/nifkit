// Sky geometry for the star chart: bundled catalogue -> unit vectors (J2000), astronomy-engine rotation to the
// observer's horizon (precession, nutation and Earth rotation included), stereographic dome projection,
// Sun / Moon / planets. Pure except for the lazily imported data and engine. Reusable by later sky tools.
import type { Con } from "./sky-data";

export type Astro = typeof import("astronomy-engine");

export type Sky = {
  n: number;
  /** J2000 unit vectors, 3 per star. */
  vec: Float64Array;
  mag: Float32Array;
  bv: Float32Array;
  names: Map<number, { name: string; desig: string; con: string; hr: number }>;
  lines: { id: string; segs: Float64Array[] }[];
  cons: (Con & { v: [number, number, number] })[];
};

const D2R = Math.PI / 180;
export const unit = (raDeg: number, decDeg: number): [number, number, number] => {
  const ra = raDeg * D2R;
  const de = decDeg * D2R;
  const c = Math.cos(de);
  return [c * Math.cos(ra), c * Math.sin(ra), Math.sin(de)];
};

let skyP: Promise<Sky> | null = null;
export function loadSky(): Promise<Sky> {
  if (!skyP)
    skyP = import("./sky-data").then(({ STARS, NAMED, LINES, CONS }) => {
      const n = STARS.length / 4;
      const vec = new Float64Array(n * 3);
      const mag = new Float32Array(n);
      const bv = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const [x, y, z] = unit(STARS[i * 4] / 100, STARS[i * 4 + 1] / 100);
        vec[i * 3] = x;
        vec[i * 3 + 1] = y;
        vec[i * 3 + 2] = z;
        mag[i] = STARS[i * 4 + 2] / 100;
        bv[i] = STARS[i * 4 + 3] / 100;
      }
      const names = new Map<number, { name: string; desig: string; con: string; hr: number }>();
      for (const [i, name, desig, con, hr] of NAMED) names.set(i, { name, desig, con, hr });
      const lines = Object.entries(LINES).map(([id, segs]) => ({
        id,
        segs: segs.map((s) => {
          const out = new Float64Array((s.length / 2) * 3);
          for (let k = 0; k < s.length / 2; k++) {
            const v = unit(s[k * 2] / 100, s[k * 2 + 1] / 100);
            out[k * 3] = v[0];
            out[k * 3 + 1] = v[1];
            out[k * 3 + 2] = v[2];
          }
          return out;
        }),
      }));
      const cons = CONS.map((c) => ({ ...c, v: unit(c.ra, c.dec) }));
      return { n, vec, mag, bv, names, lines, cons };
    });
  return skyP;
}

let astroP: Promise<Astro> | null = null;
export const loadAstro = () => (astroP ??= import("astronomy-engine"));

/** EQJ -> HOR as a plain 3x3 (row = output axis): h = M v. HOR: x north, y west, z zenith. */
export type Mat = number[];
export function eqjToHor(A: Astro, date: Date, lat: number, lng: number): Mat {
  const r = A.Rotation_EQJ_HOR(date, new A.Observer(lat, lng, 0)).rot;
  // astronomy-engine applies x' = r[0][0] x + r[1][0] y + r[2][0] z (column layout); flatten as rows.
  return [r[0][0], r[1][0], r[2][0], r[0][1], r[1][1], r[2][1], r[0][2], r[1][2], r[2][2]];
}
export const apply = (m: Mat, x: number, y: number, z: number): [number, number, number] => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];

/** Altitude and azimuth (degrees, azimuth from north through east) of a horizontal vector. */
export function altAz(h: [number, number, number]): { alt: number; az: number } {
  const alt = Math.asin(Math.max(-1, Math.min(1, h[2]))) / D2R;
  let az = Math.atan2(-h[1], h[0]) / D2R;
  if (az < 0) az += 360;
  return { alt, az };
}

/**
 * Stereographic projection from the zenith: horizon at radius 1, north at the top and east on the left when
 * `rot` = 0 (a sky map held overhead, facing south). Returns normalised [x, y, r].
 */
export function project(h: [number, number, number], rot: number): [number, number, number] {
  const zd = Math.acos(Math.max(-1, Math.min(1, h[2])));
  const r = Math.tan(zd / 2); // tan(45 deg) = 1 at the horizon
  let az = Math.atan2(-h[1], h[0]) - rot * D2R;
  if (!Number.isFinite(az)) az = 0;
  return [-Math.sin(az) * r, -Math.cos(az) * r, r];
}

export type BodyId = "Sun" | "Moon" | "Mercury" | "Venus" | "Mars" | "Jupiter" | "Saturn" | "Uranus" | "Neptune";
export const BODIES: BodyId[] = ["Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune"];
export type BodyPos = { id: BodyId; ra: number; dec: number; v: [number, number, number]; mag: number; phase?: number; illum?: number; dist: number };

export function bodies(A: Astro, date: Date, lat: number, lng: number): BodyPos[] {
  const obs = new A.Observer(lat, lng, 0);
  return BODIES.map((id) => {
    const eq = A.Equator(id as never, date, obs, false, true);
    const ra = eq.ra * 15;
    const v = unit(ra, eq.dec);
    let mag = id === "Sun" ? -26.7 : 0;
    let illum: number | undefined;
    if (id !== "Sun") {
      try {
        const il = A.Illumination(id as never, date);
        mag = il.mag;
        illum = il.phase_fraction;
      } catch {
        /* ignore */
      }
    }
    return { id, ra, dec: eq.dec, v, mag, illum, phase: id === "Moon" ? A.MoonPhase(date) : undefined, dist: eq.dist };
  });
}

/** Ecliptic as J2000 unit vectors (every 2 degrees). */
export function eclipticPoints(A: Astro): [number, number, number][] {
  const r = A.Rotation_ECL_EQJ().rot;
  const out: [number, number, number][] = [];
  for (let l = 0; l <= 360; l += 2) {
    const x = Math.cos(l * D2R);
    const y = Math.sin(l * D2R);
    out.push([r[0][0] * x + r[1][0] * y, r[0][1] * x + r[1][1] * y, r[0][2] * x + r[1][2] * y]);
  }
  return out;
}

/** Sky state for the Sun altitude (degrees). */
export function twilight(sunAlt: number): "day" | "civil" | "nautical" | "astro" | "night" {
  if (sunAlt > -0.833) return "day";
  if (sunAlt > -6) return "civil";
  if (sunAlt > -12) return "nautical";
  if (sunAlt > -18) return "astro";
  return "night";
}

/** Moon phase name key for a phase angle (0 new, 180 full). */
export function phaseKey(angle: number): string {
  const a = ((angle % 360) + 360) % 360;
  if (a < 11.25 || a >= 348.75) return "newMoon";
  if (a < 78.75) return "waxingCrescent";
  if (a < 101.25) return "firstQuarter";
  if (a < 168.75) return "waxingGibbous";
  if (a < 191.25) return "fullMoon";
  if (a < 258.75) return "waningGibbous";
  if (a < 281.25) return "lastQuarter";
  return "waningCrescent";
}

/** Approximate star colour from B-V (Ballesteros' formula to temperature, then a simple blackbody ramp). */
export function bvColor(bv: number): [number, number, number] {
  const b = Math.max(-0.4, Math.min(2, bv));
  const t = 4600 * (1 / (0.92 * b + 1.7) + 1 / (0.92 * b + 0.62));
  // Tanner Helland's blackbody approximation.
  const k = t / 100;
  let r: number, g: number, bl: number;
  if (k <= 66) {
    r = 255;
    g = 99.47 * Math.log(k) - 161.12;
    bl = k <= 19 ? 0 : 138.52 * Math.log(k - 10) - 305.04;
  } else {
    r = 329.7 * Math.pow(k - 60, -0.1332);
    g = 288.12 * Math.pow(k - 60, -0.0755);
    bl = 255;
  }
  const c = (x: number) => Math.round(Math.max(0, Math.min(255, x)));
  // Pull towards white so colours stay subtle, like the eye sees them.
  const mix = (x: number) => Math.round(c(x) * 0.55 + 255 * 0.45);
  return [mix(r), mix(g), mix(bl)];
}

/* ---------------------------------------------------------------- time zones (Intl only) */

function parts(ms: number, tz: string) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(new Date(ms))) o[p.type] = p.value;
  return o;
}
/** Wall clock "YYYY-MM-DDTHH:mm" of an instant in a zone. */
export function toWall(ms: number, tz: string): string {
  try {
    const o = parts(ms, tz);
    return `${o.year}-${o.month}-${o.day}T${o.hour === "24" ? "00" : o.hour}:${o.minute}`;
  } catch {
    return new Date(ms).toISOString().slice(0, 16);
  }
}
/** Offset of a zone at an instant, in minutes east of UTC. */
export function zoneOffset(ms: number, tz: string): number {
  try {
    const o = parts(ms, tz);
    const asUtc = Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour % 24, +o.minute, +o.second);
    return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
  } catch {
    return 0;
  }
}
/** Instant of a wall clock time in a zone (two-pass for DST edges). */
export function fromWall(wall: string, tz: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(wall);
  if (!m) return NaN;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let ms = guess - zoneOffset(guess, tz) * 60000;
  ms = guess - zoneOffset(ms, tz) * 60000;
  return ms;
}
