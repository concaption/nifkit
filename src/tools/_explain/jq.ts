// Loads jq (jq-web 0.6.2, jq 1.7 compiled to WebAssembly) from jsDelivr on first use. ~160 KB JS + 2.8 MB WASM
// (about 1 MB compressed). Nothing is sent anywhere: the files are downloaded once and jq runs in the page.
export const JQ_URL = "https://cdn.jsdelivr.net/npm/jq-web@0.6.2/jq.js";

type Jq = { raw: (json: string, filter: string, flags?: string[]) => string };
let loading: Promise<Jq> | null = null;

export function loadJq(): Promise<Jq> {
  if (loading) return loading;
  loading = new Promise<Jq>((resolve, reject) => {
    const w = window as unknown as { jq?: Promise<Jq> | Jq };
    const s = document.createElement("script");
    s.src = JQ_URL;
    s.async = true;
    s.crossOrigin = "anonymous";
    s.onload = () => {
      const p = w.jq;
      if (!p) return reject(new Error("jq did not load"));
      Promise.resolve(p).then(resolve, reject);
    };
    s.onerror = () => {
      loading = null;
      reject(new Error("Could not download jq. Check your connection and try again."));
    };
    document.head.appendChild(s);
  });
  return loading;
}
