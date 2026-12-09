// Coordinate formats and parsing. Pure code (no proj4 here): decimal degrees, DMS, DDM, Web Mercator,
// geohash and Open Location Code (plus codes). UTM, MGRS and EPSG systems live in geo-proj.ts, which
// loads proj4 on demand. A free-text parser recognises every format a person is likely to paste.

export type LatLon = { lat: number; lon: number };

const R_MERC = 6378137;
export function toWebMercator({ lat, lon }: LatLon): [number, number] {
  const la = Math.max(-85.05112878, Math.min(85.05112878, lat));
  return [(R_MERC * lon * Math.PI) / 180, R_MERC * Math.log(Math.tan(Math.PI / 4 + (la * Math.PI) / 360))];
}
export function fromWebMercator(x: number, y: number): LatLon {
  return { lat: (Math.atan(Math.sinh(y / R_MERC)) * 180) / Math.PI, lon: (x / R_MERC) * (180 / Math.PI) };
}

export const normLon = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;
export const validLatLon = (p: LatLon) => Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;

/* ------------------------------------------------------------- DMS / DDM */

function splitDeg(v: number, decimals: number, ddm: boolean) {
  const a = Math.abs(v);
  let d = Math.floor(a);
  let m = (a - d) * 60;
  if (ddm) {
    let mm = Number(m.toFixed(decimals));
    if (mm >= 60) {
      d += 1;
      mm = 0;
    }
    return { d, m: mm, s: 0 };
  }
  let mi = Math.floor(m);
  let s = Number(((m - mi) * 60).toFixed(decimals));
  if (s >= 60) {
    s = 0;
    mi += 1;
  }
  if (mi >= 60) {
    mi = 0;
    d += 1;
  }
  return { d, m: mi, s };
}

export function formatDMS(p: LatLon, decimals = 1): string {
  const one = (v: number, pos: string, neg: string) => {
    const { d, m, s } = splitDeg(v, decimals, false);
    return `${d}°${String(m).padStart(2, "0")}′${s.toFixed(decimals).padStart(decimals ? 3 + decimals : 2, "0")}″${v < 0 ? neg : pos}`;
  };
  return `${one(p.lat, "N", "S")} ${one(p.lon, "E", "W")}`;
}
export function formatDDM(p: LatLon, decimals = 3): string {
  const one = (v: number, pos: string, neg: string) => {
    const { d, m } = splitDeg(v, decimals, true);
    return `${d}°${m.toFixed(decimals).padStart(3 + decimals, "0")}′${v < 0 ? neg : pos}`;
  };
  return `${one(p.lat, "N", "S")} ${one(p.lon, "E", "W")}`;
}
export const formatDD = (p: LatLon, decimals = 6) => `${p.lat.toFixed(decimals)}, ${p.lon.toFixed(decimals)}`;

/* ------------------------------------------------------------- geohash */

const GH = "0123456789bcdefghjkmnpqrstuvwxyz";
export function geohashEncode({ lat, lon }: LatLon, precision = 9): string {
  const latR = [-90, 90],
    lonR = [-180, 180];
  let
    bit = 0,
    ch = 0,
    even = true,
    out = "";
  while (out.length < precision) {
    const r = even ? lonR : latR;
    const v = even ? lon : lat;
    const mid = (r[0] + r[1]) / 2;
    if (v >= mid) {
      ch = (ch << 1) | 1;
      r[0] = mid;
    } else {
      ch <<= 1;
      r[1] = mid;
    }
    even = !even;
    if (++bit === 5) {
      out += GH[ch];
      bit = 0;
      ch = 0;
    }
  }
  return out;
}
export function geohashDecode(hash: string): (LatLon & { errLat: number; errLon: number }) | null {
  const lat = [-90, 90],
    lon = [-180, 180];
  let even = true;
  for (const c of hash.toLowerCase()) {
    const v = GH.indexOf(c);
    if (v < 0) return null;
    for (let b = 4; b >= 0; b--) {
      const r = even ? lon : lat;
      const mid = (r[0] + r[1]) / 2;
      if ((v >> b) & 1) r[0] = mid;
      else r[1] = mid;
      even = !even;
    }
  }
  return { lat: (lat[0] + lat[1]) / 2, lon: (lon[0] + lon[1]) / 2, errLat: (lat[1] - lat[0]) / 2, errLon: (lon[1] - lon[0]) / 2 };
}

/* ------------------------------------------------------------- Open Location Code (plus codes) */

const OLC = "23456789CFGHJMPQRVWX";
/** Full plus code, 10 digits (about 14 m) or 11 (about 3 m). Short codes need a reference place and are not handled. */
export function plusEncode({ lat, lon }: LatLon, len: 10 | 11 = 10): string {
  let la = Math.min(Math.max(lat, -90), 90);
  if (la === 90) la = 90 - 0.000125 / 10;
  const lo = normLon(lon);
  // Integer arithmetic, as in the reference implementation, to avoid float drift.
  let latV = Math.floor(Math.round((la + 90) * 25_000_000 * 1e6) / 1e6);
  let lonV = Math.floor(Math.round((lo + 180) * 8_192_000 * 1e6) / 1e6);
  let grid = "";
  for (let i = 0; i < 5; i++) {
    grid = OLC[(latV % 5) * 4 + (lonV % 4)] + grid;
    latV = Math.floor(latV / 5);
    lonV = Math.floor(lonV / 4);
  }
  let code = "";
  for (let i = 0; i < 5; i++) {
    code = OLC[lonV % 20] + code;
    code = OLC[latV % 20] + code;
    latV = Math.floor(latV / 20);
    lonV = Math.floor(lonV / 20);
  }
  return code.slice(0, 8) + "+" + code.slice(8) + (len === 11 ? grid[0] : "");
}

const PAIR_RES = [20, 1, 0.05, 0.0025, 0.000125];
/** Centre of a full plus code (8, 10 or 11 digits). */
export function plusDecode(code: string): LatLon | null {
  const c = code.toUpperCase().replace("+", "");
  if (!/^[23456789CFGHJMPQRVWX]{8}([23456789CFGHJMPQRVWX]{2,3})?$/.test(c)) return null;
  let lat = -90,
    lon = -180;
  const pairs = Math.min(5, Math.floor(c.length / 2));
  for (let i = 0; i < pairs; i++) {
    lat += OLC.indexOf(c[2 * i]) * PAIR_RES[i];
    lon += OLC.indexOf(c[2 * i + 1]) * PAIR_RES[i];
  }
  if (c.length === 11) {
    const g = OLC.indexOf(c[10]);
    const cLat = 0.000125 / 5,
      cLon = 0.000125 / 4;
    return { lat: lat + Math.floor(g / 4) * cLat + cLat / 2, lon: lon + (g % 4) * cLon + cLon / 2 };
  }
  const last = PAIR_RES[pairs - 1];
  return { lat: lat + last / 2, lon: lon + last / 2 };
}

/* ------------------------------------------------------------- free-text parsing */

export type Parsed =
  | { kind: "latlon"; p: LatLon; fmt: "dd" | "dms" | "ddm" }
  | { kind: "utm"; zone: number; band: string; e: number; n: number }
  | { kind: "mgrs"; text: string }
  | { kind: "geohash"; p: LatLon }
  | { kind: "plus"; p: LatLon }
  | { kind: "xy"; x: number; y: number };

const NUM = String.raw`[-+]?\d+(?:[.,]\d+)?`;

/** One angle: "40.7", "40 42 46.1", "40°42'46.1\"", "40d 42m", hemisphere letter before or after. */
function parseAngle(s: string): { v: number; hemi: string | null; parts: number } | null {
  let t = s.trim().toUpperCase().replace(/[′’']/g, "'").replace(/[″”"]|''/g, '"').replace(/º|˚|DEG|D(?=\s*\d)|°/g, "°");
  let hemi: string | null = null;
  const hm = t.match(/^([NSEWO])\s*|\s*([NSEWO])$/);
  if (hm) {
    hemi = (hm[1] || hm[2]).replace("O", "W");
    t = t.replace(/^([NSEWO])\s*|\s*([NSEWO])$/, "");
  }
  t = t.replace(/M(?=\s*\d|\s*$)/, "'").replace(/S$/, '"');
  const nums = t.match(new RegExp(NUM, "g"));
  if (!nums || nums.length > 3) return null;
  const rest = t.replace(new RegExp(NUM, "g"), "").replace(/[°'"\s:]/g, "");
  if (rest) return null;
  const n = nums.map((x) => Number(x.replace(",", ".")));
  const neg = n[0] < 0 || /^-/.test(nums[0]);
  const d = Math.abs(n[0]),
    m = n[1] ?? 0,
    sec = n[2] ?? 0;
  if (m >= 60 || sec >= 60 || m < 0 || sec < 0) return null;
  let v = d + m / 60 + sec / 3600;
  if (neg) v = -v;
  if (hemi === "S" || hemi === "W") v = -Math.abs(v);
  return { v, hemi, parts: nums.length };
}

/**
 * Parse anything a person pastes. Returns null when nothing matches.
 * `lonFirst` reads a pair of plain numbers as "longitude, latitude" (GeoJSON order).
 */
export function parseCoordinate(input: string, lonFirst = false): Parsed | null {
  const s = input.trim().replace(/\s+/g, " ");
  if (!s) return null;
  // Plus code
  if (/^[23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{0,3}$/i.test(s)) {
    const p = plusDecode(s);
    return p ? { kind: "plus", p } : null;
  }
  // MGRS: 18TWL8395907351 or 18T WL 83959 07351
  const mg = s.toUpperCase().replace(/\s/g, "");
  if (/^\d{1,2}[C-HJ-NP-X][A-HJ-NP-Z]{2}(\d{2}|\d{4}|\d{6}|\d{8}|\d{10})$/.test(mg)) return { kind: "mgrs", text: mg };
  // UTM: 18T 583959 4507351 (letter = latitude band) or "18 N 583959 4507351"
  const um = s.toUpperCase().match(/^(\d{1,2})\s*([C-HJ-NP-X])\s+(\d+(?:\.\d+)?)\s*(?:M?E)?\s*[, ]\s*(\d+(?:\.\d+)?)\s*(?:M?N)?$/);
  if (um && Number(um[1]) >= 1 && Number(um[1]) <= 60) return { kind: "utm", zone: Number(um[1]), band: um[2], e: Number(um[3]), n: Number(um[4]) };
  // Geohash (letters and digits, at least one letter, no a/i/l/o)
  if (/^[0-9bcdefghjkmnpqrstuvwxyz]{3,12}$/i.test(s) && /[a-z]/i.test(s) && !/^[NSEW]/i.test(s)) {
    const g = geohashDecode(s);
    if (g) return { kind: "geohash", p: { lat: g.lat, lon: g.lon } };
  }
  // Two angles. Split on comma/semicolon, or between the hemisphere letter and the next number,
  // or in the middle of an even run of plain numbers.
  const parts = splitPair(s);
  if (parts) {
    const a = parseAngle(parts[0]),
      b = parseAngle(parts[1]);
    if (a && b) {
      let lat = a.v,
        lon = b.v;
      const aIsLon = a.hemi === "E" || a.hemi === "W";
      const bIsLat = b.hemi === "N" || b.hemi === "S";
      if (aIsLon || bIsLat || (lonFirst && !a.hemi && !b.hemi)) [lat, lon] = [b.v, a.v];
      const fmt = Math.max(a.parts, b.parts) === 3 ? "dms" : Math.max(a.parts, b.parts) === 2 ? "ddm" : "dd";
      if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return { kind: "latlon", p: { lat, lon }, fmt };
      // Big plain numbers: projected x, y.
      if (fmt === "dd" && !a.hemi && !b.hemi) return { kind: "xy", x: a.v, y: b.v };
    }
  }
  return null;
}

function splitPair(s: string): [string, string] | null {
  // Explicit separators first. A comma between two digits with no space is a decimal comma ("40,5").
  const sep = s.split(/\s*[;|\t]\s*|,\s+|\s*,(?=\s*[-+NSEWO\d])(?<!\d,(?=\d))/i).filter(Boolean);
  if (sep.length === 2) return [sep[0], sep[1]];
  // Hemisphere letters: "40 42 46 N 74 0 21 W" or "N40.1 W74.2"
  const hm = s.match(/^(.*?[NS])\s*([EWO].*)$/i) || s.match(/^([NS].*?)\s+([EWO].*)$/i) || s.match(/^(.*?[EWO])\s*([NS].*)$/i);
  if (hm) return [hm[1], hm[2]];
  // Plain numbers: "40.7 -74.0", "40 42 46 74 0 21"
  const nums = s.split(" ");
  if (nums.length % 2 === 0 && nums.length <= 6) return [nums.slice(0, nums.length / 2).join(" "), nums.slice(nums.length / 2).join(" ")];
  if (s.includes(",")) {
    const c = s.split(",");
    if (c.length === 2) return [c[0], c[1]];
  }
  return null;
}
