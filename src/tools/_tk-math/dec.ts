// Exact decimal and rational helpers on BigInt for the root, rounding and significant-figure tools.
// No floating point anywhere a digit is shown: inputs are parsed to n/d, results are rounded with explicit modes.

export type Q = { n: bigint; d: bigint };

const babs = (a: bigint) => (a < 0n ? -a : a);
export function bgcd(a: bigint, b: bigint): bigint {
  a = babs(a);
  b = babs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}
export function q(n: bigint, d: bigint = 1n): Q {
  if (d === 0n) throw new Error("div0");
  if (d < 0n) [n, d] = [-n, -d];
  const g = bgcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}
export const qadd = (a: Q, b: Q) => q(a.n * b.d + b.n * a.d, a.d * b.d);
export const qsub = (a: Q, b: Q) => q(a.n * b.d - b.n * a.d, a.d * b.d);
export const qmul = (a: Q, b: Q) => q(a.n * b.n, a.d * b.d);
export const qdiv = (a: Q, b: Q) => q(a.n * b.d, a.d * b.n);
export const qnum = (a: Q) => Number(a.n) / Number(a.d);
export const pow10 = (k: number) => 10n ** BigInt(k);

/** Parse "12.5", "-0.003", "1.2e-4", "3/8", "1 1/2" (mixed), with thin spaces or commas as group separators. */
export function parseQ(raw: string): Q | null {
  const t = raw.trim().replace(/[−–]/g, "-");
  const s = /^[+-]?\d+\s+\d+\/\d+$/.test(t) ? t.replace(/\s+/g, " ") : t.replace(/[\s_\u202f\u00a0']/g, "").replace(/,(?=\d{3}(\D|$))/g, "");
  const mixed = /^([+-]?)(\d+)\s+(\d+)\/(\d+)$/.exec(s);
  if (mixed) {
    const sign = mixed[1] === "-" ? -1n : 1n;
    const d = BigInt(mixed[4]);
    if (d === 0n) return null;
    return q(sign * (BigInt(mixed[2]) * d + BigInt(mixed[3])), d);
  }
  const fr = /^([+-]?\d*\.?\d+(?:e[+-]?\d+)?)\/([+-]?\d*\.?\d+(?:e[+-]?\d+)?)$/i.exec(s.replace(/\s/g, ""));
  if (fr) {
    const a = parseQ(fr[1]),
      b = parseQ(fr[2]);
    if (!a || !b || b.n === 0n) return null;
    return qdiv(a, b);
  }
  const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+)|\s*[x×*]\s*10\s*\^\s*([+-]?\d+))?$/.exec(s.replace(/\s/g, ""));
  if (!m || (!m[2] && !m[3])) return null;
  const sign = m[1] === "-" ? -1n : 1n;
  const frac = m[3] ?? "";
  let n = BigInt((m[2] || "0") + frac) * sign;
  let d = pow10(frac.length);
  const ex = Number(m[4] ?? m[5] ?? 0);
  if (Math.abs(ex) > 4000) return null;
  if (ex > 0) n *= pow10(ex);
  else if (ex < 0) d *= pow10(-ex);
  return q(n, d);
}

export type RoundMode = "halfUp" | "halfDown" | "halfEven" | "halfCeil" | "halfFloor" | "ceil" | "floor" | "trunc" | "away";
export const ROUND_MODES: RoundMode[] = ["halfUp", "halfEven", "halfDown", "halfCeil", "halfFloor", "ceil", "floor", "trunc", "away"];

/** Round n/d (d > 0) to an integer. halfUp = half away from zero (school rounding). */
export function roundQ(a: Q, mode: RoundMode): bigint {
  const { n, d } = a;
  const neg = n < 0n;
  const an = babs(n);
  const t = an / d; // truncated magnitude
  const r = an % d;
  if (r === 0n) return neg ? -t : t;
  const twice = 2n * r;
  const half = twice === d ? 0 : twice > d ? 1 : -1; // compare remainder with one half
  let upMag: boolean; // round the magnitude up?
  switch (mode) {
    case "trunc":
      upMag = false;
      break;
    case "away":
      upMag = true;
      break;
    case "ceil":
      upMag = !neg;
      break;
    case "floor":
      upMag = neg;
      break;
    case "halfUp":
      upMag = half >= 0;
      break;
    case "halfDown":
      upMag = half > 0;
      break;
    case "halfEven":
      upMag = half > 0 || (half === 0 && t % 2n === 1n);
      break;
    case "halfCeil":
      upMag = half > 0 || (half === 0 && !neg);
      break;
    case "halfFloor":
      upMag = half > 0 || (half === 0 && neg);
      break;
  }
  const m = upMag ? t + 1n : t;
  return neg ? -m : m;
}

/** Round to `places` decimals (negative = tens, hundreds...). Returns the exact rational result. */
export function roundToPlace(a: Q, places: number, mode: RoundMode): Q {
  if (places >= 0) return q(roundQ(qmul(a, q(pow10(places))), mode), pow10(places));
  const f = pow10(-places);
  return q(roundQ(qdiv(a, q(f)), mode) * f);
}

/** Round to the nearest multiple of m (m > 0). */
export function roundToMultiple(a: Q, m: Q, mode: RoundMode): Q {
  return qmul(q(roundQ(qdiv(a, m), mode)), m);
}

/** floor(log10 |a|) for a != 0, exactly. */
export function mag(a: Q): number {
  const n = babs(a.n),
    d = a.d;
  let e = n.toString().length - d.toString().length;
  // adjust so 10^e <= n/d < 10^(e+1)
  const ge = (k: number) => (k >= 0 ? n >= d * pow10(k) : n * pow10(-k) >= d);
  while (!ge(e)) e--;
  while (ge(e + 1)) e++;
  return e;
}

/** Round to `sig` significant figures. */
export function roundSig(a: Q, sig: number, mode: RoundMode): Q {
  if (a.n === 0n) return a;
  return roundToPlace(a, sig - 1 - mag(a), mode);
}

/** Exact decimal string of a rational with at most `maxDp` decimals; `exact` false when it had to cut. */
export function toDecimal(a: Q, maxDp = 30): { s: string; exact: boolean } {
  const neg = a.n < 0n;
  const n = babs(a.n);
  const int = n / a.d;
  let r = n % a.d;
  let frac = "";
  while (r && frac.length < maxDp) {
    r *= 10n;
    frac += (r / a.d).toString();
    r %= a.d;
  }
  return { s: (neg && (int || /[1-9]/.test(frac)) ? "-" : "") + int.toString() + (frac ? "." + frac : ""), exact: r === 0n };
}

/** Fixed number of decimals (pads with zeros; assumes the value already has at most `dp` decimals). */
export function fixed(a: Q, dp: number): string {
  if (dp <= 0) return toDecimal(a, 0).s;
  const neg = a.n < 0n;
  const scaled = babs(a.n) * pow10(dp);
  const v = scaled / a.d; // truncate; caller rounds first
  const s = v.toString().padStart(dp + 1, "0");
  const out = s.slice(0, -dp) + "." + s.slice(-dp);
  return (neg && v !== 0n ? "-" : "") + out;
}

export function group(s: string): string {
  const [i, f] = s.split(".");
  const neg = i.startsWith("-");
  const g = (neg ? i.slice(1) : i).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (neg ? "-" : "") + g + (f !== undefined ? "." + f : "");
}

/** Integer k-th root (floor) of a non-negative BigInt. */
export function iroot(n: bigint, k: number): bigint {
  if (n < 2n) return n;
  const K = BigInt(k);
  // Start above the root from the bit length.
  let x = 1n << BigInt(Math.ceil(n.toString(2).length / k) + 1);
  for (;;) {
    const y = ((K - 1n) * x + n / x ** (K - 1n)) / K;
    if (y >= x) break;
    x = y;
  }
  while (x ** K > n) x--;
  while ((x + 1n) ** K <= n) x++;
  return x;
}

/** |a|^(1/k) to `dp` decimals, rounded half up, as a string (no sign). */
export function rootDigits(a: Q, k: number, dp: number): string {
  const n = babs(a.n);
  // value * 10^(dp+1) = (n * 10^(k(dp+1)) / d)^(1/k)
  const M = (n * pow10(k * (dp + 1))) / a.d;
  let r = iroot(M, k);
  r = (r + 5n) / 10n;
  const s = r.toString().padStart(dp + 1, "0");
  return dp ? s.slice(0, -dp) + "." + s.slice(-dp) : s;
}

/* ------------------------------------------------------------------ significant figures */

export type SigDigit = { ch: string; sig: "yes" | "no" | "maybe" };
export type SigInfo = { count: number; min: number; max: number; digits: SigDigit[]; lsd: number; reason: string; sci: boolean };

/**
 * Count significant figures in a number as written. Rules: non-zero digits count; zeros between them count;
 * leading zeros never count; trailing zeros count when there is a decimal point (or a trailing "." / overline);
 * trailing zeros in a whole number without a decimal point are ambiguous (counted as not significant by default).
 * `lsd` is the place value of the last significant digit (0 = units, -2 = hundredths), used for addition.
 */
export function sigInfo(raw: string): SigInfo | null {
  const s = raw.trim().replace(/[\s,_]/g, "").replace(/[−–]/g, "-");
  const m = /^([+-]?)(\d*)(\.?)(\d*)(?:(?:[eE]|[x×*]10\^)([+-]?\d+))?$/.exec(s);
  if (!m || (!m[2] && !m[4])) return null;
  const intp = m[2],
    dot = m[3] === ".",
    frac = m[4];
  const ex = Number(m[5] ?? 0);
  const sci = m[5] !== undefined;
  const all = intp + frac;
  const digits: SigDigit[] = [];
  const firstNz = all.search(/[1-9]/);
  if (firstNz < 0) {
    // All zeros: "0" has 1, "0.00" has the zeros after the point that are written (convention: count digits after the point, at least 1).
    for (const ch of intp) digits.push({ ch, sig: "no" });
    if (dot) digits.push({ ch: ".", sig: "no" });
    const fz = frac.length;
    for (let i = 0; i < frac.length; i++) digits.push({ ch: frac[i], sig: "yes" });
    if (!fz && digits.length) digits[digits.length - (dot ? 2 : 1)].sig = "yes";
    const c = Math.max(1, fz);
    return { count: c, min: c, max: c, digits, lsd: -frac.length + ex, reason: "zero", sci };
  }
  let lastNz = -1;
  for (let i = all.length - 1; i >= 0; i--)
    if (all[i] !== "0") {
      lastNz = i;
      break;
    }
  let count = 0,
    maybe = 0;
  for (let i = 0; i < all.length; i++) {
    let sig: SigDigit["sig"];
    if (i < firstNz) sig = "no";
    else if (i <= lastNz) sig = "yes";
    else if (dot || frac.length || sci) sig = "yes";
    else sig = "maybe";
    if (sig === "yes") count++;
    if (sig === "maybe") maybe++;
    if (i === intp.length && dot) digits.push({ ch: ".", sig: "no" });
    digits.push({ ch: all[i], sig });
  }
  if (dot && !frac) digits.push({ ch: ".", sig: "no" });
  // place value of the last significant digit
  const lastSigIdx = maybe ? lastNz : all.length - 1;
  const lsd = intp.length - 1 - lastSigIdx + ex;
  const reason = maybe ? "ambiguous" : firstNz > 0 && firstNz >= intp.length ? "leading" : dot && all.endsWith("0") ? "trailingDot" : "plain";
  return { count, min: count, max: count + maybe, digits, lsd, reason, sci };
}

/** Format a rational rounded to `sig` significant figures, keeping trailing zeros; scientific when needed. */
export function formatSig(a: Q, sig: number, mode: RoundMode = "halfUp"): { plain: string; sci: string; ambiguous: boolean } {
  if (a.n === 0n) {
    const z = sig > 1 ? "0." + "0".repeat(sig - 1) : "0";
    return { plain: z, sci: z, ambiguous: false };
  }
  const r = roundSig(a, sig, mode);
  const e = mag(r);
  const dp = sig - 1 - e;
  let plain = dp > 0 ? fixed(r, dp) : toDecimal(r, 0).s;
  // 1200 to 3 s.f. would lose a zero: mark with a trailing point when the last kept zero is the units digit.
  let ambiguous = false;
  if (dp < 0 || (dp === 0 && /0$/.test(plain) && sig > 0)) {
    const digitsOnly = plain.replace("-", "");
    const nonTrail = digitsOnly.replace(/0+$/, "").length;
    if (dp === 0 && sig > nonTrail) plain += ".";
    else if (dp < 0 && sig > nonTrail) ambiguous = true;
    else if (dp === 0 && sig < digitsOnly.length) ambiguous = true;
  }
  const mant = qdiv(r, e >= 0 ? q(pow10(e)) : q(1n, pow10(-e)));
  const ms = sig > 1 ? fixed(mant, sig - 1) : toDecimal(mant, 0).s;
  return { plain, sci: `${ms} × 10^${e}`, ambiguous };
}
