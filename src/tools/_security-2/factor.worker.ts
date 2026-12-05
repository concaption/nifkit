// Factors a modulus off the main thread: trial division, Fermat, then Pollard's rho.
import { fermat, isProbablePrime, pollardRho, smallFactor } from "./bigint";

type Msg = { n: string };
self.onmessage = (e: MessageEvent<Msg>) => {
  const n = BigInt(e.data.n);
  const t0 = performance.now();
  const done = (p: bigint | null, method: string) => {
    const ms = performance.now() - t0;
    if (!p || p === 1n || p === n) return postMessage({ ok: false, ms, method });
    const q = n / p;
    postMessage({ ok: true, p: (p < q ? p : q).toString(), q: (p < q ? q : p).toString(), method, ms });
  };
  if (isProbablePrime(n)) return postMessage({ ok: false, prime: true, ms: performance.now() - t0, method: "" });
  const s = smallFactor(n, 200000);
  if (s) return done(s, "trial");
  const f = fermat(n, 200000);
  if (f) return done(f[0], "fermat");
  done(pollardRho(n, 400_000_000), "rho");
};
