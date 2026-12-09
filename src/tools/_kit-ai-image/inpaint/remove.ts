// Main-thread side of the object remover: the worker client, and the full-resolution pipeline. Each brushed
// region is cut out with context, sent through LaMa at 512 px (or PatchMatch at up to 900 px), scaled back and
// blended into the original with a feathered edge, so pixels outside the brush stay untouched at full resolution.
import { SIZE, type WIn, type WOut } from "./model";
import { blend, cropFor, dilate, feather, fitSquare, mirrorPad, regions, type Box } from "./regions";

type Pending = { res: (v: unknown) => void; rej: (e: Error & { kind?: string }) => void; onP?: (f: number) => void };

export class Inpainter {
  private w: Worker;
  private id = 0;
  private pending = new Map<number, Pending>();
  private loadP: { res: (b: "webgpu" | "wasm") => void; rej: (e: Error & { kind?: string }) => void; onP?: (l: number, t: number) => void; onLoading?: () => void } | null = null;
  private statusP: ((s: { cached: boolean; webgpu: boolean }) => void) | null = null;

  constructor() {
    this.w = new Worker(new URL("./inpaint.worker.ts", import.meta.url), { type: "module" });
    this.w.onmessage = (e: MessageEvent<WOut>) => this.on(e.data);
    this.w.onerror = () => {
      const err = Object.assign(new Error("worker"), { kind: "other" });
      this.loadP?.rej(err);
      for (const p of this.pending.values()) p.rej(err);
      this.pending.clear();
    };
  }
  private send(m: WIn, t: Transferable[] = []) {
    this.w.postMessage(m, t);
  }
  private on(m: WOut) {
    switch (m.type) {
      case "status":
        this.statusP?.(m);
        this.statusP = null;
        break;
      case "progress":
        this.loadP?.onP?.(m.loaded, m.total);
        break;
      case "loading":
        this.loadP?.onLoading?.();
        break;
      case "ready":
        this.loadP?.res(m.backend);
        this.loadP = null;
        break;
      case "lamaDone":
        this.pending.get(m.id)?.res(m.out);
        this.pending.delete(m.id);
        break;
      case "patchProgress":
        this.pending.get(m.id)?.onP?.(m.f);
        break;
      case "patchDone":
        this.pending.get(m.id)?.res(m.rgba);
        this.pending.delete(m.id);
        break;
      case "error": {
        const err = Object.assign(new Error(m.message), { kind: m.kind });
        if (m.id !== undefined && this.pending.has(m.id)) {
          this.pending.get(m.id)!.rej(err);
          this.pending.delete(m.id);
        } else if (this.loadP) {
          this.loadP.rej(err);
          this.loadP = null;
        }
      }
    }
  }
  status(): Promise<{ cached: boolean; webgpu: boolean }> {
    return new Promise((res) => {
      this.statusP = res;
      this.send({ type: "status" });
    });
  }
  load(onP?: (loaded: number, total: number) => void, onLoading?: () => void): Promise<"webgpu" | "wasm"> {
    return new Promise((res, rej) => {
      this.loadP = { res, rej, onP, onLoading };
      this.send({ type: "load" });
    });
  }
  cancel() {
    this.send({ type: "cancel" });
  }
  lama(image: Float32Array, mask: Float32Array): Promise<Float32Array> {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { res: res as (v: unknown) => void, rej });
      this.send({ type: "lama", id, image, mask }, [image.buffer, mask.buffer]);
    });
  }
  patch(rgba: Uint8ClampedArray, w: number, h: number, mask: Uint8Array, onP?: (f: number) => void): Promise<Uint8ClampedArray> {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { res: res as (v: unknown) => void, rej, onP });
      this.send({ type: "patch", id, rgba, w, h, mask }, [rgba.buffer, mask.buffer]);
    });
  }
  terminate() {
    this.w.terminate();
  }
}

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};
const ctx2d = (c: HTMLCanvasElement) => c.getContext("2d", { willReadFrequently: true })!;

/** Max-pool a binary mask of sw x sh into dw x dh (any source pixel set -> set). */
function poolMask(src: Uint8Array, sw: number, sh: number, dw: number, dh: number): Uint8Array {
  const out = new Uint8Array(dw * dh);
  const fx = sw / dw,
    fy = sh / dh;
  for (let y = 0; y < dh; y++) {
    const y0 = Math.floor(y * fy),
      y1 = Math.max(y0 + 1, Math.ceil((y + 1) * fy));
    for (let x = 0; x < dw; x++) {
      const x0 = Math.floor(x * fx),
        x1 = Math.max(x0 + 1, Math.ceil((x + 1) * fx));
      let v = 0;
      for (let yy = y0; yy < y1 && yy < sh && !v; yy++) for (let xx = x0; xx < x1 && xx < sw; xx++) if (src[yy * sw + xx]) ((v = 1), (xx = x1));
      out[y * dw + x] = v;
    }
  }
  return out;
}

export type Engine = "ai" | "quick";

/**
 * Remove the masked objects from `src` (full resolution). The mask is mw x mh (a scaled-down copy of the image
 * size is fine); 1 = remove. Returns a new canvas.
 */
export async function removeObjects(src: HTMLCanvasElement, mask: Uint8Array, mw: number, mh: number, engine: Engine, inp: Inpainter, onProgress?: (f: number) => void): Promise<HTMLCanvasElement> {
  const W = src.width,
    H = src.height;
  const kx = W / mw,
    ky = H / mh;
  const out = canvas(W, H);
  const octx = ctx2d(out);
  octx.drawImage(src, 0, 0);
  const boxes = regions(mask, mw, mh, Math.ceil(24 / kx) + 2).map(
    (b): Box => ({ x: Math.max(0, Math.floor(b.x * kx) - 1), y: Math.max(0, Math.floor(b.y * ky) - 1), w: Math.min(W, Math.ceil(b.w * kx) + 2), h: Math.min(H, Math.ceil(b.h * ky) + 2) }),
  );
  for (let bi = 0; bi < boxes.length; bi++) {
    const crop = cropFor(boxes[bi], W, H, engine === "ai" ? SIZE : 256);
    // The region's mask at crop resolution.
    const cm = new Uint8Array(crop.w * crop.h);
    for (let y = 0; y < crop.h; y++) {
      const my = Math.min(mh - 1, Math.floor((crop.y + y) / ky)) * mw;
      for (let x = 0; x < crop.w; x++) cm[y * crop.w + x] = mask[my + Math.min(mw - 1, Math.floor((crop.x + x) / kx))];
    }
    const step = (f: number) => onProgress?.((bi + f) / boxes.length);
    let fill: HTMLCanvasElement;
    let scale: number;
    if (engine === "ai") {
      const fit = fitSquare(crop.w, crop.h, SIZE);
      scale = fit.s;
      const c512 = canvas(SIZE, SIZE);
      const g = ctx2d(c512);
      g.imageSmoothingQuality = "high";
      g.drawImage(out, crop.x, crop.y, crop.w, crop.h, 0, 0, fit.w, fit.h);
      const px = g.getImageData(0, 0, SIZE, SIZE).data;
      const N = SIZE * SIZE;
      const img = new Float32Array(3 * N);
      for (let i = 0; i < N; i++) {
        img[i] = px[i * 4] / 255;
        img[N + i] = px[i * 4 + 1] / 255;
        img[2 * N + i] = px[i * 4 + 2] / 255;
      }
      mirrorPad(img, SIZE, fit.w, fit.h, 3);
      const small = dilate(poolMask(cm, crop.w, crop.h, fit.w, fit.h), fit.w, fit.h, 3);
      const m = new Float32Array(N);
      for (let y = 0; y < fit.h; y++) for (let x = 0; x < fit.w; x++) m[y * SIZE + x] = small[y * fit.w + x];
      step(0.1);
      const res = await inp.lama(img, m);
      const id = new ImageData(SIZE, SIZE);
      for (let i = 0; i < N; i++) {
        id.data[i * 4] = res[i];
        id.data[i * 4 + 1] = res[N + i];
        id.data[i * 4 + 2] = res[2 * N + i];
        id.data[i * 4 + 3] = 255;
      }
      g.putImageData(id, 0, 0);
      fill = canvas(crop.w, crop.h);
      const fg = ctx2d(fill);
      fg.imageSmoothingQuality = "high";
      fg.drawImage(c512, 0, 0, fit.w, fit.h, 0, 0, crop.w, crop.h);
    } else {
      scale = Math.min(1, 900 / Math.max(crop.w, crop.h));
      const ww = Math.max(1, Math.round(crop.w * scale)),
        wh = Math.max(1, Math.round(crop.h * scale));
      const wc = canvas(ww, wh);
      const g = ctx2d(wc);
      g.imageSmoothingQuality = "high";
      g.drawImage(out, crop.x, crop.y, crop.w, crop.h, 0, 0, ww, wh);
      const wm = dilate(poolMask(cm, crop.w, crop.h, ww, wh), ww, wh, 2);
      const rgba = await inp.patch(g.getImageData(0, 0, ww, wh).data, ww, wh, wm, step);
      g.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, ww, wh), 0, 0);
      fill = canvas(crop.w, crop.h);
      const fg = ctx2d(fill);
      fg.imageSmoothingQuality = "high";
      fg.drawImage(wc, 0, 0, ww, wh, 0, 0, crop.w, crop.h);
    }
    const base = octx.getImageData(crop.x, crop.y, crop.w, crop.h);
    const up = 1 / Math.min(1, scale);
    const a = feather(cm, crop.w, crop.h, Math.max(2, Math.round(2 * up)), Math.max(1, Math.round(1.5 * up)));
    blend(base.data, ctx2d(fill).getImageData(0, 0, crop.w, crop.h).data, a);
    octx.putImageData(base, crop.x, crop.y);
    step(1);
  }
  return out;
}
