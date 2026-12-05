// Procedurally drawn sample photos, so a first-time visitor can see a tool work without
// picking a file. Nothing is fetched: the scene is painted on a canvas and encoded locally.
function canvasToBlob(cv: HTMLCanvasElement, type: string, q: number) {
  return new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), type, q));
}

type Scene = { sky: [string, string, string]; sun: string; hills: [string, string]; water: string };

const SCENES: Scene[] = [
  { sky: ["#2f6fb3", "#8cc4f0", "#f7e2b5"], sun: "#ffe08a", hills: ["#4f7a52", "#2f5233"], water: "#3d7fb0" },
  { sky: ["#3b2a6b", "#d9607c", "#f7b267"], sun: "#fff1c1", hills: ["#6b3b5a", "#3a2240"], water: "#7a4f8a" },
  { sky: ["#0f3b4c", "#3f8ea8", "#cfe8e4"], sun: "#ffffff", hills: ["#2c5f4e", "#173a30"], water: "#2b6e83" },
];

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

/** A landscape photo-like image: sky gradient, sun, hills, lake, trees, a little texture. */
export async function samplePhoto(variant = 0, w = 1600, h = 1067): Promise<File> {
  const sc = SCENES[variant % SCENES.length];
  const r = rng(7 + variant * 101);
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, sc.sky[0]);
  sky.addColorStop(0.6, sc.sky[1]);
  sky.addColorStop(1, sc.sky[2]);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  // Sun with glow.
  const sx = w * (0.68 - variant * 0.12),
    sy = h * 0.3,
    sr = h * 0.08;
  const glow = g.createRadialGradient(sx, sy, sr * 0.5, sx, sy, sr * 4);
  glow.addColorStop(0, sc.sun + "cc");
  glow.addColorStop(1, sc.sun + "00");
  g.fillStyle = glow;
  g.fillRect(0, 0, w, h);
  g.fillStyle = sc.sun;
  g.beginPath();
  g.arc(sx, sy, sr, 0, Math.PI * 2);
  g.fill();
  // Clouds.
  g.fillStyle = "rgba(255,255,255,0.55)";
  for (let i = 0; i < 5; i++) {
    const cx = r() * w,
      cy = h * (0.08 + r() * 0.2),
      cw = w * (0.08 + r() * 0.1);
    for (let k = 0; k < 4; k++) {
      g.beginPath();
      g.ellipse(cx + (k - 1.5) * cw * 0.35, cy + (k % 2) * cw * 0.05, cw * 0.3, cw * 0.12, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  // Two hill layers.
  const hills = (base: number, amp: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, h);
    const a = r() * 6,
      b = r() * 6;
    for (let x = 0; x <= w; x += 8) g.lineTo(x, h * base - Math.sin(x / (w * 0.18) + a) * h * amp - Math.sin(x / (w * 0.07) + b) * h * amp * 0.3);
    g.lineTo(w, h);
    g.fill();
  };
  hills(0.55, 0.07, sc.hills[0]);
  hills(0.64, 0.05, sc.hills[1]);
  // Lake with reflection of the sky.
  const lake = g.createLinearGradient(0, h * 0.72, 0, h);
  lake.addColorStop(0, sc.sky[2]);
  lake.addColorStop(0.25, sc.water);
  lake.addColorStop(1, sc.hills[1]);
  g.fillStyle = lake;
  g.fillRect(0, h * 0.72, w, h * 0.28);
  g.fillStyle = "rgba(255,255,255,0.18)";
  for (let i = 0; i < 40; i++) g.fillRect(r() * w, h * (0.74 + r() * 0.24), w * (0.02 + r() * 0.06), 2);
  // Trees along the shore.
  for (let i = 0; i < 26; i++) {
    const tx = r() * w,
      th = h * (0.06 + r() * 0.08),
      ty = h * 0.725;
    g.fillStyle = r() > 0.5 ? sc.hills[1] : "#1d2b20";
    g.beginPath();
    g.moveTo(tx, ty - th);
    g.lineTo(tx - th * 0.28, ty);
    g.lineTo(tx + th * 0.28, ty);
    g.fill();
  }
  // Fine grain so compressors and filters have real detail to work with.
  const d = g.getImageData(0, 0, w, h);
  for (let i = 0; i < d.data.length; i += 4) {
    const n = (r() - 0.5) * 14;
    d.data[i] += n;
    d.data[i + 1] += n;
    d.data[i + 2] += n;
  }
  g.putImageData(d, 0, 0);
  const blob = await canvasToBlob(cv, "image/jpeg", 0.9);
  return new File([blob], `sample-photo-${variant + 1}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
}
