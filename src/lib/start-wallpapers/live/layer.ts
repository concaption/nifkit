// The wallpaper "extras" layer: one fixed element just above the Start page background (z-index -9; the background
// is -10, effects are -5) that holds what a plain CSS background cannot: the live renderer canvas and the colour
// controls (hue, brightness, saturation and blur through backdrop-filter, a tint and film grain). The background
// layer underneath keeps painting the wallpaper's still CSS, which is also what the next tab's first paint caches,
// so nothing flashes and reduced motion simply never adds the canvas.
// Live loop: about 30 fps, rendered at a fraction of the screen size, paused while the tab is hidden, stopped when
// the user asks for less motion.
import type { WpAdjust } from "@/lib/start-wp";
import { RENDERERS } from "./renderers";

export type Extras = {
  /** Live renderer id (see RENDERERS), or none. */
  live?: string;
  adj?: WpAdjust;
  /** The dim % (the canvas covers the background's own dim overlay, so it is repeated here). */
  overlay: number;
};

const FPS = 30;
const GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 1.6 -.3'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)'/%3E%3C/svg%3E") center / 160px 160px`;

/** CSS filter for the colour controls, or "" when neutral. */
export function filterOf(a?: WpAdjust): string {
  if (!a) return "";
  const f: string[] = [];
  if (a.hue) f.push(`hue-rotate(${a.hue}deg)`);
  if (a.bright !== 100) f.push(`brightness(${a.bright}%)`);
  if (a.sat !== 100) f.push(`saturate(${a.sat}%)`);
  if (a.blur) f.push(`blur(${a.blur}px)`);
  return f.join(" ");
}
const tintCss = (a: WpAdjust) => (a.tintColor === "accent" ? "rgb(var(--fx-brand-primary))" : a.tintColor);

export function mountExtras() {
  const root = document.createElement("div");
  root.setAttribute("aria-hidden", "true");
  root.dataset.wpExtras = "";
  root.style.cssText = "position:fixed;inset:0;z-index:-9;pointer-events:none;overflow:hidden";
  document.body.appendChild(root);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let cur: Extras = { overlay: 0 };
  let canvas: HTMLCanvasElement | null = null;
  let raf = 0;
  let stopLoop = () => {};

  const el = (css: string) => {
    const d = document.createElement("div");
    d.style.cssText = `position:absolute;inset:0;${css}`;
    return d;
  };

  function startLive(id: string) {
    const r = RENDERERS[id];
    if (!r) return;
    canvas = document.createElement("canvas");
    canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
    const g = canvas.getContext("2d", { alpha: false });
    if (!g) return;
    let frame = r.make(1, 1);
    const size = () => {
      const dpr = Math.min(1.5, devicePixelRatio || 1);
      const w = Math.max(16, Math.round(innerWidth * dpr * r.scale));
      const h = Math.max(10, Math.round(innerHeight * dpr * r.scale));
      if (canvas!.width !== w || canvas!.height !== h) {
        canvas!.width = w;
        canvas!.height = h;
        frame = r.make(w, h);
      }
    };
    size();
    const t0 = performance.now() - Math.random() * 60000;
    let last = 0;
    const tick = (now: number) => {
      raf = 0;
      if (document.hidden) return; // the loop ends here; visibilitychange starts it again
      raf = requestAnimationFrame(tick);
      if (now - last < 1000 / FPS - 2) return;
      last = now;
      frame(g, canvas!.width, canvas!.height, (now - t0) / 1000);
    };
    const play = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      if (!document.hidden) raf = requestAnimationFrame(tick);
    };
    let rt = 0;
    const onResize = () => {
      clearTimeout(rt);
      rt = window.setTimeout(size, 150);
    };
    document.addEventListener("visibilitychange", play);
    window.addEventListener("resize", onResize);
    frame(g, canvas.width, canvas.height, (performance.now() - t0) / 1000);
    play();
    const cv = canvas!;
    stopLoop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      clearTimeout(rt);
      // Free the bitmap now instead of whenever the detached canvas is collected.
      cv.width = cv.height = 0;
      document.removeEventListener("visibilitychange", play);
      window.removeEventListener("resize", onResize);
    };
  }

  function render() {
    stopLoop();
    stopLoop = () => {};
    canvas = null;
    root.replaceChildren();
    const a = cur.adj;
    const filter = filterOf(a);
    if (cur.live && !reduce.matches) {
      startLive(cur.live);
      if (canvas) {
        const c = canvas as HTMLCanvasElement;
        if (filter) c.style.filter = filter;
        if (a?.blur) c.style.cssText += `;inset:-${a.blur * 2}px;width:auto;height:auto`;
        root.appendChild(c);
        if (cur.overlay > 0) root.appendChild(el(`background:#000;opacity:${cur.overlay / 100}`));
      }
    } else if (filter) {
      // Blur reaches past the edges, so the filtered area is grown a little and the edge kept inside the screen.
      const grow = a?.blur ? a.blur * 2 : 0;
      const d = el(`inset:-${grow}px;backdrop-filter:${filter};-webkit-backdrop-filter:${filter}`);
      root.appendChild(d);
    }
    if (a && a.tint > 0) root.appendChild(el(`background:${tintCss(a)};mix-blend-mode:color;opacity:${(a.tint / 100) * 0.85}`));
    if (a && a.grain > 0) root.appendChild(el(`background:${GRAIN};mix-blend-mode:overlay;opacity:${(a.grain / 100) * 0.7}`));
    root.style.display = root.childElementCount ? "" : "none";
  }
  const onMotion = () => render();
  reduce.addEventListener?.("change", onMotion);

  return {
    update(x: Extras) {
      const same = x.live === cur.live && x.overlay === cur.overlay && JSON.stringify(x.adj) === JSON.stringify(cur.adj);
      cur = x;
      if (!same) render();
    },
    destroy() {
      stopLoop();
      reduce.removeEventListener?.("change", onMotion);
      root.remove();
    },
  };
}
