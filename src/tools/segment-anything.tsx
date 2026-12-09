"use client";
// Segment Anything: click on an object (or drag a box) and a local SAM model outlines it; add or remove points to fix
// the outline, collect several objects, then download a transparent PNG cutout or the mask, with grow/shrink, feather,
// invert, a background colour and crop to the object. The photo never leaves the browser: the model (SlimSAM, or SAM
// 2.1 tiny on WebGPU) is downloaded once into the browser's storage and runs in a worker. The encoder runs once per
// photo; every click only runs the small decoder, so outlines follow the pointer in real time.
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Slider } from "@/components/ui/Slider";
import { Plus, Redo2, Trash2, Undo2 } from "@/components/icons";
import { Check, ChipGroup, ErrorText, FileDrop, FileResult, Panel, STAGE_CHECKER, download, fmt, formatBytes, useUndo, useUrlState, type ToolProps } from "./kit";
import { isReady, probeHw, removeRepos, type Hw } from "./_kit-ai-image/local";
import { ENCODE_MAX, SEG_MODELS, variantFor, variantTag, type Pt, type SegModelId } from "./_kit-ai-image/segment/model";
import { alphaFromDistance, area, best, bounds, clipToBox, signedDistance, union, upsampleLogits } from "./_kit-ai-image/segment/mask";
import type { Segmenter } from "./_kit-ai-image/segment/client";

/** Longest side of the working masks (scaled to the photo on export). */
const MASK_MAX = 2048;
/** Object colours for the overlay (RGB). */
const COLOURS: [number, number, number][] = [
  [59, 130, 246],
  [236, 72, 153],
  [16, 185, 129],
  [245, 158, 11],
  [139, 92, 246],
  [239, 68, 68],
];

type Box = [number, number, number, number];
/** Decoder output kept per object so the other candidate shapes can be shown without running the model again. */
type Cands = { logits: Float32Array; count: number; lw: number; lh: number; vw: number; vh: number; scores: number[] };
type Obj = { key: number; points: Pt[]; box: Box | null; cands: Cands | null; pick: number; mask: Uint8Array | null; hidden?: boolean };
type ModelState = { phase: "unknown" | "absent" | "downloading" | "loading" | "ready"; loaded: number; total: number; device?: "webgpu" | "wasm"; cached?: boolean };
type Photo = { file: File; full: HTMLCanvasElement; w: number; h: number; mw: number; mh: number; ew: number; eh: number };
type Mode = "add" | "remove" | "box";
type Bg = "none" | "white" | "black";

let keySeq = 1;
const ids = new WeakMap<Uint8Array, number>();
/** A stable number per mask array, so the combined mask is only rebuilt when a mask really changes. */
const maskId = (m: Uint8Array) => {
  let n = ids.get(m);
  if (!n) ids.set(m, (n = keySeq++));
  return n;
};
const newObj = (): Obj => ({ key: keySeq++, points: [], box: null, cands: null, pick: 0, mask: null });

function sampleScene(): Promise<File> {
  const W = 1200,
    H = 800;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  const wall = g.createLinearGradient(0, 0, 0, H * 0.62);
  wall.addColorStop(0, "#e9e4da");
  wall.addColorStop(1, "#d8d0c2");
  g.fillStyle = wall;
  g.fillRect(0, 0, W, H * 0.62);
  const table = g.createLinearGradient(0, H * 0.62, 0, H);
  table.addColorStop(0, "#8a5a34");
  table.addColorStop(1, "#6d4426");
  g.fillStyle = table;
  g.fillRect(0, H * 0.62, W, H * 0.38);
  // Soft shadows, then a mug, an orange and a plant pot.
  g.fillStyle = "rgba(0,0,0,0.22)";
  for (const [x, w] of [[300, 220], [640, 170], [930, 200]]) {
    g.beginPath();
    g.ellipse(x, 640, w / 2, 22, 0, 0, Math.PI * 2);
    g.fill();
  }
  const mug = g.createLinearGradient(200, 0, 400, 0);
  mug.addColorStop(0, "#1f5fa8");
  mug.addColorStop(0.5, "#3f86d6");
  mug.addColorStop(1, "#1c4f8c");
  g.fillStyle = mug;
  g.beginPath();
  g.roundRect(210, 390, 180, 250, 18);
  g.fill();
  g.strokeStyle = "#2a6dbb";
  g.lineWidth = 26;
  g.beginPath();
  g.arc(395, 500, 52, -Math.PI / 2, Math.PI / 2);
  g.stroke();
  const orange = g.createRadialGradient(610, 540, 10, 640, 570, 90);
  orange.addColorStop(0, "#ffb347");
  orange.addColorStop(1, "#e8740c");
  g.fillStyle = orange;
  g.beginPath();
  g.arc(640, 570, 82, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#3f7a2c";
  g.beginPath();
  g.ellipse(655, 488, 22, 9, -0.5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#b8573a";
  g.beginPath();
  g.moveTo(850, 500);
  g.lineTo(1010, 500);
  g.lineTo(985, 650);
  g.lineTo(875, 650);
  g.closePath();
  g.fill();
  g.fillStyle = "#2f8a3e";
  for (let i = 0; i < 9; i++) {
    g.save();
    g.translate(930, 500);
    g.rotate(-1.2 + i * 0.3);
    g.beginPath();
    g.ellipse(0, -90, 22, 90, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  return new Promise((res) => cv.toBlob((b) => res(new File([b!], "table-sample.jpg", { type: "image/jpeg" })), "image/jpeg", 0.92));
}

export default function SegmentAnything({ t, c }: ToolProps) {
  const [modelId, setModelId] = useState<SegModelId>("slimsam");
  const [expand, setExpand] = useState(0);
  const [feather, setFeather] = useState(1);
  const [invert, setInvert] = useState(false);
  const [bg, setBg] = useState<Bg>("none");
  const [crop, setCrop] = useState(false);
  useUrlState({
    model: { value: modelId, set: (v) => (v === "slimsam" || v === "sam2") && setModelId(v), default: "slimsam" },
    grow: { value: expand, set: (v) => setExpand(Math.max(-40, Math.min(40, Math.round(v)))), default: 0 },
    feather: { value: feather, set: (v) => setFeather(Math.max(0, Math.min(40, Math.round(v)))), default: 1 },
    invert: { value: invert, set: setInvert, default: false },
    bg: { value: bg, set: (v) => (v === "none" || v === "white" || v === "black") && setBg(v), default: "none" },
    crop: { value: crop, set: setCrop, default: false },
  });

  const [hw, setHw] = useState<Hw | null>(null);
  const [model, setModel] = useState<ModelState>({ phase: "unknown", loaded: 0, total: 0 });
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [encoded, setEncoded] = useState<{ photo: Photo; model: string } | null>(null);
  const [encoding, setEncoding] = useState(false);
  const hist = useUndo<{ objs: Obj[]; active: number }>({ objs: [newObj()], active: 0 });
  const { objs, active } = hist.state;
  const [mode, setMode] = useState<Mode>("add");
  const [hover, setHover] = useState<Uint8Array | null>(null);
  const [showCut, setShowCut] = useState(false);
  const [err, setErr] = useState("");
  const [blob, setBlob] = useState<Blob | null>(null);
  const [drag, setDrag] = useState<Box | null>(null);
  const [fitW, setFitW] = useState(0);

  const seg = useRef<Segmenter | null>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLCanvasElement | null>(null);
  const cutCv = useRef<HTMLCanvasElement | null>(null);
  const hoverAt = useRef<{ x: number; y: number } | null>(null);

  const spec = SEG_MODELS[modelId];
  const variant = hw ? variantFor(spec, hw) : null;
  const ready = model.phase === "ready";
  const isEncoded = !!photo && encoded?.photo === photo && encoded.model === modelId;
  const cur = objs[active] ?? objs[0];

  const worker = useCallback(async () => {
    if (!seg.current) {
      const { Segmenter } = await import("./_kit-ai-image/segment/client");
      seg.current = new Segmenter();
    }
    return seg.current;
  }, []);
  useEffect(() => () => seg.current?.terminate(), []);
  useEffect(() => {
    probeHw().then(setHw);
  }, []);

  // Is the chosen model already on this device? (A switch of model resets the state.)
  useEffect(() => {
    if (!hw) return;
    let off = false;
    setModel({ phase: "unknown", loaded: 0, total: 0 });
    const v = variantFor(SEG_MODELS[modelId], hw);
    if (!v) return setModel({ phase: "absent", loaded: 0, total: 0, cached: false });
    isReady(SEG_MODELS[modelId].repo, SEG_MODELS[modelId].rev, variantTag(v)).then((cached) => !off && setModel({ phase: "absent", loaded: 0, total: v.bytes, cached }));
    return () => {
      off = true;
    };
  }, [hw, modelId]);

  const failMsg = useCallback(
    (kind?: string) => (kind === "network" ? t.errNetwork : kind === "memory" ? t.errMemory : kind === "space" ? t.errSpace : t.errOther),
    [t],
  );

  const loadModel = useCallback(async () => {
    if (!variant) return;
    setErr("");
    const w = await worker();
    setModel((m) => ({ ...m, phase: "downloading", loaded: 0, total: variant.bytes }));
    try {
      const device = await w.load(
        modelId,
        variant,
        (loaded, total) => setModel((m) => ({ ...m, phase: "downloading", loaded, total: total || m.total })),
        () => setModel((m) => ({ ...m, phase: "loading" })),
      );
      setModel((m) => ({ ...m, phase: "ready", device, cached: true }));
    } catch (e) {
      const kind = (e as { kind?: string }).kind;
      setModel((m) => ({ ...m, phase: "absent" }));
      if (kind !== "paused") setErr(failMsg(kind));
    }
  }, [variant, worker, modelId, failMsg]);

  // A model already on this device loads as soon as there is a photo.
  useEffect(() => {
    if (photo && model.cached && model.phase === "absent" && variant) loadModel();
  }, [photo, model.cached, model.phase, variant, loadModel]);

  const removeModel = async () => {
    seg.current?.terminate();
    seg.current = null;
    setEncoded(null);
    await removeRepos([spec.repo]);
    setModel({ phase: "absent", loaded: 0, total: variant?.bytes ?? 0, cached: false });
  };

  // Open a photo.
  const open = useCallback(
    async (files: File[]) => {
      const f = files[0];
      if (!f) return;
      setErr("");
      try {
        const bmp = await createImageBitmap(f, { imageOrientation: "from-image" } as ImageBitmapOptions);
        const full = document.createElement("canvas");
        full.width = bmp.width;
        full.height = bmp.height;
        full.getContext("2d")!.drawImage(bmp, 0, 0);
        bmp.close?.();
        const km = Math.min(1, MASK_MAX / Math.max(full.width, full.height));
        const ke = Math.min(1, ENCODE_MAX / Math.max(full.width, full.height));
        setPhoto({
          file: f,
          full,
          w: full.width,
          h: full.height,
          mw: Math.max(1, Math.round(full.width * km)),
          mh: Math.max(1, Math.round(full.height * km)),
          ew: Math.max(1, Math.round(full.width * ke)),
          eh: Math.max(1, Math.round(full.height * ke)),
        });
        hist.reset({ objs: [newObj()], active: 0 });
        setHover(null);
        setShowCut(false);
      } catch {
        setErr(t.errImage);
      }
    },
    [hist, t.errImage],
  );

  // Encode the photo once the model is ready (and again after a model switch).
  useEffect(() => {
    if (!photo || !ready || isEncoded || encoding) return;
    let off = false;
    (async () => {
      setEncoding(true);
      try {
        const cv = document.createElement("canvas");
        cv.width = photo.ew;
        cv.height = photo.eh;
        const g = cv.getContext("2d")!;
        g.imageSmoothingQuality = "high";
        g.drawImage(photo.full, 0, 0, photo.ew, photo.eh);
        const w = await worker();
        await w.encode(g.getImageData(0, 0, photo.ew, photo.eh).data, photo.ew, photo.eh);
        if (!off) setEncoded({ photo, model: modelId });
      } catch (e) {
        if (!off) setErr(failMsg((e as { kind?: string }).kind));
      } finally {
        setEncoding(false);
      }
    })();
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo, ready, isEncoded, modelId, worker]);

  // Prompts are stored in encoded-image pixels; the box in the same space.
  const toMask = useCallback(
    (cands: Cands, pick: number, b: Box | null): Uint8Array => {
      const p = photo!;
      let m = upsampleLogits(cands.logits, pick * cands.lw * cands.lh, cands.lw, cands.lh, cands.vw, cands.vh, p.mw, p.mh);
      if (b && !spec.boxes) {
        const k = p.mw / p.ew;
        m = clipToBox(m, p.mw, p.mh, [b[0] * k, b[1] * k, b[2] * k, b[3] * k]);
      }
      return m;
    },
    [photo, spec.boxes],
  );

  /** Run the decoder for one object's prompts and store the result. */
  const decode = useCallback(
    async (key: number, points: Pt[], b: Box | null) => {
      if (!points.length && !b) return;
      try {
        const w = await worker();
        const r = await w.decode(points, b);
        if (!r) return;
        const cands: Cands = { logits: r.logits, count: r.count, lw: r.lw, lh: r.lh, vw: r.vw, vh: r.vh, scores: r.scores };
        const pick = best(r.scores, r.count);
        const mask = toMask(cands, pick, b);
        hist.set((h) => ({ ...h, objs: h.objs.map((o) => (o.key === key && o.points === points && o.box === b ? { ...o, cands, pick, mask } : o)) }), { history: false });
      } catch (e) {
        setErr(failMsg((e as { kind?: string }).kind));
      }
    },
    [worker, toMask, hist, failMsg],
  );

  const setPrompts = (points: Pt[], b: Box | null) => {
    const key = cur.key;
    hist.set((h) => ({ ...h, objs: h.objs.map((o) => (o.key === key ? { ...o, points, box: b, ...(points.length || b ? {} : { cands: null, mask: null }) } : o)) }));
    setHover(null);
    decode(key, points, b);
  };

  // Fit the view to its box.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setFitW(el.clientWidth));
    ro.observe(el);
    setFitW(el.clientWidth);
    return () => ro.disconnect();
  }, [photo]);
  const disp = useMemo(() => {
    if (!photo || !fitW) return null;
    const maxH = typeof window !== "undefined" ? Math.max(260, window.innerHeight * 0.68) : 600;
    const s = Math.min(fitW / photo.w, maxH / photo.h, 1.5);
    return { w: Math.max(1, Math.round(photo.w * s)), h: Math.max(1, Math.round(photo.h * s)) };
  }, [photo, fitW]);

  // Coloured overlay of every object (and the hover preview) at mask resolution.
  useEffect(() => {
    if (!photo) return;
    const cv = (overlay.current ??= document.createElement("canvas"));
    cv.width = photo.mw;
    cv.height = photo.mh;
    const g = cv.getContext("2d")!;
    const img = g.createImageData(photo.mw, photo.mh);
    const d = img.data;
    const paint = (m: Uint8Array, [r, gg, b]: [number, number, number], a: number) => {
      for (let i = 0; i < m.length; i++)
        if (m[i]) {
          const j = i * 4;
          d[j] = r;
          d[j + 1] = gg;
          d[j + 2] = b;
          d[j + 3] = a;
        }
    };
    objs.forEach((o, i) => o.mask && !o.hidden && paint(o.mask, COLOURS[i % COLOURS.length], i === active ? 150 : 105));
    if (hover) paint(hover, COLOURS[active % COLOURS.length], 90);
    g.putImageData(img, 0, 0);
  }, [photo, objs, active, hover]);

  // Final alpha (all visible objects, grown/shrunk, feathered, maybe inverted) at mask resolution.
  const masks = objs.filter((o) => o.mask && !o.hidden).map((o) => o.mask!);
  const maskKey = masks.map(maskId).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const combined = useMemo(() => (photo && masks.length ? union(masks, photo.mw * photo.mh) : null), [photo, maskKey]);
  const scale = photo ? photo.mw / photo.w : 1;
  const alpha = useMemo(() => {
    if (!photo || !combined) return null;
    const sd = signedDistance(combined, photo.mw, photo.mh);
    return alphaFromDistance(sd, expand * scale, feather * scale, invert);
  }, [photo, combined, expand, feather, invert, scale]);

  // Cutout preview at mask resolution.
  useEffect(() => {
    if (!photo || !alpha || !showCut) return;
    const cv = (cutCv.current ??= document.createElement("canvas"));
    cv.width = photo.mw;
    cv.height = photo.mh;
    const g = cv.getContext("2d")!;
    g.globalCompositeOperation = "source-over";
    g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(photo.full, 0, 0, photo.mw, photo.mh);
    const img = g.getImageData(0, 0, photo.mw, photo.mh);
    for (let i = 0; i < alpha.length; i++) img.data[i * 4 + 3] = alpha[i];
    g.putImageData(img, 0, 0);
  }, [photo, alpha, showCut]);

  const draw = useCallback(() => {
    const cv = view.current;
    if (!cv || !photo || !disp) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(disp.w * dpr),
      H = Math.round(disp.h * dpr);
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
    }
    const g = cv.getContext("2d")!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    g.imageSmoothingQuality = "high";
    if (showCut && alpha && cutCv.current) {
      if (bg !== "none") {
        g.fillStyle = bg === "white" ? "#fff" : "#000";
        g.fillRect(0, 0, W, H);
      }
      g.drawImage(cutCv.current, 0, 0, W, H);
      return;
    }
    g.drawImage(photo.full, 0, 0, W, H);
    if (overlay.current) g.drawImage(overlay.current, 0, 0, W, H);
    const k = W / photo.ew;
    // The active object's box and points.
    const b = drag ?? cur.box;
    if (b) {
      g.setLineDash([6 * dpr, 4 * dpr]);
      g.lineWidth = 2 * dpr;
      g.strokeStyle = "#fff";
      g.strokeRect(Math.min(b[0], b[2]) * k, Math.min(b[1], b[3]) * k, Math.abs(b[2] - b[0]) * k, Math.abs(b[3] - b[1]) * k);
      g.setLineDash([]);
    }
    for (const p of cur.points) {
      const x = p[0] * k,
        y = p[1] * k,
        r = 7 * dpr;
      g.fillStyle = p[2] ? "#16a34a" : "#dc2626";
      g.strokeStyle = "#fff";
      g.lineWidth = 2 * dpr;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.beginPath();
      g.moveTo(x - r * 0.5, y);
      g.lineTo(x + r * 0.5, y);
      if (p[2]) {
        g.moveTo(x, y - r * 0.5);
        g.lineTo(x, y + r * 0.5);
      }
      g.stroke();
    }
  }, [photo, disp, showCut, alpha, bg, drag, cur]);
  useEffect(() => {
    draw();
  }, [draw, objs, hover, alpha]);

  // Full-resolution cutout for download.
  useEffect(() => {
    setBlob(null);
    if (!photo || !alpha) return;
    let off = false;
    const id = setTimeout(() => {
      const a = document.createElement("canvas");
      a.width = photo.mw;
      a.height = photo.mh;
      const ag = a.getContext("2d")!;
      const ai = ag.createImageData(photo.mw, photo.mh);
      for (let i = 0; i < alpha.length; i++) ai.data[i * 4 + 3] = alpha[i];
      ag.putImageData(ai, 0, 0);
      const out = document.createElement("canvas");
      out.width = photo.w;
      out.height = photo.h;
      const g = out.getContext("2d")!;
      g.drawImage(photo.full, 0, 0);
      g.globalCompositeOperation = "destination-in";
      g.imageSmoothingQuality = "high";
      g.drawImage(a, 0, 0, photo.w, photo.h);
      if (bg !== "none") {
        g.globalCompositeOperation = "destination-over";
        g.fillStyle = bg === "white" ? "#fff" : "#000";
        g.fillRect(0, 0, photo.w, photo.h);
      }
      let final = out;
      const bb = crop ? bounds(alpha, photo.mw, photo.mh, 8) : null;
      if (bb) {
        const k = photo.w / photo.mw;
        const x = Math.max(0, Math.floor(bb.x * k)),
          y = Math.max(0, Math.floor(bb.y * k));
        const w = Math.min(photo.w - x, Math.ceil(bb.w * k) + 1),
          h = Math.min(photo.h - y, Math.ceil(bb.h * k) + 1);
        final = document.createElement("canvas");
        final.width = w;
        final.height = h;
        final.getContext("2d")!.drawImage(out, x, y, w, h, 0, 0, w, h);
      }
      const type = bg !== "none" && /jpe?g/i.test(photo.file.type) ? "image/jpeg" : "image/png";
      final.toBlob((b) => !off && setBlob(b), type, 0.95);
    }, 250);
    return () => {
      off = true;
      clearTimeout(id);
    };
  }, [photo, alpha, bg, crop]);

  const saveMask = () => {
    if (!photo || !alpha) return;
    const a = document.createElement("canvas");
    a.width = photo.mw;
    a.height = photo.mh;
    const ag = a.getContext("2d")!;
    const ai = ag.createImageData(photo.mw, photo.mh);
    for (let i = 0; i < alpha.length; i++) {
      const j = i * 4;
      ai.data[j] = ai.data[j + 1] = ai.data[j + 2] = alpha[i];
      ai.data[j + 3] = 255;
    }
    ag.putImageData(ai, 0, 0);
    const out = document.createElement("canvas");
    out.width = photo.w;
    out.height = photo.h;
    const g = out.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(a, 0, 0, photo.w, photo.h);
    out.toBlob((b) => b && download(b, `${base}-mask.png`), "image/png");
  };

  const copyCutout = async () => {
    if (!blob) return;
    try {
      const png = blob.type === "image/png" ? blob : await new Promise<Blob>((res) => createImageBitmap(blob).then((bm) => {
        const cv = document.createElement("canvas");
        cv.width = bm.width;
        cv.height = bm.height;
        cv.getContext("2d")!.drawImage(bm, 0, 0);
        cv.toBlob((b) => res(b!), "image/png");
      }));
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      setErr("");
    } catch {
      setErr(t.errCopy);
    }
  };

  // Pointer input: click adds a point, drag (box mode) draws a box, hover previews the object under the pointer.
  const toEnc = (e: RPointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const p = photo!;
    return { x: Math.max(0, Math.min(p.ew, ((e.clientX - r.left) / r.width) * p.ew)), y: Math.max(0, Math.min(p.eh, ((e.clientY - r.top) / r.height) * p.eh)) };
  };
  const canPrompt = isEncoded && !showCut;
  const onDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!canPrompt) return;
    const p = toEnc(e);
    if (mode === "box") {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag([p.x, p.y, p.x, p.y]);
      return;
    }
    const label: 0 | 1 = mode === "remove" || e.altKey || e.button === 2 ? 0 : 1;
    setPrompts([...cur.points, [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, label]], cur.box);
  };
  const onMove = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!canPrompt) return;
    const p = toEnc(e);
    if (drag) {
      setDrag([drag[0], drag[1], p.x, p.y]);
      return;
    }
    // Hover preview: only for an empty object with a mouse, and never more than one decode at a time.
    if (e.pointerType !== "mouse" || mode === "box" || cur.points.length || cur.box) return;
    hoverAt.current = p;
    const key = cur.key;
    worker()
      .then((w) => w.decode([[p.x, p.y, 1]], null))
      .then((r) => {
        if (!r || hoverAt.current !== p || !photo) return;
        if (hist.state.objs[hist.state.active]?.key !== key) return;
        const cands: Cands = { logits: r.logits, count: r.count, lw: r.lw, lh: r.lh, vw: r.vw, vh: r.vh, scores: r.scores };
        setHover(toMask(cands, best(r.scores, r.count), null));
      })
      .catch(() => {});
  };
  const onUp = () => {
    if (!drag) return;
    const b: Box = [Math.min(drag[0], drag[2]), Math.min(drag[1], drag[3]), Math.max(drag[0], drag[2]), Math.max(drag[1], drag[3])];
    setDrag(null);
    if (b[2] - b[0] < 4 || b[3] - b[1] < 4) return;
    setPrompts(cur.points, b);
  };
  const onLeave = () => {
    hoverAt.current = null;
    setHover(null);
  };

  const addObject = () => {
    hist.set((h) => ({ objs: [...h.objs.filter((o) => o.points.length || o.box), newObj()], active: h.objs.filter((o) => o.points.length || o.box).length }));
    setHover(null);
  };
  const removeObject = (i: number) =>
    hist.set((h) => {
      const objs = h.objs.filter((_, j) => j !== i);
      if (!objs.length) objs.push(newObj());
      return { objs, active: Math.min(objs.length - 1, i <= h.active ? Math.max(0, h.active - 1) : h.active) };
    });
  const otherShape = () => {
    if (!cur.cands || cur.cands.count < 2) return;
    const pick = (cur.pick + 1) % cur.cands.count;
    const mask = toMask(cur.cands, pick, cur.box);
    hist.set((h) => ({ ...h, objs: h.objs.map((o) => (o.key === cur.key ? { ...o, pick, mask } : o)) }));
  };
  const undoPoint = () => {
    if (cur.points.length) setPrompts(cur.points.slice(0, -1), cur.box);
    else if (cur.box) setPrompts([], null);
  };

  // Keyboard shortcuts (not while typing).
  useEffect(() => {
    if (!photo) return;
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable=true], [role=slider]") || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "a") setMode("add");
      else if (k === "r") setMode("remove");
      else if (k === "b") setMode("box");
      else if (k === "n") addObject();
      else if (k === "s") otherShape();
      else if (k === "p") setShowCut((x) => !x);
      else if (e.key === "Backspace") undoPoint();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  const pct = (x: number) => Math.round(x * 100);
  const base = photo ? photo.file.name.replace(/\.[a-z0-9]+$/i, "") : "image";
  const outName = `${base}-cutout.${blob?.type === "image/jpeg" ? "jpg" : "png"}`;
  const sizeLabel = variant ? formatBytes(variant.bytes) : "";
  const deviceLabel = model.device === "webgpu" ? t.backendGpu : t.backendCpu;
  const hasMask = !!combined && area(combined) > 0;

  const modelChips = (
    <div className="space-y-1">
      <ChipGroup
        label={t.model}
        showLabel
        value={modelId}
        onChange={(v) => setModelId(v as SegModelId)}
        options={[
          { value: "slimsam", label: t.modelFast },
          { value: "sam2", label: t.modelAccurate, disabled: hw ? !hw.webgpu : false },
        ]}
      />
      <p className="text-xs text-text-tertiary">
        {modelId === "slimsam" ? t.modelFastHint : t.modelAccurateHint}
        {hw && !hw.webgpu && ` ${t.noGpu}`}
      </p>
    </div>
  );

  const modelPanel =
    model.phase !== "ready" ? (
      <Panel className="space-y-2">
        <h2 className="text-sm font-semibold text-text-primary">{t.modelTitle}</h2>
        {model.phase === "downloading" || model.phase === "loading" ? (
          <>
            <p className="text-sm text-text-secondary" aria-live="polite">
              {model.phase === "loading" ? t.modelLoading : fmt(t.modelProgress, { loaded: formatBytes(model.loaded), total: formatBytes(model.total || variant?.bytes || 0) })}
            </p>
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
              <div className="h-full rounded-full bg-brand-primary transition-[width] motion-reduce:transition-none" style={{ width: `${model.phase === "loading" ? 100 : pct(model.loaded / (model.total || 1))}%` }} />
            </div>
            {model.phase === "downloading" && (
              <Button type="button" size="sm" variant="secondary" onClick={() => seg.current?.pause()}>
                {t.modelPause}
              </Button>
            )}
          </>
        ) : variant ? (
          <>
            <p className="text-sm text-text-secondary">{fmt(t.modelNeeded, { name: modelId === "slimsam" ? "SlimSAM" : "SAM 2.1 tiny", size: sizeLabel, licence: spec.licence })}</p>
            <Button type="button" size="sm" onClick={loadModel} disabled={model.phase === "unknown"}>
              {t.modelDownload} ({sizeLabel})
            </Button>
          </>
        ) : (
          <p className="text-sm text-text-secondary">{t.needsGpu}</p>
        )}
      </Panel>
    ) : null;

  if (!photo)
    return (
      <div className="space-y-4">
        <FileDrop accept="image/jpeg,image/png,image/webp,image/avif,image/bmp,image/gif" onFiles={open} c={c} hint={t.hint} sample={async () => [await sampleScene()]} />
        <ErrorText variant="panel" msg={err} />
        <Panel className="space-y-3">{modelChips}</Panel>
        {modelPanel}
        <p className="text-xs text-text-tertiary">{t.privacy}</p>
      </div>
    );

  const status = !ready ? t.statusModel : encoding || !isEncoded ? t.statusEncoding : showCut ? t.statusPreview : mode === "box" ? t.statusBox : cur.points.length || cur.box ? t.statusRefine : t.statusClick;

  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <ChipGroup
            label={t.mode}
            value={mode}
            onChange={(v) => setMode(v as Mode)}
            options={[
              { value: "add", label: t.modeAdd },
              { value: "remove", label: t.modeRemove },
              { value: "box", label: t.modeBox },
            ]}
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <IconButton label={t.undo} variant="secondary" size="md" disabled={!hist.canUndo} onClick={hist.undo}>
              <Undo2 size={16} className="rtl:-scale-x-100" />
            </IconButton>
            <IconButton label={t.redo} variant="secondary" size="md" disabled={!hist.canRedo} onClick={hist.redo}>
              <Redo2 size={16} className="rtl:-scale-x-100" />
            </IconButton>
            <Button type="button" variant="secondary" disabled={!cur.cands || cur.cands.count < 2} onClick={otherShape}>
              {t.otherShape}
            </Button>
            <Button type="button" variant={showCut ? "primary" : "secondary"} aria-pressed={showCut} disabled={!hasMask} onClick={() => setShowCut((x) => !x)}>
              {t.preview}
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2" role="list" aria-label={t.objects}>
          {objs.map((o, i) => {
            const [r, g, b] = COLOURS[i % COLOURS.length];
            return (
              <div key={o.key} role="listitem" className={`flex items-center gap-1 rounded-full border ps-1 pe-0.5 ${i === active ? "border-brand-primary" : "border-border"}`}>
                <button type="button" className="flex min-h-9 items-center gap-1.5 rounded-full px-2 text-sm text-text-primary" aria-pressed={i === active} onClick={() => hist.set((h) => ({ ...h, active: i }), { history: false })}>
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: `rgb(${r},${g},${b})`, opacity: o.hidden ? 0.3 : 1 }} aria-hidden="true" />
                  {fmt(t.object, { n: i + 1 })}
                </button>
                <Check label={<span className="sr-only">{fmt(t.showObject, { n: i + 1 })}</span>} v={!o.hidden} set={(v) => hist.set((h) => ({ ...h, objs: h.objs.map((x) => (x.key === o.key ? { ...x, hidden: !v } : x)) }))} />
                <IconButton label={fmt(t.deleteObject, { n: i + 1 })} variant="ghost" size="sm" onClick={() => removeObject(i)}>
                  <Trash2 size={14} />
                </IconButton>
              </div>
            );
          })}
          <Button type="button" variant="ghost" size="sm" className="gap-1" onClick={addObject} disabled={!cur.points.length && !cur.box}>
            <Plus size={14} aria-hidden="true" />
            {t.newObject}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" size="sm" disabled={!cur.points.length && !cur.box} onClick={() => setPrompts([], null)}>
            {t.clearObject}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setPhoto(null);
              setEncoded(null);
              setBlob(null);
            }}
          >
            {t.newPhoto}
          </Button>
        </div>
      </Panel>

      <ErrorText variant="panel" msg={err} />
      {modelPanel}

      <div ref={box} className="flex min-w-0 flex-col items-center gap-2">
        {disp && (
          <div className="relative max-w-full" style={{ width: disp.w, height: disp.h, ...(showCut && bg === "none" ? STAGE_CHECKER : {}) }}>
            <canvas
              ref={view}
              role="img"
              aria-label={t.canvasLabel}
              className={`block h-full w-full touch-none rounded-lg ${canPrompt ? "cursor-crosshair" : "cursor-default"} ${encoding ? "opacity-80" : ""}`}
              style={{ width: disp.w, height: disp.h }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onPointerLeave={onLeave}
              onContextMenu={(e) => e.preventDefault()}
            />
            {(encoding || (ready && !isEncoded)) && (
              <div className="absolute inset-x-0 bottom-0 h-1 overflow-hidden rounded-b-lg bg-black/20" aria-hidden="true">
                <div className="h-full w-1/3 animate-pulse bg-brand-primary motion-reduce:animate-none" />
              </div>
            )}
          </div>
        )}
        <p className="text-center text-xs text-text-tertiary" aria-live="polite">
          {status}
          {ready && ` · ${deviceLabel}`}
        </p>
        <p className="text-center text-xs text-text-tertiary">
          {photo.w} x {photo.h} · {t.keys}
        </p>
      </div>

      <Panel className="space-y-3">
        <h2 className="text-sm font-semibold text-text-primary">{t.refine}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Slider label={t.grow} value={expand} onChange={setExpand} min={-40} max={40} step={1} formatValue={(v) => `${v > 0 ? "+" : ""}${v} px`} thumbLabel={t.grow} />
          <Slider label={t.feather} value={feather} onChange={setFeather} min={0} max={40} step={1} formatValue={(v) => `${v} px`} thumbLabel={t.feather} />
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <ChipGroup
            label={t.background}
            showLabel
            value={bg}
            onChange={(v) => setBg(v as Bg)}
            options={[
              { value: "none", label: t.bgNone },
              { value: "white", label: t.bgWhite },
              { value: "black", label: t.bgBlack },
            ]}
          />
          <Check label={t.invert} v={invert} set={setInvert} />
          <Check label={t.crop} v={crop} set={setCrop} />
        </div>
      </Panel>

      {hasMask ? (
        <FileResult
          c={c}
          blob={blob}
          filename={outName}
          extra={
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" size="md" onClick={copyCutout} disabled={!blob}>
                {t.copy}
              </Button>
              <Button type="button" variant="secondary" size="md" onClick={saveMask}>
                {t.saveMask}
              </Button>
            </div>
          }
        />
      ) : (
        <p className="text-xs text-text-tertiary">{t.nothingYet}</p>
      )}

      <Panel className="space-y-3">
        {modelChips}
        {ready && (
          <p className="text-xs text-text-tertiary">
            {fmt(t.modelReady, { device: deviceLabel, size: sizeLabel })}{" "}
            <button type="button" className="underline underline-offset-2" onClick={removeModel}>
              {t.modelDelete}
            </button>
          </p>
        )}
      </Panel>
      <p className="text-xs text-text-tertiary">{t.privacy}</p>
    </div>
  );
}
