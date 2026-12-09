"use client";
// Gravity simulator: an N-body sandbox. Drag to launch bodies (with a live trajectory preview), click to drop a
// body into a circular orbit, presets (solar system, binary stars, figure-eight three-body, galaxy collision,
// cold collapse), trails, merging on collision, adjustable time step and softening, energy and momentum readout.
// Small scenes integrate exactly on the CPU (direct sum), big ones with a Barnes-Hut tree or WebGPU all-pairs.
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, ChipGroup, InspectorSection, KeyValue, ToolbarButton, ValueSlider, fmt, useUrlState, type ToolProps } from "./kit";
import { pickBackend, type GpuInfo } from "./_kit-sim/backend";
import { Eraser, Hand, Launch, Maximize, Orbit, Trash2 } from "./_kit-sim/icons";
import { useSimLoop } from "./_kit-sim/loop";
import { DIRECT_MAX, GPU_MIN, GpuNBody, World, loadPreset, radiusFor, sceneFromWorld, worldFromScene, type GravityScene, type PresetId } from "./_kit-sim/nbody";
import { useSceneFromHash } from "./_kit-sim/scene-url";
import { SimShell, type SimBackend } from "./_kit-sim/SimShell";
import { Sparkline } from "./_kit-sim/Sparkline";
import { css, hsl, useSimTheme } from "./_kit-sim/theme";
import { View2D, useSimPointer } from "./_kit-sim/view";

type Tool = "launch" | "orbit" | "erase" | "pan";
type Camera = "free" | "com" | "heavy";
const PRESETS: PresetId[] = ["solar", "binary", "figure8", "galaxies", "cluster", "empty"];
const STARS_GPU = [2000, 4000, 8000, 16000];
const STARS_CPU = [500, 1000, 2000, 3000];
const TRAIL = 240;
const TRAIL_MAX_BODIES = 400;
const LAUNCH_K = 0.05; // world units per second of launch speed per screen pixel of drag (scaled by zoom)

type Trail = { buf: Float32Array; head: number; len: number };

export default function GravitySimulator({ t }: ToolProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const world = useRef(new World());
  const gpu = useRef<GpuNBody | null>(null);
  const gpuInfo = useRef<GpuInfo | null>(null);
  const view = useRef(new View2D({ scale: 1, minScale: 0.02, maxScale: 60 }));
  const size = useRef({ w: 1, h: 1, dpr: 1 });
  const th = useSimTheme();
  const [backend, setBackend] = useState<SimBackend>(null);
  const [sized, setSized] = useState(false);

  const [preset, setPreset] = useState<PresetId>("solar");
  const [edited, setEdited] = useState(false);
  const [seed, setSeed] = useState(() => 1 + Math.floor(Math.random() * 1e6));
  const [stars, setStars] = useState(2000);
  const [h, setH] = useState(0.1);
  const [eps, setEps] = useState(0.1);
  const [theta, setTheta] = useState(0.6);
  const [merge, setMerge] = useState(true);
  const [trails, setTrails] = useState(true);
  const [vectors, setVectors] = useState(false);
  const [camera, setCamera] = useState<Camera>("free");
  const [tool, setTool] = useState<Tool>("launch");
  const [massExp, setMassExp] = useState(0); // new body mass = 10^massExp
  const [info, setInfo] = useState({ n: 0, e: 0, drift: 0, p: 0, t: 0, merges: 0, method: "direct" as "direct" | "tree" | "gpu" });
  const [driftHist, setDriftHist] = useState<number[]>([]);

  const trailMap = useRef(new Map<number, Trail>());
  const e0 = useRef({ e: 0, lost: 0 });
  const histRef = useRef<number[]>([]);
  const infoAt = useRef(0);
  const pending = useRef(0);
  const drag = useRef<{ x: number; y: number; sx: number; sy: number; cx: number; cy: number } | null>(null);
  const hover = useRef<{ x: number; y: number } | null>(null);
  const sharedScene = useRef<GravityScene | null>(null);

  useUrlState({
    preset: { value: preset, set: (v: string) => PRESETS.includes(v as PresetId) && setPreset(v as PresetId), default: "solar" },
    stars: { value: stars, set: setStars, default: 2000 },
    seed: { value: seed, set: setSeed, default: 0 },
  });

  const hash = useSceneFromHash<GravityScene>((s) => {
    if (s && s.v === 1) sharedScene.current = s;
  });

  useEffect(() => {
    let live = true;
    pickBackend(["webgpu", "cpu"]).then((b) => {
      if (!live) return;
      gpuInfo.current = b.gpu;
      setBackend({ kind: b.kind, why: b.why });
      if (b.kind === "cpu") setStars((v) => Math.min(v, 3000));
    });
    return () => {
      live = false;
    };
  }, []);

  /** World changed outside the integrator (load, edit): rebuild the GPU mirror and reset baselines. */
  const resync = useCallback(
    (resetEnergy = true) => {
      const w = world.current;
      const useGpu = backend?.kind === "webgpu" && gpuInfo.current && w.n >= GPU_MIN;
      if (gpu.current && (!useGpu || gpu.current.n !== w.n)) {
        gpu.current.destroy();
        gpu.current = null;
      }
      if (useGpu) {
        gpu.current ??= new GpuNBody(gpuInfo.current!, w.n);
        gpu.current.upload(w);
      }
      w.touched();
      if (resetEnergy) {
        e0.current = { e: w.n ? w.energy().total : 0, lost: w.lost };
        histRef.current = [];
        setDriftHist([]);
      }
    },
    [backend],
  );

  const fitView = useCallback(() => {
    const w = world.current;
    const [x0, y0, x1, y1] = w.coreBounds();
    const pad = Math.max(40, (x1 - x0) * 0.08);
    view.current.fit(x0 - pad, y0 - pad, x1 + pad, y1 + pad, size.current.w, size.current.h, 16);
  }, []);

  const load = useCallback(
    (id: PresetId, s: number, n: number) => {
      const w = world.current;
      const cfg = loadPreset(w, id, s, n);
      w.merge = cfg.merge;
      w.theta = theta;
      setH(cfg.h);
      setEps(cfg.eps);
      setMerge(cfg.merge);
      setTrails(cfg.trails);
      setEdited(false);
      trailMap.current.clear();
      resync();
      if (id === "empty") {
        view.current.cx = 0;
        view.current.cy = 0;
        view.current.scale = Math.min(size.current.w, size.current.h) / 900;
      } else fitView();
    },
    // theta is read once at load; later changes go straight to the world
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [resync, fitView],
  );

  // first load (after backend + canvas size are known): shared scene, else the preset from the URL
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !backend || !hash.checked || !sized) return;
    started.current = true;
    const s = sharedScene.current;
    if (s && worldFromScene(world.current, s)) {
      const w = world.current;
      if ("preset" in s) {
        setPreset(s.preset);
        setSeed(s.seed);
        setStars(s.stars);
        load(s.preset, s.seed, s.stars);
      } else {
        setEps(w.eps);
        setEdited(true);
        trailMap.current.clear();
        resync();
        fitView();
      }
    } else load(preset, seed, stars);
  });

  // settings flow into the world
  useEffect(() => {
    world.current.eps = eps;
    resync();
  }, [eps, resync]);
  useEffect(() => {
    world.current.merge = merge;
  }, [merge]);
  useEffect(() => {
    world.current.theta = theta;
    world.current.touched();
  }, [theta]);

  /* ---------------------------------------------------------------- drawing */

  const draw = useCallback(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const g = cv.getContext("2d")!;
    const { w: W, h: H, dpr } = size.current;
    const w = world.current;
    const v = view.current;
    if (camera !== "free" && w.n) {
      if (camera === "com") {
        const [cx, cy] = w.centreOfMass();
        v.cx = cx;
        v.cy = cy;
      } else {
        const k = w.heaviest(1)[0];
        v.cx = w.x[k];
        v.cy = w.y[k];
      }
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = css(th.card);
    g.fillRect(0, 0, W, H);
    const S = v.scale,
      ox = W / 2 - v.cx * S,
      oy = H / 2 - v.cy * S;

    // trails
    if (trails && w.n <= TRAIL_MAX_BODIES) {
      g.lineWidth = 1.2;
      for (let i = 0; i < w.n; i++) {
        const tr = trailMap.current.get(w.id[i]);
        if (!tr || tr.len < 2) continue;
        g.strokeStyle = css(hsl(w.hue[i], 0.7, th.dark ? 0.6 : 0.45), 0.45);
        g.beginPath();
        for (let k = 0; k < tr.len; k++) {
          const j = (tr.head - tr.len + k + TRAIL) % TRAIL;
          const sx = tr.buf[j * 2] * S + ox,
            sy = tr.buf[j * 2 + 1] * S + oy;
          if (k) g.lineTo(sx, sy);
          else g.moveTo(sx, sy);
        }
        g.stroke();
      }
    }

    // bodies
    let maxM = 0;
    for (let i = 0; i < w.n; i++) if (w.m[i] > maxM) maxM = w.m[i];
    if (w.n > 1500) {
      // many small stars: bucket by hue, one fill per bucket
      const B = 24;
      const paths: Path2D[] = Array.from({ length: B }, () => new Path2D());
      const s = Math.max(1, Math.min(3, 0.8 * S));
      for (let i = 0; i < w.n; i++) {
        const sx = w.x[i] * S + ox,
          sy = w.y[i] * S + oy;
        if (sx < -4 || sy < -4 || sx > W + 4 || sy > H + 4) continue;
        const rr = Math.max(s, w.r[i] * S);
        paths[Math.floor((((w.hue[i] % 1) + 1) % 1) * B) % B].rect(sx - rr / 2, sy - rr / 2, rr, rr);
      }
      for (let b = 0; b < B; b++) {
        g.fillStyle = css(hsl(b / B, 0.7, th.dark ? 0.68 : 0.42), 0.85);
        g.fill(paths[b]);
      }
      for (let i = 0; i < w.n; i++)
        if (w.m[i] > maxM * 0.2) {
          g.fillStyle = css(th.text);
          g.beginPath();
          g.arc(w.x[i] * S + ox, w.y[i] * S + oy, Math.max(3, w.r[i] * S), 0, Math.PI * 2);
          g.fill();
        }
    } else {
      for (let i = 0; i < w.n; i++) {
        const sx = w.x[i] * S + ox,
          sy = w.y[i] * S + oy;
        const rr = Math.max(1.5, w.r[i] * S);
        if (sx < -rr || sy < -rr || sx > W + rr || sy > H + rr) continue;
        const col = hsl(w.hue[i], 0.75, th.dark ? 0.62 : 0.48);
        if (w.m[i] > maxM * 0.25 && w.n > 1) {
          g.fillStyle = css(col, 0.18);
          g.beginPath();
          g.arc(sx, sy, rr * 1.8 + 3, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = css(col);
        g.beginPath();
        g.arc(sx, sy, rr, 0, Math.PI * 2);
        g.fill();
        if (vectors) {
          g.strokeStyle = css(th.text, 0.55);
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(sx, sy);
          g.lineTo(sx + w.vx[i] * 4, sy + w.vy[i] * 4);
          g.stroke();
        }
      }
    }

    // launch preview
    const d = drag.current;
    if (d && tool === "launch") {
      const [vx, vy] = launchVelocity(d);
      const path = w.predict(d.x, d.y, vx, vy, h, 600);
      g.strokeStyle = css(th.brand, 0.8);
      g.lineWidth = 1.5;
      g.setLineDash([4, 5]);
      g.beginPath();
      for (let k = 0; k < path.length; k += 2) {
        const sx = path[k] * S + ox,
          sy = path[k + 1] * S + oy;
        if (k) g.lineTo(sx, sy);
        else g.moveTo(sx, sy);
      }
      g.stroke();
      g.setLineDash([]);
      g.strokeStyle = css(th.text, 0.7);
      g.beginPath();
      g.moveTo(d.sx, d.sy);
      g.lineTo(d.cx, d.cy);
      g.stroke();
      g.fillStyle = css(th.brand);
      g.beginPath();
      g.arc(d.sx, d.sy, Math.max(2, radiusFor(10 ** massExp) * S), 0, Math.PI * 2);
      g.fill();
    }
    // orbit preview: the circle a new body would follow
    const hv = hover.current;
    if (hv && tool === "orbit" && w.n) {
      const [wx, wy] = v.toWorld(hv.x, hv.y, W, H);
      const c = w.dominant(wx, wy);
      if (c >= 0) {
        const r = Math.hypot(wx - w.x[c], wy - w.y[c]) * S;
        g.strokeStyle = css(th.brand, 0.6);
        g.setLineDash([3, 5]);
        g.beginPath();
        g.arc(w.x[c] * S + ox, w.y[c] * S + oy, r, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [th, trails, vectors, camera, tool, h, massExp]);

  const launchVelocity = (d: { sx: number; sy: number; cx: number; cy: number; x: number; y: number }): [number, number] => {
    const w = world.current;
    const c = w.dominant(d.x, d.y);
    const k = LAUNCH_K / Math.sqrt(view.current.scale);
    const bx = c >= 0 ? w.vx[c] : 0,
      by = c >= 0 ? w.vy[c] : 0;
    return [bx + (d.cx - d.sx) * k, by + (d.cy - d.sy) * k];
  };

  const pushTrails = () => {
    const w = world.current;
    if (!trails || w.n > TRAIL_MAX_BODIES) return;
    const m = trailMap.current;
    for (let i = 0; i < w.n; i++) {
      let tr = m.get(w.id[i]);
      if (!tr) m.set(w.id[i], (tr = { buf: new Float32Array(TRAIL * 2), head: 0, len: 0 }));
      tr.buf[tr.head * 2] = w.x[i];
      tr.buf[tr.head * 2 + 1] = w.y[i];
      tr.head = (tr.head + 1) % TRAIL;
      tr.len = Math.min(TRAIL, tr.len + 1);
    }
    if (m.size > w.n * 2 + 32) {
      const live = new Set(Array.from(w.id.subarray(0, w.n)));
      for (const k of m.keys()) if (!live.has(k)) m.delete(k);
    }
  };

  const loop = useSimLoop({
    dt: 1 / 60,
    maxSteps: 8,
    onStep: () => {
      pending.current++;
    },
    onRender: () => {
      const w = world.current;
      const k = pending.current;
      pending.current = 0;
      if (k > 0) {
        const G = gpu.current;
        if (G) {
          if (G.download(w) && w.merge && w.collide()) resync(false);
          else G.step(h, w.G, w.eps, k);
          w.t += h * k;
        } else for (let s = 0; s < k; s++) w.step(h);
        pushTrails();
      }
      draw();
      const now = performance.now();
      if (now - infoAt.current > (w.n > 2000 ? 600 : 250)) {
        infoAt.current = now;
        const E = w.n ? w.energy().total : 0;
        const base = e0.current;
        const drift = base.e ? (E + (w.lost - base.lost) - base.e) / Math.abs(base.e) : 0;
        const [px, py] = w.momentum();
        if (k > 0) {
          histRef.current.push(drift * 100);
          if (histRef.current.length > 200) histRef.current.shift();
          setDriftHist(histRef.current.slice());
        }
        setInfo({ n: w.n, e: E, drift, p: Math.hypot(px, py), t: w.t, merges: w.merges, method: gpu.current ? "gpu" : w.method() });
      }
    },
  });
  const invalidate = loop.invalidate;
  useEffect(() => invalidate(), [draw, invalidate]);

  /* ---------------------------------------------------------------- pointer */

  const edit = () => {
    setEdited(true);
    resync();
    invalidate();
  };
  const toWorld = (x: number, y: number) => view.current.toWorld(x, y, size.current.w, size.current.h);
  const eraseAt = (sx: number, sy: number) => {
    const w = world.current;
    const [wx, wy] = toWorld(sx, sy);
    const reach = 12 / view.current.scale;
    let hit = false;
    for (let i = w.n - 1; i >= 0; i--)
      if (Math.hypot(w.x[i] - wx, w.y[i] - wy) < Math.max(reach, w.r[i])) {
        if (gpu.current) gpu.current.download(w);
        w.remove(i);
        hit = true;
      }
    if (hit) edit();
  };
  const bodyCap = backend?.kind === "webgpu" ? 16000 : 3000;
  useSimPointer(canvasRef, {
    view: view.current,
    onView: () => {
      if (camera !== "free") setCamera("free");
      invalidate();
    },
    panMode: tool === "pan",
    onDown: (p) => {
      const w = world.current;
      const [wx, wy] = toWorld(p.x, p.y);
      if (tool === "launch") drag.current = { x: wx, y: wy, sx: p.x, sy: p.y, cx: p.x, cy: p.y };
      else if (tool === "orbit") {
        if (w.n >= bodyCap) return;
        if (gpu.current) gpu.current.download(w);
        const c = w.dominant(wx, wy);
        const [vx, vy] = w.orbitVelocity(wx, wy, c, p.shift || p.button === 2 ? -1 : 1);
        w.add({ x: wx, y: wy, vx, vy, m: 10 ** massExp, hue: Math.random() });
        edit();
      } else if (tool === "erase") eraseAt(p.x, p.y);
      invalidate();
    },
    onMove: (p) => {
      if (drag.current) drag.current = { ...drag.current, cx: p.x, cy: p.y };
      else if (tool === "erase") eraseAt(p.x, p.y);
      invalidate();
    },
    onUp: (_p, cancelled) => {
      const d = drag.current;
      drag.current = null;
      const w = world.current;
      if (d && !cancelled && w.n < bodyCap) {
        if (gpu.current) gpu.current.download(w);
        const [vx, vy] = launchVelocity(d);
        w.add({ x: d.x, y: d.y, vx, vy, m: 10 ** massExp, hue: Math.random() });
        edit();
      }
      invalidate();
    },
    onHover: (p) => {
      hover.current = p;
      if (tool === "orbit") invalidate();
    },
  });

  /* ---------------------------------------------------------------- UI */

  const choosePreset = (id: PresetId) => {
    setPreset(id);
    const s = 1 + Math.floor(Math.random() * 1e6);
    setSeed(s);
    load(id, s, stars);
    invalidate();
  };
  const starCounts = backend?.kind === "webgpu" ? STARS_GPU : STARS_CPU;
  const massLabel = (e: number) => {
    const m = 10 ** e;
    return m >= 100 ? Math.round(m).toLocaleString() : m >= 1 ? m.toFixed(1) : m.toFixed(2);
  };
  const methodLabel = { direct: t.mDirect, tree: t.mTree, gpu: t.mGpu }[info.method];

  const inspector = (
    <>
      <InspectorSection label={t.scenesSec}>
        <div className="space-y-3">
          <ChipGroup
            label={t.scene}
            size="sm"
            value={edited ? ("" as PresetId) : preset}
            onChange={choosePreset}
            options={PRESETS.map((id) => ({ value: id, label: t[`pr_${id}`] }))}
          />
          <p className="text-xs text-text-tertiary">{t[`pr_${preset}_hint`]}</p>
          {preset === "galaxies" && !edited && (
            <ChipGroup
              label={t.stars}
              showLabel
              size="sm"
              value={stars}
              onChange={(n) => {
                setStars(n);
                load("galaxies", seed, n);
                invalidate();
              }}
              options={starCounts.map((v) => ({ value: v, label: v.toLocaleString() }))}
            />
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => choosePreset(preset)}>
              {t.reload}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                world.current.clear();
                trailMap.current.clear();
                setEdited(true);
                resync();
                invalidate();
              }}
            >
              <Trash2 size={14} aria-hidden="true" />
              {t.clearAll}
            </Button>
          </div>
        </div>
      </InspectorSection>
      <InspectorSection label={t.newBodySec}>
        <div className="space-y-3">
          <ValueSlider label={t.mass} min={-2} max={3.7} step={0.05} value={massExp} onChange={setMassExp} format={massLabel} />
          <p className="text-xs text-text-tertiary">{tool === "orbit" ? t.orbitHint : t.launchHint}</p>
        </div>
      </InspectorSection>
      <InspectorSection label={t.physicsSec}>
        <div className="space-y-3">
          <ValueSlider label={t.timeStep} min={0.01} max={1} step={0.01} value={h} onChange={setH} format={(v) => v.toFixed(2)} />
          <ValueSlider label={t.softening} min={0} max={10} step={0.05} value={eps} onChange={setEps} format={(v) => v.toFixed(2)} />
          {info.n > DIRECT_MAX && !gpu.current && <ValueSlider label={t.theta} min={0.2} max={1.2} step={0.05} value={theta} onChange={setTheta} format={(v) => v.toFixed(2)} />}
          <Check label={t.merge} v={merge} set={setMerge} />
          <p className="text-xs text-text-tertiary">{t.physicsHint}</p>
        </div>
      </InspectorSection>
      <InspectorSection label={t.viewSec}>
        <div className="space-y-3">
          <ChipGroup
            label={t.camera}
            showLabel
            size="sm"
            value={camera}
            onChange={(c) => {
              setCamera(c);
              invalidate();
            }}
            options={[
              { value: "free", label: t.camFree },
              { value: "com", label: t.camCom },
              { value: "heavy", label: t.camHeavy },
            ]}
          />
          <Check label={t.trails} v={trails} set={setTrails} />
          {trails && info.n > TRAIL_MAX_BODIES && <p className="text-xs text-text-tertiary">{fmt(t.trailsOff, { n: TRAIL_MAX_BODIES })}</p>}
          <Check label={t.vectors} v={vectors} set={setVectors} />
        </div>
      </InspectorSection>
      <InspectorSection label={t.energySec}>
        <div className="space-y-3">
          <KeyValue
            layout="grid"
            items={[
              [t.kvBodies, info.n.toLocaleString()],
              [t.kvMethod, methodLabel],
              [t.kvTime, info.t.toFixed(1)],
              [t.kvEnergy, <span key="e" dir="ltr" className="tabular-nums">{info.e.toPrecision(5)}</span>],
              [t.kvDrift, <span key="d" dir="ltr" className="tabular-nums">{`${(info.drift * 100).toFixed(info.drift && Math.abs(info.drift) < 1e-3 ? 4 : 2)}%`}</span>],
              [t.kvMomentum, <span key="p" dir="ltr" className="tabular-nums">{info.p.toPrecision(3)}</span>],
              [t.kvMerges, String(info.merges)],
            ]}
          />
          <Sparkline values={driftHist} label={t.driftGraph} empty={t.driftEmpty} format={(v) => `${v.toFixed(3)}%`} />
          <p className="text-xs text-text-tertiary">{t.energyHint}</p>
        </div>
      </InspectorSection>
    </>
  );

  const tools = (
    <>
      <ToolbarButton label={t.toolLaunch} shortcut="L" active={tool === "launch"} onClick={() => setTool("launch")}>
        <Launch />
      </ToolbarButton>
      <ToolbarButton label={t.toolOrbit} shortcut="O" active={tool === "orbit"} onClick={() => setTool("orbit")}>
        <Orbit />
      </ToolbarButton>
      <ToolbarButton label={t.toolErase} shortcut="E" active={tool === "erase"} onClick={() => setTool("erase")}>
        <Eraser />
      </ToolbarButton>
      <ToolbarButton label={t.toolPan} shortcut="H" active={tool === "pan"} onClick={() => setTool("pan")}>
        <Hand />
      </ToolbarButton>
      <ToolbarButton
        label={t.fit}
        shortcut="0"
        onClick={() => {
          setCamera("free");
          fitView();
          invalidate();
        }}
      >
        <Maximize />
      </ToolbarButton>
    </>
  );

  const onKey = (e: React.KeyboardEvent) => {
    const m: Record<string, Tool> = { l: "launch", o: "orbit", e: "erase", h: "pan" };
    const k = e.key.toLowerCase();
    if (m[k]) {
      setTool(m[k]);
      return true;
    }
    if (k === "0") {
      setCamera("free");
      fitView();
      invalidate();
      return true;
    }
    if (k === "+" || k === "=" || k === "-") {
      view.current.zoomAt(size.current.w / 2, size.current.h / 2, k === "-" ? 1 / 1.25 : 1.25, size.current.w, size.current.h);
      invalidate();
      return true;
    }
    return false;
  };

  return (
    <SimShell
      t={t}
      loop={loop}
      backend={backend}
      canvasRef={canvasRef}
      fileBase="gravity"
      canvasLabel={t.canvasLabel}
      inspector={inspector}
      tools={tools}
      onKey={onKey}
      hud={
        <span className="rounded-lg bg-surface-card/90 px-2 py-1 text-[11px] tabular-nums text-text-secondary shadow-xs backdrop-blur">
          {fmt(t.hud, { n: info.n.toLocaleString(), d: `${(info.drift * 100).toFixed(3)}%` })}
        </span>
      }
      onReset={() => {
        if (edited) {
          world.current.clear();
          trailMap.current.clear();
          resync();
        } else load(preset, seed, stars);
      }}
      getScene={() => {
        const w = world.current;
        if (gpu.current) gpu.current.download(w);
        return sceneFromWorld(w, edited ? null : preset, seed, stars);
      }}
      redraw={draw}
      footHint={t.footHint}
      cursor={tool === "pan" ? "cursor-grab" : "cursor-crosshair"}
      onResize={(w, hh, dpr) => {
        const first = size.current.w <= 1;
        size.current = { w, h: hh, dpr };
        if (first) setSized(true);
        draw();
      }}
    />
  );
}
