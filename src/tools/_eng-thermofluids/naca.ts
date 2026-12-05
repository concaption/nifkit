// NACA 4-digit and 5-digit airfoil geometry (Abbott and von Doenhoff) and thin airfoil theory.
export type Camber = { yc: (x: number) => number; dyc: (x: number) => number };
export type Foil = { kind: 4 | 5; t: number; camber: Camber; name: string; info: Record<string, number> };

const STD5: Record<number, { m: number; k1: number }> = {
  1: { m: 0.058, k1: 361.4 },
  2: { m: 0.126, k1: 51.64 },
  3: { m: 0.2025, k1: 15.957 },
  4: { m: 0.29, k1: 6.643 },
  5: { m: 0.391, k1: 3.23 },
};
const REF5: Record<number, { m: number; k1: number; k21: number }> = {
  2: { m: 0.13, k1: 51.99, k21: 0.000764 },
  3: { m: 0.217, k1: 15.793, k21: 0.00677 },
  4: { m: 0.318, k1: 6.52, k21: 0.0303 },
  5: { m: 0.441, k1: 3.191, k21: 0.1355 },
};

/** Parse "2412" or "23012". Returns null with a reason code when invalid. */
export function parseNaca(code: string): Foil | { err: string } {
  const s = code.trim().replace(/^naca\s*/i, "");
  if (/^\d{4}$/.test(s)) {
    const m = +s[0] / 100, p = +s[1] / 10, t = +s.slice(2) / 100;
    if (t <= 0) return { err: "thickness" };
    if (m > 0 && p === 0) return { err: "position" };
    const camber: Camber =
      m === 0
        ? { yc: () => 0, dyc: () => 0 }
        : {
            yc: (x) => (x < p ? (m / (p * p)) * (2 * p * x - x * x) : (m / (1 - p) ** 2) * (1 - 2 * p + 2 * p * x - x * x)),
            dyc: (x) => (x < p ? ((2 * m) / (p * p)) * (p - x) : ((2 * m) / (1 - p) ** 2) * (p - x)),
          };
    return { kind: 4, t, camber, name: `NACA ${s}`, info: { m, p, t } };
  }
  if (/^\d{5}$/.test(s)) {
    const L = +s[0], P = +s[1], Q = +s[2], t = +s.slice(3) / 100;
    if (t <= 0) return { err: "thickness" };
    if (Q > 1) return { err: "reflex" };
    const scale = L / 2; // tables are for design Cl = 0.3 (L = 2)
    const cld = (3 * L) / 20;
    if (Q === 0) {
      const c = STD5[P];
      if (!c) return { err: "position" };
      const { m, k1 } = c;
      return {
        kind: 5,
        t,
        name: `NACA ${s}`,
        info: { cld, p: P / 20, m, t },
        camber: {
          yc: (x) => scale * (x < m ? (k1 / 6) * (x ** 3 - 3 * m * x * x + m * m * (3 - m) * x) : ((k1 * m ** 3) / 6) * (1 - x)),
          dyc: (x) => scale * (x < m ? (k1 / 6) * (3 * x * x - 6 * m * x + m * m * (3 - m)) : (-k1 * m ** 3) / 6),
        },
      };
    }
    const c = REF5[P];
    if (!c) return { err: "position" };
    const { m, k1, k21 } = c;
    return {
      kind: 5,
      t,
      name: `NACA ${s}`,
      info: { cld, p: P / 20, m, t },
      camber: {
        yc: (x) => scale * (k1 / 6) * (x < m ? (x - m) ** 3 - k21 * (1 - m) ** 3 * x - m ** 3 * x + m ** 3 : k21 * (x - m) ** 3 - k21 * (1 - m) ** 3 * x - m ** 3 * x + m ** 3),
        dyc: (x) => scale * (k1 / 6) * (x < m ? 3 * (x - m) ** 2 - k21 * (1 - m) ** 3 - m ** 3 : 3 * k21 * (x - m) ** 2 - k21 * (1 - m) ** 3 - m ** 3),
      },
    };
  }
  return { err: "format" };
}

export const thickness = (t: number, x: number, closed: boolean) => 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - (closed ? 0.1036 : 0.1015) * x ** 4);

export type Coords = { upper: [number, number][]; lower: [number, number][]; camber: [number, number][] };

/** Surface coordinates for unit chord. n = points per surface, cosine spacing clusters at both edges. */
export function coords(f: Foil, n: number, closed: boolean, cosine = true): Coords {
  const upper: [number, number][] = [], lower: [number, number][] = [], camber: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const b = i / (n - 1);
    const x = cosine ? (1 - Math.cos(Math.PI * b)) / 2 : b;
    const yt = thickness(f.t, x, closed);
    const yc = f.camber.yc(x);
    const th = Math.atan(f.camber.dyc(x));
    upper.push([x - yt * Math.sin(th), yc + yt * Math.cos(th)]);
    lower.push([x + yt * Math.sin(th), yc - yt * Math.cos(th)]);
    camber.push([x, yc]);
  }
  return { upper, lower, camber };
}

/** Thin airfoil theory: zero-lift angle, ideal angle, quarter-chord moment (radians where angles). */
export function thinAirfoil(c: Camber) {
  const N = 4000;
  let i0 = 0, i1 = 0, i2 = 0, iL = 0;
  for (let k = 0; k < N; k++) {
    const th = (Math.PI * (k + 0.5)) / N;
    const x = (1 - Math.cos(th)) / 2;
    const d = c.dyc(x);
    const w = Math.PI / N;
    i0 += d * w;
    i1 += d * Math.cos(th) * w;
    i2 += d * Math.cos(2 * th) * w;
    iL += d * (Math.cos(th) - 1) * w;
  }
  const A1 = (2 / Math.PI) * i1, A2 = (2 / Math.PI) * i2;
  return { alphaL0: -iL / Math.PI, alphaIdeal: i0 / Math.PI, A1, A2, cmc4: (Math.PI / 4) * (A2 - A1), clIdeal: Math.PI * A1 };
}

/** Max thickness and camber with their chord positions (sampled). */
export function shapeStats(f: Foil, closed: boolean) {
  let tMax = 0, xt = 0, cMax = 0, xc = 0;
  for (let i = 0; i <= 2000; i++) {
    const x = i / 2000;
    const tt = 2 * thickness(f.t, x, closed);
    const cc = f.camber.yc(x);
    if (tt > tMax) {
      tMax = tt;
      xt = x;
    }
    if (Math.abs(cc) > Math.abs(cMax)) {
      cMax = cc;
      xc = x;
    }
  }
  return { tMax, xt, cMax, xc, rLE: 1.1019 * f.t * f.t };
}
