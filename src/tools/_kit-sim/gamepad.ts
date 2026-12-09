// Gamepad maths shared by gamepad-tester (and later any tool reading controllers). Pure functions, no DOM.

/** Standard-mapping button indices (W3C Gamepad "standard" layout). */
export const STD_BUTTONS = 17;
export const STD_AXES = 4;

/** Vendor and product ids from a Gamepad.id string (Chrome: "Vendor: 054c Product: 09cc", Firefox: "054c-09cc-Name"). */
export function parsePadId(id: string): { name: string; vendor: string | null; product: string | null } {
  let m = /^(.*?)\s*\(.*?Vendor:\s*([0-9a-f]{4})\s+Product:\s*([0-9a-f]{4})\)\s*$/i.exec(id);
  if (m) return { name: m[1].trim() || id, vendor: m[2].toLowerCase(), product: m[3].toLowerCase() };
  m = /^([0-9a-f]{1,4})-([0-9a-f]{1,4})-(.*)$/i.exec(id);
  if (m) return { name: m[3].trim() || id, vendor: m[1].toLowerCase().padStart(4, "0"), product: m[2].toLowerCase().padStart(4, "0") };
  const name = id.replace(/\s*\((STANDARD GAMEPAD|XInput STANDARD GAMEPAD)[^)]*\)\s*$/i, "").trim();
  return { name: name || id, vendor: null, product: null };
}

/**
 * Circularity of a stick from samples taken while it is rolled around its rim. The circle is split into `sectors`;
 * each keeps the largest radius seen. Error = mean of |r - 1| over the sectors reached (0 = perfect circle);
 * coverage = share of sectors reached. Hardware gates that are square or octagonal show as a large error.
 */
export class CircularityMeter {
  readonly max: Float32Array;
  constructor(readonly sectors = 72) {
    this.max = new Float32Array(sectors);
  }
  add(x: number, y: number) {
    const r = Math.hypot(x, y);
    if (r < 0.5) return; // only near the rim counts
    let a = Math.atan2(y, x);
    if (a < 0) a += Math.PI * 2;
    const i = Math.min(this.sectors - 1, Math.floor((a / (Math.PI * 2)) * this.sectors));
    if (r > this.max[i]) this.max[i] = r;
  }
  reset() {
    this.max.fill(0);
  }
  result(): { error: number; coverage: number; avgRadius: number } {
    let n = 0,
      err = 0,
      sum = 0;
    for (const r of this.max)
      if (r > 0) {
        n++;
        err += Math.abs(Math.min(r, 1.5) - 1);
        sum += r;
      }
    return { error: n ? err / n : 0, coverage: n / this.sectors, avgRadius: n ? sum / n : 0 };
  }
}

/** Deadzone suggestion from the largest resting offset seen: 25 % headroom, rounded up to 0.01, at least 0.02. */
export function suggestDeadzone(maxRest: number): number {
  const v = Math.ceil(Math.round(maxRest * 125 * 1e6) / 1e6) / 100;
  return Math.min(0.5, Math.max(0.02, v));
}

/** Tracks the resting offset of a stick: max and mean distance from centre over the samples given. */
export class DriftMeter {
  private n = 0;
  private sum = 0;
  maxR = 0;
  x = 0;
  y = 0;
  add(x: number, y: number) {
    const r = Math.hypot(x, y);
    this.n++;
    this.sum += r;
    this.x += x;
    this.y += y;
    if (r > this.maxR) this.maxR = r;
  }
  reset() {
    this.n = 0;
    this.sum = 0;
    this.maxR = 0;
    this.x = 0;
    this.y = 0;
  }
  get count() {
    return this.n;
  }
  result() {
    return { mean: this.n ? this.sum / this.n : 0, max: this.maxR, cx: this.n ? this.x / this.n : 0, cy: this.n ? this.y / this.n : 0, deadzone: suggestDeadzone(this.maxR) };
  }
}

/**
 * Report rate from the times (ms) at which the browser exposed new gamepad data. Returns updates per second,
 * mean interval and jitter (standard deviation), ignoring gaps over 100 ms (stick held still).
 */
export function pollingStats(times: number[]): { hz: number; meanMs: number; jitterMs: number; samples: number } | null {
  const iv: number[] = [];
  for (let i = 1; i < times.length; i++) {
    const d = times[i] - times[i - 1];
    if (d > 0 && d < 100) iv.push(d);
  }
  if (iv.length < 10) return null;
  iv.sort((a, b) => a - b);
  // trim the slowest 5 % (hiccups) before averaging
  const keep = iv.slice(0, Math.max(1, Math.floor(iv.length * 0.95)));
  const mean = keep.reduce((s, v) => s + v, 0) / keep.length;
  const sd = Math.sqrt(keep.reduce((s, v) => s + (v - mean) ** 2, 0) / keep.length);
  return { hz: 1000 / mean, meanMs: mean, jitterMs: sd, samples: iv.length };
}

/** Radial deadzone applied the usual way (rescaled so output starts at 0 just outside the zone). */
export function applyDeadzone(x: number, y: number, dz: number): [number, number] {
  const r = Math.hypot(x, y);
  if (r <= dz || r === 0) return [0, 0];
  const k = Math.min(1, (r - dz) / (1 - dz)) / r;
  return [x * k, y * k];
}
