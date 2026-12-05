// Procedurally drawn sample photos, so a first-time visitor can see a tool work without
// picking a file. Nothing is fetched: the scene is painted on a canvas and encoded locally.
import { canvasToBlob } from "./img";

type Scene = { sky: [string, string, string]; sun: string; hills: [string, string]; water: string };

const SCENES: Scene[] = [
  { sky: ["#2f6fb3", "#8cc4f0", "#f7e2b5"], sun: "#ffe08a", hills: ["#4f7a52", "#2f5233"], water: "#3d7fb0" },
  { sky: ["#3b2a6b", "#d9607c", "#f7b267"], sun: "#fff1c1", hills: ["#6b3b5a", "#3a2240"], water: "#7a4f8a" },
  { sky: ["#0f3b4c", "#3f8ea8", "#cfe8e4"], sun: "#ffffff", hills: ["#2c5f4e", "#173a30"], water: "#2b6e83" },
];

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** A landscape photo-like image: sky gradient, sun, hills, lake, trees, a little texture. */
export async function sampleImage(variant = 0, w = 1600, h = 1067): Promise<File> {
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

/** Several different sample photos. */
export function sampleImages(n: number): Promise<File[]> {
  return Promise.all(Array.from({ length: n }, (_, i) => sampleImage(i)));
}

// ---- A sample photo that carries camera EXIF and a GPS position, for the metadata tools. ----
type Ent = { tag: number; type: 2 | 3 | 4 | 5; v: string | number | [number, number][] };

/** Big-endian TIFF with IFD0 -> Exif IFD + GPS IFD. Offsets are relative to the TIFF header. */
function tiff(ifd0: Ent[], exif: Ent[], gps: Ent[]) {
  const out: number[] = [0x4d, 0x4d, 0, 42, 0, 0, 0, 8];
  const u16 = (a: number[], o: number, v: number) => ((a[o] = (v >> 8) & 255), (a[o + 1] = v & 255));
  const u32 = (a: number[], o: number, v: number) => (u16(a, o, v >>> 16), u16(a, o + 2, v & 65535));
  const size = (e: Ent) => (e.type === 2 ? String(e.v).length + 1 : e.type === 5 ? (e.v as [number, number][]).length * 8 : e.type === 3 ? 2 : 4);
  const count = (e: Ent) => (e.type === 2 ? String(e.v).length + 1 : e.type === 5 ? (e.v as [number, number][]).length : 1);
  // Write one IFD at the end of `out`; `ptr` entries get their value patched later.
  const write = (list: Ent[]) => {
    const start = out.length;
    const n = list.length;
    let data = start + 2 + n * 12 + 4;
    out.length = data;
    out.fill(0, start, data);
    u16(out, start, n);
    const ptrs: Record<number, number> = {};
    list.forEach((e, i) => {
      const at = start + 2 + i * 12;
      u16(out, at, e.tag);
      u16(out, at + 2, e.type);
      u32(out, at + 4, count(e));
      const bytes: number[] = [];
      if (e.type === 2) for (const ch of String(e.v) + "\0") bytes.push(ch.charCodeAt(0));
      else if (e.type === 5) for (const [a, b] of e.v as [number, number][]) { const x: number[] = []; u32(x, 0, a); u32(x, 4, b); bytes.push(...x); }
      else if (e.type === 3) { const x: number[] = []; u16(x, 0, e.v as number); bytes.push(...x, 0, 0); }
      else { const x: number[] = []; u32(x, 0, e.v as number); bytes.push(...x); }
      if (size(e) <= 4) bytes.forEach((b, k) => (out[at + 8 + k] = b));
      else {
        u32(out, at + 8, data);
        bytes.forEach((b, k) => (out[data + k] = b));
        data += bytes.length + (bytes.length & 1);
      }
      ptrs[e.tag] = at + 8;
    });
    out.length = data;
    for (let k = start; k < data; k++) out[k] ??= 0;
    return ptrs;
  };
  const p0 = write(ifd0);
  u32(out, p0[0x8769], out.length);
  write(exif);
  u32(out, p0[0x8825], out.length);
  write(gps);
  return new Uint8Array(out);
}

/** The sample landscape with camera settings, a date and a GPS position in its EXIF. */
export async function sampleExifPhoto(): Promise<File> {
  const base = new Uint8Array(await (await sampleImage(2, 1200, 800)).arrayBuffer());
  const date = "2026:06:14 18:42:07";
  const t = tiff(
    [
      { tag: 0x010f, type: 2, v: "Sample Camera Co" },
      { tag: 0x0110, type: 2, v: "SC-1" },
      { tag: 0x0112, type: 3, v: 1 },
      { tag: 0x0131, type: 2, v: "Sample Firmware 1.2" },
      { tag: 0x0132, type: 2, v: date },
      { tag: 0x8769, type: 4, v: 0 },
      { tag: 0x8825, type: 4, v: 0 },
    ],
    [
      { tag: 0x829a, type: 5, v: [[1, 250]] },
      { tag: 0x829d, type: 5, v: [[28, 10]] },
      { tag: 0x8827, type: 3, v: 200 },
      { tag: 0x9003, type: 2, v: date },
      { tag: 0x920a, type: 5, v: [[35, 1]] },
      { tag: 0xa434, type: 2, v: "35mm f/1.8" },
    ],
    [
      { tag: 1, type: 2, v: "N" },
      { tag: 2, type: 5, v: [[46, 1], [31, 1], [1092, 100]] },
      { tag: 3, type: 2, v: "E" },
      { tag: 4, type: 5, v: [[6, 1], [37, 1], [5628, 100]] },
    ],
  );
  const head = [0xff, 0xe1, 0, 0, 0x45, 0x78, 0x69, 0x66, 0, 0];
  const len = 2 + 6 + t.length;
  head[2] = len >> 8;
  head[3] = len & 255;
  const out = new Uint8Array(2 + head.length + t.length + base.length - 2);
  out.set([0xff, 0xd8], 0);
  out.set(head, 2);
  out.set(t, 2 + head.length);
  out.set(base.subarray(2), 2 + head.length + t.length);
  return new File([out], "sample-camera-photo.jpg", { type: "image/jpeg", lastModified: Date.now() });
}
