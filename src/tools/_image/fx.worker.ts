// Full-size effect rendering off the main thread. Message: { id, w, h, buf, steps, s }.
import { runSteps, type Step } from "./effects";

type Msg = { id: number; w: number; h: number; buf: ArrayBuffer; steps: Step[]; s: number };

const ctx = self as unknown as { onmessage: ((e: MessageEvent<Msg>) => void) | null; postMessage: (m: unknown, t?: Transferable[]) => void };

ctx.onmessage = (e) => {
  const { id, w, h, buf, steps, s } = e.data;
  try {
    const d = runSteps(new ImageData(new Uint8ClampedArray(buf), w, h), steps, s);
    const out = d.data.buffer as ArrayBuffer;
    ctx.postMessage({ id, w: d.width, h: d.height, buf: out }, [out]);
  } catch (err) {
    ctx.postMessage({ id, error: String(err) });
  }
};
