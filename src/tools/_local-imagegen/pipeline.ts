// Runs the local image models from the page. Each stage (read the prompt, denoise, decode) gets its own worker,
// which is terminated when the stage ends: that is what returns GPU memory to the device between stages.
// The maths per step lives in math.ts; the workers only tokenise, read files and run ONNX sessions.
import type { JanusIn, JanusOut } from "./janus.worker";
import { FLUX, SANA, SDXS, chwToRgba, eulerStep, flowNoised, flowStart, fluxImageIds, fluxPrompt, fluxSigmas, fluxTextIds, gaussian, packTokens, rgbaToChw, scmInput, scmNoised, scmStep, scmTime, scmTimesteps, sdxsDenoise, sdxsInput, unpackTokens } from "./math";
import { localModel, modelFiles, urlOf, type Aspect, type LocalModel, type LocalModelId } from "./models";
import type { Feed, StageIn, StageOut } from "./stage.worker";
import { GEMMA, SANA_INSTRUCTION, gatherRows, sanaMaxLen, sanaSelect } from "./text";

export type ErrKind = Extract<StageOut, { type: "error" }>["kind"];
export class StageError extends Error {
  constructor(
    public kind: ErrKind,
    message: string,
  ) {
    super(message);
  }
}

type Out<K extends StageOut["type"]> = Extract<StageOut, { type: K }>;

class Stage {
  w: Worker;
  private dead = false;
  constructor(
    private signal: AbortSignal,
    onProgress?: (l: number, t: number, bps: number) => void,
  ) {
    this.w = new Worker(new URL("./stage.worker.ts", import.meta.url), { type: "module" });
    if (onProgress) this.w.addEventListener("message", (e: MessageEvent<StageOut>) => e.data.type === "progress" && onProgress(e.data.loaded, e.data.total, e.data.bps));
    signal.addEventListener("abort", () => this.end(), { once: true });
  }
  ask<K extends StageOut["type"]>(msg: StageIn, until: K, transfer: Transferable[] = []): Promise<Out<K>> {
    return new Promise((res, rej) => {
      if (this.signal.aborted || this.dead) return rej(new DOMException("aborted", "AbortError"));
      const on = (e: MessageEvent<StageOut>) => {
        if (e.data.type === until) {
          off();
          res(e.data as Out<K>);
        } else if (e.data.type === "error") {
          off();
          rej(new StageError(e.data.kind, e.data.message));
        }
      };
      const ab = () => (off(), rej(new DOMException("aborted", "AbortError")));
      const err = (e: ErrorEvent) => (off(), rej(new StageError("other", e.message || "worker failed")));
      const off = () => {
        this.w.removeEventListener("message", on);
        this.w.removeEventListener("error", err);
        this.signal.removeEventListener("abort", ab);
      };
      this.w.addEventListener("message", on);
      this.w.addEventListener("error", err);
      this.signal.addEventListener("abort", ab, { once: true });
      this.w.postMessage(msg, transfer);
    });
  }
  async run(feeds: Record<string, Feed>, id = 0) {
    return (await this.ask({ type: "run", id, feeds }, "out")).outs;
  }
  end() {
    if (this.dead) return;
    this.dead = true;
    this.w.postMessage({ type: "abort" } satisfies StageIn);
    this.w.terminate();
  }
}

// ---------- files ----------

/** Which of a model's files are on this device. */
export async function modelStatus(m: LocalModel): Promise<{ text: boolean; ref: boolean }> {
  if (m.id === "janus") return { text: await janusDownloaded(), ref: false };
  const s = new Stage(new AbortController().signal);
  try {
    const main = modelFiles(m).map(([u]) => u);
    const ref = (m.refRepos ?? []).flatMap((r) => r.files.map(([p]) => urlOf(m, p)));
    const { have } = await s.ask({ type: "status", urls: [...main, ...ref] }, "status");
    return { text: have.slice(0, main.length).every(Boolean), ref: ref.length > 0 && have.slice(main.length).every(Boolean) };
  } finally {
    s.end();
  }
}

async function janusDownloaded() {
  const m = localModel("janus")!;
  const s = new Stage(new AbortController().signal);
  try {
    const { have } = await s.ask({ type: "status", urls: modelFiles(m).map(([u]) => u) }, "status");
    return have.every(Boolean);
  } finally {
    s.end();
  }
}

/** Download every file of a model (and the reference-image files when asked), resumably. */
export async function downloadModel(m: LocalModel, withRef: boolean, signal: AbortSignal, onProgress: (l: number, t: number, bps: number) => void) {
  const s = new Stage(signal, onProgress);
  try {
    if (m.id === "janus") {
      // transformers.js fetches the files itself (through the same OPFS downloader); loading once downloads them.
      s.end();
      await janusRun({ type: "load" }, signal, { progress: onProgress });
      return;
    }
    await s.ask({ type: "download", files: modelFiles(m, withRef) }, "downloaded");
  } finally {
    s.end();
  }
}

export async function downloadRef(m: LocalModel, signal: AbortSignal, onProgress: (l: number, t: number, bps: number) => void) {
  const s = new Stage(signal, onProgress);
  try {
    const files = (m.refRepos ?? []).flatMap((r) => r.files.map(([p, n]) => [urlOf(m, p), n] as [string, number]));
    await s.ask({ type: "download", files }, "downloaded");
  } finally {
    s.end();
  }
}

export async function removeModel(m: LocalModel) {
  const s = new Stage(new AbortController().signal);
  try {
    await s.ask({ type: "remove", urls: modelFiles(m, true).map(([u]) => u) }, "removed");
  } finally {
    s.end();
  }
}

// ---------- generation ----------

export type Ref = { rgba: Uint8ClampedArray; w: number; h: number };
export type GenOpts = { prompt: string; aspect: Aspect; small: boolean; steps: number; seed: number; count: number; ref: Ref | null; strength: number };
export type GenEvents = {
  stage: (s: "prompt" | "reference" | "load" | "draw" | "decode", image?: number) => void;
  step: (image: number, done: number, total: number) => void;
  image: (image: number, rgba: Uint8ClampedArray, w: number, h: number, seed: number) => void;
};

export function sizeFor(m: LocalModel, aspect: Aspect, small: boolean): [number, number] {
  const table = small && m.smallSizes ? m.smallSizes : m.sizes;
  return table[aspect] ?? table["1:1"]!;
}

/** Resize (cover crop) a reference picture to w x h; browser only. */
export function fitRef(ref: Ref, w: number, h: number): Uint8ClampedArray {
  const src = new OffscreenCanvas(ref.w, ref.h);
  src.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(ref.rgba), ref.w, ref.h), 0, 0);
  const dst = new OffscreenCanvas(w, h);
  const ctx = dst.getContext("2d")!;
  const k = Math.max(w / ref.w, h / ref.h);
  const cw = w / k;
  const ch = h / k;
  ctx.drawImage(src, (ref.w - cw) / 2, (ref.h - ch) / 2, cw, ch, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}

const f32 = (d: Float32Array, s: number[]): Feed => ({ t: "float32", d, s });
const f16 = (d: Float32Array, s: number[]): Feed => ({ t: "float16", d, s });
const i64 = (d: BigInt64Array, s: number[]): Feed => ({ t: "int64", d, s });
const first = (o: Record<string, { d: Float32Array; s: number[] }>) => Object.values(o)[0];
/** Seeds per picture in a batch: the chosen seed, then the next ones. */
export const seedOf = (seed: number, i: number) => (seed + i) >>> 0;

export async function generate(id: LocalModelId, o: GenOpts, ev: GenEvents, signal: AbortSignal) {
  const m = localModel(id)!;
  if (id === "sana") return sana(m, o, ev, signal);
  if (id === "flux") return flux(m, o, ev, signal);
  if (id === "sdxs") return sdxs(m, o, ev, signal);
  return janus(o, ev, signal);
}

async function withStage<T>(signal: AbortSignal, fn: (s: Stage) => Promise<T>): Promise<T> {
  const s = new Stage(signal);
  try {
    return await fn(s);
  } finally {
    s.end();
  }
}

async function sana(m: LocalModel, o: GenOpts, ev: GenEvents, signal: AbortSignal) {
  const [W, H] = sizeFor(m, o.aspect, false);
  const h = H / 32;
  const w = W / 32;
  const n = 32 * h * w;
  ev.stage("prompt");
  const caption = await withStage(signal, async (s) => {
    const tok = { kind: "gemma" as const, json: urlOf(m, "tokenizer/tokenizer.json"), config: urlOf(m, "tokenizer/tokenizer_config.json") };
    const nChi = (await s.ask({ type: "tokenize", ...tok, texts: [SANA_INSTRUCTION] }, "tokens")).ids[0].length;
    const ids = (await s.ask({ type: "tokenize", ...tok, texts: [SANA_INSTRUCTION + o.prompt], maxLen: sanaMaxLen(nChi) }, "tokens")).ids[0];
    const { data } = await s.ask({ type: "embed", q: urlOf(m, "text_encoder/embed_tokens_q4.bin"), s: urlOf(m, "text_encoder/embed_tokens_q4_scales.bin"), ids }, "embedded");
    await s.ask({ type: "session", model: urlOf(m, "text_encoder/model_q4.onnx") }, "ready");
    const hidden = first(await s.run({ embeds: f32(data, [1, ids.length, GEMMA.dim]) }));
    const sel = sanaSelect(nChi, ids.length);
    return { d: gatherRows(hidden.d, GEMMA.dim, sel), t: sel.length };
  });

  let z: Float32Array | null = null;
  if (o.ref) {
    ev.stage("reference");
    const img = rgbaToChw(fitRef(o.ref, W, H), W, H);
    z = await withStage(signal, async (s) => {
      await s.ask({ type: "session", model: urlOf(m, "vae_encoder/model_fp16.onnx") }, "ready");
      const lat = first(await s.run({ image: f32(img, [1, 3, H, W]) })).d;
      return lat.map((v) => v * SANA.scaling);
    });
  }

  const finals: Float32Array[] = [];
  ev.stage("load");
  await withStage(signal, async (s) => {
    await s.ask({ type: "session", model: urlOf(m, "transformer/model_fp16.onnx") }, "ready");
    for (let i = 0; i < o.count; i++) {
      const seed = seedOf(o.seed, i);
      ev.stage("draw", i);
      const start = z ? Math.max(0.05, Math.min(1, o.strength)) * SANA.maxT : SANA.maxT;
      const ts = scmTimesteps(o.steps, start);
      let lat = z ? scmNoised(z, ts[0], gaussian(n, seed)) : gaussian(n, seed, SANA.sigmaData);
      let x0 = lat;
      for (let k = 0; k < ts.length - 1; k++) {
        const input = scmInput(lat, ts[k]);
        const out = first(await s.run({ latents: f32(input, [1, 32, h, w]), caption: f32(caption.d, [1, caption.t, GEMMA.dim]), timestep: f32(new Float32Array([scmTime(ts[k])]), [1]), guidance: f32(new Float32Array([SANA.guidance * SANA.guidanceScale]), [1]) }, k)).d;
        const noise = ts[k + 1] > 0 ? gaussian(n, (seed * 31 + k + 1) >>> 0) : null;
        [x0, lat] = scmStep(lat, input, out, ts[k], ts[k + 1], noise);
        ev.step(i, k + 1, ts.length - 1);
      }
      finals.push(x0);
    }
  });

  ev.stage("decode");
  await withStage(signal, async (s) => {
    await s.ask({ type: "session", model: urlOf(m, "vae_decoder/model_fp16.onnx") }, "ready");
    for (let i = 0; i < finals.length; i++) {
      const img = first(await s.run({ latents: f32(finals[i].map((v) => v / SANA.scaling), [1, 32, h, w]) }, i)).d;
      ev.image(i, chwToRgba(img, W, H), W, H, seedOf(o.seed, i));
    }
  });
}

async function flux(m: LocalModel, o: GenOpts, ev: GenEvents, signal: AbortSignal) {
  const [W, H] = sizeFor(m, o.aspect, o.small);
  const h = H / 16;
  const w = W / 16;
  const seq = h * w;
  const C = FLUX.channels;
  const shards = (graph: string, data: string[]) => ({ model: urlOf(m, graph), external: data.map((p) => ({ path: p, url: urlOf(m, p) })) });
  ev.stage("prompt");
  const embeds = await withStage(signal, async (s) => {
    const r = await s.ask({ type: "tokenize", kind: "qwen2", json: urlOf(m, "tokenizer/tokenizer.json"), config: urlOf(m, "tokenizer/tokenizer_config.json"), texts: [fluxPrompt(o.prompt)], maxLen: FLUX.textLen, pad: true }, "tokens");
    await s.ask({ type: "session", ...shards("text_encoder_q4.onnx", ["text_encoder_q4-00000.data", "text_encoder_q4-00001.data"]) }, "ready");
    const ids = BigInt64Array.from(r.ids[0], BigInt);
    const mask = BigInt64Array.from(r.mask[0], BigInt);
    return first(await s.run({ input_ids: i64(ids, [1, ids.length]), attention_mask: i64(mask, [1, mask.length]) }));
  });

  let x0ref: Float32Array | null = null;
  if (o.ref) {
    ev.stage("reference");
    const img = rgbaToChw(fitRef(o.ref, W, H), W, H);
    x0ref = await withStage(signal, async (s) => {
      await s.ask({ type: "session", ...shards("vae_encoder.onnx", ["vae_encoder.onnx.data"]) }, "ready");
      return packTokens(first(await s.run({ sample: f32(img, [1, 3, H, W]) })).d, h, w, C);
    });
  }

  const imgIds = fluxImageIds(h, w);
  const txtIds = fluxTextIds(embeds.s[1]);
  const sig = fluxSigmas(o.steps, seq);
  const from = x0ref ? flowStart(sig, o.strength) : 0;
  const finals: Float32Array[] = [];
  ev.stage("load");
  await withStage(signal, async (s) => {
    await s.ask({ type: "session", ...shards("transformer_q8_v2.onnx", ["transformer_q8-00000.data", "transformer_q8-00001.data", "transformer_q8-00002.data"]) }, "ready");
    for (let i = 0; i < o.count; i++) {
      ev.stage("draw", i);
      const noise = gaussian(seq * C, seedOf(o.seed, i));
      const lat = x0ref ? flowNoised(x0ref, sig[from], noise) : noise;
      for (let k = from; k < sig.length - 1; k++) {
        const v = first(await s.run({ hidden_states: f16(lat, [1, seq, C]), encoder_hidden_states: f16(embeds.d, embeds.s), timestep: f16(new Float32Array([sig[k]]), [1]), img_ids: i64(imgIds, [1, seq, 4]), txt_ids: i64(txtIds, [1, embeds.s[1], 4]) }, k)).d;
        eulerStep(lat, v, sig[k], sig[k + 1]);
        ev.step(i, k + 1 - from, sig.length - 1 - from);
      }
      finals.push(lat);
    }
  });

  ev.stage("decode");
  await withStage(signal, async (s) => {
    await s.ask({ type: "session", ...shards("vae_decoder.onnx", ["vae_decoder.onnx.data"]) }, "ready");
    for (let i = 0; i < finals.length; i++) {
      const img = first(await s.run({ packed_latent: f32(unpackTokens(finals[i], h, w, C), [1, C, h, w]) }, i)).d;
      ev.image(i, chwToRgba(img, W, H), W, H, seedOf(o.seed, i));
    }
  });
}

async function sdxs(m: LocalModel, o: GenOpts, ev: GenEvents, signal: AbortSignal) {
  const L = SDXS.latent;
  const n = SDXS.channels * L * L;
  ev.stage("prompt");
  const hidden = await withStage(signal, async (s) => {
    const r = await s.ask({ type: "clip", vocab: urlOf(m, "tokenizer/vocab.json"), merges: urlOf(m, "tokenizer/merges.txt"), text: o.prompt }, "tokens");
    await s.ask({ type: "session", model: urlOf(m, "text_encoder.onnx") }, "ready");
    return first(await s.run({ input_ids: i64(BigInt64Array.from(r.ids[0], BigInt), [1, SDXS.len]) }));
  });
  const finals: Float32Array[] = [];
  ev.stage("load");
  await withStage(signal, async (s) => {
    await s.ask({ type: "session", model: urlOf(m, "unet.onnx") }, "ready");
    for (let i = 0; i < o.count; i++) {
      ev.stage("draw", i);
      const x = gaussian(n, seedOf(o.seed, i), SDXS.sigma);
      const eps = first(await s.run({ sample: f32(sdxsInput(x), [1, 4, L, L]), timestep: f32(new Float32Array([SDXS.timestep]), [1]), encoder_hidden_states: f32(hidden.d, hidden.s) }, i)).d;
      finals.push(sdxsDenoise(x, eps));
      ev.step(i, 1, 1);
    }
  });
  ev.stage("decode");
  await withStage(signal, async (s) => {
    await s.ask({ type: "session", model: urlOf(m, "vae_decoder.onnx") }, "ready");
    for (let i = 0; i < finals.length; i++) {
      const img = first(await s.run({ latent: f32(finals[i], [1, 4, L, L]) }, i)).d;
      ev.image(i, chwToRgba(img, 512, 512), 512, 512, seedOf(o.seed, i));
    }
  });
}

function janusRun(msg: JanusIn, signal: AbortSignal, on: { progress?: (l: number, t: number, bps: number) => void; out?: (o: JanusOut) => void }) {
  return new Promise<void>((res, rej) => {
    const w = new Worker(new URL("./janus.worker.ts", import.meta.url), { type: "module" });
    const end = () => {
      w.postMessage({ type: "abort" } satisfies JanusIn);
      w.terminate();
    };
    const ab = () => (end(), rej(new DOMException("aborted", "AbortError")));
    if (signal.aborted) return ab();
    signal.addEventListener("abort", ab, { once: true });
    w.onmessage = (e: MessageEvent<JanusOut>) => {
      const d = e.data;
      if (d.type === "progress") on.progress?.(d.loaded, d.total, d.bps);
      else if (d.type === "error") {
        signal.removeEventListener("abort", ab);
        end();
        rej(new StageError(d.kind, d.message));
      } else if ((msg.type === "load" && d.type === "ready") || d.type === "finished") {
        signal.removeEventListener("abort", ab);
        end();
        res();
      } else on.out?.(d);
    };
    w.onerror = (e) => (end(), rej(new StageError("other", e.message || "worker failed")));
    w.postMessage(msg);
  });
}

async function janus(o: GenOpts, ev: GenEvents, signal: AbortSignal) {
  ev.stage("load");
  await janusRun({ type: "generate", prompts: Array.from({ length: o.count }, () => o.prompt) }, signal, {
    out: (d) => {
      if (d.type === "token") {
        if (d.done === 1) ev.stage("draw", d.image);
        ev.step(d.image, d.done, d.total);
      } else if (d.type === "image") ev.image(d.image, d.rgba, d.w, d.h, 0);
    },
  });
}
