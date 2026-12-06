/// <reference lib="webworker" />
// AI background removal off the main thread: BiRefNet-lite (MIT licence, onnx-community/BiRefNet_lite-ONNX) run by
// transformers.js + ONNX Runtime Web, both loaded from jsDelivr / Hugging Face on first use and kept in the
// browser's cache. The photo stays in this worker; only the model files are downloaded.
/* eslint-disable @typescript-eslint/no-explicit-any */

const TF_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";
export const MODEL_ID = "onnx-community/BiRefNet_lite-ONNX";

export type MatteIn = { id: number; device: "webgpu" | "wasm"; dtype: "fp16" | "fp32"; w: number; h: number; rgba: ArrayBuffer };
export type MatteOut =
  | { id: number; type: "progress"; phase: "download" | "run"; value: number }
  | { id: number; type: "done"; w: number; h: number; mask: ArrayBuffer }
  | { id: number; type: "error"; message: string };

const post = (m: MatteOut, transfer?: Transferable[]) => (self as unknown as Worker).postMessage(m, transfer ?? []);

let tf: Promise<any> | null = null;
const models = new Map<string, Promise<{ model: any; processor: any }>>();

function load(device: MatteIn["device"], dtype: MatteIn["dtype"], onDownload: (f: number) => void) {
  const key = `${device}|${dtype}`;
  if (!models.has(key)) {
    const p = (async () => {
      tf ??= import(/* webpackIgnore: true */ TF_URL as string);
      const T = await tf;
      T.env.allowLocalModels = false;
      const files = new Map<string, { loaded: number; total: number }>();
      const progress_callback = (e: any) => {
        if (e.status === "progress" && e.total) {
          files.set(e.file, { loaded: e.loaded, total: e.total });
          let a = 0,
            b = 0;
          for (const v of files.values()) {
            a += v.loaded;
            b += v.total;
          }
          onDownload(b ? a / b : 0);
        }
      };
      const [model, processor] = await Promise.all([T.AutoModel.from_pretrained(MODEL_ID, { device, dtype, progress_callback }), T.AutoProcessor.from_pretrained(MODEL_ID, { progress_callback })]);
      return { model, processor };
    })();
    p.catch(() => models.delete(key));
    models.set(key, p);
  }
  return models.get(key)!;
}

self.onmessage = async (e: MessageEvent<MatteIn>) => {
  const msg = e.data;
  const id = msg.id;
  try {
    const { model, processor } = await load(msg.device, msg.dtype, (v) => post({ id, type: "progress", phase: "download", value: v }));
    post({ id, type: "progress", phase: "run", value: 0 });
    const T = await tf!;
    const src = new Uint8ClampedArray(msg.rgba);
    const rgb = new Uint8ClampedArray(msg.w * msg.h * 3);
    for (let i = 0, j = 0; i < src.length; i += 4, j += 3) {
      rgb[j] = src[i];
      rgb[j + 1] = src[i + 1];
      rgb[j + 2] = src[i + 2];
    }
    const { pixel_values } = await processor(new T.RawImage(rgb, msg.w, msg.h, 3));
    const { output_image } = await model({ input_image: pixel_values });
    let out = output_image[0];
    if (out.type !== "float32") out = out.to("float32");
    const dims = out.dims as number[];
    const mh = dims[dims.length - 2],
      mw = dims[dims.length - 1];
    const logits = out.data as Float32Array;
    const mask = new Uint8ClampedArray(mw * mh);
    for (let i = 0; i < mask.length; i++) mask[i] = 255 / (1 + Math.exp(-logits[i]));
    post({ id, type: "done", w: mw, h: mh, mask: mask.buffer }, [mask.buffer]);
  } catch (err) {
    post({ id, type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
