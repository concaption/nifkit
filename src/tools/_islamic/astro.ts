// Sun position, prayer times, qibla and sun azimuth. Pure maths, no network (the algorithm used by
// praytimes.org: sun declination and equation of time from the Julian date, then hour angles for each
// prayer's sun depression angle). Accurate to about a minute at normal latitudes.

export type Method = {
  fajr: number; // sun angle below the horizon
  isha: number | { min: number; ramadan?: number }; // angle, or minutes after maghrib
  maghrib?: number | { min: number }; // angle (Shia methods), else minutes after sunset (default 0)
  midnight?: "standard" | "jafari"; // sunset to sunrise, or sunset to fajr
  tune?: Partial<Record<PrayerKey, number>>; // official minute adjustments of the method
};

export type PrayerKey = "imsak" | "fajr" | "sunrise" | "dhuhr" | "asr" | "sunset" | "maghrib" | "isha" | "midnight" | "lastThird";
export type HighLat = "angle" | "middle" | "seventh" | "none";
export type Opts = { method: Method; asr: "standard" | "hanafi"; highLat: HighLat; imsakMin: number; tune: Partial<Record<PrayerKey, number>>; ramadan?: boolean };
/** Prayer times as UTC instants (ms). NaN where the sun never reaches the angle and no high-latitude rule applies. */
export type Times = Record<PrayerKey, number>;

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const sin = (d: number) => Math.sin(rad(d));
const cos = (d: number) => Math.cos(rad(d));
const tan = (d: number) => Math.tan(rad(d));
const asin = (x: number) => deg(Math.asin(x));
const acos = (x: number) => deg(Math.acos(x));
const atan2 = (y: number, x: number) => deg(Math.atan2(y, x));
const acot = (x: number) => deg(Math.atan(1 / x));
const fix = (a: number, b: number) => {
  a = a - b * Math.floor(a / b);
  return a < 0 ? a + b : a;
};
const fixAngle = (a: number) => fix(a, 360);
const fixHour = (a: number) => fix(a, 24);

/** Julian day number at 0h UT of a calendar date. */
export function julian(y: number, m: number, d: number) {
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
}

/** Sun declination (degrees) and equation of time (hours) at Julian date jd. */
export function sunPosition(jd: number) {
  const D = jd - 2451545.0;
  const g = fixAngle(357.529 + 0.98560028 * D);
  const q = fixAngle(280.459 + 0.98564736 * D);
  const L = fixAngle(q + 1.915 * sin(g) + 0.02 * sin(2 * g));
  const e = 23.439 - 0.00000036 * D;
  const RA = atan2(cos(e) * sin(L), cos(L)) / 15;
  const eqt = q / 15 - fixHour(RA);
  const decl = asin(sin(e) * sin(L));
  return { decl, eqt };
}

/**
 * Prayer times for the local calendar date y-m-d at lat/lng (east positive).
 * Returned as UTC milliseconds, so they can be shown in any time zone.
 */
export function prayerTimes(y: number, m: number, d: number, lat: number, lng: number, o: Opts, elevation = 0): Times {
  const jDate = julian(y, m, d) - lng / (15 * 24);
  const mid = (t: number) => fixHour(12 - sunPosition(jDate + t).eqt);
  const angleTime = (angle: number, t: number, ccw: boolean) => {
    const { decl } = sunPosition(jDate + t);
    const noon = mid(t);
    const T = acos((-sin(angle) - sin(decl) * sin(lat)) / (cos(decl) * cos(lat))) / 15;
    return noon + (ccw ? -T : T);
  };
  const asrTime = (factor: number, t: number) => {
    const { decl } = sunPosition(jDate + t);
    return angleTime(-acot(factor + tan(Math.abs(lat - decl))), t, false);
  };
  const riseAngle = 0.833 + 0.0347 * Math.sqrt(Math.max(0, elevation));
  const M = o.method;
  const factor = o.asr === "hanafi" ? 2 : 1;

  // Day portions, refined twice (each time depends a little on the sun's position at that time).
  let h = { fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, sunset: 18, maghrib: 18, isha: 18 };
  for (let i = 0; i < 2; i++) {
    const p = (x: number) => x / 24;
    h = {
      fajr: angleTime(M.fajr, p(h.fajr), true),
      sunrise: angleTime(riseAngle, p(h.sunrise), true),
      dhuhr: mid(p(h.dhuhr)),
      asr: asrTime(factor, p(h.asr)),
      sunset: angleTime(riseAngle, p(h.sunset), false),
      maghrib: typeof M.maghrib === "number" ? angleTime(M.maghrib, p(h.maghrib), false) : angleTime(riseAngle, p(h.maghrib), false),
      isha: typeof M.isha === "number" ? angleTime(M.isha, p(h.isha), false) : angleTime(riseAngle, p(h.isha), false),
    };
  }
  // Minute-based maghrib / isha.
  if (M.maghrib && typeof M.maghrib !== "number") h.maghrib = h.sunset + M.maghrib.min / 60;
  if (typeof M.isha !== "number") h.isha = h.maghrib + (o.ramadan && M.isha.ramadan ? M.isha.ramadan : M.isha.min) / 60;

  // High latitudes: when the sun never gets low enough (or the twilight is absurdly long), cap fajr/isha
  // at a portion of the night.
  const night = 24 - (h.sunset - h.sunrise);
  if (o.highLat !== "none" && Number.isFinite(night)) {
    const portion = (angle: number) => (o.highLat === "middle" ? 0.5 : o.highLat === "seventh" ? 1 / 7 : angle / 60) * night;
    const fp = portion(M.fajr);
    if (!Number.isFinite(h.fajr) || h.sunrise - h.fajr > fp) h.fajr = h.sunrise - fp;
    if (typeof M.isha === "number") {
      const ip = portion(M.isha);
      if (!Number.isFinite(h.isha) || h.isha - h.sunset > ip) h.isha = h.sunset + ip;
    }
    if (typeof M.maghrib === "number") {
      const mp = portion(M.maghrib);
      if (!Number.isFinite(h.maghrib) || h.maghrib - h.sunset > mp) h.maghrib = h.sunset + mp;
    }
  }
  const nightEnd = M.midnight === "jafari" ? 24 + h.fajr : 24 + h.sunrise;
  const all: Record<PrayerKey, number> = {
    imsak: h.fajr - o.imsakMin / 60,
    fajr: h.fajr,
    sunrise: h.sunrise,
    dhuhr: h.dhuhr,
    asr: h.asr,
    sunset: h.sunset,
    maghrib: h.maghrib,
    isha: h.isha,
    midnight: h.sunset + (nightEnd - h.sunset) / 2,
    lastThird: h.sunset + ((24 + h.sunrise - h.sunset) * 2) / 3,
  };
  const base = Date.UTC(y, m - 1, d);
  const out = {} as Times;
  for (const k of Object.keys(all) as PrayerKey[]) {
    const minutes = (M.tune?.[k] ?? 0) + (o.tune[k] ?? 0);
    const utcHours = all[k] - lng / 15 + minutes / 60;
    // Round to the nearest minute (half a minute added, seconds dropped), as timetables do.
    out[k] = Number.isFinite(utcHours) ? Math.floor((base + utcHours * 3600000 + 30000) / 60000) * 60000 : NaN;
  }
  // Imsak is a fixed time before the (adjusted) fajr.
  out.imsak = out.fajr - o.imsakMin * 60000 + (o.tune.imsak ?? 0) * 60000;
  return out;
}

/** Sun altitude and azimuth (degrees, azimuth from true north, clockwise) at an instant. */
export function sunAt(ms: number, lat: number, lng: number) {
  const jd = ms / 86400000 + 2440587.5;
  const { decl, eqt } = sunPosition(jd);
  const utcHours = (ms % 86400000) / 3600000;
  const H = (utcHours + lng / 15 + eqt - 12) * 15; // hour angle
  const alt = asin(sin(lat) * sin(decl) + cos(lat) * cos(decl) * cos(H));
  const az = fixAngle(atan2(sin(H), cos(H) * sin(lat) - tan(decl) * cos(lat)) + 180);
  return { alt, az };
}

export const KAABA = { lat: 21.422487, lng: 39.826206 };

/** Great-circle initial bearing from a point to the Kaaba, degrees from true north. */
export function qiblaBearing(lat: number, lng: number) {
  const dl = KAABA.lng - lng;
  return fixAngle(atan2(sin(dl), cos(lat) * tan(KAABA.lat) - sin(lat) * cos(dl)));
}

/** Distance in km (haversine). */
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const a = sin((lat2 - lat1) / 2) ** 2 + cos(lat1) * cos(lat2) * sin((lng2 - lng1) / 2) ** 2;
  return 6371.0088 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Times today when the sun stands in the qibla direction (face the sun) and when it is exactly behind
 * it (your shadow points to the qibla). Only while the sun is at least 3 degrees above the horizon.
 */
export function sunQibla(dayStartMs: number, lat: number, lng: number, bearing: number) {
  const find = (target: number) => {
    let prev: number | null = null;
    for (let m = 0; m <= 1440; m += 1) {
      const t = dayStartMs + m * 60000;
      const { alt, az } = sunAt(t, lat, lng);
      const diff = ((az - target + 540) % 360) - 180;
      if (prev !== null && alt > 3 && Math.sign(diff) !== Math.sign(prev) && Math.abs(diff - prev) < 30) return t;
      prev = diff;
    }
    return null;
  };
  return { face: find(bearing), shadow: find(fixAngle(bearing + 180)) };
}

export const compassPoint = (b: number) => ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"][Math.round(fixAngle(b) / 22.5) % 16];
