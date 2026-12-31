// Factors one large number off the main thread, so typing stays smooth while the search runs.
import { factorize } from "./prime";

self.onmessage = (e: MessageEvent<{ n: bigint; budget: number }>) => {
  (self as unknown as Worker).postMessage(factorize(e.data.n, e.data.budget));
};
