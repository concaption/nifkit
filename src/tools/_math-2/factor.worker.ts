// Factorizes off the main thread so large inputs never freeze the tab.
import { factorize } from "./factor";

self.onmessage = (e: MessageEvent<string>) => {
  try {
    const f = factorize(BigInt(e.data));
    (self as unknown as Worker).postMessage({ ok: true, factors: f.map(([p, k]) => [p.toString(), k]) });
  } catch (err) {
    (self as unknown as Worker).postMessage({ ok: false, error: (err as Error).message });
  }
};
