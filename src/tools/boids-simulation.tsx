"use client";
// Boids flocking simulation: separation / alignment / cohesion sliders, perception radius, obstacles you draw,
// predators the flock flees, pointer attract/repel, thousands of agents on the GPU (WebGPU compute) or a spatial
// grid on the CPU, colour by heading or speed, order-parameter readout and share links.
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, ChipGroup, InspectorSection, Presets, ToolbarButton, ValueSlider, fmt, usePresets, useUrlState, type ToolProps } from "./kit";
import { pickBackend, type GpuInfo } from "./_kit-sim/backend";
import { CpuBoids, GpuBoids, polarisation, seedBoids, stepPredators, type BoidEngine, type BoidParams, type Extras } from "./_kit-sim/boids";
import { Eraser, Obstacle, Plus, Predator, Minus, Trash2 } from "./_kit-sim/icons";
import { useSimLoop } from "./_kit-sim/loop";
import { useSceneFromHash } from "./_kit-sim/scene-url";
import { SimShell, type SimBackend } from "./_kit-sim/SimShell";
import { Sparkline } from "./_kit-sim/Sparkline";
import { css, hsl, useSimTheme } from "./_kit-sim/theme";
import { along, useSimPointer } from "./_kit-sim/view";

type Tool = "attract" | "repel" | "obstacle" | "predator" | "erase";
type ColorMode = "heading" | "speed" | "flat";
type Scene = { v: 1; seed: number; obstacles: [number, number, number][]; predators: [number, number][]; w: number; h: number };

const COUNTS_GPU = [500, 1000, 2000, 4000, 8000, 16000];
const COUNTS_CPU = [200, 500, 1000, 2000, 3000];

export default function BoidsSimulation({ t }: ToolProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engine = useRef<BoidEngine | null>(null);
  const gpuRef = useRef<GpuInfo | null>(null);
  const [backend, setBackend] = useState<SimBackend>(null);
  const size = useRef({ w: 1, h: 1, dpr: 1 });
  const th = useSimTheme();

  const [n, setN] = useState(2000);
  const [sep, setSep] = useState(1.6);
  const [ali, setAli] = useState(1.0);
  const [coh, setCoh] = useState(0.8);
  const [radius, setRadius] = useState(40);
  const [speed, setSpeed] = useState(160);
  const [wrap, setWrap] = useState(true);
  const [colorMode, setColorMode] = useState<ColorMode>("heading");
  const [boidSize, setBoidSize] = useState(5);
  const [trails, setTrails] = useState(false);
  const [tool, setTool] = useState<Tool>("attract");
  const [seed, setSeed] = useState(() => 1 + Math.floor(Math.random() * 1e9));
  const [obstacles, setObstacles] = useState<[number, number, number][]>([]);
  const [hud, setHud] = useState({ order: 0 });
  const [orderHist, setOrderHist] = useState<number[]>([]);

  const preds = useRef<number[][]>([]);
  const [predCount, setPredCount] = useState(0);
  const pointer = useRef({ x: 0, y: 0, mode: 0 });
  const params = useRef<BoidParams>({ n, w: 1, h: 1, radius, sep, ali, coh, maxSpeed: speed, maxForce: speed * 2, wrap, pMode: 0, px: 0, py: 0, pr: 140 });
  params.current = { ...params.current, n, radius, sep, ali, coh, maxSpeed: speed, maxForce: speed * 2, wrap, w: size.current.w, h: size.current.h };
  const extras = useRef<Extras>({ obstacles: [], predators: [] });
  extras.current.obstacles = obstacles;
  const pending = useRef(0);
  const hudAt = useRef(0);
  const histRef = useRef<number[]>([]);
  const scene = useRef<Scene | null>(null);

  const presets = usePresets(
    [
      { id: "flock", label: t.prFlock, hint: t.prFlockHint, values: { sep: 1.6, ali: 1.0, coh: 0.8, radius: 40, speed: 160 } },
      { id: "school", label: t.prSchool, hint: t.prSchoolHint, values: { sep: 1.2, ali: 2.0, coh: 1.2, radius: 55, speed: 130 } },
      { id: "swarm", label: t.prSwarm, hint: t.prSwarmHint, values: { sep: 0.8, ali: 0.15, coh: 1.6, radius: 35, speed: 220 } },
      { id: "murmuration", label: t.prMurm, hint: t.prMurmHint, values: { sep: 2.4, ali: 1.6, coh: 0.5, radius: 70, speed: 200 } },
      { id: "chaos", label: t.prChaos, hint: t.prChaosHint, values: { sep: 3, ali: 0, coh: 0, radius: 30, speed: 180 } },
    ],
    { sep: [sep, setSep], ali: [ali, setAli], coh: [coh, setCoh], radius: [radius, setRadius], speed: [speed, setSpeed] },
  );

  useUrlState({
    n: { value: n, set: setN, default: 2000 },
    sep: { value: sep, set: setSep, default: 1.6 },
    ali: { value: ali, set: setAli, default: 1.0 },
    coh: { value: coh, set: setCoh, default: 0.8 },
    r: { value: radius, set: setRadius, default: 40 },
    v: { value: speed, set: setSpeed, default: 160 },
    wrap: { value: wrap, set: setWrap, default: true },
    color: { value: colorMode, set: (v: string) => ["heading", "speed", "flat"].includes(v) && setColorMode(v as ColorMode), default: "heading" },
  });

  const hash = useSceneFromHash<Scene>((s) => {
    if (s && s.v === 1) scene.current = s;
  });

  useEffect(() => {
    let live = true;
    pickBackend(["webgpu", "cpu"]).then((b) => {
      if (!live) return;
      gpuRef.current = b.gpu;
      setBackend({ kind: b.kind, why: b.why });
      if (b.kind === "cpu") setN((v) => Math.min(v, 1000));
    });
    return () => {
      live = false;
    };
  }, []);

  // apply a shared scene (obstacles/predators scaled to this canvas)
  const applied = useRef(false);
  useEffect(() => {
    if (!hash.checked || applied.current || size.current.w <= 1) return;
    const s = scene.current;
    applied.current = true;
    if (!s) return;
    const kx = size.current.w / (s.w || size.current.w),
      ky = size.current.h / (s.h || size.current.h);
    setSeed(s.seed);
    setObstacles(s.obstacles.slice(0, 100).map(([x, y, r]) => [x * kx, y * ky, r * Math.min(kx, ky)]));
    preds.current = s.predators.slice(0, 20).map(([x, y]) => [x * kx, y * ky, 1, 0]);
    setPredCount(preds.current.length);
  });

  const rebuild = useCallback(() => {
    if (!backend || size.current.w <= 1) return;
    engine.current?.destroy();
    const init = seedBoids(n, size.current.w, size.current.h, seed, speed);
    engine.current = backend.kind === "webgpu" && gpuRef.current ? new GpuBoids(gpuRef.current, n, init) : new CpuBoids(n, init);
    histRef.current = [];
    setOrderHist([]);
    // speed is only the start velocity here; later speed changes do not rebuild
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend, n, seed]);

  useEffect(() => {
    rebuild();
  }, [rebuild]);
  useEffect(() => () => engine.current?.destroy(), []);

  const draw = useCallback(() => {
    const cv = canvasRef.current,
      e = engine.current;
    if (!cv) return;
    const g = cv.getContext("2d")!;
    const { w, h, dpr } = size.current;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (trails) {
      g.fillStyle = css(th.card, 0.22);
      g.fillRect(0, 0, w, h);
    } else {
      g.fillStyle = css(th.card);
      g.fillRect(0, 0, w, h);
    }
    // obstacles
    g.fillStyle = css(th.muted, 0.25);
    g.strokeStyle = css(th.muted, 0.6);
    g.lineWidth = 1.5;
    for (const [x, y, r] of obstacles) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    const a = e?.data();
    if (a && e) {
      const B = 24;
      const paths: Path2D[] = Array.from({ length: B }, () => new Path2D());
      const L = boidSize,
        W = boidSize * 0.45;
      const sp = params.current.maxSpeed;
      for (let i = 0; i < e.n; i++) {
        const x = a[i * 4],
          y = a[i * 4 + 1],
          vx = a[i * 4 + 2],
          vy = a[i * 4 + 3];
        const v = Math.hypot(vx, vy) || 1;
        const ux = vx / v,
          uy = vy / v;
        let bucket = 0;
        if (colorMode === "heading") bucket = Math.floor(((Math.atan2(uy, ux) / (Math.PI * 2) + 1) % 1) * B) % B;
        else if (colorMode === "speed") bucket = Math.min(B - 1, Math.floor((v / sp) * (B - 1)));
        const p = paths[bucket];
        p.moveTo(x + ux * L, y + uy * L);
        p.lineTo(x - ux * L * 0.6 - uy * W, y - uy * L * 0.6 + ux * W);
        p.lineTo(x - ux * L * 0.6 + uy * W, y - uy * L * 0.6 - ux * W);
        p.closePath();
      }
      for (let b = 0; b < B; b++) {
        if (colorMode === "flat") {
          if (b) break;
          g.fillStyle = css(th.text, 0.85);
        } else if (colorMode === "heading") g.fillStyle = css(hsl(b / B, 0.75, th.dark ? 0.62 : 0.48));
        else g.fillStyle = css(hsl(0.62 - (b / B) * 0.62, 0.8, th.dark ? 0.6 : 0.48));
        g.fill(paths[b]);
      }
    }
    // predators
    g.fillStyle = css(th.brand);
    g.strokeStyle = css(th.card);
    g.lineWidth = 2;
    for (const q of preds.current) {
      const v = Math.hypot(q[2], q[3]) || 1;
      const ux = q[2] / v,
        uy = q[3] / v;
      const L = 14,
        W = 7;
      g.beginPath();
      g.moveTo(q[0] + ux * L, q[1] + uy * L);
      g.lineTo(q[0] - ux * L * 0.7 - uy * W, q[1] - uy * L * 0.7 + ux * W);
      g.lineTo(q[0] - ux * L * 0.4, q[1] - uy * L * 0.4);
      g.lineTo(q[0] - ux * L * 0.7 + uy * W, q[1] - uy * L * 0.7 - ux * W);
      g.closePath();
      g.stroke();
      g.fill();
    }
    // pointer ring while attracting/repelling
    if (pointer.current.mode) {
      g.strokeStyle = css(th.text, 0.3);
      g.lineWidth = 1;
      g.setLineDash([4, 4]);
      g.beginPath();
      g.arc(pointer.current.x, pointer.current.y, params.current.pr, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
    }
  }, [th, obstacles, boidSize, colorMode, trails]);

  const loop = useSimLoop({
    dt: 1 / 60,
    maxSteps: 4,
    onStep: () => {
      pending.current++;
    },
    onRender: ({ steps }) => {
      const e = engine.current;
      const k = pending.current;
      pending.current = 0;
      if (e && k > 0) {
        const p = params.current;
        p.pMode = pointer.current.mode;
        p.px = pointer.current.x;
        p.py = pointer.current.y;
        extras.current.predators = preds.current.map((q) => [q[0], q[1]]);
        e.step(p, extras.current, 1 / 60, k);
        for (let s = 0; s < k; s++) stepPredators(preds.current, e.data(), e.n, p, 1 / 60);
      } else if (e instanceof GpuBoids && !steps) e.refresh();
      draw();
      const now = performance.now();
      if (e && k > 0 && now - hudAt.current > 250) {
        hudAt.current = now;
        const a = e.data();
        if (a) {
          const o = polarisation(a, e.n);
          histRef.current.push(o);
          if (histRef.current.length > 240) histRef.current.shift();
          setOrderHist(histRef.current.slice());
          setHud({ order: o });
        }
      }
    },
  });
  const invalidate = loop.invalidate;
  useEffect(() => invalidate(), [draw, invalidate]);

  /* ---------------- pointer tools */

  const stroke = useRef<[number, number] | null>(null);
  const brushR = 22;
  const eraseAt = (x: number, y: number) => {
    setObstacles((os) => os.filter(([ox, oy, r]) => Math.hypot(ox - x, oy - y) > r + 12));
    const before = preds.current.length;
    preds.current = preds.current.filter((q) => Math.hypot(q[0] - x, q[1] - y) > 24);
    if (preds.current.length !== before) setPredCount(preds.current.length);
  };
  useSimPointer(canvasRef, {
    onDown: (p) => {
      if (tool === "attract" || tool === "repel") pointer.current = { x: p.x, y: p.y, mode: tool === "attract" ? 1 : 2 };
      else if (tool === "obstacle") {
        stroke.current = [p.x, p.y];
        setObstacles((os) => (os.length >= 100 ? os : [...os, [p.x, p.y, brushR]]));
      } else if (tool === "predator") {
        if (preds.current.length < 20) {
          const a = Math.random() * Math.PI * 2;
          preds.current = [...preds.current, [p.x, p.y, Math.cos(a) * speed, Math.sin(a) * speed]];
          setPredCount(preds.current.length);
        }
      } else eraseAt(p.x, p.y);
      invalidate();
    },
    onMove: (p) => {
      if (pointer.current.mode) pointer.current = { ...pointer.current, x: p.x, y: p.y };
      else if (tool === "obstacle" && stroke.current) {
        const [lx, ly] = stroke.current;
        if (Math.hypot(p.x - lx, p.y - ly) >= brushR * 1.2) {
          const add: [number, number, number][] = [];
          for (const [x, y] of along(lx, ly, p.x, p.y, brushR * 1.2)) add.push([x, y, brushR]);
          stroke.current = [p.x, p.y];
          setObstacles((os) => [...os, ...add].slice(0, 100));
        }
      } else if (tool === "erase") eraseAt(p.x, p.y);
      invalidate();
    },
    onUp: () => {
      pointer.current = { ...pointer.current, mode: 0 };
      stroke.current = null;
      invalidate();
    },
  });

  const addPredator = () => {
    if (preds.current.length >= 20) return;
    const { w, h } = size.current;
    const a = Math.random() * Math.PI * 2;
    preds.current = [...preds.current, [Math.random() * w, Math.random() * h, Math.cos(a) * speed, Math.sin(a) * speed]];
    setPredCount(preds.current.length);
    invalidate();
  };
  const removePredator = () => {
    preds.current = preds.current.slice(0, -1);
    setPredCount(preds.current.length);
    invalidate();
  };

  const counts = backend?.kind === "cpu" ? COUNTS_CPU : COUNTS_GPU;

  const inspector = (
    <>
      <Presets ctl={presets} label={t.presets} />
      <InspectorSection label={t.rulesSec}>
        <div className="space-y-3">
          <ValueSlider label={t.sep} min={0} max={4} step={0.05} value={sep} onChange={setSep} format={(v) => v.toFixed(2)} />
          <ValueSlider label={t.ali} min={0} max={4} step={0.05} value={ali} onChange={setAli} format={(v) => v.toFixed(2)} />
          <ValueSlider label={t.coh} min={0} max={4} step={0.05} value={coh} onChange={setCoh} format={(v) => v.toFixed(2)} />
          <ValueSlider label={t.radius} min={10} max={150} step={1} value={radius} onChange={setRadius} unit="px" />
          <ValueSlider label={t.speed} min={40} max={400} step={5} value={speed} onChange={setSpeed} unit="px/s" />
        </div>
      </InspectorSection>
      <InspectorSection label={t.flockSec}>
        <div className="space-y-3">
          <ChipGroup label={t.count} showLabel size="sm" value={n} onChange={setN} options={counts.map((v) => ({ value: v, label: v.toLocaleString() }))} />
          {backend?.kind === "cpu" && <p className="text-xs text-text-tertiary">{t.cpuNote}</p>}
          <Check label={t.wrap} v={wrap} set={setWrap} />
          <Button variant="secondary" size="sm" onClick={() => setSeed(1 + Math.floor(Math.random() * 1e9))}>
            {t.scatter}
          </Button>
        </div>
      </InspectorSection>
      <InspectorSection label={t.worldSec}>
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-text-secondary">{fmt(t.predators, { n: predCount })}</span>
            <div className="flex gap-1.5">
              <Button variant="secondary" size="sm" onClick={removePredator} disabled={!predCount} aria-label={t.predLess}>
                <Minus size={14} aria-hidden="true" />
              </Button>
              <Button variant="secondary" size="sm" onClick={addPredator} disabled={predCount >= 20} aria-label={t.predMore}>
                <Plus size={14} aria-hidden="true" />
              </Button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-text-secondary">{fmt(t.obstacles, { n: obstacles.length })}</span>
            <Button variant="ghost" size="sm" onClick={() => setObstacles([])} disabled={!obstacles.length}>
              <Trash2 size={14} aria-hidden="true" />
              {t.clearObs}
            </Button>
          </div>
          <p className="text-xs text-text-tertiary">{t.worldHint}</p>
        </div>
      </InspectorSection>
      <InspectorSection label={t.lookSec}>
        <div className="space-y-3">
          <ChipGroup
            label={t.colour}
            showLabel
            size="sm"
            value={colorMode}
            onChange={setColorMode}
            options={[
              { value: "heading", label: t.cHeading },
              { value: "speed", label: t.cSpeed },
              { value: "flat", label: t.cFlat },
            ]}
          />
          <ValueSlider label={t.boidSize} min={2} max={12} step={0.5} value={boidSize} onChange={setBoidSize} unit="px" />
          <Check label={t.trails} v={trails} set={setTrails} />
        </div>
      </InspectorSection>
      <InspectorSection label={t.orderSec}>
        <Sparkline values={orderHist} label={t.orderGraph} empty={t.orderEmpty} format={(v) => v.toFixed(2)} />
        <p className="mt-2 text-xs text-text-tertiary">{t.orderHint}</p>
      </InspectorSection>
    </>
  );

  const tools = (
    <>
      <ToolbarButton label={t.toolAttract} shortcut="A" active={tool === "attract"} onClick={() => setTool("attract")}>
        <Plus />
      </ToolbarButton>
      <ToolbarButton label={t.toolRepel} shortcut="R" active={tool === "repel"} onClick={() => setTool("repel")}>
        <Minus />
      </ToolbarButton>
      <ToolbarButton label={t.toolObstacle} shortcut="O" active={tool === "obstacle"} onClick={() => setTool("obstacle")}>
        <Obstacle />
      </ToolbarButton>
      <ToolbarButton label={t.toolPredator} shortcut="P" active={tool === "predator"} onClick={() => setTool("predator")}>
        <Predator />
      </ToolbarButton>
      <ToolbarButton label={t.toolErase} shortcut="E" active={tool === "erase"} onClick={() => setTool("erase")}>
        <Eraser />
      </ToolbarButton>
    </>
  );

  const onKey = (e: React.KeyboardEvent) => {
    const m: Record<string, Tool> = { a: "attract", r: "repel", o: "obstacle", p: "predator", e: "erase" };
    const k = m[e.key.toLowerCase()];
    if (k) {
      setTool(k);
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
      fileBase="boids"
      canvasLabel={t.canvasLabel}
      inspector={inspector}
      tools={tools}
      noStep
      onKey={onKey}
      hud={
        <span className="rounded-lg bg-surface-card/90 px-2 py-1 text-[11px] tabular-nums text-text-secondary shadow-xs backdrop-blur">
          {fmt(t.hud, { n: (engine.current?.n ?? n).toLocaleString(), o: hud.order.toFixed(2) })}
        </span>
      }
      onReset={() => {
        setSeed(1 + Math.floor(Math.random() * 1e9));
        preds.current = [];
        setPredCount(0);
        setObstacles([]);
      }}
      getScene={() => ({ v: 1, seed, obstacles: obstacles.map(([x, y, r]) => [Math.round(x), Math.round(y), Math.round(r)]), predators: preds.current.map((q) => [Math.round(q[0]), Math.round(q[1])]), w: Math.round(size.current.w), h: Math.round(size.current.h) }) satisfies Scene}
      redraw={draw}
      footHint={t.footHint}
      cursor="cursor-crosshair"
      onResize={(w, h, dpr) => {
        const first = size.current.w <= 1;
        size.current = { w, h, dpr };
        params.current.w = w;
        params.current.h = h;
        if (first) rebuild();
        draw();
      }}
    />
  );
}
