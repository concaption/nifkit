"use client";
// Animation maker: frame-by-frame drawing with a pressure brush, eraser, bucket fill, shapes, layers, onion skin,
// a frame timeline with holds, loop / ping-pong preview, a background image, and export to GIF, MP4, WebM, a PNG
// sequence or a sprite sheet. Everything runs here; work autosaves to this browser and can be saved as a project file.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Download, Eye, EyeOff, FileImport, ImagePlus, Lock, Move, Pause, Play, Plus, Redo, Save, Trash2, Undo, Unlock, ArrowUp, ArrowDown, Merge } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import {
  CanvasToolbar,
  Check,
  ChipGrid,
  download,
  EditorLayout,
  ErrorText,
  fmt,
  HexField,
  InspectorHint,
  InspectorSection,
  ProgressBar,
  STAGE_CHECKER,
  SwatchRow,
  ToolbarButton,
  ToolbarDivider,
  ValueSlider,
  type ToolProps,
} from "./kit";
import { DEFAULT_BRUSH, eventPoints, paintStroke, strokeBounds, clampRect, type Rect, type StrokePoint } from "./_kit-canvas/brush";
import { dilateMask, floodMask, hexToRgba, maskToPixels } from "./_kit-canvas/fill";
import { History, type Command } from "./_kit-canvas/history";
import { moveItem, newLayer, tinted } from "./_kit-canvas/layers";
import { cloneCanvas, ctxOf, loadImage, newCanvas } from "./_kit-canvas/raster";
import { encodeGif, frameAtTick, playOrder, pngSequenceZip, spriteAtlas, spriteSheet, orderTicks, type LoopMode } from "./_kit-canvas/export";
import { newId } from "./_kit-canvas/idb";
import { prefersReducedMotion } from "./_kit-canvas/site";
import { KcBrush, KcBucket, KcEllipse, KcEraser, KcLine, KcOnion, KcPipette, KcRect } from "./_kit-canvas/icons";
import { Timeline, type TimelineLabels } from "./_kit-canvas/anim/Timeline";
import {
  blankDoc,
  celOf,
  cloneFrame,
  createAutosave,
  drawBackground,
  drawFrameLayers,
  loadAutosave,
  MAX_FRAMES,
  MAX_LAYERS,
  newFrame,
  openProjectZip,
  projectZip,
  renderFrame,
  sampleDoc,
  SIZE_PRESETS,
  type AnimDoc,
  type AnimFrame,
} from "./_kit-canvas/anim/model";

type Tool = "brush" | "eraser" | "fill" | "line" | "rect" | "ellipse" | "picker" | "move";
const TOOL_KEYS: Record<string, Tool> = { b: "brush", e: "eraser", g: "fill", l: "line", r: "rect", o: "ellipse", i: "picker", v: "move" };
const PALETTE = ["#1f2937", "#ffffff", "#ef4444", "#f97316", "#facc15", "#22c55e", "#06b6d4", "#3b82f6", "#8b5cf6", "#ec4899", "#a16207", "#9ca3af"];
const ONION_BEFORE = "#ef4444";
const ONION_AFTER = "#22c55e";

type Snap = { frames: { f: AnimFrame; hold: number; cels: Map<string, HTMLCanvasElement> }[]; layers: AnimDoc["layers"] };
type StrokeState = { tool: Tool; pts: StrokePoint[]; base: HTMLCanvasElement; cel: HTMLCanvasElement; frame: AnimFrame; layerId: string; created: boolean; shift: boolean };

export default function AnimationMaker({ t, c }: ToolProps) {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const docRef = useRef<AnimDoc | null>(null);
  const doc = docRef.current;
  const [cur, setCur] = useState(0);
  const [layerId, setLayerId] = useState("");
  const [tool, setTool] = useState<Tool>("brush");
  const [color, setColor] = useState("#1f2937");
  const [size, setSize] = useState(8);
  const [opacity, setOpacity] = useState(100);
  const [stabilize, setStabilize] = useState(45);
  const [pressure, setPressure] = useState(55);
  const [tolerance, setTolerance] = useState(32);
  const [fillAll, setFillAll] = useState(true);
  const [shapeFill, setShapeFill] = useState(false);
  const [onion, setOnion] = useState(true);
  const [onionBefore, setOnionBefore] = useState(1);
  const [onionAfter, setOnionAfter] = useState(1);
  const [onionAlpha, setOnionAlpha] = useState(30);
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState<"fit" | number>("fit");
  const [fit, setFit] = useState(1);
  const [penSeen, setPenSeen] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState<{ what: string; p: number } | null>(null);
  const [exScale, setExScale] = useState(1);
  const [exTransparent, setExTransparent] = useState(false);
  const [sheetCols, setSheetCols] = useState(0);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "failed" | "idle">("idle");
  const [newSize, setNewSize] = useState<string>("640x480");
  const [confirmNew, setConfirmNew] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);

  const versions = useRef(new Map<string, number>());
  const lookVer = useRef(0);
  const history = useMemo(() => new History(150, 320 * 1024 * 1024, () => bump()), []);
  const autosave = useMemo(() => createAutosave(), []);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const displayRef = useRef<HTMLCanvasElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const armed = useRef(false);
  const stroke = useRef<StrokeState | null>(null);
  const scratchA = useRef<HTMLCanvasElement | null>(null);
  const scratchB = useRef<HTMLCanvasElement | null>(null);
  const playTick = useRef(0);
  const playFrame = useRef(0);
  const raf = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const bgRef = useRef<HTMLInputElement>(null);
  const opacitySnap = useRef<Snap | null>(null);

  const curRef = useRef(cur);
  curRef.current = cur;

  /* ------------------------------------------------------------ helpers */

  const touchFrame = (f: AnimFrame) => versions.current.set(f.id, (versions.current.get(f.id) ?? 0) + 1);
  const touchLook = () => (lookVer.current += 1);

  const scheduleSave = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    setSaveState("saving");
    saveTimer.current = setTimeout(async () => {
      saveTimer.current = null;
      const d = docRef.current;
      if (!d) return;
      const ok = await autosave.save(d);
      setSaveState(ok ? "saved" : "failed");
    }, 1200);
  }, [autosave]);

  const snap = (): Snap => {
    const d = docRef.current!;
    return { frames: d.frames.map((f) => ({ f, hold: f.hold, cels: new Map(f.cels) })), layers: d.layers.map((l) => ({ ...l })) };
  };
  const restore = (s: Snap) => {
    const d = docRef.current!;
    d.frames = s.frames.map(({ f, hold, cels }) => {
      f.hold = hold;
      f.cels = new Map(cels);
      touchFrame(f);
      return f;
    });
    d.layers = s.layers.map((l) => ({ ...l }));
    touchLook();
    autosave.markAllDirty();
    setCur((i) => Math.min(i, d.frames.length - 1));
    setLayerId((id) => (d.layers.some((l) => l.id === id) ? id : d.layers[d.layers.length - 1].id));
    scheduleSave();
  };
  /** Run a structural change (frames, layers, holds) as one undo step. */
  const structural = (label: string, mutate: () => void, before = snap()) => {
    mutate();
    const after = snap();
    history.push({ label, undo: () => restore(before), redo: () => restore(after) });
    touchLook();
    scheduleSave();
    bump();
  };

  const setDoc = (d: AnimDoc, fresh = true) => {
    docRef.current = d;
    versions.current = new Map();
    touchLook();
    history.clear();
    setCur(0);
    setLayerId(d.layers[d.layers.length - 1].id);
    setPlaying(false);
    if (fresh) autosave.markAllDirty();
    bump();
  };

  /* ------------------------------------------------------------ load */

  useEffect(() => {
    let alive = true;
    (async () => {
      const saved = await loadAutosave();
      if (!alive) return;
      if (saved) {
        autosave.seed(saved.doc, saved.cels);
        setDoc(saved.doc, false);
        setSaveState("saved");
      } else setDoc(sampleDoc(t.untitled, [t.layerGround, t.layerBall]));
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save now when the page is hidden.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden" && saveTimer.current && docRef.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
        void autosave.save(docRef.current).then((ok) => setSaveState(ok ? "saved" : "failed"));
      }
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [autosave]);

  /* ------------------------------------------------------------ rendering */

  const frameImage = (f: AnimFrame, into: HTMLCanvasElement) => {
    const d = docRef.current!;
    if (into.width !== d.w || into.height !== d.h) {
      into.width = d.w;
      into.height = d.h;
    }
    const x = into.getContext("2d")!;
    x.clearRect(0, 0, d.w, d.h);
    drawFrameLayers(x, d, f);
    return into;
  };

  const onionRef = useRef({ on: onion, before: onionBefore, after: onionAfter, alpha: onionAlpha });
  onionRef.current = { on: onion, before: onionBefore, after: onionAfter, alpha: onionAlpha };

  const render = useCallback((frameIndex?: number) => {
    const d = docRef.current;
    const cv = displayRef.current;
    if (!d || !cv) return;
    if (cv.width !== d.w || cv.height !== d.h) {
      cv.width = d.w;
      cv.height = d.h;
    }
    const x = cv.getContext("2d")!;
    x.clearRect(0, 0, d.w, d.h);
    drawBackground(x, d);
    const i = frameIndex ?? curRef.current;
    const f = d.frames[i];
    if (!f) return;
    if (frameIndex === undefined && onionRef.current.on) {
      const A = (scratchA.current ??= newCanvas(d.w, d.h));
      const B = (scratchB.current ??= newCanvas(d.w, d.h));
      const o = onionRef.current;
      const draw = (j: number, k: number, n: number, col: string) => {
        const g = d.frames[j];
        if (!g) return;
        x.save();
        x.globalAlpha = (o.alpha / 100) * (1 - ((k - 1) / Math.max(1, n)) * 0.5);
        x.drawImage(tinted(B, frameImage(g, A), d.w, d.h, col), 0, 0);
        x.restore();
      };
      for (let k = o.before; k >= 1; k--) draw(i - k, k, o.before, ONION_BEFORE);
      for (let k = o.after; k >= 1; k--) draw(i + k, k, o.after, ONION_AFTER);
    }
    drawFrameLayers(x, d, f);
  }, []);

  // Redraw on any change while not playing.
  useEffect(() => {
    if (!playing) render();
  });

  // Fit the stage to the canvas area.
  useEffect(() => {
    const el = areaRef.current;
    if (!el || !doc) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const s = Math.min((r.width - 24) / doc.w, (r.height - 72) / doc.h);
      setFit(Math.max(0.05, s));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [doc, doc?.w, doc?.h]);
  const scale = zoom === "fit" ? fit : zoom;

  /* ------------------------------------------------------------ playback */

  useEffect(() => {
    if (!playing || !doc) return;
    const order = playOrder(doc.frames.map((f) => f.hold), doc.loop);
    const total = orderTicks(order);
    const ms = 1000 / doc.fps;
    let last = performance.now();
    let acc = 0;
    playTick.current = 0;
    render(order[0][0]);
    const loop = (now: number) => {
      acc += now - last;
      last = now;
      let changed = false;
      while (acc >= ms) {
        acc -= ms;
        playTick.current++;
        changed = true;
      }
      if (doc.loop === "once" && playTick.current >= total) {
        setPlaying(false);
        return;
      }
      if (changed) {
        const fi = frameAtTick(order, playTick.current);
        if (fi !== playFrame.current) {
          playFrame.current = fi;
          render(fi);
        }
      }
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf.current);
  }, [playing, doc, doc?.fps, doc?.loop, doc?.frames, render]);

  const togglePlay = () => {
    if (!doc) return;
    if (!playing && doc.frames.length < 2) return setMsg(t.needTwoFrames);
    setMsg("");
    setPlaying((p) => !p);
  };

  /* ------------------------------------------------------------ drawing */

  const toCanvas = (cx: number, cy: number): [number, number] => {
    const cv = displayRef.current!;
    const r = cv.getBoundingClientRect();
    return [((cx - r.left) / r.width) * cv.width, ((cy - r.top) / r.height) * cv.height];
  };

  const brushStyle = () => ({
    ...DEFAULT_BRUSH,
    size,
    thinning: pressure / 100,
    streamline: stabilize / 100,
    smoothing: 0.5,
    simulatePressure: true,
  });

  const shapeRect = (s: StrokeState): { a: StrokePoint; b: [number, number] } => {
    const a = s.pts[0];
    let [bx, by] = s.pts[s.pts.length - 1];
    if (s.shift) {
      const dx = bx - a[0],
        dy = by - a[1];
      if (s.tool === "line") {
        const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(dx, dy);
        bx = a[0] + Math.cos(ang) * len;
        by = a[1] + Math.sin(ang) * len;
      } else {
        const m = Math.max(Math.abs(dx), Math.abs(dy));
        bx = a[0] + Math.sign(dx || 1) * m;
        by = a[1] + Math.sign(dy || 1) * m;
      }
    }
    return { a, b: [bx, by] };
  };

  const applyLive = (s: StrokeState, last = false) => {
    const x = ctxOf(s.cel);
    x.save();
    x.globalCompositeOperation = "copy";
    x.drawImage(s.base, 0, 0);
    x.restore();
    const alpha = opacity / 100;
    if (s.tool === "brush" || s.tool === "eraser") {
      const b = brushStyle();
      b.simulatePressure = !s.pts.some((p) => p[2] !== 0.5);
      paintStroke(x, s.pts, b, color, { erase: s.tool === "eraser", alpha, last });
    } else if (s.tool === "move") {
      const [x0, y0] = s.pts[0];
      const [x1, y1] = s.pts[s.pts.length - 1];
      x.save();
      x.globalCompositeOperation = "copy";
      x.drawImage(s.base, Math.round(x1 - x0), Math.round(y1 - y0));
      x.restore();
    } else {
      const { a, b } = shapeRect(s);
      x.save();
      x.globalAlpha = alpha;
      x.strokeStyle = color;
      x.fillStyle = color;
      x.lineWidth = size;
      x.lineCap = "round";
      x.lineJoin = "round";
      x.beginPath();
      if (s.tool === "line") {
        x.moveTo(a[0], a[1]);
        x.lineTo(b[0], b[1]);
        x.stroke();
      } else if (s.tool === "rect") {
        x.rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
        if (shapeFill) x.fill();
        else x.stroke();
      } else {
        x.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2, Math.abs(b[1] - a[1]) / 2, 0, 0, Math.PI * 2);
        if (shapeFill) x.fill();
        else x.stroke();
      }
      x.restore();
    }
  };

  const pushPixelCmd = (f: AnimFrame, lid: string, canvas: HTMLCanvasElement, base: HTMLCanvasElement, r: Rect, created: boolean, label: string) => {
    if (!r.w || !r.h) return;
    const before = ctxOf(base).getImageData(r.x, r.y, r.w, r.h);
    const after = ctxOf(canvas).getImageData(r.x, r.y, r.w, r.h);
    let same = true;
    for (let i = 0; i < before.data.length; i++)
      if (before.data[i] !== after.data[i]) {
        same = false;
        break;
      }
    if (same) {
      if (created) f.cels.delete(lid);
      return;
    }
    const apply = (img: ImageData) => {
      if (!f.cels.has(lid)) f.cels.set(lid, canvas);
      ctxOf(canvas).putImageData(img, r.x, r.y);
      touchFrame(f);
      autosave.markDirty(f.id, lid);
      scheduleSave();
      bump();
    };
    const cmd: Command = { label, bytes: before.data.length * 2, undo: () => apply(before), redo: () => apply(after) };
    history.push(cmd);
    touchFrame(f);
    autosave.markDirty(f.id, lid);
    scheduleSave();
  };

  const currentLayer = () => doc?.layers.find((l) => l.id === layerId);

  const pick = (px: number, py: number) => {
    const cv = displayRef.current;
    if (!cv) return;
    const d = ctxOf(cv).getImageData(Math.max(0, Math.min(cv.width - 1, Math.floor(px))), Math.max(0, Math.min(cv.height - 1, Math.floor(py))), 1, 1).data;
    if (d[3] === 0) return;
    setColor("#" + [d[0], d[1], d[2]].map((n) => n.toString(16).padStart(2, "0")).join(""));
    setTool("brush");
  };

  const bucket = (px: number, py: number) => {
    const d = docRef.current!;
    const f = d.frames[curRef.current];
    const created = !f.cels.has(layerId);
    const cel = celOf(d, f, layerId);
    let ref: HTMLCanvasElement = cel;
    if (fillAll) {
      ref = frameImage(f, (scratchA.current ??= newCanvas(d.w, d.h)));
    }
    const img = ctxOf(ref).getImageData(0, 0, d.w, d.h);
    const res = floodMask(img, px, py, tolerance);
    if (!res.box) {
      if (created) f.cels.delete(layerId);
      return;
    }
    const base = cloneCanvas(cel);
    const rgba = hexToRgba(color);
    rgba[3] = Math.round((rgba[3] * opacity) / 100);
    const behind = res.startAlpha === 0;
    const grown = behind ? dilateMask(res.mask, d.w, d.h, 2, res.box) : { mask: res.mask, box: res.box };
    const box = grown.box;
    const tmp = newCanvas(box.w, box.h);
    ctxOf(tmp).putImageData(new ImageData(maskToPixels(grown.mask, d.w, box, rgba) as unknown as Uint8ClampedArray<ArrayBuffer>, box.w, box.h), 0, 0);
    const x = ctxOf(cel);
    x.save();
    // Into empty space: paint behind the line art so soft edges stay smooth. Over colour: replace it.
    x.globalCompositeOperation = behind ? "destination-over" : "source-over";
    x.drawImage(tmp, box.x, box.y);
    x.restore();
    pushPixelCmd(f, layerId, cel, base, box, created, "fill");
    bump();
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    armed.current = true;
    if (!doc || e.button > 0) return;
    if (e.pointerType === "pen" && !penSeen) setPenSeen(true);
    if (playing) setPlaying(false);
    const [px, py] = toCanvas(e.clientX, e.clientY);
    if (tool === "picker") return pick(px, py);
    const layer = currentLayer();
    if (!layer) return;
    if (layer.locked) return setMsg(t.layerLocked);
    if (!layer.visible) return setMsg(t.layerHidden);
    setMsg("");
    if (tool === "fill") return bucket(px, py);
    const f = doc.frames[cur];
    const created = !f.cels.has(layer.id);
    const cel = celOf(doc, f, layer.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    stroke.current = { tool, pts: eventPoints(e.nativeEvent, toCanvas), base: cloneCanvas(cel), cel, frame: f, layerId: layer.id, created, shift: e.shiftKey };
    applyLive(stroke.current);
    render();
  };

  const moveRaf = useRef(0);
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = stroke.current;
    if (!s) return;
    s.shift = e.shiftKey;
    s.pts.push(...eventPoints(e.nativeEvent, toCanvas));
    if (!moveRaf.current)
      moveRaf.current = requestAnimationFrame(() => {
        moveRaf.current = 0;
        if (stroke.current) {
          applyLive(stroke.current);
          render();
        }
      });
  };

  const endStroke = () => {
    const s = stroke.current;
    if (!s) return;
    stroke.current = null;
    if (moveRaf.current) cancelAnimationFrame(moveRaf.current);
    moveRaf.current = 0;
    applyLive(s, true);
    const d = docRef.current!;
    let r: Rect;
    if (s.tool === "move") r = { x: 0, y: 0, w: d.w, h: d.h };
    else if (s.tool === "brush" || s.tool === "eraser") r = strokeBounds(s.pts, size, d.w, d.h);
    else {
      const { a, b } = shapeRect(s);
      const pad = size + 4;
      r = clampRect(Math.min(a[0], b[0]) - pad, Math.min(a[1], b[1]) - pad, Math.abs(b[0] - a[0]) + pad * 2, Math.abs(b[1] - a[1]) + pad * 2, d.w, d.h);
    }
    pushPixelCmd(s.frame, s.layerId, s.cel, s.base, r, s.created, s.tool);
    bump();
  };

  /* ------------------------------------------------------------ frames */

  const addFrame = (dup = false) => {
    const d = docRef.current;
    if (!d) return;
    if (d.frames.length >= MAX_FRAMES) return setMsg(fmt(t.maxFrames, { n: MAX_FRAMES }));
    structural(dup ? "duplicate" : "add", () => {
      const nf = dup ? cloneFrame(d.frames[cur]) : newFrame();
      d.frames = [...d.frames.slice(0, cur + 1), nf, ...d.frames.slice(cur + 1)];
    });
    setCur(cur + 1);
  };
  const deleteFrame = () => {
    const d = docRef.current;
    if (!d || d.frames.length <= 1) return;
    structural("delete", () => {
      d.frames = d.frames.filter((_, i) => i !== cur);
    });
    setCur(Math.min(cur, d.frames.length - 1));
  };
  const moveFrame = (from: number, to: number) => {
    const d = docRef.current;
    if (!d || to < 0 || to >= d.frames.length || from === to) return;
    structural("move", () => {
      d.frames = moveItem(d.frames, from, to);
    });
    setCur(to);
  };
  const holdFrame = (delta: number) => {
    const d = docRef.current;
    if (!d) return;
    const f = d.frames[cur];
    structural("hold", () => {
      f.hold = Math.max(1, Math.min(24, f.hold + delta));
      touchFrame(f);
    });
  };
  const clearFrame = () => {
    const d = docRef.current;
    if (!d) return;
    const f = d.frames[cur];
    const cel = f.cels.get(layerId);
    if (!cel) return;
    const base = cloneCanvas(cel);
    ctxOf(cel).clearRect(0, 0, d.w, d.h);
    pushPixelCmd(f, layerId, cel, base, { x: 0, y: 0, w: d.w, h: d.h }, false, "clear");
    bump();
  };

  /* ------------------------------------------------------------ layers */

  const addLayer = () => {
    const d = docRef.current;
    if (!d || d.layers.length >= MAX_LAYERS) return setMsg(fmt(t.maxLayers, { n: MAX_LAYERS }));
    const l = newLayer(newId(), fmt(t.layerN, { n: d.layers.length + 1 }));
    const at = d.layers.findIndex((x) => x.id === layerId) + 1;
    structural("add layer", () => {
      d.layers = [...d.layers.slice(0, at), l, ...d.layers.slice(at)];
    });
    setLayerId(l.id);
  };
  const deleteLayer = () => {
    const d = docRef.current;
    if (!d || d.layers.length <= 1) return;
    const i = d.layers.findIndex((x) => x.id === layerId);
    structural("delete layer", () => {
      d.layers = d.layers.filter((x) => x.id !== layerId);
    });
    setLayerId(d.layers[Math.max(0, i - 1)].id);
  };
  const moveLayer = (dir: 1 | -1) => {
    const d = docRef.current;
    if (!d) return;
    const i = d.layers.findIndex((x) => x.id === layerId);
    if (i + dir < 0 || i + dir >= d.layers.length) return;
    structural("move layer", () => {
      d.layers = moveItem(d.layers, i, i + dir);
    });
  };
  const mergeDown = () => {
    const d = docRef.current;
    if (!d) return;
    const i = d.layers.findIndex((x) => x.id === layerId);
    if (i <= 0) return;
    const upper = d.layers[i],
      lower = d.layers[i - 1];
    structural("merge", () => {
      for (const f of d.frames) {
        const u = f.cels.get(upper.id);
        if (!u) continue;
        const merged = newCanvas(d.w, d.h);
        const x = ctxOf(merged);
        const l0 = f.cels.get(lower.id);
        if (l0) {
          x.globalAlpha = lower.opacity;
          x.drawImage(l0, 0, 0);
        }
        x.globalAlpha = upper.opacity;
        x.globalCompositeOperation = upper.blend;
        x.drawImage(u, 0, 0);
        f.cels.set(lower.id, merged);
        f.cels.delete(upper.id);
        touchFrame(f);
      }
      d.layers = d.layers.map((l) => (l.id === lower.id ? { ...l, opacity: 1 } : l)).filter((l) => l.id !== upper.id);
    });
    autosave.markAllDirty();
    setLayerId(lower.id);
  };
  const patchLayer = (id: string, p: Partial<AnimDoc["layers"][number]>, history = true) => {
    const d = docRef.current;
    if (!d) return;
    const run = () => {
      d.layers = d.layers.map((l) => (l.id === id ? { ...l, ...p } : l));
    };
    if (history) structural("layer", run);
    else {
      run();
      touchLook();
      bump();
    }
  };

  /* ------------------------------------------------------------ document settings */

  const setDocProp = (p: Partial<Pick<AnimDoc, "fps" | "loop" | "bg" | "name">>) => {
    const d = docRef.current;
    if (!d) return;
    Object.assign(d, p);
    if ("bg" in p) touchLook();
    scheduleSave();
    bump();
  };

  const setBgImage = async (file: File) => {
    const d = docRef.current;
    if (!d) return;
    try {
      const dataURL = await new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result));
        r.onerror = () => rej(r.error);
        r.readAsDataURL(file);
      });
      const img = await loadImage(dataURL);
      d.bgImage = { dataURL, img, fit: "cover", opacity: 1, inExport: true };
      touchLook();
      scheduleSave();
      bump();
    } catch {
      setErr(t.errImage);
    }
  };

  const startNew = () => {
    if (!confirmNew) return setConfirmNew(true);
    const p = SIZE_PRESETS.find((s) => s.id === newSize) ?? SIZE_PRESETS[0];
    const d = blankDoc(t.untitled, p.w, p.h, docRef.current?.fps ?? 12, t.layerN.replace("{n}", "1"));
    setDoc(d);
    setConfirmNew(false);
    scheduleSave();
  };

  /* ------------------------------------------------------------ export */

  const exportFrames = () => {
    const d = docRef.current!;
    return d.frames.map((f) => renderFrame(d, f, exScale, exTransparent));
  };
  const safeName = () => (docRef.current?.name || t.untitled).replace(/[\\/:*?"<>|]+/g, "-");

  const runExport = async (what: string, fn: () => Promise<void>) => {
    if (busy) return;
    setPlaying(false);
    setErr("");
    setBusy({ what, p: 0 });
    try {
      await fn();
    } catch (e) {
      setErr(what === "mp4" || what === "webm" ? t.errVideo : fmt(t.errExport, { msg: e instanceof Error ? e.message : "" }));
    } finally {
      setBusy(null);
    }
  };

  const exportGif = () =>
    runExport("gif", async () => {
      const d = docRef.current!;
      const frames = exportFrames();
      const order = playOrder(d.frames.map((f) => f.hold), d.loop);
      const blob = await encodeGif(
        order.map(([i]) => frames[i]),
        order.map(([, h]) => (h * 1000) / d.fps),
        { repeat: d.loop === "once" ? -1 : 0, transparent: exTransparent, onProgress: (p) => setBusy({ what: "gif", p }) },
      );
      download(blob, `${safeName()}.gif`, "image/gif");
    });

  const exportVideo = (kind: "mp4" | "webm") =>
    runExport(kind, async () => {
      const d = docRef.current!;
      const frames = exportFrames();
      const order = playOrder(d.frames.map((f) => f.hold), d.loop);
      const pngs: Blob[] = [];
      const enc = new Map<number, Blob>();
      for (const [i, h] of order) {
        let b = enc.get(i);
        if (!b) {
          b = await new Promise<Blob>((res, rej) => frames[i].toBlob((x) => (x ? res(x) : rej(new Error("png"))), "image/png"));
          enc.set(i, b);
        }
        for (let k = 0; k < h; k++) pngs.push(b);
      }
      const { framesToVideo } = await import("./_kit-canvas/ffmpeg");
      const blob = await framesToVideo(pngs, d.fps, kind, {
        alpha: kind === "webm" && exTransparent,
        onDownload: (p) => setBusy({ what: `dl-${kind}`, p }),
        onProgress: (p) => setBusy({ what: kind, p }),
      });
      download(blob, `${safeName()}.${kind}`, blob.type);
    });

  const exportPngs = () =>
    runExport("zip", async () => {
      const d = docRef.current!;
      const frames = exportFrames();
      const timing = JSON.stringify({ fps: d.fps, loop: d.loop, holds: d.frames.map((f) => f.hold) }, null, 1);
      const blob = await pngSequenceZip(frames, safeName(), { "timing.json": timing }, (p) => setBusy({ what: "zip", p }));
      download(blob, `${safeName()}-frames.zip`, "application/zip");
    });

  const exportSheet = () =>
    runExport("sheet", async () => {
      const d = docRef.current!;
      const frames = exportFrames();
      const { sheet, layout } = spriteSheet(frames, sheetCols);
      if (layout.width > 16384 || layout.height > 16384) throw new Error(t.sheetTooBig);
      const png = await new Promise<Blob>((res, rej) => sheet.toBlob((x) => (x ? res(x) : rej(new Error("png"))), "image/png"));
      const name = `${safeName()}-sheet`;
      const atlas = spriteAtlas(`${name}.png`, layout, d.frames.map((f) => Math.round((f.hold * 1000) / d.fps)), d.fps);
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      zip.file(`${name}.png`, png);
      zip.file(`${name}.json`, JSON.stringify(atlas, null, 1));
      download(await zip.generateAsync({ type: "blob" }), `${name}.zip`, "application/zip");
    });

  const saveProject = () =>
    runExport("project", async () => {
      download(await projectZip(docRef.current!), `${safeName()}.animation.zip`, "application/zip");
    });

  const openProject = async (file: File) => {
    setErr("");
    try {
      const d = await openProjectZip(file);
      setDoc(d);
      scheduleSave();
    } catch {
      setErr(t.errProject);
    }
  };

  /* ------------------------------------------------------------ keyboard */

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      armed.current = !!rootRef.current?.contains(e.target as Node);
    };
    const onKey = (e: KeyboardEvent) => {
      if (!armed.current) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable=''], [contenteditable=true], [role=slider]")) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        if (k === "z" && !e.shiftKey) {
          e.preventDefault();
          history.undo();
        } else if ((k === "z" && e.shiftKey) || k === "y") {
          e.preventDefault();
          history.redo();
        }
        return;
      }
      if (e.altKey) return;
      if (TOOL_KEYS[k]) return setTool(TOOL_KEYS[k]);
      if (k === " " && !el?.closest("button")) {
        e.preventDefault();
        togglePlay();
      } else if (k === "," || k === "arrowleft") {
        if (k === "arrowleft" && el?.closest("[role=listbox],[role=toolbar],[role=radiogroup]")) return;
        setCur((i) => Math.max(0, i - 1));
      } else if (k === "." || k === "arrowright") {
        if (k === "arrowright" && el?.closest("[role=listbox],[role=toolbar],[role=radiogroup]")) return;
        setCur((i) => Math.min((docRef.current?.frames.length ?? 1) - 1, i + 1));
      } else if (k === "n") addFrame(false);
      else if (k === "[") setSize((s) => Math.max(1, s - (s > 20 ? 4 : 1)));
      else if (k === "]") setSize((s) => Math.min(120, s + (s >= 20 ? 4 : 1)));
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey);
    };
  });

  /* ------------------------------------------------------------ view */

  if (!doc) return <div className="h-96 animate-pulse rounded-2xl border border-border bg-surface-section" aria-busy="true" />;

  const layer = currentLayer();
  const layerIdx = doc.layers.findIndex((l) => l.id === layerId);
  const verMap = new Map(doc.frames.map((f) => [f.id, (versions.current.get(f.id) ?? 0) + lookVer.current * 100000]));
  const TL: TimelineLabels = {
    frames: t.frames,
    frame: t.frame,
    addFrame: t.addFrame,
    duplicateFrame: t.duplicateFrame,
    deleteFrame: t.deleteFrame,
    moveEarlier: t.moveEarlier,
    moveLater: t.moveLater,
    holdMore: t.holdMore,
    holdLess: t.holdLess,
    holdN: t.holdN,
    frameN: t.frameN,
  };
  const tools: { id: Tool; label: string; key: string; icon: React.ReactNode }[] = [
    { id: "brush", label: t.toolBrush, key: "B", icon: <KcBrush /> },
    { id: "eraser", label: t.toolEraser, key: "E", icon: <KcEraser /> },
    { id: "fill", label: t.toolFill, key: "G", icon: <KcBucket /> },
    { id: "line", label: t.toolLine, key: "L", icon: <KcLine /> },
    { id: "rect", label: t.toolRect, key: "R", icon: <KcRect /> },
    { id: "ellipse", label: t.toolEllipse, key: "O", icon: <KcEllipse /> },
    { id: "picker", label: t.toolPicker, key: "I", icon: <KcPipette /> },
    { id: "move", label: t.toolMove, key: "V", icon: <Move /> },
  ];
  const durationS = orderTicks(playOrder(doc.frames.map((f) => f.hold), doc.loop)) / doc.fps;
  const busyLabel = busy ? (busy.what.startsWith("dl-") ? fmt(t.downloadingEncoder, { mb: 32 }) : t.exporting) : "";

  const toolbar = (
    <CanvasToolbar label={t.tools}>
      {tools.map((x) => (
        <ToolbarButton key={x.id} label={x.label} shortcut={x.key} active={tool === x.id} onClick={() => setTool(x.id)}>
          {x.icon}
        </ToolbarButton>
      ))}
      <ToolbarDivider />
      <ToolbarButton label={t.onionSkin} active={onion} onClick={() => setOnion(!onion)}>
        <KcOnion />
      </ToolbarButton>
      <ToolbarButton label={c.undo || t.undo} shortcut="mod+Z" disabled={!history.canUndo} onClick={() => history.undo()}>
        <Undo />
      </ToolbarButton>
      <ToolbarButton label={c.redo || t.redo} shortcut="mod+Shift+Z" disabled={!history.canRedo} onClick={() => history.redo()}>
        <Redo />
      </ToolbarButton>
      <ToolbarDivider />
      <ToolbarButton label={playing ? t.pause : t.play} shortcut="Space" active={playing} onClick={togglePlay}>
        {playing ? <Pause /> : <Play />}
      </ToolbarButton>
    </CanvasToolbar>
  );

  const cursor = tool === "picker" ? "crosshair" : tool === "move" ? "move" : tool === "fill" ? "cell" : "crosshair";

  const canvas = (
    <div ref={areaRef} className="absolute inset-0 overflow-auto">
      <div className="grid min-h-full min-w-full place-items-center p-3 pb-16">
        <canvas
          ref={displayRef}
          width={doc.w}
          height={doc.h}
          role="img"
          aria-label={fmt(t.stageLabel, { n: cur + 1, total: doc.frames.length })}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endStroke}
          onPointerCancel={endStroke}
          onContextMenu={(e) => e.preventDefault()}
          className="block touch-none rounded-sm shadow-card"
          style={{ width: doc.w * scale, height: doc.h * scale, cursor, imageRendering: scale >= 2 ? "pixelated" : "auto", ...STAGE_CHECKER }}
        />
      </div>
    </div>
  );

  const zoomOptions = [
    { value: "fit", label: t.zoomFit },
    { value: "1", label: "100%" },
    { value: "2", label: "200%" },
  ];

  const inspector = (
    <>
      <InspectorSection label={t.secBrush}>
        <HexField label={t.color} value={color} onChange={setColor} eyedropperLabel={t.pickScreen} />
        <SwatchRow label={t.palette} value={PALETTE.includes(color) ? color : null} onChange={setColor} options={PALETTE.map((p) => ({ value: p, color: p, label: "" }))} className="gap-y-1" />
        {(tool === "brush" || tool === "eraser" || tool === "line" || tool === "rect" || tool === "ellipse") && (
          <ValueSlider label={t.size} value={size} onChange={setSize} min={1} max={120} unit="px" defaultValue={8} />
        )}
        {tool !== "move" && tool !== "picker" && <ValueSlider label={t.opacity} value={opacity} onChange={setOpacity} min={5} max={100} unit="%" defaultValue={100} />}
        {(tool === "brush" || tool === "eraser") && (
          <>
            <ValueSlider label={t.stabilizer} value={stabilize} onChange={setStabilize} min={0} max={95} unit="%" defaultValue={45} />
            <ValueSlider label={t.pressure} value={pressure} onChange={setPressure} min={0} max={95} unit="%" defaultValue={55} />
            <InspectorHint>{penSeen ? t.penDetected : t.pressureHint}</InspectorHint>
          </>
        )}
        {tool === "fill" && (
          <>
            <ValueSlider label={t.tolerance} value={tolerance} onChange={setTolerance} min={0} max={128} defaultValue={32} />
            <Check label={t.fillAll} v={fillAll} set={setFillAll} />
          </>
        )}
        {(tool === "rect" || tool === "ellipse") && <Check label={t.shapeFill} v={shapeFill} set={setShapeFill} />}
        {(tool === "line" || tool === "rect" || tool === "ellipse") && <InspectorHint>{t.shiftHint}</InspectorHint>}
      </InspectorSection>

      <InspectorSection
        label={t.secLayers}
        action={
          <span className="inline-flex">
            <IconButton label={t.addLayer} variant="ghost" size="sm" onClick={addLayer} disabled={doc.layers.length >= MAX_LAYERS}>
              <Plus size={16} />
            </IconButton>
          </span>
        }
      >
        <ul className="space-y-1" role="list">
          {[...doc.layers].reverse().map((l) => {
            const on = l.id === layerId;
            return (
              <li key={l.id} className={cn("flex items-center gap-1 rounded-lg border px-1 py-0.5", on ? "border-brand-primary/50 bg-brand-primary/5" : "border-border")}>
                <IconButton label={l.visible ? t.hideLayer : t.showLayer} variant="ghost" size="sm" onClick={() => patchLayer(l.id, { visible: !l.visible })}>
                  {l.visible ? <Eye size={16} /> : <EyeOff size={16} />}
                </IconButton>
                {renaming === l.id ? (
                  <Input
                    autoFocus
                    aria-label={t.layerName}
                    dir="auto"
                    defaultValue={l.name}
                    maxLength={40}
                    className="h-8"
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v && v !== l.name) patchLayer(l.id, { name: v });
                      setRenaming(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                      if (e.key === "Escape") setRenaming(null);
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    dir="auto"
                    aria-pressed={on}
                    onClick={() => setLayerId(l.id)}
                    onDoubleClick={() => setRenaming(l.id)}
                    title={t.renameHint}
                    className="min-h-8 min-w-0 flex-1 truncate rounded-md px-1.5 text-start text-sm text-text-primary focus-visible:shadow-focus focus-visible:outline-none"
                  >
                    {l.name}
                  </button>
                )}
                <IconButton label={l.locked ? t.unlockLayer : t.lockLayer} variant="ghost" size="sm" onClick={() => patchLayer(l.id, { locked: !l.locked })}>
                  {l.locked ? <Lock size={16} /> : <Unlock size={16} className="opacity-40" />}
                </IconButton>
              </li>
            );
          })}
        </ul>
        {layer && (
          <>
            <ValueSlider
              label={t.layerOpacity}
              value={Math.round(layer.opacity * 100)}
              min={0}
              max={100}
              unit="%"
              defaultValue={100}
              onChange={(v) => {
                opacitySnap.current ??= snap();
                patchLayer(layer.id, { opacity: v / 100 }, false);
              }}
              onChangeEnd={() => {
                const before = opacitySnap.current;
                opacitySnap.current = null;
                if (before) structural("opacity", () => {}, before);
              }}
            />
            <div className="flex flex-wrap gap-1">
              <IconButton label={t.layerUp} variant="ghost" size="sm" onClick={() => moveLayer(1)} disabled={layerIdx >= doc.layers.length - 1}>
                <ArrowUp size={16} />
              </IconButton>
              <IconButton label={t.layerDown} variant="ghost" size="sm" onClick={() => moveLayer(-1)} disabled={layerIdx <= 0}>
                <ArrowDown size={16} />
              </IconButton>
              <IconButton label={t.mergeDown} variant="ghost" size="sm" onClick={mergeDown} disabled={layerIdx <= 0}>
                <Merge size={16} />
              </IconButton>
              <IconButton label={t.clearCel} variant="ghost" size="sm" onClick={clearFrame}>
                <KcEraser size={16} />
              </IconButton>
              <IconButton label={t.deleteLayer} variant="danger" size="sm" onClick={deleteLayer} disabled={doc.layers.length <= 1}>
                <Trash2 size={16} />
              </IconButton>
            </div>
          </>
        )}
      </InspectorSection>

      <InspectorSection label={t.secOnion} defaultOpen={false}>
        <Check label={t.onionSkin} v={onion} set={setOnion} />
        {onion && (
          <>
            <ChipGrid label={t.onionBefore} showLabel value={onionBefore} onChange={setOnionBefore} options={[0, 1, 2, 3].map((n) => ({ value: n, label: String(n) }))} columns={4} size="compact" />
            <ChipGrid label={t.onionAfter} showLabel value={onionAfter} onChange={setOnionAfter} options={[0, 1, 2, 3].map((n) => ({ value: n, label: String(n) }))} columns={4} size="compact" />
            <ValueSlider label={t.onionOpacity} value={onionAlpha} onChange={setOnionAlpha} min={5} max={80} unit="%" defaultValue={30} />
          </>
        )}
      </InspectorSection>

      <InspectorSection label={t.secPlayback}>
        <ValueSlider label={t.fps} value={doc.fps} onChange={(v) => setDocProp({ fps: v })} min={1} max={30} defaultValue={12} unit="fps" />
        <ChipGrid label={t.loopMode} value={doc.loop} onChange={(v) => setDocProp({ loop: v as LoopMode })} options={[{ value: "loop", label: t.loop }, { value: "pingpong", label: t.pingpong }, { value: "once", label: t.once }]} columns={3} />
        <InspectorHint>{fmt(t.durationHint, { s: durationS.toFixed(2), n: doc.frames.length })}</InspectorHint>
        {prefersReducedMotion() && <InspectorHint>{t.reducedMotion}</InspectorHint>}
      </InspectorSection>

      <InspectorSection label={t.secCanvas}>
        <ChipGrid label={t.zoom} value={zoom === "fit" ? "fit" : String(zoom)} onChange={(v) => setZoom(v === "fit" ? "fit" : Number(v))} options={zoomOptions} columns={3} size="compact" />
        <div className="flex items-end gap-2">
          <HexField label={t.background} showLabel value={doc.bg === "transparent" ? "#ffffff" : doc.bg} onChange={(v) => setDocProp({ bg: v })} disabled={doc.bg === "transparent"} className="flex-1" />
        </div>
        <Check label={t.transparentBg} v={doc.bg === "transparent"} set={(b) => setDocProp({ bg: b ? "transparent" : "#ffffff" })} />
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => bgRef.current?.click()}>
            <ImagePlus size={16} aria-hidden="true" />
            {doc.bgImage ? t.replaceBgImage : t.addBgImage}
          </Button>
          {doc.bgImage && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                doc.bgImage = null;
                touchLook();
                scheduleSave();
                bump();
              }}
            >
              {t.removeBgImage}
            </Button>
          )}
        </div>
        {doc.bgImage && (
          <>
            <ChipGrid
              label={t.bgFit}
              value={doc.bgImage.fit}
              onChange={(v) => {
                doc.bgImage!.fit = v as "contain" | "cover" | "stretch";
                touchLook();
                scheduleSave();
                bump();
              }}
              options={[{ value: "cover", label: t.fitCover }, { value: "contain", label: t.fitContain }, { value: "stretch", label: t.fitStretch }]}
              columns={3}
              size="compact"
            />
            <ValueSlider
              label={t.bgOpacity}
              value={Math.round(doc.bgImage.opacity * 100)}
              onChange={(v) => {
                doc.bgImage!.opacity = v / 100;
                touchLook();
                bump();
              }}
              onChangeEnd={scheduleSave}
              min={5}
              max={100}
              unit="%"
            />
            <Check
              label={t.bgInExport}
              v={doc.bgImage.inExport}
              set={(b) => {
                doc.bgImage!.inExport = b;
                scheduleSave();
                bump();
              }}
            />
          </>
        )}
        <InspectorHint>{fmt(t.canvasSize, { w: doc.w, h: doc.h })}</InspectorHint>
      </InspectorSection>

      <InspectorSection label={t.secExport}>
        <ChipGrid label={t.exportScale} showLabel value={String(exScale)} onChange={(v) => setExScale(Number(v))} options={["0.5", "1", "2"].map((s) => ({ value: s, label: `${s}x`, dir: "ltr" as const }))} columns={3} size="compact" />
        <Check label={t.exportTransparent} v={exTransparent} set={setExTransparent} />
        <div className="grid grid-cols-2 gap-2">
          <Button variant="primary" size="sm" onClick={exportGif} isLoading={busy?.what === "gif"} disabled={!!busy}>
            <Download size={16} aria-hidden="true" />
            GIF
          </Button>
          <Button variant="secondary" size="sm" onClick={() => exportVideo("mp4")} isLoading={!!busy?.what.endsWith("mp4")} disabled={!!busy}>
            MP4
          </Button>
          <Button variant="secondary" size="sm" onClick={() => exportVideo("webm")} isLoading={!!busy?.what.endsWith("webm")} disabled={!!busy}>
            WebM
          </Button>
          <Button variant="secondary" size="sm" onClick={exportPngs} isLoading={busy?.what === "zip"} disabled={!!busy}>
            {t.pngFrames}
          </Button>
        </div>
        <div className="flex items-end gap-2">
          <ChipGrid label={t.sheetColumns} showLabel value={String(sheetCols)} onChange={(v) => setSheetCols(Number(v))} options={[{ value: "0", label: t.auto }, { value: "4", label: "4" }, { value: "8", label: "8" }, { value: String(doc.frames.length), label: t.oneRow }]} columns={4} size="compact" className="flex-1" />
        </div>
        <Button variant="secondary" size="sm" onClick={exportSheet} isLoading={busy?.what === "sheet"} disabled={!!busy} className="w-full">
          {t.spriteSheet}
        </Button>
        <InspectorHint>{t.videoHint}</InspectorHint>
        {busy && <ProgressBar value={busy.p} label={busyLabel} showValue />}
      </InspectorSection>

      <InspectorSection label={t.secProject} defaultOpen={false}>
        <Input aria-label={t.projectName} dir="auto" value={doc.name} maxLength={60} onChange={(e) => setDocProp({ name: e.target.value })} />
        <p aria-live="polite" className={cn("text-xs", saveState === "failed" ? "text-semantic-error" : "text-text-tertiary")}>
          {saveState === "failed" ? t.saveFailed : saveState === "saving" ? t.saving : t.savedLocally}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" size="sm" onClick={saveProject} isLoading={busy?.what === "project"} disabled={!!busy}>
            <Save size={16} aria-hidden="true" />
            {t.saveProject}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
            <FileImport size={16} aria-hidden="true" />
            {t.openProject}
          </Button>
        </div>
        <ChipGrid label={t.newSize} showLabel value={newSize} onChange={setNewSize} options={SIZE_PRESETS.map((p) => ({ value: p.id, label: p.id.replace("x", "×"), dir: "ltr" as const }))} columns={4} size="compact" />
        <Button variant={confirmNew ? "danger" : "secondary"} size="sm" onClick={startNew} onBlur={() => setConfirmNew(false)} className="w-full">
          {confirmNew ? t.confirmNew : t.newAnimation}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setDoc(sampleDoc(t.untitled, [t.layerGround, t.layerBall]))} className="w-full">
          {t.loadSample}
        </Button>
        <InspectorHint>{t.storageNote}</InspectorHint>
      </InspectorSection>
    </>
  );

  return (
    <div ref={rootRef} className="space-y-4">
      <EditorLayout canvas={canvas} inspector={inspector} toolbar={toolbar} inspectorLabel={t.settings} height="min(760px, calc(100dvh - 7rem))" canvasClassName="max-md:h-[52vh]" />
      {(msg || err) && (
        <div aria-live="polite">
          {msg && <p className="text-sm text-text-secondary">{msg}</p>}
          <ErrorText msg={err} />
        </div>
      )}
      <Timeline doc={doc} current={cur} versions={verMap} playing={playing} L={TL} onSelect={setCur} onAdd={() => addFrame(false)} onDuplicate={() => addFrame(true)} onDelete={deleteFrame} onMove={moveFrame} onHold={holdFrame} />
      <p className="text-xs text-text-tertiary">{t.shortcuts}</p>
      <input
        ref={fileRef}
        type="file"
        hidden
        accept=".zip,application/zip"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void openProject(f);
        }}
      />
      <input
        ref={bgRef}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void setBgImage(f);
        }}
      />
    </div>
  );
}
