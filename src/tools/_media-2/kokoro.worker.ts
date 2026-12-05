/// <reference lib="webworker" />
// Neural text to speech off the main thread: Kokoro-82M (Apache-2.0) through kokoro-js, loaded from jsDelivr the
// first time it is used (about 2.1 MB of script). The q8 model (about 92 MB) and the chosen voice (about 0.5 MB)
// come from Hugging Face and are cached by the browser. Everything runs locally; the text never leaves the device.
/* eslint-disable @typescript-eslint/no-explicit-any */

const KOKORO_URL = "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js";
const MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";

export type KokoroIn = { type: "load" } | { type: "speak"; id: number; text: string; voice: string; speed: number };
export type KokoroOut =
  | { type: "download"; value: number }
  | { type: "ready" }
  | { type: "audio"; id: number; audio: Float32Array; rate: number }
  | { type: "error"; id?: number; message: string };

const post = (m: KokoroOut, transfer?: Transferable[]) => (self as unknown as Worker).postMessage(m, transfer ?? []);

let tts: Promise<any> | null = null;

function load() {
  if (tts) return tts;
  tts = (async () => {
    const mod: any = await import(/* webpackIgnore: true */ KOKORO_URL as string);
    const files = new Map<string, { loaded: number; total: number }>();
    const model = await mod.KokoroTTS.from_pretrained(MODEL, {
      dtype: "q8",
      device: "wasm",
      progress_callback: (e: any) => {
        if (e.status === "progress" && e.total) {
          files.set(e.file, { loaded: e.loaded, total: e.total });
          let a = 0,
            b = 0;
          for (const v of files.values()) {
            a += v.loaded;
            b += v.total;
          }
          post({ type: "download", value: b ? a / b : 0 });
        }
      },
    });
    post({ type: "ready" });
    return model;
  })();
  tts.catch(() => (tts = null));
  return tts;
}

self.onmessage = async (e: MessageEvent<KokoroIn>) => {
  const m = e.data;
  try {
    if (m.type === "load") {
      await load();
      return;
    }
    const model = await load();
    const out = await model.generate(m.text, { voice: m.voice, speed: m.speed });
    const audio = new Float32Array(out.audio as Float32Array);
    post({ type: "audio", id: m.id, audio, rate: out.sampling_rate }, [audio.buffer]);
  } catch (err) {
    post({ type: "error", id: m.type === "speak" ? m.id : undefined, message: String((err as Error)?.message ?? err) });
  }
};
