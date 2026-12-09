// Frame-by-frame animation document: size, timing, a layer stack shared by all frames, and one pixel canvas ("cel")
// per frame per layer, created on first paint. Rendering, a drawn sample, and save/load (IndexedDB autosave and a
// portable project zip) live here so other kit tools (stop motion, comic panels) can reuse them.
import { kvGet, kvSet, newId } from "../idb";
import { composite, newLayer, type Layer } from "../layers";
import { blobToCanvas, canvasToBlob, ctxOf, drawFitted, isBlank, loadImage, newCanvas } from "../raster";
import type { LoopMode } from "../export";

export type BgImage = { dataURL: string; fit: "contain" | "cover" | "stretch"; opacity: number; inExport: boolean; img?: HTMLImageElement };
export type AnimFrame = { id: string; hold: number; cels: Map<string, HTMLCanvasElement> };
export type AnimDoc = {
  name: string;
  w: number;
  h: number;
  fps: number;
  loop: LoopMode;
  /** "transparent" or a hex colour. */
  bg: string;
  bgImage: BgImage | null;
  layers: Layer[];
  frames: AnimFrame[];
};

export const MAX_FRAMES = 600;
export const MAX_LAYERS = 8;
export const SIZE_PRESETS = [
  { id: "640x480", w: 640, h: 480 },
  { id: "800x600", w: 800, h: 600 },
  { id: "1280x720", w: 1280, h: 720 },
  { id: "1080x1080", w: 1080, h: 1080 },
  { id: "1080x1920", w: 1080, h: 1920 },
  { id: "512x512", w: 512, h: 512 },
  { id: "320x240", w: 320, h: 240 },
] as const;

export const newFrame = (): AnimFrame => ({ id: newId(), hold: 1, cels: new Map() });

export function blankDoc(name: string, w: number, h: number, fps: number, layerName: string): AnimDoc {
  return { name, w, h, fps, loop: "loop", bg: "#ffffff", bgImage: null, layers: [newLayer(newId(), layerName)], frames: [newFrame()] };
}

/** The cel of a layer in a frame, created (empty) when missing. */
export function celOf(doc: AnimDoc, f: AnimFrame, layerId: string): HTMLCanvasElement {
  let c = f.cels.get(layerId);
  if (!c) {
    c = newCanvas(doc.w, doc.h);
    f.cels.set(layerId, c);
  }
  return c;
}

export function cloneFrame(f: AnimFrame): AnimFrame {
  const cels = new Map<string, HTMLCanvasElement>();
  for (const [k, c] of f.cels) {
    const n = newCanvas(c.width, c.height);
    ctxOf(n).drawImage(c, 0, 0);
    cels.set(k, n);
  }
  return { id: newId(), hold: f.hold, cels };
}

/** Draw the background (colour and image) of the document. */
export function drawBackground(ctx: CanvasRenderingContext2D, doc: AnimDoc, opts: { transparent?: boolean; forExport?: boolean } = {}) {
  if (!opts.transparent && doc.bg !== "transparent") {
    ctx.fillStyle = doc.bg;
    ctx.fillRect(0, 0, doc.w, doc.h);
  }
  const bi = doc.bgImage;
  if (bi?.img && (!opts.forExport || bi.inExport)) {
    ctx.save();
    ctx.globalAlpha = bi.opacity;
    drawFitted(ctx, bi.img, doc.w, doc.h, bi.fit);
    ctx.restore();
  }
}

/** Draw one frame's visible layers. */
export function drawFrameLayers(ctx: CanvasRenderingContext2D, doc: AnimDoc, f: AnimFrame, alpha = 1) {
  composite(ctx, doc.layers, (id) => f.cels.get(id), { alpha });
}

/** A finished frame for export at `scale`. */
export function renderFrame(doc: AnimDoc, f: AnimFrame, scale = 1, transparent = false): HTMLCanvasElement {
  const c = newCanvas(doc.w * scale, doc.h * scale);
  const x = ctxOf(c);
  x.imageSmoothingQuality = "high";
  x.scale(scale, scale);
  drawBackground(x, doc, { transparent, forExport: true });
  drawFrameLayers(x, doc, f);
  return c;
}

export async function attachBgImage(bi: BgImage | null): Promise<BgImage | null> {
  if (!bi) return null;
  try {
    return { ...bi, img: await loadImage(bi.dataURL) };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ sample */

/** A short bouncing-ball loop (12 frames, two layers), drawn in code so the tool is not empty on arrival. */
export function sampleDoc(name: string, layerNames: [string, string]): AnimDoc {
  const w = 640,
    h = 480;
  const ground = newLayer(newId(), layerNames[0]);
  const ball = newLayer(newId(), layerNames[1]);
  const n = 12;
  const frames: AnimFrame[] = [];
  for (let i = 0; i < n; i++) {
    const f = newFrame();
    const t = i / n;
    // Bounce: |cos| arc, squash at the bottom.
    const hgt = Math.abs(Math.cos(Math.PI * t));
    const y = 380 - hgt * 260;
    const squash = hgt < 0.18 ? 1 + (0.18 - hgt) * 2.2 : 1;
    const x = 120 + t * 400;
    const g = newCanvas(w, h);
    const gx = ctxOf(g);
    gx.strokeStyle = "#1f2937";
    gx.lineWidth = 4;
    gx.lineCap = "round";
    gx.beginPath();
    gx.moveTo(40, 412);
    gx.lineTo(600, 412);
    gx.stroke();
    // Shadow grows as the ball falls.
    gx.fillStyle = "rgba(31,41,55,0.18)";
    gx.beginPath();
    gx.ellipse(x, 416, 30 + (1 - hgt) * 18, 6, 0, 0, Math.PI * 2);
    gx.fill();
    f.cels.set(ground.id, g);
    const b = newCanvas(w, h);
    const bx = ctxOf(b);
    const rx = 34 * squash,
      ry = 34 / squash;
    bx.fillStyle = "#f97316";
    bx.strokeStyle = "#1f2937";
    bx.lineWidth = 4;
    bx.beginPath();
    bx.ellipse(x, y + (34 - ry), rx, ry, 0, 0, Math.PI * 2);
    bx.fill();
    bx.stroke();
    bx.strokeStyle = "rgba(255,255,255,0.7)";
    bx.lineWidth = 5;
    bx.lineCap = "round";
    bx.beginPath();
    bx.arc(x - 8, y + (34 - ry) - 8, ry * 0.55, Math.PI * 1.1, Math.PI * 1.45);
    bx.stroke();
    f.cels.set(ball.id, b);
    frames.push(f);
  }
  return { name, w, h, fps: 12, loop: "loop", bg: "#ffffff", bgImage: null, layers: [ground, ball], frames };
}

/* ------------------------------------------------------------------ save / load */

type FrameMeta = { id: string; hold: number; cels: string[] };
export type DocMeta = Omit<AnimDoc, "frames" | "bgImage"> & { v: 1; frames: FrameMeta[]; bgImage: Omit<BgImage, "img"> | null };

const celKey = (f: string, l: string) => `${f}_${l}`;

function metaOf(doc: AnimDoc, celIds: (f: AnimFrame) => string[]): DocMeta {
  const { frames, bgImage, ...rest } = doc;
  return {
    v: 1,
    ...rest,
    bgImage: bgImage ? { dataURL: bgImage.dataURL, fit: bgImage.fit, opacity: bgImage.opacity, inExport: bgImage.inExport } : null,
    frames: frames.map((f) => ({ id: f.id, hold: f.hold, cels: celIds(f) })),
  };
}

/**
 * Autosave writer: keeps encoded PNGs of cels and re-encodes only cels marked dirty, so saving a long animation after
 * one stroke costs one PNG encode.
 */
export function createAutosave(key = "current") {
  const cache = new Map<string, Blob>();
  const dirty = new Set<string>();
  return {
    markDirty(frameId: string, layerId: string) {
      dirty.add(celKey(frameId, layerId));
    },
    markAllDirty() {
      cache.clear();
    },
    async save(doc: AnimDoc): Promise<boolean> {
      const cels: Record<string, Blob> = {};
      const live = new Set<string>();
      for (const f of doc.frames)
        for (const l of doc.layers) {
          const c = f.cels.get(l.id);
          if (!c) continue;
          const k = celKey(f.id, l.id);
          live.add(k);
          let b = cache.get(k);
          if (!b || dirty.has(k)) {
            if (isBlank(c)) {
              cache.delete(k);
              live.delete(k);
              continue;
            }
            b = await canvasToBlob(c);
            cache.set(k, b);
          }
          cels[k] = b;
        }
      dirty.clear();
      for (const k of [...cache.keys()]) if (!live.has(k)) cache.delete(k);
      const meta = metaOf(doc, (f) => doc.layers.filter((l) => cels[celKey(f.id, l.id)]).map((l) => l.id));
      return kvSet("animData", key, { meta, cels, saved: Date.now() });
    },
    seed(doc: AnimDoc, stored: Record<string, Blob>) {
      for (const [k, b] of Object.entries(stored)) cache.set(k, b);
      void doc;
    },
  };
}

async function fromParts(meta: DocMeta, getCel: (k: string) => Promise<Blob | undefined>): Promise<AnimDoc> {
  const frames: AnimFrame[] = [];
  for (const fm of meta.frames.slice(0, MAX_FRAMES)) {
    const cels = new Map<string, HTMLCanvasElement>();
    for (const lid of fm.cels) {
      const b = await getCel(celKey(fm.id, lid));
      if (b) cels.set(lid, await blobToCanvas(b, meta.w, meta.h));
    }
    frames.push({ id: fm.id, hold: Math.max(1, fm.hold | 0), cels });
  }
  return {
    name: meta.name,
    w: meta.w,
    h: meta.h,
    fps: meta.fps,
    loop: meta.loop,
    bg: meta.bg,
    layers: meta.layers.slice(0, MAX_LAYERS),
    frames: frames.length ? frames : [newFrame()],
    bgImage: await attachBgImage(meta.bgImage ? { ...meta.bgImage } : null),
  };
}

export async function loadAutosave(key = "current"): Promise<{ doc: AnimDoc; cels: Record<string, Blob> } | null> {
  const rec = await kvGet<{ meta: DocMeta; cels: Record<string, Blob> }>("animData", key);
  if (!rec?.meta?.frames?.length) return null;
  try {
    return { doc: await fromParts(rec.meta, async (k) => rec.cels[k]), cels: rec.cels };
  } catch {
    return null;
  }
}

/** A portable project file: project.json plus one PNG per non-empty cel. */
export async function projectZip(doc: AnimDoc): Promise<Blob> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  const ids: Record<string, string[]> = {};
  for (const f of doc.frames) {
    ids[f.id] = [];
    for (const l of doc.layers) {
      const c = f.cels.get(l.id);
      if (!c || isBlank(c)) continue;
      zip.file(`cels/${celKey(f.id, l.id)}.png`, await canvasToBlob(c));
      ids[f.id].push(l.id);
    }
  }
  zip.file("project.json", JSON.stringify({ app: "nifkit-animation", ...metaOf(doc, (f) => ids[f.id]) }, null, 1));
  return zip.generateAsync({ type: "blob" });
}

export async function openProjectZip(file: Blob): Promise<AnimDoc> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(file);
  const pj = zip.file("project.json");
  if (!pj) throw new Error("no-project");
  const meta = JSON.parse(await pj.async("string")) as DocMeta;
  if (!meta.frames || !meta.layers || !(meta.w > 0) || !(meta.h > 0)) throw new Error("bad-project");
  meta.w = Math.min(4096, meta.w | 0);
  meta.h = Math.min(4096, meta.h | 0);
  return fromParts(meta, async (k) => {
    const e = zip.file(`cels/${k}.png`);
    return e ? new Blob([await e.async("arraybuffer")], { type: "image/png" }) : undefined;
  });
}
