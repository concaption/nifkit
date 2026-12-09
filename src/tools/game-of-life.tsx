"use client";
// Game of Life: any Life-like rule (B/S) on huge grids. WebGPU compute when available, WebGL2 ping-pong otherwise,
// CPU as the last resort. Draw/erase, pattern library, RLE import/export, wrap, trails, population graph, share links.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Eraser, Hand, Maximize, PenLine, Shuffle, Stamp, Trash2, Upload } from "./_kit-sim/icons";
import { Check, ChipGroup, CopyButton, Disclosure, ErrorText, Field, InspectorSection, PresetGallery, ToolbarButton, ValueSlider, download, fmt, useUrlState, type ToolProps } from "./kit";
import { pickBackend, type GpuInfo } from "./_kit-sim/backend";
import { PATTERNS, RULES, bounds, flip, parsePattern, parseRule, popCount, rotate, ruleString, soup, toRle, type Pattern, type Rule } from "./_kit-sim/life-core";
import { createLife, maxSide, type LifeEngine, type LifeLook } from "./_kit-sim/life-engines";
import { useSimLoop } from "./_kit-sim/loop";
import { useSceneFromHash } from "./_kit-sim/scene-url";
import { SimShell, type SimBackend } from "./_kit-sim/SimShell";
import { Sparkline } from "./_kit-sim/Sparkline";
import { useSimTheme } from "./_kit-sim/theme";
import { View2D, useSimPointer } from "./_kit-sim/view";

type Tool = "draw" | "erase" | "stamp" | "pan";
type Scene = { v: 1; rule: string; w: number; h: number; wrap: boolean; x: number; y: number; rle: string };

const SIZES = [128, 256, 512, 1024, 2048, 4096];
const LIFE_SPEEDS = [0.25, 0.5, 1, 2, 4, 8, 16] as const;
const PAT_BY_ID = new Map(PATTERNS.map((p) => [p.id, p]));

function PatternThumb({ p }: { p: Pattern }) {
  const pad = 1;
  const W = p.w + pad * 2,
    H = p.h + pad * 2;
  const S = Math.max(W, H);
  const rects: string[] = [];
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (p.cells[y * p.w + x]) rects.push(`M${x + pad + (S - W) / 2} ${y + pad + (S - H) / 2}h1v1h-1z`);
  return (
    <svg viewBox={`0 0 ${S} ${S}`} className="absolute inset-0 h-full w-full p-1.5" aria-hidden="true" shapeRendering="crispEdges">
      <path d={rects.join("")} className="fill-text-primary" />
    </svg>
  );
}

export default function GameOfLife({ t, c }: ToolProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const engine = useRef<LifeEngine | null>(null);
  const view = useRef(new View2D({ minScale: 0.02, maxScale: 64 }));
  const css = useRef({ w: 1, h: 1, dpr: 1 });
  const gpuRef = useRef<GpuInfo | null>(null);
  const [backend, setBackend] = useState<SimBackend>(null);
  const [maxGrid, setMaxGrid] = useState(1024);

  const [ruleText, setRuleText] = useState("B3/S23");
  const rule = useMemo<Rule | null>(() => parseRule(ruleText), [ruleText]);
  const [size, setSize] = useState(512);
  const [wrap, setWrap] = useState(true);
  const [trails, setTrails] = useState(true);
  const [gridLines, setGridLines] = useState(true);
  const [tool, setTool] = useState<Tool>("draw");
  const [brush, setBrush] = useState(1);
  const [density, setDensity] = useState(0.25);
  const [keep, setKeep] = useState(false);
  const [patId, setPatId] = useState<string | null>(null);
  const [stampPat, setStampPat] = useState<Pattern | null>(null);
  const [hud, setHud] = useState({ gen: 0, pop: 0 as number | null });
  const [hist, setHist] = useState<number[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [rleIn, setRleIn] = useState("");
  const [rleErr, setRleErr] = useState<string | null>(null);
  const [rleOut, setRleOut] = useState("");
  const [ready, setReady] = useState(false);

  const gen = useRef(0);
  const pending = useRef(0);
  const histRef = useRef<number[]>([]);
  const initial = useRef<Promise<Uint8Array> | null>(null);
  const hudAt = useRef(0);
  const hover = useRef<{ x: number; y: number } | null>(null);
  const urlPattern = useRef<string | null>(null);
  const sceneRef = useRef<Scene | null>(null);

  const th = useSimTheme();
  const look = useRef<LifeLook>({ alive: [0, 0, 0], dead: [255, 255, 255], outside: [240, 240, 240], grid: [220, 220, 220], trail: [0, 0, 0], trails: true, gridLines: true });
  look.current = {
    alive: th.dark ? th.brand : th.brand,
    dead: th.card,
    outside: th.bg,
    grid: th.dark ? [Math.min(255, th.card[0] + 22), Math.min(255, th.card[1] + 22), Math.min(255, th.card[2] + 22)] : [Math.max(0, th.card[0] - 20), Math.max(0, th.card[1] - 20), Math.max(0, th.card[2] - 20)],
    trail: th.brand,
    trails,
    gridLines,
  };

  useUrlState({
    rule: { value: ruleText, set: setRuleText, default: "B3/S23", maxLen: 40 },
    size: { value: size, set: (v: number) => SIZES.includes(v) && setSize(v), default: 512 },
    wrap: { value: wrap, set: setWrap, default: true },
    pattern: { value: patId ?? "", set: (v: string) => (urlPattern.current = v), default: "" },
  });

  const hash = useSceneFromHash<Scene>((s) => {
    if (s && s.v === 1 && typeof s.rle === "string") sceneRef.current = s;
  });

  /* ---------------- engine lifecycle */

  const fitAll = useCallback(() => {
    const e = engine.current;
    if (!e) return;
    view.current.fit(0, 0, e.w, e.h, css.current.w, css.current.h, 8);
    view.current.minScale = Math.min(view.current.scale / 2, 0.5);
  }, []);

  const resetCounters = useCallback(() => {
    gen.current = 0;
    histRef.current = [];
    initial.current = null;
    setHist([]);
    setHud({ gen: 0, pop: engine.current?.population() ?? 0 });
  }, []);

  const loop = useSimLoop({
    dt: 1 / 30,
    maxSteps: 8,
    onStep: () => {
      pending.current++;
    },
    onRender: () => {
      const e = engine.current;
      if (!e) return;
      const n = pending.current;
      pending.current = 0;
      if (n > 0) {
        if (gen.current === 0) initial.current = e.read();
        e.step(n);
        gen.current += n;
      }
      e.render({ ...view.current, cw: css.current.w, ch: css.current.h, dpr: css.current.dpr }, look.current);
      const now = performance.now();
      if (now - hudAt.current > 120) {
        hudAt.current = now;
        const pop = e.population();
        if (n > 0 && pop != null) {
          histRef.current.push(pop);
          if (histRef.current.length > 400) histRef.current.splice(0, histRef.current.length - 400);
          setHist(histRef.current.slice());
        }
        setHud({ gen: gen.current, pop });
      }
    },
  });

  const loadCells = useCallback(
    (cells: Uint8Array) => {
      engine.current?.load(cells);
      resetCounters();
      loop.invalidate();
    },
    [loop.invalidate, resetCounters],
  );

  /** Make a fresh engine of side `side`, carrying over the old cells centred. */
  const build = useCallback(
    async (side: number, carry: boolean) => {
      const cv = canvasRef.current;
      if (!cv || !backend) return;
      const old = engine.current;
      let cells: Uint8Array | null = null;
      if (old && carry) {
        const prev = await old.read();
        cells = new Uint8Array(side * side);
        const ox = Math.floor((side - old.w) / 2),
          oy = Math.floor((side - old.h) / 2);
        for (let y = 0; y < old.h; y++) {
          const ty = y + oy;
          if (ty < 0 || ty >= side) continue;
          for (let x = 0; x < old.w; x++) {
            const tx = x + ox;
            if (tx >= 0 && tx < side && prev[y * old.w + x]) cells[ty * side + tx] = 1;
          }
        }
      }
      old?.destroy();
      const e = createLife(backend.kind, cv, gpuRef.current, side, side);
      engine.current = e;
      if (rule) e.setRule(rule);
      e.setWrap(wrap);
      if (cells) e.load(cells);
      fitAll();
      loop.invalidate();
      return e;
    },
    [backend, rule, wrap, fitAll, loop.invalidate],
  );

  // pick the backend once
  useEffect(() => {
    let live = true;
    pickBackend(["webgpu", "webgl2", "cpu"]).then((b) => {
      if (!live) return;
      gpuRef.current = b.gpu;
      const m = maxSide(b.kind, b.gpu);
      setMaxGrid(m);
      setBackend({ kind: b.kind, why: b.why });
    });
    return () => {
      live = false;
    };
  }, []);

  /** Place a pattern: optionally clear first, centre it in the grid, zoom to it. */
  const placePattern = useCallback(
    (p: Pattern, opts: { clear: boolean; fit: boolean }) => {
      const e = engine.current;
      if (!e) return;
      if (opts.clear) e.load(new Uint8Array(e.w * e.h));
      const x = Math.floor((e.w - p.w) / 2),
        y = Math.floor((e.h - p.h) / 2);
      e.stamp(x, y, p.w, p.h, p.cells);
      if (opts.clear) resetCounters();
      if (opts.fit) {
        const m = Math.max(p.w, p.h) * 0.6 + 8;
        view.current.fit(x - m, y - m, x + p.w + m, y + p.h + m, css.current.w, css.current.h, 8);
        view.current.scale = Math.min(view.current.scale, 24);
      }
      loop.invalidate();
    },
    [loop.invalidate, resetCounters],
  );

  // first engine: after the backend, the canvas size and the hash are known
  useEffect(() => {
    if (!backend || !hash.checked || ready) return;
    const s = sceneRef.current;
    const side = Math.min(maxGrid, s ? Math.max(s.w, s.h) : backend.kind === "cpu" ? Math.min(size, 256) : size);
    if (side !== size) setSize(side);
    build(side, false).then((e) => {
      if (!e) return;
      setReady(true);
      if (s) {
        const r = parseRule(s.rule);
        if (r) {
          setRuleText(ruleString(r));
          e.setRule(r);
        }
        setWrap(!!s.wrap);
        e.setWrap(!!s.wrap);
        const p = parsePattern(s.rle);
        if (p) e.stamp(s.x, s.y, p.w, p.h, p.cells);
        resetCounters();
        fitAll();
        return;
      }
      const up = urlPattern.current && PAT_BY_ID.get(urlPattern.current);
      if (up) {
        const p = parsePattern(up.rle);
        if (p) {
          setPatId(up.id);
          if (up.rule) setRuleText(up.rule);
          placePattern(p, { clear: true, fit: true });
          return;
        }
      }
      e.load(soup(e.w, e.h, 0.25, (Math.random() * 2 ** 31) | 0));
      resetCounters();
      fitAll();
    });
    // first build only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend, hash.checked, maxGrid]);

  const invalidate = loop.invalidate;
  useEffect(() => {
    if (rule) engine.current?.setRule(rule);
    invalidate();
  }, [rule, invalidate]);
  useEffect(() => {
    engine.current?.setWrap(wrap);
    invalidate();
  }, [wrap, invalidate]);
  useEffect(() => invalidate(), [trails, gridLines, th, invalidate]);
  useEffect(() => () => engine.current?.destroy(), []);

  const changeSize = (side: number) => {
    setSize(side);
    if (ready) build(side, true).then(() => resetCounters());
  };

  /* ---------------- overlay (brush / stamp ghost) */

  const drawOverlay = useCallback(() => {
    const cv = overlayRef.current,
      e = engine.current;
    if (!cv || !e) return;
    const g = cv.getContext("2d")!;
    const { w, h, dpr } = css.current;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const hv = hover.current;
    if (!hv || tool === "pan") return;
    const v = view.current;
    const [wx, wy] = v.toWorld(hv.x, hv.y, w, h);
    g.lineWidth = 1.5;
    g.strokeStyle = `rgb(${th.text.join(" ")} / 0.7)`;
    if (tool === "stamp" && stampPat) {
      const x0 = Math.floor(wx - stampPat.w / 2),
        y0 = Math.floor(wy - stampPat.h / 2);
      g.fillStyle = `rgb(${th.brand.join(" ")} / 0.45)`;
      for (let y = 0; y < stampPat.h; y++)
        for (let x = 0; x < stampPat.w; x++)
          if (stampPat.cells[y * stampPat.w + x]) {
            const [sx, sy] = v.toScreen(x0 + x, y0 + y, w, h);
            g.fillRect(sx, sy, Math.max(1, v.scale), Math.max(1, v.scale));
          }
      const [ax, ay] = v.toScreen(x0, y0, w, h);
      g.strokeRect(ax, ay, stampPat.w * v.scale, stampPat.h * v.scale);
      return;
    }
    const r = Math.max(0.5, brush) * v.scale;
    g.beginPath();
    g.arc(hv.x, hv.y, Math.max(3, r), 0, Math.PI * 2);
    g.stroke();
  }, [tool, stampPat, brush, th]);

  useEffect(() => drawOverlay(), [drawOverlay]);

  /* ---------------- pointer */

  const last = useRef<[number, number] | null>(null);
  const cellAt = (x: number, y: number) => view.current.toWorld(x, y, css.current.w, css.current.h);
  const paintTo = (x: number, y: number) => {
    const e = engine.current;
    if (!e) return;
    const [wx, wy] = cellAt(x, y);
    const [lx, ly] = last.current ?? [wx, wy];
    e.paint(lx, ly, wx, wy, Math.max(0.5, brush), tool === "erase" ? 0 : 1);
    last.current = [wx, wy];
    loop.invalidate();
  };
  useSimPointer(canvasRef, {
    view: view.current,
    panMode: tool === "pan",
    onView: () => {
      loop.invalidate();
      drawOverlay();
    },
    onDown: (p) => {
      const e = engine.current;
      if (!e) return;
      if (tool === "stamp" && stampPat) {
        const [wx, wy] = cellAt(p.x, p.y);
        e.stamp(Math.floor(wx - stampPat.w / 2), Math.floor(wy - stampPat.h / 2), stampPat.w, stampPat.h, stampPat.cells);
        loop.invalidate();
        return;
      }
      last.current = null;
      paintTo(p.x, p.y);
    },
    onMove: (p) => {
      if (tool === "draw" || tool === "erase") paintTo(p.x, p.y);
    },
    onUp: () => {
      last.current = null;
    },
    onHover: (p) => {
      hover.current = p;
      drawOverlay();
    },
  });

  /* ---------------- actions */

  const pickPattern = (id: string) => {
    const def = PAT_BY_ID.get(id);
    const p = def && parsePattern(def.rle);
    if (!p) return;
    setPatId(id);
    if (def.rule) setRuleText(def.rule);
    placePattern(p, { clear: !keep, fit: !keep });
    setStampPat(p);
    setTool("stamp");
  };

  const random = () => {
    const e = engine.current;
    if (!e) return;
    setPatId(null);
    loadCells(soup(e.w, e.h, density, (Math.random() * 2 ** 31) | 0));
  };
  const clear = () => {
    const e = engine.current;
    if (!e) return;
    setPatId(null);
    loadCells(new Uint8Array(e.w * e.h));
  };
  const reset = async () => {
    const snap = initial.current;
    if (!snap) return;
    const cells = await snap;
    engine.current?.load(cells);
    gen.current = 0;
    histRef.current = [];
    setHist([]);
    setHud({ gen: 0, pop: popCount(cells) });
    initial.current = null;
    loop.invalidate();
  };

  const importRle = (text: string) => {
    setRleErr(null);
    const p = parsePattern(text);
    if (!p || !popCount(p.cells)) return setRleErr(t.rleBad);
    const e = engine.current;
    if (!e) return;
    if (p.w > e.w || p.h > e.h) {
      const need = SIZES.find((s) => s >= Math.max(p.w, p.h) + 16 && s <= maxGrid);
      if (!need) return setRleErr(fmt(t.rleTooBig, { w: p.w, h: p.h, max: maxGrid }));
      setSize(need);
      build(need, false).then(() => {
        if (p.rule && parseRule(p.rule)) setRuleText(ruleString(parseRule(p.rule)!));
        placePattern(p, { clear: true, fit: true });
        setStampPat(p);
      });
      return;
    }
    if (p.rule && parseRule(p.rule)) setRuleText(ruleString(parseRule(p.rule)!));
    setPatId(null);
    placePattern(p, { clear: !keep, fit: !keep });
    setStampPat(p);
    setNotice(p.name ? fmt(t.loadedNamed, { name: p.name }) : t.loaded);
  };

  const exportRle = async () => {
    const e = engine.current;
    if (!e || !rule) return;
    const cells = await e.read();
    setRleOut(toRle(cells, e.w, e.h, ruleString(rule)));
  };

  // Share: the scene is the RLE of the live cells (read from the engine when the user asks).
  const getScene = useCallback(async (): Promise<Scene | null> => {
    const e = engine.current;
    if (!e || !rule) return null;
    const cells = await e.read();
    const b = bounds(cells, e.w, e.h);
    const body = toRle(cells, e.w, e.h, ruleString(rule)).split("\n").slice(2).join("\n");
    return { v: 1, rule: ruleString(rule), w: e.w, h: e.h, wrap, x: b?.x0 ?? 0, y: b?.y0 ?? 0, rle: body };
  }, [rule, wrap]);

  /** Draw synchronously (snapshots read the canvas right after). */
  const renderNow = () => engine.current?.render({ ...view.current, cw: css.current.w, ch: css.current.h, dpr: css.current.dpr }, look.current);

  const onKey = (e: React.KeyboardEvent) => {
    const k = e.key.toLowerCase();
    const map: Record<string, Tool> = { d: "draw", e: "erase", h: "pan", s: "stamp" };
    if (map[k] && (k !== "s" || stampPat)) {
      setTool(map[k]);
      return true;
    }
    if (k === "r" && stampPat) {
      setStampPat(rotate(stampPat));
      return true;
    }
    if (k === "f" && stampPat) {
      setStampPat(flip(stampPat));
      return true;
    }
    if (k === "0") {
      fitAll();
      loop.invalidate();
      return true;
    }
    if (k === "+" || k === "=" || k === "-") {
      view.current.zoomAt(css.current.w / 2, css.current.h / 2, k === "-" ? 1 / 1.25 : 1.25, css.current.w, css.current.h);
      loop.invalidate();
      return true;
    }
    return false;
  };

  const groups = [
    ["ships", t.gShips],
    ["guns", t.gGuns],
    ["osc", t.gOsc],
    ["meth", t.gMeth],
    ["still", t.gStill],
  ] as const;
  const parsed = useMemo(() => new Map(PATTERNS.map((p) => [p.id, parsePattern(p.rle)!])), []);
  const sizeOptions = SIZES.filter((s) => s <= maxGrid).map((s) => ({ value: s, label: `${s}` }));
  const ruleChip = RULES.find((r) => rule && ruleString(parseRule(r.rule)!) === ruleString(rule))?.id ?? null;

  const inspector = (
    <>
      <InspectorSection label={t.patterns}>
        <div className="space-y-3">
          {groups.map(([g, label]) => (
            <div key={g} className="space-y-1.5">
              <div className="text-xs font-medium text-text-secondary">{label}</div>
              <PresetGallery
                label={label}
                columns={4}
                captions
                value={patId}
                onPick={pickPattern}
                items={PATTERNS.filter((p) => p.group === g).map((p) => ({ value: p.id, label: t[`p_${p.id}`] ?? p.id, preview: <PatternThumb p={parsed.get(p.id)!} /> }))}
              />
            </div>
          ))}
          <Check label={t.keep} v={keep} set={setKeep} />
          {stampPat && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => setStampPat(rotate(stampPat))}>
                {t.rotate}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setStampPat(flip(stampPat))}>
                {t.flip}
              </Button>
            </div>
          )}
        </div>
      </InspectorSection>

      <InspectorSection label={t.ruleSec}>
        <div className="space-y-3">
          <ChipGroup label={t.ruleSec} size="sm" value={ruleChip} onChange={(id) => setRuleText(RULES.find((r) => r.id === id)!.rule)} options={RULES.map((r) => ({ value: r.id, label: t[`r_${r.id}`] ?? r.id, title: r.rule }))} />
          <Input label={t.ruleCustom} value={ruleText} onChange={(e) => setRuleText(e.target.value)} dir="ltr" spellCheck={false} error={rule ? undefined : t.ruleBad} />
        </div>
      </InspectorSection>

      <InspectorSection label={t.gridSec}>
        <div className="space-y-3">
          <ChipGroup label={t.gridSize} showLabel size="sm" value={size} onChange={changeSize} options={sizeOptions} />
          {backend?.kind === "cpu" && <p className="text-xs text-text-tertiary">{t.cpuLimit}</p>}
          <Check label={t.wrap} v={wrap} set={setWrap} />
          <ValueSlider label={t.density} min={0.05} max={0.6} step={0.01} value={density} onChange={setDensity} format={(v) => `${Math.round(v * 100)}%`} />
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="sm" onClick={random}>
              <Shuffle size={14} aria-hidden="true" />
              {t.random}
            </Button>
            <Button variant="secondary" size="sm" onClick={clear}>
              <Trash2 size={14} aria-hidden="true" />
              {c.clear}
            </Button>
          </div>
        </div>
      </InspectorSection>

      <InspectorSection label={t.drawSec}>
        <div className="space-y-3">
          <ValueSlider label={t.brush} min={0.5} max={20} step={0.5} value={brush} onChange={setBrush} format={(v) => fmt(t.cells, { n: v * 2 })} />
          <Check label={t.trails} v={trails} set={setTrails} />
          <Check label={t.gridLines} v={gridLines} set={setGridLines} />
        </div>
      </InspectorSection>

      <InspectorSection label={t.popSec}>
        <Sparkline values={hist} label={t.popGraph} empty={t.popEmpty} />
      </InspectorSection>

      <Disclosure summary={t.rleSec}>
        <div className="space-y-3 p-3">
          <Field label={t.rleImport} hint={t.rleHint}>
            <Textarea value={rleIn} onChange={(e) => setRleIn(e.target.value)} rows={4} dir="ltr" spellCheck={false} className="font-mono text-xs" placeholder="x = 3, y = 3, rule = B3/S23&#10;bo$2bo$3o!" />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="sm" onClick={() => importRle(rleIn)} disabled={!rleIn.trim()}>
              {t.rleLoad}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".rle,.cells,.txt"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) {
                  const txt = await f.text();
                  setRleIn(txt);
                  importRle(txt);
                }
                e.target.value = "";
              }}
            />
            <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
              <Upload size={14} aria-hidden="true" />
              {t.rleFile}
            </Button>
          </div>
          <ErrorText msg={rleErr ?? undefined} />
          <div className="border-t border-border pt-3">
            <Button variant="secondary" size="sm" onClick={exportRle}>
              {t.rleExport}
            </Button>
          </div>
          {rleOut && (
            <div className="space-y-2">
              <pre className="code-field max-h-40 overflow-auto whitespace-pre-wrap break-all text-xs" dir="ltr">
                {rleOut}
              </pre>
              <div className="flex gap-2">
                <CopyButton text={rleOut} c={c} />
                <Button variant="secondary" size="sm" onClick={() => download(rleOut, "life-pattern.rle")}>
                  {c.download}
                </Button>
              </div>
            </div>
          )}
        </div>
      </Disclosure>
    </>
  );

  const tools = (
    <>
      <ToolbarButton label={t.toolDraw} shortcut="D" active={tool === "draw"} onClick={() => setTool("draw")}>
        <PenLine />
      </ToolbarButton>
      <ToolbarButton label={t.toolErase} shortcut="E" active={tool === "erase"} onClick={() => setTool("erase")}>
        <Eraser />
      </ToolbarButton>
      {stampPat && (
        <ToolbarButton label={t.toolStamp} shortcut="S" active={tool === "stamp"} onClick={() => setTool("stamp")}>
          <Stamp />
        </ToolbarButton>
      )}
      <ToolbarButton label={t.toolPan} shortcut="H" active={tool === "pan"} onClick={() => setTool("pan")}>
        <Hand />
      </ToolbarButton>
      <ToolbarButton
        label={t.fit}
        shortcut="0"
        onClick={() => {
          fitAll();
          loop.invalidate();
        }}
      >
        <Maximize />
      </ToolbarButton>
    </>
  );

  const hudNode = (
    <span className="rounded-lg bg-surface-card/90 px-2 py-1 text-[11px] tabular-nums text-text-secondary shadow-xs backdrop-blur" aria-live="off">
      {fmt(t.hud, { g: hud.gen.toLocaleString(), p: hud.pop == null ? "-" : hud.pop.toLocaleString() })}
    </span>
  );

  return (
    <SimShell
      t={t}
      loop={loop}
      backend={backend}
      canvasRef={canvasRef}
      maxDpr={2}
      fileBase="game-of-life"
      canvasLabel={t.canvasLabel}
      inspector={inspector}
      tools={tools}
      hud={hudNode}
      speeds={LIFE_SPEEDS}
      cursor={tool === "pan" ? "cursor-grab" : "cursor-crosshair"}
      onReset={reset}
      getScene={getScene}
      redraw={renderNow}
      footHint={t.footHint}
      notice={notice}
      onKey={onKey}
      onResize={(w, h, dpr) => {
        const first = css.current.w <= 1;
        css.current = { w, h, dpr };
        const ov = overlayRef.current;
        if (ov) {
          ov.width = Math.round(w * dpr);
          ov.height = Math.round(h * dpr);
        }
        if (first) fitAll();
        drawOverlay();
      }}
      overlay={<canvas ref={overlayRef} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />}
    />
  );
}
