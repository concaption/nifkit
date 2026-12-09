"use client";
// Falling sand: a cellular particle sandbox with its own element rules (sand, water, stone, wood, fire, smoke,
// oil, plant, acid, lava, steam, ice, gunpowder, salt). Brush sizes, spray, starter scenes, save and open
// scene files, share links, PNG and video capture. Everything runs locally.
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, ChipGrid, ChipGroup, ErrorText, InspectorSection, ToolbarButton, ValueSlider, download, fmt, useUrlState, type ToolProps } from "./kit";
import { Eraser, PenLine, Trash2, Upload } from "./_kit-sim/icons";
import { useSimLoop } from "./_kit-sim/loop";
import { useSceneFromHash } from "./_kit-sim/scene-url";
import { useSimPointer } from "./_kit-sim/view";
import { ELEMENTS, EMPTY, MAX_SIDE, SandWorld, buildPalette, renderSand, sandScene, starter, worldFromSandScene, type SandScene, type StarterId } from "./_kit-sim/sand";
import { SimShell, type SimBackend } from "./_kit-sim/SimShell";
import { css, useSimTheme } from "./_kit-sim/theme";

type Tool = "draw" | "erase";
const WIDTHS = [160, 240, 320, 480] as const;
const STARTERS: StarterId[] = ["empty", "beach", "volcano", "bonfire", "hourglass"];
const KEYS = "1234567890";

export default function FallingSand({ t }: ToolProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const world = useRef<SandWorld | null>(null);
  const off = useRef<{ cv: HTMLCanvasElement; img: ImageData; px: Uint32Array } | null>(null);
  const layout = useRef({ ox: 0, oy: 0, cell: 1 });
  const size = useRef({ w: 1, h: 1, dpr: 1 });
  const th = useSimTheme();
  const palette = useRef<Uint32Array>(buildPalette(th.card, th.dark));

  const [backend] = useState<SimBackend>({ kind: "cpu", why: "auto" });
  const [sized, setSized] = useState(false);
  const [gridW, setGridW] = useState<number>(240);
  const [element, setElement] = useState<number>(ELEMENTS[0].id);
  const [tool, setTool] = useState<Tool>("draw");
  const [brush, setBrush] = useState(4);
  const [overwrite, setOverwrite] = useState(false);
  const [spray, setSpray] = useState(true);
  const [count, setCount] = useState(0);
  const [scene, setScene] = useState<StarterId | null>("beach");
  const [fileErr, setFileErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const shared = useRef<SandScene | null>(null);
  const countAt = useRef(0);
  const last = useRef<[number, number] | null>(null);
  const hover = useRef<[number, number] | null>(null);

  useUrlState({
    size: { value: gridW, set: (v: number) => WIDTHS.includes(v as (typeof WIDTHS)[number]) && setGridW(v), default: 240 },
  });
  const hash = useSceneFromHash<SandScene>((s) => {
    if (s && s.v === 1) shared.current = s;
  });

  useEffect(() => {
    palette.current = buildPalette(th.card, th.dark);
  }, [th]);

  const ensureOff = (w: number, h: number) => {
    if (off.current && off.current.img.width === w && off.current.img.height === h) return off.current;
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const img = new ImageData(w, h);
    off.current = { cv, img, px: new Uint32Array(img.data.buffer) };
    return off.current;
  };

  const draw = useCallback(() => {
    const cv = canvasRef.current,
      wd = world.current;
    if (!cv || !wd) return;
    const g = cv.getContext("2d")!;
    const { w: W, h: H, dpr } = size.current;
    const o = ensureOff(wd.w, wd.h);
    renderSand(wd, o.px, palette.current);
    o.cv.getContext("2d")!.putImageData(o.img, 0, 0);
    const cell = Math.min(W / wd.w, H / wd.h);
    const ox = (W - wd.w * cell) / 2,
      oy = (H - wd.h * cell) / 2;
    layout.current = { ox, oy, cell };
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = css(th.muted, 0.18);
    g.fillRect(0, 0, W, H);
    g.imageSmoothingEnabled = false;
    g.drawImage(o.cv, ox, oy, wd.w * cell, wd.h * cell);
    g.strokeStyle = css(th.border);
    g.lineWidth = 1;
    g.strokeRect(ox - 0.5, oy - 0.5, wd.w * cell + 1, wd.h * cell + 1);
    const hv = hover.current;
    if (hv) {
      g.strokeStyle = css(th.text, 0.5);
      g.setLineDash([3, 3]);
      g.beginPath();
      g.arc(ox + hv[0] * cell, oy + hv[1] * cell, Math.max(1, brush) * cell, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
    }
  }, [th, brush]);

  const loop = useSimLoop({
    dt: 1 / 60,
    maxSteps: 3,
    onStep: () => world.current?.step(),
    onRender: () => {
      draw();
      const now = performance.now();
      if (world.current && now - countAt.current > 400) {
        countAt.current = now;
        setCount(world.current.count());
      }
    },
  });
  const invalidate = loop.invalidate;
  useEffect(() => invalidate(), [draw, invalidate]);

  /** Grid height follows the canvas shape so the sandbox fills the view. */
  const gridFor = useCallback((w: number) => {
    const { w: W, h: H } = size.current;
    const aspect = Math.min(1.6, Math.max(0.45, H / Math.max(1, W)));
    return [w, Math.min(MAX_SIDE, Math.round(w * aspect))] as const;
  }, []);

  const startScene = useCallback(
    (id: StarterId, w = gridW) => {
      const [gw, gh] = gridFor(w);
      const wd = new SandWorld(gw, gh, 1 + Math.floor(Math.random() * 1e9));
      starter(wd, id);
      world.current = wd;
      setScene(id);
      invalidate();
    },
    [gridW, gridFor, invalidate],
  );

  // first world: a shared scene from the link, else the default starter
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !hash.checked || !sized) return;
    started.current = true;
    const s = shared.current;
    const wd = s ? worldFromSandScene(s) : null;
    if (wd) {
      world.current = wd;
      setScene(null);
      invalidate();
    } else startScene("beach");
  }, [hash.checked, sized, startScene, invalidate]);

  const changeSize = (w: number) => {
    setGridW(w);
    const old = world.current;
    if (!old) return;
    const [gw, gh] = gridFor(w);
    // scale content by resampling into the new grid so the scene keeps its layout
    const nw = new SandWorld(gw, gh);
    for (let y = 0; y < gh; y++)
      for (let x = 0; x < gw; x++) {
        const sx = Math.floor((x * old.w) / gw),
          sy = Math.floor((y * old.h) / gh);
        const e = old.t[sy * old.w + sx];
        if (e) nw.set(y * gw + x, e);
      }
    world.current = nw;
    invalidate();
  };

  /* ---------------------------------------------------------------- painting */

  const toCell = (x: number, y: number): [number, number] => {
    const { ox, oy, cell } = layout.current;
    return [(x - ox) / cell, (y - oy) / cell];
  };
  const paintTo = (x: number, y: number, erase: boolean) => {
    const wd = world.current;
    if (!wd) return;
    const [cx, cy] = toCell(x, y);
    const [lx, ly] = last.current ?? [cx, cy];
    const e = erase ? EMPTY : element;
    const info = ELEMENTS.find((q) => q.id === e);
    const dens = !erase && spray && info && info.kind !== "static" ? 0.45 : 1;
    wd.paint(lx, ly, cx, cy, Math.max(0.5, brush), e, overwrite, dens);
    last.current = [cx, cy];
    setScene(null);
    invalidate();
  };

  const erasing = useRef(false);
  useSimPointer(canvasRef, {
    onDown: (p) => {
      erasing.current = tool === "erase" || p.button === 2;
      last.current = null;
      paintTo(p.x, p.y, erasing.current);
    },
    onMove: (p) => paintTo(p.x, p.y, erasing.current),
    onUp: () => {
      last.current = null;
    },
    onHover: (p) => {
      hover.current = p ? toCell(p.x, p.y) : null;
      invalidate();
    },
  });

  /* ---------------------------------------------------------------- files */

  const saveFile = () => {
    if (!world.current) return;
    download(new Blob([JSON.stringify(sandScene(world.current))], { type: "application/json" }), "falling-sand-scene.json");
  };
  const openFile = async (f: File | undefined) => {
    setFileErr(null);
    if (!f) return;
    try {
      const wd = worldFromSandScene(JSON.parse(await f.text()));
      if (!wd) throw new Error("bad");
      world.current = wd;
      setGridW(WIDTHS.reduce((a, b) => (Math.abs(b - wd.w) < Math.abs(a - wd.w) ? b : a)));
      setScene(null);
      invalidate();
    } catch {
      setFileErr(t.fileBad);
    }
  };

  /* ---------------------------------------------------------------- UI */

  const elName = (id: number) => t[`el_${ELEMENTS.find((e) => e.id === id)?.key ?? "sand"}`];
  const swatch = (id: number) => {
    const c = ELEMENTS.find((e) => e.id === id)!.color;
    return `rgb(${c[0]} ${c[1]} ${c[2]})`;
  };

  const inspector = (
    <>
      <InspectorSection label={t.elementsSec}>
        <div className="space-y-2">
          <ChipGrid
            label={t.elements}
            columns={2}
            size="compact"
            value={tool === "erase" ? null : element}
            onChange={(v) => {
              setElement(v);
              setTool("draw");
            }}
            options={ELEMENTS.map((e, k) => ({ value: e.id, label: elName(e.id), swatch: swatch(e.id), title: k < KEYS.length ? `${elName(e.id)} (${KEYS[k]})` : elName(e.id) }))}
          />
          <p className="text-xs text-text-tertiary">{t[`el_${ELEMENTS.find((e) => e.id === element)?.key}_hint`]}</p>
        </div>
      </InspectorSection>
      <InspectorSection label={t.brushSec}>
        <div className="space-y-3">
          <ValueSlider label={t.brush} min={0.5} max={24} step={0.5} value={brush} onChange={setBrush} format={(v) => fmt(t.cells, { n: Math.round(v * 2) })} />
          <Check label={t.spray} v={spray} set={setSpray} />
          <Check label={t.overwrite} v={overwrite} set={setOverwrite} />
          <p className="text-xs text-text-tertiary">{t.brushHint}</p>
        </div>
      </InspectorSection>
      <InspectorSection label={t.sceneSec}>
        <div className="space-y-3">
          <ChipGroup label={t.starters} showLabel size="sm" value={scene ?? ("" as StarterId)} onChange={(id) => startScene(id)} options={STARTERS.map((id) => ({ value: id, label: t[`st_${id}`] }))} />
          <ChipGroup label={t.gridSize} showLabel size="sm" value={gridW} onChange={changeSize} options={WIDTHS.map((w) => ({ value: w, label: fmt(t.gridW, { n: w }) }))} />
          {world.current && <p className="text-xs text-text-tertiary">{fmt(t.gridNow, { w: world.current.w, h: world.current.h })}</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={saveFile}>
              {t.saveScene}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
              <Upload size={14} aria-hidden="true" />
              {t.openScene}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                world.current?.clear();
                setScene("empty");
                invalidate();
              }}
            >
              <Trash2 size={14} aria-hidden="true" />
              {t.clear}
            </Button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              openFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {fileErr && <ErrorText msg={fileErr} />}
          <p className="text-xs text-text-tertiary">{t.sceneHint}</p>
        </div>
      </InspectorSection>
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
    </>
  );

  const onKey = (e: React.KeyboardEvent) => {
    const k = e.key.toLowerCase();
    const n = KEYS.indexOf(k);
    if (n >= 0 && n < ELEMENTS.length) {
      setElement(ELEMENTS[n].id);
      setTool("draw");
      return true;
    }
    if (k === "d" || k === "e") {
      setTool(k === "d" ? "draw" : "erase");
      return true;
    }
    if (k === "[" || k === "]") {
      setBrush((b) => Math.min(24, Math.max(0.5, b + (k === "]" ? 1 : -1))));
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
      fileBase="falling-sand"
      canvasLabel={t.canvasLabel}
      inspector={inspector}
      tools={tools}
      onKey={onKey}
      hud={
        <span className="rounded-lg bg-surface-card/90 px-2 py-1 text-[11px] tabular-nums text-text-secondary shadow-xs backdrop-blur">
          {fmt(t.hud, { n: count.toLocaleString(), e: tool === "erase" ? t.toolErase : elName(element) })}
        </span>
      }
      onReset={() => (scene ? startScene(scene) : (world.current?.clear(), invalidate()))}
      getScene={() => (world.current ? sandScene(world.current) : null)}
      redraw={draw}
      footHint={t.footHint}
      cursor="cursor-crosshair"
      onResize={(w, h, dpr) => {
        const first = size.current.w <= 1;
        size.current = { w, h, dpr };
        if (first) setSized(true);
        draw();
      }}
    />
  );
}
