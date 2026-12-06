// Live wallpaper renderers (canvas 2D, no WebGL needed): flowing gradient, aurora, waves, starfield drift, lava
// blobs and rain on glass. Each draws one frame for time t (seconds) into a canvas of w x h device pixels. Soft ones
// draw into a small canvas that CSS scales up (cheap and naturally smooth). Loaded only when a live wallpaper shows.
// Frames allocate almost nothing: gradients that only depend on the canvas size are built once per size, moving
// ones are built once in unit space and placed with setTransform, and per-particle opacity uses globalAlpha
// instead of a new colour string (30 fps of fresh gradients and strings was steady garbage for the GC).
import { rng } from "../svg";

export type Frame = (g: CanvasRenderingContext2D, w: number, h: number, t: number) => void;
export type Renderer = {
  /** Fraction of the screen resolution to render at (soft looks: small). */
  scale: number;
  /** Builds the per-canvas state and returns the frame function. */
  make: (w: number, h: number) => Frame;
};

const TAU = Math.PI * 2;

function blobs(cols: [number, number, number][], base: string, alpha: number): Renderer {
  return {
    scale: 0.12,
    make: () => {
      // One unit-radius gradient per blob, scaled and moved into place each frame.
      let grads: CanvasGradient[] | null = null;
      return (g, w, h, t) => {
        grads ??= cols.map(([r, gr, b]) => {
          const x = g.createRadialGradient(0, 0, 0, 0, 0, 1);
          x.addColorStop(0, `rgb(${r} ${gr} ${b} / ${alpha})`);
          x.addColorStop(1, `rgb(${r} ${gr} ${b} / 0)`);
          return x;
        });
        g.globalCompositeOperation = "source-over";
        g.fillStyle = base;
        g.fillRect(0, 0, w, h);
        for (let k = 0; k < grads.length; k++) {
          const x = w * (0.5 + 0.36 * Math.sin(t * 0.05 * (1 + k * 0.23) + k * 2.1));
          const y = h * (0.5 + 0.34 * Math.cos(t * 0.04 * (1 + k * 0.31) + k * 1.3));
          const rad = Math.max(w, h) * (0.45 + 0.1 * Math.sin(t * 0.07 + k));
          g.setTransform(rad, 0, 0, rad, x, y);
          g.fillStyle = grads[k];
          g.fillRect(-x / rad, -y / rad, w / rad, h / rad);
        }
        g.setTransform(1, 0, 0, 1, 0, 0);
      };
    },
  };
}

const flow = blobs(
  [
    [255, 190, 215],
    [180, 210, 255],
    [190, 240, 215],
    [235, 205, 255],
  ],
  "#fdf8ff",
  0.85,
);

const aurora: Renderer = {
  scale: 0.2,
  make: () => {
    const bands: [number, string, number][] = [
      [0.28, "45 212 191", 0],
      [0.22, "129 140 248", 2],
      [0.34, "52 211 153", 4],
    ];
    let bg: CanvasGradient | null = null;
    let bgH = -1;
    // Each band's strip gradient in unit space (0 to 1 down the strip, full alpha at 0.3); a strip's own opacity
    // comes from globalAlpha and its top and length from setTransform, so no gradient is built per strip.
    let strips: CanvasGradient[] | null = null;
    return (g, w, h, t) => {
      if (!bg || bgH !== h) {
        bg = g.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, "#020712");
        bg.addColorStop(1, "#0a1a2b");
        bgH = h;
      }
      strips ??= bands.map(([, c]) => {
        const gr = g.createLinearGradient(0, 0, 0, 1);
        gr.addColorStop(0, `rgb(${c} / 0)`);
        gr.addColorStop(0.3, `rgb(${c} / 1)`);
        gr.addColorStop(1, `rgb(${c} / 0)`);
        return gr;
      });
      g.globalCompositeOperation = "source-over";
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = "lighter";
      const step = Math.max(1, Math.round(w / 120));
      for (let b = 0; b < bands.length; b++) {
        const [yy, , ph] = bands[b];
        g.fillStyle = strips[b];
        for (let x = 0; x < w; x += step) {
          const u = x / w;
          const top = h * (yy + 0.08 * Math.sin(u * 5 + t * 0.12 + ph) + 0.04 * Math.sin(u * 13 - t * 0.2 + ph));
          const len = h * (0.22 + 0.1 * Math.sin(u * 7 + t * 0.15 + ph));
          const a = 0.25 + 0.2 * Math.sin(u * 9 - t * 0.3 + ph);
          g.globalAlpha = Math.max(0, a);
          g.setTransform(1, 0, 0, len, 0, top);
          g.fillRect(x, 0, step, 1);
        }
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
    };
  },
};

const waves: Renderer = {
  scale: 0.5,
  make: () => {
    const layers = 5;
    const fills = Array.from({ length: layers }, (_, k) => `rgb(${20 + k * 14} ${120 + k * 18} ${150 + k * 14} / ${0.35 + k * 0.1})`);
    let bg: CanvasGradient | null = null;
    let bgH = -1;
    return (g, w, h, t) => {
    if (!bg || bgH !== h) {
      bg = g.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#0b3a5a");
      bg.addColorStop(1, "#138aa3");
      bgH = h;
    }
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    for (let k = 0; k < layers; k++) {
      const base = h * (0.62 + k * 0.08);
      const amp = h * (0.018 + k * 0.006);
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) {
        const u = x / w;
        g.lineTo(x, base + amp * Math.sin(u * TAU * (1.5 + k * 0.4) + t * (0.35 + k * 0.08) + k) + amp * 0.5 * Math.sin(u * TAU * 3.1 - t * 0.5));
      }
      g.lineTo(w, h);
      g.closePath();
      g.fillStyle = fills[k];
      g.fill();
    }
    };
  },
};

const stars: Renderer = {
  scale: 1,
  make: (w, h) => {
    const r = rng(42);
    const n = Math.min(500, Math.round((w * h) / 4000));
    const pts = Array.from({ length: n }, () => ({ x: r() * 2 - 1, y: r() * 2 - 1, z: r() }));
    let bg: CanvasGradient | null = null;
    let bgKey = "";
    return (g, W, H, t) => {
      if (!bg || bgKey !== `${W}x${H}`) {
        bg = g.createRadialGradient(W / 2, H * 0.4, 0, W / 2, H * 0.4, Math.max(W, H) * 0.8);
        bg.addColorStop(0, "#121a3d");
        bg.addColorStop(1, "#04060f");
        bgKey = `${W}x${H}`;
      }
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#fff";
      const cx = W / 2;
      const cy = H / 2;
      const f = Math.max(W, H) * 0.5;
      for (const p of pts) {
        let z = (p.z - t * 0.012) % 1;
        if (z <= 0.02) z += 1;
        const sx = cx + (p.x / z) * f * 0.35;
        const sy = cy + (p.y / z) * f * 0.35;
        if (sx < 0 || sx > W || sy < 0 || sy > H) continue;
        const s = Math.max(0.6, (1 - z) * 2.6);
        g.globalAlpha = Math.min(1, (1 - z) * 1.4);
        g.fillRect(sx, sy, s, s);
      }
      g.globalAlpha = 1;
    };
  },
};

const lava: Renderer = {
  scale: 0.08,
  make: () => {
    const balls = Array.from({ length: 7 }, (_, k) => ({ k, sx: 0.07 + k * 0.013, sy: 0.05 + k * 0.011, r: 0.1 + (k % 3) * 0.035 }));
    let img: ImageData | null = null;
    // Ball positions for the current frame, reused (x, y, r squared per ball).
    const pos = new Float64Array(balls.length * 3);
    return (g, w, h, t) => {
      if (!img || img.width !== w || img.height !== h) img = g.createImageData(w, h);
      const d = img.data;
      for (const b of balls) {
        pos[b.k * 3] = w * (0.5 + 0.35 * Math.sin(t * b.sx + b.k * 1.7));
        pos[b.k * 3 + 1] = h * (0.5 + 0.42 * Math.sin(t * b.sy + b.k * 2.3));
        pos[b.k * 3 + 2] = (b.r * Math.min(w, h)) ** 2;
      }
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          let v = 0;
          for (let i = 0; i < pos.length; i += 3) v += pos[i + 2] / ((x - pos[i]) ** 2 + (y - pos[i + 1]) ** 2 + 1);
          const o = (y * w + x) * 4;
          const m = Math.min(1, Math.max(0, (v - 0.8) * 2.2));
          const hot = Math.min(1, v / 3);
          d[o] = 42 + m * (213 + hot * 0);
          d[o + 1] = 15 + m * (60 + hot * 110);
          d[o + 2] = 46 + m * (30 - hot * 10);
          d[o + 3] = 255;
        }
      g.putImageData(img, 0, 0);
    };
  },
};

const rain: Renderer = {
  scale: 0.75,
  make: (w, h) => {
    const r = rng(7);
    type Drop = { x: number; y: number; s: number; v: number };
    const n = Math.min(160, Math.round((w * h) / 9000));
    const drops: Drop[] = Array.from({ length: n }, () => ({ x: r() * w, y: r() * h, s: 1.5 + r() * r() * 7, v: 0 }));
    let last = 0;
    // The glass and the city lights behind it only depend on the size: built once per size.
    let still: { key: string; bg: CanvasGradient; lights: CanvasGradient[] } | null = null;
    return (g, W, H, t) => {
      const dt = Math.min(0.1, last ? t - last : 0);
      last = t;
      if (!still || still.key !== `${W}x${H}`) {
        const bg = g.createLinearGradient(0, 0, W, H);
        bg.addColorStop(0, "#1c2a3a");
        bg.addColorStop(0.6, "#2d3f52");
        bg.addColorStop(1, "#46596a");
        const lights = Array.from({ length: 9 }, (_, k) => {
          const x = W * ((k * 0.137 + 0.05) % 1);
          const y = H * (0.55 + 0.3 * ((k * 0.61) % 1));
          const gr = g.createRadialGradient(x, y, 0, x, y, W * 0.06);
          gr.addColorStop(0, k % 3 ? "rgb(255 200 120 / 0.22)" : "rgb(140 190 255 / 0.2)");
          gr.addColorStop(1, "rgb(0 0 0 / 0)");
          return gr;
        });
        still = { key: `${W}x${H}`, bg, lights };
      }
      g.fillStyle = still.bg;
      g.fillRect(0, 0, W, H);
      // Blurry city lights behind the glass.
      for (let k = 0; k < 9; k++) {
        const x = W * ((k * 0.137 + 0.05) % 1);
        const y = H * (0.55 + 0.3 * ((k * 0.61) % 1));
        g.fillStyle = still.lights[k];
        g.fillRect(x - W * 0.06, y - W * 0.06, W * 0.12, W * 0.12);
      }
      for (const d of drops) {
        if (d.s > 5) d.v = Math.min(d.v + dt * 40, 140);
        else if (r() < 0.002) d.v = 60;
        else d.v *= 0.96;
        d.y += d.v * dt * (W / 1400);
        if (d.y > H + 20) {
          d.y = -10;
          d.x = r() * W;
          d.s = 1.5 + r() * r() * 7;
          d.v = 0;
        }
        const s = d.s * (W / 1400) * 1.4;
        if (d.v > 20) {
          g.strokeStyle = "rgb(200 220 240 / 0.12)";
          g.lineWidth = s * 0.6;
          g.beginPath();
          g.moveTo(d.x, d.y - s * 6);
          g.lineTo(d.x, d.y);
          g.stroke();
        }
        g.fillStyle = "rgb(20 30 45 / 0.35)";
        g.beginPath();
        g.ellipse(d.x, d.y, s, s * 1.15, 0, 0, TAU);
        g.fill();
        g.fillStyle = "rgb(230 240 255 / 0.55)";
        g.beginPath();
        g.arc(d.x - s * 0.3, d.y - s * 0.35, s * 0.32, 0, TAU);
        g.fill();
      }
    };
  },
};

export const RENDERERS: Record<string, Renderer> = { flow, aurora, waves, stars, lava, rain };
