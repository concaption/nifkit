// MediaPipe Tasks Vision (Apache-2.0), loaded from a pinned jsDelivr URL the first time a tool needs it, never at
// page load. Model files come from Google's public model bucket and are cached by the browser. Images and video
// frames are processed on this device; nothing is uploaded.
/* eslint-disable @typescript-eslint/no-explicit-any */

const VER = "0.10.14";
const BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VER}`;
const MODELS = "https://storage.googleapis.com/mediapipe-models";

export const MODEL = {
  selfie: { url: `${MODELS}/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite`, mb: 0.25 },
  face: { url: `${MODELS}/face_landmarker/face_landmarker/float16/1/face_landmarker.task`, mb: 3.8 },
  gesture: { url: `${MODELS}/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task`, mb: 8.4 },
  objects: { url: `${MODELS}/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite`, mb: 7.3 },
} as const;
/** Size of the shared runtime (script + wasm), in MB, for the UI note. */
export const RUNTIME_MB = 10;

/** Sample photos (Apache-2.0, from the TensorFlow.js models repository), fetched only when the user asks for one. */
const SAMPLES = "https://cdn.jsdelivr.net/gh/tensorflow/tfjs-models@c731b9ebbd6f4c9e8bf99b0df76bbdbf9c25b07f";
export const SAMPLE = {
  person: `${SAMPLES}/pose-detection/test_data/pose.jpg`,
  beach: `${SAMPLES}/coco-ssd/demo/image1.jpg`,
};

export async function sampleFile(url: string, name: string): Promise<File[]> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return [new File([await res.blob()], name, { type: "image/jpeg" })];
}

let lib: Promise<any> | null = null;
let files: Promise<any> | null = null;

export function vision(): Promise<any> {
  if (!lib)
    lib = import(/* webpackIgnore: true */ `${BASE}/vision_bundle.mjs` as string).catch((e) => {
      lib = null;
      throw e;
    });
  return lib;
}

async function fileset() {
  const v = await vision();
  if (!files)
    files = v.FilesetResolver.forVisionTasks(`${BASE}/wasm`).catch((e: unknown) => {
      files = null;
      throw e;
    });
  return files;
}

const tasks = new Map<string, Promise<any>>();

/**
 * Create (once per page) a task such as ImageSegmenter, tried on the GPU first and on the CPU when WebGL is missing.
 * The task starts in IMAGE mode; call `mode(task, "VIDEO")` before feeding video frames.
 */
export function task(kind: "ImageSegmenter" | "FaceLandmarker" | "GestureRecognizer" | "ObjectDetector", model: string, options: Record<string, unknown> = {}): Promise<any> {
  const key = `${kind}|${model}`;
  let p = tasks.get(key);
  if (!p) {
    p = (async () => {
      const v = await vision();
      const fs = await fileset();
      const make = (delegate: "GPU" | "CPU") => v[kind].createFromOptions(fs, { baseOptions: { modelAssetPath: model, delegate }, runningMode: "IMAGE", ...options });
      try {
        return await make("GPU");
      } catch {
        return await make("CPU");
      }
    })().catch((e) => {
      tasks.delete(key);
      throw e;
    });
    tasks.set(key, p);
  }
  return p;
}

const modes = new WeakMap<object, string>();
export async function mode(t: any, m: "IMAGE" | "VIDEO") {
  if (modes.get(t) === m) return;
  await t.setOptions({ runningMode: m });
  modes.set(t, m);
}

/** Static connection lists (face mesh, hands) from the loaded library. */
export async function connections(kind: "FaceLandmarker" | "GestureRecognizer", name: string): Promise<{ start: number; end: number }[]> {
  const v = await vision();
  return v[kind][name];
}
