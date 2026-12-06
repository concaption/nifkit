"use client";
// Gentle moving overlay for the Start page (snow, twinkling stars, fireflies, bubbles, rain, falling leaves, floating
// shapes): one fixed <canvas> between the background and the content. Loaded with next/dynamic only when an effect is
// chosen. About 30 fps, at most 80 particles, device pixel ratio capped at 2, paused while the tab is hidden, and off
// for reduced motion (StartPage also leaves it out in night mode).
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { Effect } from "@/lib/start-wp";
import { useReducedMotion } from "@/lib/start-time";

type P = { x: number; y: number; r: number; vx: number; vy: number; a: number; s: number; k: number; c: string };

/** Particles per 1440 x 900 screen (scaled by area, capped at 80). */
const BASE: Record<Exclude<Effect, "none">, number> = { snow: 70, stars: 70, fireflies: 32, bubbles: 30, rain: 80, leaves: 24, doodles: 16 };
const LEAVES = ["#e07a3f", "#d9a43a", "#b8542e", "#c98b2b", "#8f9a3a"];
const SHAPES_LIGHT = ["#7c5cff", "#ff6b6b", "#3ba3ff", "#2fbf71", "#f5a524"];
const SHAPES_DARK = ["#b9a6ff", "#ff9b9b", "#8fd0ff", "#7ee2a8", "#ffd27a"];

export default function Effects({ kind, dark }: { kind: Effect; dark: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // Live: turning on "reduce motion" in the system stops the loop at once, turning it off starts it again.
  const reduced = useReducedMotion();
  // The body paints the page colour; step it aside (globals.css) so the canvas behind the content shows.
  useEffect(() => {
    if (kind === "none") return;
    const el = document.documentElement;
    el.dataset.startFx = "";
    return () => {
      delete el.dataset.startFx;
    };
  }, [kind]);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || kind === "none" || reduced) return;
    const g = cv.getContext("2d");
    if (!g) return;
    let w = 0;
    let h = 0;
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = window.innerWidth;
      h = window.innerHeight;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const R = Math.random;
    const n = Math.min(80, Math.max(8, Math.round((BASE[kind] * (w * h)) / (1440 * 900))));
    const shapes = dark ? SHAPES_DARK : SHAPES_LIGHT;
    const make = (fresh: boolean): P => {
      const p: P = { x: R() * w, y: R() * h, r: 1, vx: 0, vy: 0, a: R() * Math.PI * 2, s: R(), k: Math.floor(R() * 4), c: "" };
      switch (kind) {
        case "snow":
          p.r = 1 + R() * 2.6;
          p.vy = 18 + p.r * 12;
          if (!fresh) p.y = -5;
          break;
        case "stars":
          p.r = 0.6 + R() * 1.4;
          p.vx = 0.6 + R() * 1.6; // twinkle speed
          break;
        case "fireflies":
          p.r = 2 + R() * 2.5;
          p.vx = 10 + R() * 14; // speed
          break;
        case "bubbles":
          p.r = 4 + R() * 14;
          p.vy = -(14 + R() * 26);
          if (!fresh) p.y = h + p.r;
          break;
        case "rain":
          p.r = 12 + R() * 14; // length
          p.vy = 520 + R() * 320;
          p.vx = -60;
          if (!fresh) p.y = -p.r;
          break;
        case "leaves":
          p.r = 7 + R() * 7;
          p.vy = 26 + R() * 30;
          p.vx = (R() - 0.5) * 20;
          p.c = LEAVES[Math.floor(R() * LEAVES.length)];
          if (!fresh) p.y = -20;
          break;
        case "doodles":
          p.r = 7 + R() * 9;
          p.vy = -(8 + R() * 12);
          p.vx = (R() - 0.5) * 10;
          p.c = shapes[Math.floor(R() * shapes.length)];
          if (!fresh) p.y = h + 30;
          break;
      }
      return p;
    };
    const ps = Array.from({ length: n }, () => make(true));
    // Firefly glow drawn once and stamped (cheaper than shadowBlur every frame).
    let glow: HTMLCanvasElement | null = null;
    if (kind === "fireflies") {
      glow = document.createElement("canvas");
      glow.width = glow.height = 48;
      const gg = glow.getContext("2d")!;
      const grad = gg.createRadialGradient(24, 24, 0, 24, 24, 24);
      grad.addColorStop(0, dark ? "rgba(235,255,150,1)" : "rgba(214,160,20,.95)");
      grad.addColorStop(0.25, dark ? "rgba(210,255,110,.55)" : "rgba(230,170,30,.45)");
      grad.addColorStop(1, "rgba(200,255,100,0)");
      gg.fillStyle = grad;
      gg.fillRect(0, 0, 48, 48);
    }
    const draw = (p: P, t: number, dt: number) => {
      switch (kind) {
        case "snow": {
          p.a += dt;
          p.y += p.vy * dt;
          p.x += Math.sin(p.a + p.s * 6) * 14 * dt;
          if (p.y > h + 5) Object.assign(p, make(false));
          g.fillStyle = dark ? `rgba(255,255,255,${0.5 + p.s * 0.4})` : `rgba(148,163,184,${0.45 + p.s * 0.35})`;
          g.beginPath();
          g.arc(p.x, p.y, p.r, 0, 6.283);
          g.fill();
          break;
        }
        case "stars": {
          const o = 0.15 + 0.85 * Math.sin(t * 0.001 * p.vx + p.a) ** 2;
          g.fillStyle = dark ? `rgba(255,255,255,${o})` : `rgba(217,160,20,${o * 0.8})`;
          if (p.k === 0) {
            // A few small four-point sparkles among the dots.
            const s = p.r * 3;
            g.beginPath();
            g.moveTo(p.x, p.y - s);
            g.quadraticCurveTo(p.x, p.y, p.x + s, p.y);
            g.quadraticCurveTo(p.x, p.y, p.x, p.y + s);
            g.quadraticCurveTo(p.x, p.y, p.x - s, p.y);
            g.quadraticCurveTo(p.x, p.y, p.x, p.y - s);
            g.fill();
          } else {
            g.beginPath();
            g.arc(p.x, p.y, p.r, 0, 6.283);
            g.fill();
          }
          break;
        }
        case "fireflies": {
          p.a += (R() - 0.5) * 2.4 * dt;
          p.x += Math.cos(p.a) * p.vx * dt;
          p.y += Math.sin(p.a) * p.vx * dt;
          if (p.x < -20) p.x = w + 20;
          else if (p.x > w + 20) p.x = -20;
          if (p.y < -20) p.y = h + 20;
          else if (p.y > h + 20) p.y = -20;
          const o = 0.35 + 0.65 * Math.sin(t * 0.0015 + p.s * 20) ** 2;
          g.globalAlpha = o;
          const s = p.r * 6;
          g.drawImage(glow!, p.x - s / 2, p.y - s / 2, s, s);
          g.globalAlpha = 1;
          break;
        }
        case "bubbles": {
          p.a += dt * 1.3;
          p.y += p.vy * dt;
          p.x += Math.sin(p.a + p.s * 6) * 10 * dt;
          if (p.y < -p.r - 5) Object.assign(p, make(false));
          g.strokeStyle = `rgba(${dark ? "255,255,255" : "59,130,246"},${dark ? 0.35 : 0.3})`;
          g.lineWidth = 1.2;
          g.beginPath();
          g.arc(p.x, p.y, p.r, 0, 6.283);
          g.stroke();
          g.fillStyle = `rgba(255,255,255,${dark ? 0.35 : 0.7})`;
          g.beginPath();
          g.arc(p.x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.2, 0, 6.283);
          g.fill();
          break;
        }
        case "rain": {
          p.y += p.vy * dt;
          p.x += p.vx * dt;
          if (p.y > h + p.r) Object.assign(p, make(false), { x: R() * (w + 60) });
          g.strokeStyle = dark ? "rgba(200,220,255,.32)" : "rgba(71,85,105,.28)";
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(p.x, p.y);
          g.lineTo(p.x + (p.vx / p.vy) * p.r, p.y + p.r);
          g.stroke();
          break;
        }
        case "leaves": {
          p.a += dt * (0.8 + p.s);
          p.y += p.vy * dt;
          p.x += (p.vx + Math.sin(p.a) * 30) * dt;
          if (p.y > h + 20) Object.assign(p, make(false));
          g.save();
          g.translate(p.x, p.y);
          g.rotate(p.a * 0.8);
          g.scale(1, 0.55 + 0.45 * Math.cos(p.a * 1.7));
          g.fillStyle = p.c;
          g.globalAlpha = 0.75;
          g.beginPath();
          g.moveTo(0, -p.r);
          g.quadraticCurveTo(p.r * 0.8, 0, 0, p.r);
          g.quadraticCurveTo(-p.r * 0.8, 0, 0, -p.r);
          g.fill();
          g.strokeStyle = "rgba(0,0,0,.18)";
          g.lineWidth = 0.8;
          g.beginPath();
          g.moveTo(0, -p.r);
          g.lineTo(0, p.r);
          g.stroke();
          g.restore();
          break;
        }
        case "doodles": {
          p.a += dt * (p.s - 0.5) * 0.8;
          p.y += p.vy * dt;
          p.x += p.vx * dt;
          if (p.y < -30) Object.assign(p, make(false));
          g.save();
          g.translate(p.x, p.y);
          g.rotate(p.a);
          g.strokeStyle = p.c;
          g.globalAlpha = dark ? 0.45 : 0.4;
          g.lineWidth = 2;
          g.lineCap = g.lineJoin = "round";
          g.beginPath();
          const r = p.r;
          if (p.k === 0) g.arc(0, 0, r * 0.7, 0, 6.283);
          else if (p.k === 1) {
            g.moveTo(0, -r * 0.8);
            g.lineTo(r * 0.75, r * 0.55);
            g.lineTo(-r * 0.75, r * 0.55);
            g.closePath();
          } else if (p.k === 2) {
            g.moveTo(-r, 0);
            g.quadraticCurveTo(-r / 2, -r * 0.6, 0, 0);
            g.quadraticCurveTo(r / 2, r * 0.6, r, 0);
          } else {
            g.moveTo(0, -r * 0.6);
            g.lineTo(0, r * 0.6);
            g.moveTo(-r * 0.6, 0);
            g.lineTo(r * 0.6, 0);
          }
          g.stroke();
          g.restore();
          break;
        }
      }
    };
    let raf = 0;
    let last = 0;
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden) return stop(); // belt and braces: never keep a loop alive in a background tab
      if (t - last < 32) return; // about 30 fps
      const dt = last ? Math.min(0.1, (t - last) / 1000) : 0.033;
      last = t;
      g.clearRect(0, 0, w, h);
      for (const p of ps) draw(p, t, dt);
    };
    const start = () => {
      if (raf) return;
      last = 0;
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const vis = () => (document.hidden ? stop() : start());
    const onResize = () => {
      const ow = w;
      const oh = h;
      resize();
      // Keep particles spread over the new size.
      for (const p of ps) {
        p.x = (p.x / (ow || 1)) * w;
        p.y = (p.y / (oh || 1)) * h;
      }
    };
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("resize", onResize);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("resize", onResize);
      g.clearRect(0, 0, w, h);
      ps.length = 0;
      glow = null;
    };
  }, [kind, dark, reduced]);
  if (kind === "none") return null;
  // Above the background layer (-z-10), below the page content.
  return createPortal(<canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-[5] h-full w-full" />, document.body);
}
