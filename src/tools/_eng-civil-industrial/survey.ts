// Surveying computations: angle parsing (DMS, quadrant bearings), traverse adjustment (Bowditch / transit),
// differential leveling (rise and fall, height of instrument), horizontal and vertical curves.
// Pure functions, no imports.

const D2R = Math.PI / 180;

/** Parse an angle: decimal degrees "45.5", DMS "45 30 15", "45°30'15\"", "45-30-15", "45d30m15s". NaN if invalid. */
export function parseAngle(s: string): number {
  const t = s.trim().replace(/[°º'′"″dDmMsS:-]/g, (ch, i: number) => (ch === "-" && i === 0 ? ch : " ")).trim();
  if (!t) return NaN;
  const neg = t.startsWith("-");
  const parts = t.replace(/^-/, "").split(/\s+/).filter(Boolean).map((x) => Number(x.replace(",", ".")));
  if (!parts.length || parts.length > 3 || parts.some((x) => !Number.isFinite(x) || x < 0)) return NaN;
  const [d, m = 0, sec = 0] = parts;
  if (parts.length > 1 && (m >= 60 || sec >= 60)) return NaN;
  const v = d + m / 60 + sec / 3600;
  return neg ? -v : v;
}

/** Parse a bearing as azimuth (degrees clockwise from north): accepts quadrant bearings "N 45 30 E" or a plain azimuth. */
export function parseBearing(s: string): number {
  const t = s.trim().toUpperCase();
  const q = t.match(/^([NS])\s*(.*?)\s*([EW])$/);
  if (q) {
    const a = parseAngle(q[2]);
    if (!(a >= 0 && a <= 90)) return NaN;
    if (q[1] === "N") return q[3] === "E" ? a : (360 - a) % 360;
    return q[3] === "E" ? 180 - a : 180 + a;
  }
  const a = parseAngle(t);
  return Number.isFinite(a) ? ((a % 360) + 360) % 360 : NaN;
}

/** Degrees to D°M'S" with `sd` decimals on seconds. */
export function dms(deg: number, sd = 0): string {
  if (!Number.isFinite(deg)) return "-";
  const sign = deg < 0 ? "-" : "";
  let a = Math.abs(deg);
  let d = Math.floor(a);
  let m = Math.floor((a - d) * 60);
  let s = +(((a - d) * 60 - m) * 60).toFixed(sd);
  if (s >= 60) { s -= 60; m += 1; }
  if (m >= 60) { m -= 60; d += 1; }
  return `${sign}${d}°${String(m).padStart(2, "0")}'${s.toFixed(sd).padStart(sd ? 3 + sd : 2, "0")}"`;
}

/** Azimuth to quadrant bearing text, e.g. 135.5 -> S 44°30'00" E. */
export function quadrant(az: number): string {
  const a = ((az % 360) + 360) % 360;
  if (a <= 90) return `N ${dms(a)} E`;
  if (a <= 180) return `S ${dms(180 - a)} E`;
  if (a <= 270) return `S ${dms(a - 180)} W`;
  return `N ${dms(360 - a)} W`;
}

// ---------------- Traverse ----------------

export type Leg = { length: number; az: number }; // az in degrees
export type TraverseResult = {
  ok: boolean;
  err?: string;
  legs: { length: number; az: number; lat: number; dep: number; cLat: number; cDep: number; aLat: number; aDep: number; aLen: number; aAz: number }[];
  sumL: number;
  sumLat: number;
  sumDep: number;
  misclosure: number;
  misAz: number;
  precision: number; // 1 : precision
  pts: { n: number; e: number; un: number; ue: number }[]; // adjusted and unadjusted coordinates, start included
  area: number; // closed loop only (adjusted), NaN otherwise
};

/**
 * Compute latitudes and departures, distribute the misclosure by the compass (Bowditch) or transit rule and
 * return adjusted coordinates. `close` = undefined for a loop (closes on the start); otherwise the known end point.
 */
export function adjustTraverse(legs: Leg[], start: { n: number; e: number }, rule: "bowditch" | "transit", close?: { n: number; e: number }): TraverseResult {
  const empty: TraverseResult = { ok: false, legs: [], sumL: 0, sumLat: 0, sumDep: 0, misclosure: 0, misAz: 0, precision: 0, pts: [], area: NaN };
  if (legs.length < 2 || legs.some((l) => !(l.length > 0) || !Number.isFinite(l.az))) return { ...empty, err: "legs" };
  const raw = legs.map((l) => ({ ...l, lat: l.length * Math.cos(l.az * D2R), dep: l.length * Math.sin(l.az * D2R) }));
  const sumL = raw.reduce((s, l) => s + l.length, 0);
  const sumLat = raw.reduce((s, l) => s + l.lat, 0);
  const sumDep = raw.reduce((s, l) => s + l.dep, 0);
  // Error = computed end - required end.
  const errN = close ? start.n + sumLat - close.n : sumLat;
  const errE = close ? start.e + sumDep - close.e : sumDep;
  const absLat = raw.reduce((s, l) => s + Math.abs(l.lat), 0) || 1;
  const absDep = raw.reduce((s, l) => s + Math.abs(l.dep), 0) || 1;
  let n = start.n, e = start.e, un = start.n, ue = start.e;
  const pts = [{ n, e, un, ue }];
  const out = raw.map((l) => {
    const cLat = rule === "bowditch" ? (-errN * l.length) / sumL : (-errN * Math.abs(l.lat)) / absLat;
    const cDep = rule === "bowditch" ? (-errE * l.length) / sumL : (-errE * Math.abs(l.dep)) / absDep;
    const aLat = l.lat + cLat, aDep = l.dep + cDep;
    n += aLat; e += aDep; un += l.lat; ue += l.dep;
    pts.push({ n, e, un, ue });
    return { ...l, cLat, cDep, aLat, aDep, aLen: Math.hypot(aLat, aDep), aAz: ((Math.atan2(aDep, aLat) / D2R) + 360) % 360 };
  });
  const misclosure = Math.hypot(errN, errE);
  let area = NaN;
  if (!close) {
    let s = 0;
    for (let i = 0; i < pts.length - 1; i++) s += pts[i].e * pts[i + 1].n - pts[i + 1].e * pts[i].n;
    area = Math.abs(s) / 2;
  }
  return { ok: true, legs: out, sumL, sumLat, sumDep, misclosure, misAz: ((Math.atan2(errE, errN) / D2R) + 360) % 360, precision: misclosure > 0 ? sumL / misclosure : Infinity, pts, area };
}

/**
 * Azimuths from a starting azimuth and the interior angles of a closed loop. angles[i] is the interior angle at
 * station i (angles[0] at the start station closes the loop). Returns corrected angles and leg azimuths.
 * `dir` = direction the loop is run: "ccw" (interior angles are to the left... measured clockwise from back
 * station) uses az_next = az + 180 + angle; "cw" uses az_next = az + 180 - angle.
 */
export function loopAzimuths(az0: number, angles: number[], dir: "cw" | "ccw") {
  const n = angles.length;
  const sum = angles.reduce((s, a) => s + a, 0);
  const required = (n - 2) * 180;
  const mis = sum - required;
  const corr = angles.map((a) => a - mis / n);
  const az = [((az0 % 360) + 360) % 360];
  for (let i = 1; i < n; i++) az.push((((az[i - 1] + 180 + (dir === "ccw" ? corr[i] : -corr[i])) % 360) + 360) % 360);
  // Check: the azimuth back into the start leg must reproduce az0.
  const back = (((az[n - 1] + 180 + (dir === "ccw" ? corr[0] : -corr[0])) % 360) + 360) % 360;
  return { sum, required, mis, corr, az, check: back };
}

// ---------------- Leveling ----------------

export type LevelRow = { label: string; bs: number; is: number; fs: number }; // NaN = blank
export type LevelOut = {
  ok: boolean;
  err?: string;
  rows: { label: string; bs: number; is: number; fs: number; rise: number; fall: number; hi: number; rl: number; setup: number; adj: number }[];
  sumBS: number;
  sumFS: number;
  sumRise: number;
  sumFall: number;
  first: number;
  last: number;
  // HI arithmetic check: sum(HI x sights taken from it) - sumIS - sumFS = sum of RLs except the first
  hiCheckLeft: number;
  hiCheckRight: number;
  sumIS: number;
  setups: number;
  misclosure: number; // last - known closing RL (NaN when no closing RL)
};

/** Reduce a level book by both methods. First row must hold a BS on the start benchmark. */
export function reduceLevels(rows: LevelRow[], startRL: number, closeRL?: number): LevelOut {
  const has = (v: number) => Number.isFinite(v);
  const fail = (err: string): LevelOut => ({ ok: false, err, rows: [], sumBS: 0, sumFS: 0, sumRise: 0, sumFall: 0, first: startRL, last: startRL, hiCheckLeft: 0, hiCheckRight: 0, sumIS: 0, setups: 0, misclosure: NaN });
  const r = rows.filter((x) => has(x.bs) || has(x.is) || has(x.fs));
  if (r.length < 2) return fail("rows");
  if (!has(r[0].bs) || has(r[0].is) || has(r[0].fs)) return fail("first");
  for (let i = 1; i < r.length; i++) {
    const x = r[i];
    if (has(x.is) && (has(x.fs) || has(x.bs))) return fail("mixed");
    if (!has(x.is) && !has(x.fs)) return fail("noFs");
  }
  if (has(r[r.length - 1].bs)) return fail("lastBs");
  let prev = r[0].bs;
  let rl = startRL;
  let hi = startRL + r[0].bs;
  let setup = 1;
  const out: LevelOut["rows"] = [{ label: r[0].label, bs: r[0].bs, is: NaN, fs: NaN, rise: NaN, fall: NaN, hi, rl, setup, adj: rl }];
  let sumRise = 0, sumFall = 0, sumIS = 0, hiLeft = 0, rlRight = 0, sights = 0;
  for (let i = 1; i < r.length; i++) {
    const x = r[i];
    const read = has(x.is) ? x.is : x.fs;
    const d = prev - read;
    const rise = d >= 0 ? d : NaN, fall = d < 0 ? -d : NaN;
    if (d >= 0) sumRise += d; else sumFall += -d;
    rl += d;
    const rlHi = hi - read;
    if (Math.abs(rlHi - rl) > 1e-6) return fail("internal");
    sights++;
    rlRight += rl;
    if (has(x.is)) sumIS += x.is;
    const row = { label: x.label, bs: x.bs, is: x.is, fs: x.fs, rise, fall, hi: NaN, rl, setup, adj: rl };
    if (has(x.bs)) {
      hiLeft += hi * sights;
      sights = 0;
      hi = rl + x.bs;
      row.hi = hi;
      setup++;
      prev = x.bs;
    } else prev = read;
    out.push(row);
  }
  hiLeft += hi * sights;
  const sumBS = r.reduce((s, x) => s + (has(x.bs) ? x.bs : 0), 0);
  const sumFS = r.reduce((s, x) => s + (has(x.fs) ? x.fs : 0), 0);
  const last = rl;
  const misclosure = closeRL !== undefined && Number.isFinite(closeRL) ? last - closeRL : NaN;
  if (Number.isFinite(misclosure)) {
    // Distribute equally per instrument setup: a point read from setup k gets -mis * k / setups.
    const setups = setup;
    for (const row of out) row.adj = row.rl - (misclosure * (row === out[0] ? 0 : row.setup)) / setups;
  }
  return { ok: true, rows: out, sumBS, sumFS, sumRise, sumFall, first: startRL, last, hiCheckLeft: hiLeft - sumIS - sumFS, hiCheckRight: rlRight, sumIS, setups: setup, misclosure };
}

// ---------------- Horizontal curve ----------------

export type HCurve = {
  R: number; delta: number; T: number; L: number; LC: number; E: number; M: number;
  Darc: number; // degree of curve (arc definition) for the chosen standard arc length
  pc: number; pt: number; pi: number;
  table: { label: string; ch: number; chord: number; arc: number; defl: number; total: number; longChord: number; x: number; y: number }[];
};

/**
 * Simple circular curve. Chainages in length units. Deflection angles from the tangent at PC (Rankine method):
 * deflection for an arc c is c / (2R) radians.
 */
export function hCurve(R: number, deltaDeg: number, piCh: number, interval: number, stdArc: number): HCurve | null {
  if (!(R > 0) || !(deltaDeg > 0 && deltaDeg < 180) || !(interval > 0)) return null;
  const d = deltaDeg * D2R;
  const T = R * Math.tan(d / 2), L = R * d, LC = 2 * R * Math.sin(d / 2);
  const E = R * (1 / Math.cos(d / 2) - 1), M = R * (1 - Math.cos(d / 2));
  const pc = piCh - T, pt = pc + L;
  const chs: number[] = [pc];
  let next = Math.floor(pc / interval + 1e-9) * interval + interval;
  if (Math.abs(next - pc) < 1e-9) next += interval;
  let guard = 0;
  while (next < pt - 1e-9 && guard++ < 5000) {
    chs.push(next);
    next += interval;
  }
  chs.push(pt);
  const table = chs.map((ch, i) => {
    const arc = i === 0 ? 0 : ch - chs[i - 1];
    const s = ch - pc;
    const defl = arc / (2 * R) / D2R;
    const total = s / (2 * R) / D2R;
    const phi = s / R;
    return { label: i === 0 ? "PC" : i === chs.length - 1 ? "PT" : "", ch, chord: 2 * R * Math.sin(arc / (2 * R)), arc, defl, total, longChord: 2 * R * Math.sin(s / (2 * R)), x: R * Math.sin(phi), y: R * (1 - Math.cos(phi)) };
  });
  return { R, delta: deltaDeg, T, L, LC, E, M, Darc: (stdArc / R) / D2R, pc, pt, pi: piCh, table };
}

// ---------------- Vertical curve ----------------

export type VCurve = {
  g1: number; g2: number; L: number; A: number; r: number; K: number;
  pvc: number; pvcEl: number; pvt: number; pvtEl: number; pvi: number; pviEl: number; e: number; // e = middle offset
  turn: { x: number; st: number; el: number } | null;
  table: { st: number; x: number; tangent: number; offset: number; el: number }[];
};

/** Equal-tangent parabolic vertical curve. Grades in percent, stations and lengths in the same length unit. */
export function vCurve(g1: number, g2: number, L: number, pviSt: number, pviEl: number, interval: number): VCurve | null {
  if (!(L > 0) || !(interval > 0) || !Number.isFinite(g1) || !Number.isFinite(g2)) return null;
  const G1 = g1 / 100, G2 = g2 / 100;
  const r = (G2 - G1) / L; // rate of grade change per length unit
  const pvc = pviSt - L / 2, pvcEl = pviEl - G1 * (L / 2);
  const pvt = pviSt + L / 2, pvtEl = pviEl + G2 * (L / 2);
  const elAt = (x: number) => pvcEl + G1 * x + (r * x * x) / 2;
  const xs: number[] = [0];
  let st = Math.floor(pvc / interval + 1e-9) * interval + interval;
  if (Math.abs(st - pvc) < 1e-9) st += interval;
  let guard = 0;
  while (st < pvt - 1e-9 && guard++ < 5000) {
    xs.push(st - pvc);
    st += interval;
  }
  xs.push(L);
  const table = xs.map((x) => ({ st: pvc + x, x, tangent: pvcEl + G1 * x, offset: (r * x * x) / 2, el: elAt(x) }));
  let turn = null;
  if (r !== 0) {
    const x = -G1 / r;
    if (x > 0 && x < L) turn = { x, st: pvc + x, el: elAt(x) };
  }
  const A = g2 - g1;
  return { g1, g2, L, A, r, K: A !== 0 ? L / Math.abs(A) : Infinity, pvc, pvcEl, pvt, pvtEl, pvi: pviSt, pviEl, e: (A / 100) * L / 8, turn, table };
}

/**
 * Minimum curve length for stopping sight distance, AASHTO Green Book published formulas.
 * Metric (m): crest S<L: A S^2 / 658 ; S>L: 2S - 658/A. Sag (headlight) S<L: A S^2 / (120 + 3.5 S); S>L: 2S - (120 + 3.5S)/A.
 * US (ft): crest 2158 ; sag 400 + 3.5 S. A in percent (absolute).
 */
export function minLengthSSD(A: number, S: number, crest: boolean, metric: boolean): number {
  const a = Math.abs(A);
  if (!(a > 0) || !(S > 0)) return NaN;
  const k = crest ? (metric ? 658 : 2158) : metric ? 120 + 3.5 * S : 400 + 3.5 * S;
  const long = (a * S * S) / k;
  if (long >= S) return long;
  return Math.max(0, 2 * S - k / a);
}

/** Chainage text: metric 1+234.567 (km stations), feet 12+34.56 (100 ft stations). */
export function station(ch: number, u: "m" | "ft"): string {
  if (!Number.isFinite(ch)) return "-";
  const step = u === "m" ? 1000 : 100;
  const dp = u === "m" ? 3 : 2;
  const neg = ch < 0;
  const a = Math.abs(ch);
  let whole = Math.floor(a / step);
  let rest = +(a - whole * step).toFixed(dp);
  if (rest >= step) {
    whole += 1;
    rest -= step;
  }
  return `${neg ? "-" : ""}${whole}+${rest.toFixed(dp).padStart(dp + (u === "m" ? 4 : 3), "0")}`;
}
