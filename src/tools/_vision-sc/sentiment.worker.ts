/// <reference lib="webworker" />
// Optional neural sentiment: DistilBERT fine-tuned on SST-2 (Apache-2.0) through transformers.js, loaded from
// jsDelivr and Hugging Face the first time it is used, then cached by the browser. Runs off the main thread.
/* eslint-disable @typescript-eslint/no-explicit-any */

const TF_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";
const MODEL = "Xenova/distilbert-base-uncased-finetuned-sst-2-english";

export type SentIn = { id: number; sentences: string[] };
export type SentOut = { id: number; type: "download"; value: number } | { id: number; type: "done"; scores: { label: string; score: number }[] } | { id: number; type: "error"; message: string };

const post = (m: SentOut) => (self as unknown as Worker).postMessage(m);
let pipe: Promise<any> | null = null;

function load(id: number) {
  if (!pipe)
    pipe = (async () => {
      const T: any = await import(/* webpackIgnore: true */ TF_URL as string);
      const files = new Map<string, { loaded: number; total: number }>();
      return T.pipeline("sentiment-analysis", MODEL, {
        dtype: "q8",
        progress_callback: (e: any) => {
          if (e.status === "progress" && e.total) {
            files.set(e.file, { loaded: e.loaded, total: e.total });
            let a = 0;
            let b = 0;
            for (const v of files.values()) (a += v.loaded), (b += v.total);
            post({ id, type: "download", value: b ? a / b : 0 });
          }
        },
      });
    })().catch((e) => {
      pipe = null;
      throw e;
    });
  return pipe;
}

self.onmessage = async (e: MessageEvent<SentIn>) => {
  const { id, sentences } = e.data;
  try {
    const p = await load(id);
    const scores: { label: string; score: number }[] = [];
    for (const s of sentences) {
      const r = await p(s.slice(0, 2000));
      scores.push({ label: r[0].label, score: r[0].score });
    }
    post({ id, type: "done", scores });
  } catch (err) {
    post({ id, type: "error", message: (err as Error).message });
  }
};
