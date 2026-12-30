// Card artwork drawn on a canvas: no image files, sharp at any print size, coloured by the card's palette.
import { rng } from "./board";

export type Ink = { bg: string; ink: string; a: string[] };
type G = CanvasRenderingContext2D;
type R = { x: number; y: number; w: number; h: number };
const TAU = Math.PI * 2;

export const ARTS = ["balloons", "cake", "gifts", "confetti", "fireworks", "tree", "snow", "crescent", "lanterns", "diyas", "hearts", "rings", "flowers", "moon", "cap", "sun", "stars", "none"] as const;
export type ArtId = (typeof ARTS)[number];

function star(g: G, x: number, y: number, r: number, n = 5, inner = 0.45, rot = 0) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = rot - Math.PI / 2 + (i * Math.PI) / n;
    const q = i % 2 ? r * inner : r;
    g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  g.closePath();
  g.fill();
}
function disc(g: G, x: number, y: number, r: number) {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}
function box(g: G, x: number, y: number, w: number, h: number, r = 0) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
}

/** Every motif is drawn around (0,0) in a square of side 2 (from -1 to 1). `k` picks the colour. */
type Motif = (g: G, p: Ink, k: number) => void;
const col = (p: Ink, k: number) => p.a[((k % p.a.length) + p.a.length) % p.a.length];

const balloon: Motif = (g, p, k) => {
  g.strokeStyle = p.ink;
  g.globalAlpha *= 0.55;
  g.lineWidth = 0.025;
  g.beginPath();
  g.moveTo(0, 0.42);
  g.bezierCurveTo(0.16, 0.6, -0.14, 0.78, 0.03, 1);
  g.stroke();
  g.globalAlpha /= 0.55;
  g.fillStyle = col(p, k);
  g.beginPath();
  g.moveTo(0, 0.36);
  g.bezierCurveTo(-0.38, 0.14, -0.62, -0.18, -0.55, -0.5);
  g.bezierCurveTo(-0.48, -0.86, -0.24, -1, 0, -1);
  g.bezierCurveTo(0.24, -1, 0.48, -0.86, 0.55, -0.5);
  g.bezierCurveTo(0.62, -0.18, 0.38, 0.14, 0, 0.36);
  g.fill();
  g.beginPath();
  g.moveTo(-0.08, 0.45);
  g.lineTo(0, 0.33);
  g.lineTo(0.08, 0.45);
  g.fill();
  g.fillStyle = "#ffffff59";
  g.beginPath();
  g.ellipse(-0.25, -0.6, 0.09, 0.2, 0.45, 0, TAU);
  g.fill();
};
const heart: Motif = (g, p, k) => {
  g.fillStyle = col(p, k);
  g.beginPath();
  g.moveTo(0, 0.85);
  g.bezierCurveTo(-1.35, -0.05, -0.85, -0.95, -0.4, -0.85);
  g.bezierCurveTo(-0.18, -0.8, -0.05, -0.62, 0, -0.45);
  g.bezierCurveTo(0.05, -0.62, 0.18, -0.8, 0.4, -0.85);
  g.bezierCurveTo(0.85, -0.95, 1.35, -0.05, 0, 0.85);
  g.fill();
};
const starM: Motif = (g, p, k) => {
  g.fillStyle = col(p, k);
  star(g, 0, 0.05, 0.95);
};
const spark: Motif = (g, p, k) => {
  g.fillStyle = col(p, k);
  star(g, 0, 0, 0.95, 4, 0.22);
};
const bit: Motif = (g, p, k) => {
  g.fillStyle = col(p, k);
  if (k % 3 === 0) disc(g, 0, 0, 0.45);
  else if (k % 3 === 1) box(g, -0.7, -0.22, 1.4, 0.44, 0.1);
  else star(g, 0, 0, 0.7);
};
const flower: Motif = (g, p, k) => {
  g.fillStyle = col(p, k);
  for (let i = 0; i < 6; i++) {
    g.save();
    g.rotate((i * TAU) / 6);
    g.beginPath();
    g.ellipse(0, -0.58, 0.27, 0.42, 0, 0, TAU);
    g.fill();
    g.restore();
  }
  g.fillStyle = p.bg;
  disc(g, 0, 0, 0.27);
  g.fillStyle = col(p, k + 1);
  disc(g, 0, 0, 0.19);
};
const leaf: Motif = (g, p, k) => {
  g.fillStyle = col(p, k);
  g.beginPath();
  g.moveTo(0, -1);
  g.quadraticCurveTo(0.65, 0, 0, 1);
  g.quadraticCurveTo(-0.65, 0, 0, -1);
  g.fill();
};
const burst: Motif = (g, p, k) => {
  g.strokeStyle = col(p, k);
  g.fillStyle = col(p, k + 1);
  g.lineCap = "round";
  for (let i = 0; i < 16; i++) {
    const a = (i * TAU) / 16;
    const far = i % 2 ? 0.66 : 0.9;
    g.lineWidth = i % 2 ? 0.03 : 0.045;
    g.beginPath();
    g.moveTo(Math.cos(a) * 0.24, Math.sin(a) * 0.24);
    g.lineTo(Math.cos(a) * far, Math.sin(a) * far);
    g.stroke();
    disc(g, Math.cos(a) * (far + 0.08), Math.sin(a) * (far + 0.08), i % 2 ? 0.035 : 0.05);
  }
};
const flake: Motif = (g, p, k) => {
  g.strokeStyle = col(p, k);
  g.lineWidth = 0.09;
  g.lineCap = "round";
  for (let i = 0; i < 6; i++) {
    g.save();
    g.rotate((i * TAU) / 6);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -0.92);
    g.moveTo(-0.22, -0.8);
    g.lineTo(0, -0.58);
    g.lineTo(0.22, -0.8);
    g.moveTo(-0.17, -0.5);
    g.lineTo(0, -0.33);
    g.lineTo(0.17, -0.5);
    g.stroke();
    g.restore();
  }
};
const tree: Motif = (g, p) => {
  g.fillStyle = col(p, 2);
  box(g, -0.09, 0.7, 0.18, 0.28, 0.02);
  g.fillStyle = col(p, 0);
  for (const [y, w, h] of [[-0.78, 0.36, 0.62], [-0.44, 0.54, 0.68], [-0.02, 0.72, 0.76]]) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(w, y + h);
    g.quadraticCurveTo(0, y + h + 0.09, -w, y + h);
    g.closePath();
    g.fill();
  }
  const baubles = [[-0.14, -0.32], [0.17, -0.22], [-0.3, 0.12], [0.06, 0.06], [0.34, 0.2], [-0.42, 0.56], [-0.1, 0.44], [0.22, 0.6], [0.5, 0.62]];
  baubles.forEach(([x, y], i) => {
    g.fillStyle = i % 2 ? col(p, 1) : col(p, 2);
    disc(g, x, y, 0.055);
  });
  g.fillStyle = col(p, 2);
  star(g, 0, -0.84, 0.16);
};
const crescent: Motif = (g, p, k) => {
  g.fillStyle = col(p, k);
  g.beginPath();
  // Outer circle of radius 0.9; the inner one is moved right, so only the crescent is filled.
  const d = 0.36;
  const r = 0.74;
  const x = (0.81 - r * r + d * d) / (2 * d);
  const a = Math.acos(Math.min(1, x / 0.9));
  const b = Math.acos(Math.max(-1, Math.min(1, (x - d) / r)));
  g.arc(0, 0, 0.9, a, TAU - a);
  g.arc(d, 0, r, TAU - b, b, true);
  g.closePath();
  g.fill();
};
const fanous: Motif = (g, p, k) => {
  const c = col(p, k);
  g.strokeStyle = c;
  g.fillStyle = c;
  g.lineWidth = 0.05;
  g.beginPath();
  g.arc(0, -0.86, 0.1, 0, TAU);
  g.stroke();
  g.beginPath();
  g.moveTo(0, -0.78);
  g.quadraticCurveTo(0.08, -0.55, 0.42, -0.42);
  g.lineTo(-0.42, -0.42);
  g.quadraticCurveTo(-0.08, -0.55, 0, -0.78);
  g.fill();
  g.beginPath();
  g.moveTo(-0.36, -0.36);
  g.lineTo(0.36, -0.36);
  g.lineTo(0.46, 0.2);
  g.lineTo(0.26, 0.62);
  g.lineTo(-0.26, 0.62);
  g.lineTo(-0.46, 0.2);
  g.closePath();
  g.fill();
  g.fillStyle = "#ffe9a8";
  g.beginPath();
  g.moveTo(-0.12, 0.5);
  g.lineTo(-0.12, 0.05);
  g.quadraticCurveTo(-0.12, -0.14, 0, -0.24);
  g.quadraticCurveTo(0.12, -0.14, 0.12, 0.05);
  g.lineTo(0.12, 0.5);
  g.fill();
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * 0.2, 0.46);
    g.lineTo(s * 0.2, 0.0);
    g.lineTo(s * 0.28, -0.16);
    g.lineTo(s * 0.34, 0.16);
    g.closePath();
    g.fill();
  }
  g.fillStyle = c;
  box(g, -0.34, 0.66, 0.68, 0.14, 0.04);
};
const paperLantern: Motif = (g, p, k) => {
  const c = col(p, k);
  g.strokeStyle = col(p, k + 1);
  g.fillStyle = col(p, k + 1);
  g.lineWidth = 0.035;
  g.beginPath();
  g.moveTo(0, -1);
  g.lineTo(0, -0.6);
  g.moveTo(-0.07, 0.42);
  g.lineTo(-0.07, 0.86);
  g.moveTo(0, 0.42);
  g.lineTo(0, 0.96);
  g.moveTo(0.07, 0.42);
  g.lineTo(0.07, 0.86);
  g.stroke();
  g.fillStyle = c;
  g.beginPath();
  g.ellipse(0, -0.1, 0.62, 0.48, 0, 0, TAU);
  g.fill();
  g.strokeStyle = "#00000022";
  for (const q of [0.2, 0.42]) {
    g.beginPath();
    g.ellipse(0, -0.1, q, 0.48, 0, 0, TAU);
    g.stroke();
  }
  g.fillStyle = col(p, k + 1);
  box(g, -0.25, -0.63, 0.5, 0.12, 0.03);
  box(g, -0.25, 0.33, 0.5, 0.12, 0.03);
};
const diya: Motif = (g, p, k) => {
  const glow = g.createRadialGradient(0, -0.35, 0.02, 0, -0.35, 0.8);
  glow.addColorStop(0, "#ffd76a99");
  glow.addColorStop(1, "#ffd76a00");
  g.fillStyle = glow;
  disc(g, 0, -0.35, 0.8);
  const flame = (s: number, c: string) => {
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(0, 0.12 - 0.92 * s);
    g.bezierCurveTo(0.34 * s, 0.12 - 0.42 * s, 0.25 * s, 0.12, 0, 0.12);
    g.bezierCurveTo(-0.25 * s, 0.12, -0.34 * s, 0.12 - 0.42 * s, 0, 0.12 - 0.92 * s);
    g.fill();
  };
  flame(1, "#ff9a2e");
  flame(0.6, "#ffe48a");
  g.fillStyle = col(p, k);
  g.beginPath();
  g.moveTo(-0.92, 0.1);
  g.quadraticCurveTo(0, 0.34, 0.92, 0.1);
  g.quadraticCurveTo(0.68, 0.86, 0, 0.86);
  g.quadraticCurveTo(-0.68, 0.86, -0.92, 0.1);
  g.fill();
  g.fillStyle = col(p, k + 1);
  for (let i = -2; i <= 2; i++) disc(g, i * 0.24, 0.5 - Math.abs(i) * 0.05, 0.06);
};
const cake: Motif = (g, p) => {
  const [a, b, c] = [col(p, 0), col(p, 1), col(p, 2)];
  g.fillStyle = p.ink;
  g.globalAlpha *= 0.18;
  box(g, -0.95, 0.88, 1.9, 0.08, 0.04);
  g.globalAlpha /= 0.18;
  g.fillStyle = a;
  box(g, -0.78, 0.28, 1.56, 0.6, 0.06);
  g.fillStyle = b;
  box(g, -0.54, -0.2, 1.08, 0.48, 0.06);
  // Icing that drips over each tier.
  const drip = (x: number, y: number, w: number, n: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + w, y);
    const s = w / n;
    for (let i = n; i > 0; i--) {
      const d = i % 2 ? 0.2 : 0.12;
      g.lineTo(x + i * s, y + 0.04);
      g.bezierCurveTo(x + i * s, y + d, x + (i - 1) * s, y + d, x + (i - 1) * s, y + 0.04);
    }
    g.fill();
  };
  drip(-0.78, 0.28, 1.56, 8, c);
  drip(-0.54, -0.2, 1.08, 6, a);
  for (let i = -1; i <= 1; i++) {
    g.fillStyle = i ? c : b;
    box(g, i * 0.28 - 0.035, -0.58, 0.07, 0.38, 0.02);
    g.fillStyle = "#ffb02e";
    g.beginPath();
    g.moveTo(i * 0.28, -0.84);
    g.quadraticCurveTo(i * 0.28 + 0.11, -0.64, i * 0.28, -0.61);
    g.quadraticCurveTo(i * 0.28 - 0.11, -0.64, i * 0.28, -0.84);
    g.fill();
  }
};
const gift: Motif = (g, p, k) => {
  const [a, b] = [col(p, k), col(p, k + 1)];
  g.fillStyle = a;
  box(g, -0.68, -0.12, 1.36, 0.98, 0.05);
  g.fillStyle = "#00000014";
  box(g, -0.68, -0.12, 1.36, 0.14);
  g.fillStyle = a;
  box(g, -0.78, -0.38, 1.56, 0.32, 0.05);
  g.fillStyle = b;
  box(g, -0.12, -0.38, 0.24, 1.24);
  g.strokeStyle = b;
  g.lineWidth = 0.11;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(0, -0.42);
    g.bezierCurveTo(s * 0.2, -0.95, s * 0.72, -0.86, s * 0.5, -0.56);
    g.quadraticCurveTo(s * 0.36, -0.42, 0, -0.42);
    g.stroke();
  }
};
const rings: Motif = (g, p) => {
  g.lineWidth = 0.11;
  g.strokeStyle = col(p, 0);
  g.beginPath();
  g.arc(-0.3, 0.16, 0.5, 0, TAU);
  g.stroke();
  g.strokeStyle = col(p, 1);
  g.beginPath();
  g.arc(0.3, 0.16, 0.5, 0, TAU);
  g.stroke();
  // Weave: the first ring passes over the second at the lower crossing.
  g.strokeStyle = col(p, 0);
  g.beginPath();
  g.arc(-0.3, 0.16, 0.5, 0.65, 1.25);
  g.stroke();
  g.fillStyle = col(p, 2);
  g.beginPath();
  g.moveTo(-0.3, -0.36);
  g.lineTo(-0.54, -0.68);
  g.lineTo(-0.42, -0.84);
  g.lineTo(-0.18, -0.84);
  g.lineTo(-0.06, -0.68);
  g.closePath();
  g.fill();
  g.strokeStyle = "#ffffff88";
  g.lineWidth = 0.025;
  g.beginPath();
  g.moveTo(-0.54, -0.68);
  g.lineTo(-0.06, -0.68);
  g.stroke();
};
const cap: Motif = (g, p) => {
  g.fillStyle = col(p, 1);
  g.beginPath();
  g.moveTo(-0.46, 0.0);
  g.lineTo(-0.46, 0.44);
  g.quadraticCurveTo(0, 0.74, 0.46, 0.44);
  g.lineTo(0.46, 0.0);
  g.fill();
  g.fillStyle = col(p, 0);
  g.beginPath();
  g.moveTo(0, -0.56);
  g.lineTo(0.98, -0.12);
  g.lineTo(0, 0.32);
  g.lineTo(-0.98, -0.12);
  g.fill();
  g.strokeStyle = g.fillStyle = col(p, 2);
  g.lineWidth = 0.045;
  g.beginPath();
  g.moveTo(0, -0.12);
  g.lineTo(0.7, 0.02);
  g.lineTo(0.7, 0.42);
  g.stroke();
  disc(g, 0, -0.12, 0.06);
  g.beginPath();
  g.moveTo(0.7, 0.38);
  g.lineTo(0.8, 0.72);
  g.lineTo(0.6, 0.72);
  g.fill();
};
const sun: Motif = (g, p, k) => {
  g.fillStyle = col(p, k);
  disc(g, 0, 0, 0.5);
  for (let i = 0; i < 12; i++) {
    g.save();
    g.rotate((i * TAU) / 12);
    box(g, -0.05, i % 2 ? -0.84 : -0.95, 0.1, i % 2 ? 0.2 : 0.31, 0.05);
    g.restore();
  }
};
const cloud: Motif = (g, p) => {
  g.fillStyle = p.ink;
  g.globalAlpha *= 0.16;
  g.beginPath();
  g.arc(-0.42, 0.12, 0.3, 0, TAU);
  g.arc(0.02, -0.08, 0.42, 0, TAU);
  g.arc(0.46, 0.14, 0.28, 0, TAU);
  g.rect(-0.42, 0.1, 0.88, 0.32);
  g.fill();
  g.globalAlpha /= 0.16;
};

/** Main pieces (big, listed from the back), small pieces that fill around them. `hang` pieces hang from the top. */
type Scene = { big: { m: Motif; x: number; y: number; s: number; k?: number; r?: number }[]; small: Motif[]; n: number; hang?: boolean };
const SCENES: Record<Exclude<ArtId, "none">, Scene> = {
  balloons: { big: [{ m: balloon, x: 0.2, y: 0.55, s: 0.3, k: 1, r: -0.12 }, { m: balloon, x: 0.8, y: 0.52, s: 0.31, k: 2, r: 0.12 }, { m: balloon, x: 0.36, y: 0.42, s: 0.34, k: 2, r: -0.05 }, { m: balloon, x: 0.65, y: 0.4, s: 0.34, k: 1, r: 0.06 }, { m: balloon, x: 0.5, y: 0.52, s: 0.4, k: 0 }], small: [bit], n: 26 },
  cake: { big: [{ m: cake, x: 0.5, y: 0.56, s: 0.42 }], small: [bit, spark], n: 30 },
  gifts: { big: [{ m: gift, x: 0.24, y: 0.66, s: 0.24, k: 1 }, { m: gift, x: 0.77, y: 0.64, s: 0.27, k: 2 }, { m: gift, x: 0.5, y: 0.58, s: 0.36 }], small: [spark, bit], n: 22 },
  confetti: { big: [], small: [bit, bit, spark], n: 70 },
  fireworks: { big: [{ m: burst, x: 0.24, y: 0.6, s: 0.28, k: 1 }, { m: burst, x: 0.78, y: 0.66, s: 0.24, k: 2 }, { m: burst, x: 0.8, y: 0.24, s: 0.17, k: 1 }, { m: burst, x: 0.52, y: 0.38, s: 0.4 }], small: [spark], n: 24 },
  tree: { big: [{ m: tree, x: 0.18, y: 0.7, s: 0.28 }, { m: tree, x: 0.83, y: 0.68, s: 0.3 }, { m: tree, x: 0.5, y: 0.52, s: 0.47 }], small: [flake], n: 16 },
  snow: { big: [{ m: flake, x: 0.22, y: 0.62, s: 0.2, k: 1 }, { m: flake, x: 0.8, y: 0.66, s: 0.17, k: 2 }, { m: flake, x: 0.52, y: 0.42, s: 0.33 }], small: [flake], n: 20 },
  crescent: { big: [{ m: fanous, x: 0.17, y: 0.36, s: 0.24, k: 1 }, { m: fanous, x: 0.85, y: 0.44, s: 0.27, k: 2 }, { m: crescent, x: 0.5, y: 0.56, s: 0.36, k: 0, r: -0.5 }, { m: starM, x: 0.57, y: 0.52, s: 0.1, k: 0 }], small: [spark], n: 16, hang: true },
  lanterns: { big: [{ m: paperLantern, x: 0.18, y: 0.4, s: 0.28 }, { m: paperLantern, x: 0.82, y: 0.38, s: 0.3 }, { m: paperLantern, x: 0.5, y: 0.52, s: 0.4 }], small: [flower, spark], n: 12, hang: true },
  diyas: { big: [{ m: diya, x: 0.2, y: 0.72, s: 0.2, k: 1 }, { m: diya, x: 0.8, y: 0.72, s: 0.2, k: 1 }, { m: diya, x: 0.5, y: 0.56, s: 0.36 }], small: [spark], n: 22 },
  hearts: { big: [{ m: heart, x: 0.24, y: 0.62, s: 0.2, k: 1, r: -0.25 }, { m: heart, x: 0.78, y: 0.6, s: 0.22, k: 2, r: 0.22 }, { m: heart, x: 0.51, y: 0.48, s: 0.36 }], small: [heart], n: 18 },
  rings: { big: [{ m: rings, x: 0.5, y: 0.52, s: 0.4 }], small: [leaf, flower, heart], n: 20 },
  flowers: { big: [{ m: leaf, x: 0.2, y: 0.38, s: 0.17, k: 2, r: -0.7 }, { m: leaf, x: 0.82, y: 0.4, s: 0.17, k: 2, r: 0.7 }, { m: leaf, x: 0.38, y: 0.84, s: 0.15, k: 2, r: -2.4 }, { m: leaf, x: 0.64, y: 0.86, s: 0.15, k: 2, r: 2.4 }, { m: flower, x: 0.24, y: 0.62, s: 0.23, k: 1, r: 0.3 }, { m: flower, x: 0.77, y: 0.63, s: 0.24, k: 1 }, { m: flower, x: 0.5, y: 0.46, s: 0.34 }], small: [leaf, flower], n: 14 },
  moon: { big: [{ m: cloud, x: 0.24, y: 0.72, s: 0.24 }, { m: cloud, x: 0.78, y: 0.34, s: 0.2 }, { m: crescent, x: 0.5, y: 0.5, s: 0.36, r: -0.35 }, { m: starM, x: 0.6, y: 0.5, s: 0.09, k: 1 }], small: [starM, spark], n: 18 },
  cap: { big: [{ m: cap, x: 0.5, y: 0.52, s: 0.46 }], small: [bit, spark], n: 30 },
  sun: { big: [{ m: sun, x: 0.5, y: 0.45, s: 0.38, k: 1 }, { m: cloud, x: 0.24, y: 0.7, s: 0.25 }, { m: cloud, x: 0.78, y: 0.66, s: 0.28 }], small: [flower, leaf], n: 10 },
  stars: { big: [{ m: starM, x: 0.23, y: 0.62, s: 0.19, k: 1, r: -0.2 }, { m: starM, x: 0.78, y: 0.6, s: 0.21, k: 2, r: 0.2 }, { m: starM, x: 0.5, y: 0.45, s: 0.35 }], small: [starM, spark], n: 22 },
};

function put(g: G, p: Ink, m: Motif, x: number, y: number, s: number, k: number, r: number) {
  g.save();
  g.translate(x, y);
  g.rotate(r);
  g.scale(s, s);
  m(g, p, k);
  g.restore();
}

/** The full picture, centred in the box `r`. The small pieces move with `seed`. */
export function drawScene(g: G, art: ArtId, r: R, p: Ink, seed: number) {
  if (art === "none") return;
  const S = SCENES[art];
  const u = Math.min(r.w, r.h * 1.15);
  const ox = r.x + (r.w - u) / 2;
  const h = Math.min(r.h, u);
  const oy = r.y + (S.hang ? 0 : (r.h - h) / 2);
  const big = S.big.map((b) => ({ ...b, X: ox + b.x * u, Y: oy + b.y * h, S: b.s * Math.min(u, h) }));
  const rand = rng(seed * 97 + 11);
  let left = Math.round(S.n * Math.max(0.7, Math.min(2, (r.w * r.h) / (u * u))));
  const placed: [number, number, number][] = [];
  for (let i = 0; i < 900 && left > 0; i++) {
    const s = u * (0.016 + rand() * 0.024) * (S.big.length ? 1 : 1.25);
    const x = r.x + s + rand() * (r.w - 2 * s);
    const y = r.y + s + rand() * (r.h - 2 * s);
    if (big.some((b) => Math.hypot(b.X - x, b.Y - y) < b.S * 0.98 + s) || placed.some(([a, b, q]) => Math.hypot(a - x, b - y) < (q + s) * 1.7)) continue;
    placed.push([x, y, s]);
    put(g, p, S.small[left % S.small.length], x, y, s, Math.floor(rand() * 9), rand() * TAU);
    left--;
  }
  for (const b of big) {
    if (S.hang && b.m !== starM && b.m !== crescent) {
      g.strokeStyle = p.ink;
      g.save();
      g.globalAlpha *= 0.4;
      g.lineWidth = u * 0.004;
      g.beginPath();
      g.moveTo(b.X, r.y);
      g.lineTo(b.X, b.Y - b.S * 0.95);
      g.stroke();
      g.restore();
    }
    put(g, p, b.m, b.X, b.Y, b.S, b.k ?? 0, b.r ?? 0);
  }
}

/** An even repeating pattern over the whole box. */
export function drawPattern(g: G, art: ArtId, r: R, p: Ink, seed: number) {
  if (art === "none") return;
  const S = SCENES[art];
  const ms = [...new Set([...S.big.map((b) => b.m), ...S.small])];
  const rand = rng(seed * 31 + 7);
  const step = Math.min(r.w, r.h) / 5.2;
  const cols = Math.ceil(r.w / step) + 1;
  const rows = Math.ceil(r.h / (step * 0.88)) + 1;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const m = ms[(i + j * 2) % ms.length];
      const upright = m === tree || m === cake || m === gift || m === diya || m === fanous || m === paperLantern || m === cap || m === cloud || m === balloon;
      put(g, p, m, r.x + (i + (j % 2) / 2) * step, r.y + (j + 0.2) * step * 0.88, step * (0.24 + rand() * 0.08), Math.floor(rand() * 9), upright ? (rand() - 0.5) * 0.3 : rand() * TAU);
    }
}

/** One small piece, for the inside, the back and simple layouts. */
export function drawMotif(g: G, art: ArtId, x: number, y: number, s: number, p: Ink) {
  if (art === "none") return;
  const S = SCENES[art];
  const b = S.big.length ? S.big[S.big.length - 1] : { m: bit as Motif, k: 2 };
  const m = art === "crescent" || art === "moon" ? crescent : b.m;
  put(g, p, m, x, y, s, b.k ?? 0, m === crescent ? -0.4 : 0);
}
