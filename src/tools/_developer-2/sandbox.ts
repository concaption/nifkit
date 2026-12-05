// Shared bits for the two playgrounds. inspect() is serialised with toString() and run inside
// the sandbox, so it must not reference anything outside its own body.

export function inspect(value: unknown, top = true): string {
  const seen = new WeakSet<object>();
  const q = (s: string) => JSON.stringify(s);
  const go = (v: unknown, depth: number, nested: boolean): string => {
    if (v === null) return "null";
    const t = typeof v;
    if (t === "string") return nested ? q(v as string) : (v as string);
    if (t === "number" || t === "boolean" || t === "undefined") return Object.is(v, -0) ? "-0" : String(v);
    if (t === "bigint") return String(v) + "n";
    if (t === "symbol") return String(v);
    if (t === "function") {
      const f = v as { name?: string };
      return `[Function ${f.name || "(anonymous)"}]`;
    }
    const o = v as object;
    if (seen.has(o)) return "[Circular]";
    if (o instanceof Error) return o.stack || `${o.name}: ${o.message}`;
    if (o instanceof Date) return isNaN(o.getTime()) ? "Invalid Date" : o.toISOString();
    if (o instanceof RegExp) return String(o);
    if (depth > 4) return Array.isArray(o) ? "[Array]" : "[Object]";
    seen.add(o);
    try {
      const pad = "  ".repeat(depth + 1);
      const end = "  ".repeat(depth);
      const wrap = (open: string, items: string[], close: string) => {
        if (!items.length) return open + close;
        const one = `${open} ${items.join(", ")} ${close}`;
        return one.length <= 72 && !one.includes("\n") ? one : `${open}\n${items.map((x) => pad + x).join(",\n")}\n${end}${close}`;
      };
      if (Array.isArray(o)) {
        const items = o.slice(0, 100).map((x) => go(x, depth + 1, true));
        if (o.length > 100) items.push(`... ${o.length - 100} more`);
        return wrap("[", items, "]").replace(/^\[ /, "[").replace(/ \]$/, "]");
      }
      if (o instanceof Map) return wrap(`Map(${o.size}) {`, Array.from(o).slice(0, 100).map(([k, x]) => `${go(k, depth + 1, true)} => ${go(x, depth + 1, true)}`), "}");
      if (o instanceof Set) return wrap(`Set(${o.size}) {`, Array.from(o).slice(0, 100).map((x) => go(x, depth + 1, true)), "}");
      if (ArrayBuffer.isView(o)) return `${o.constructor.name}(${(o as unknown as { length?: number }).length ?? o.byteLength}) [${Array.from(o as unknown as ArrayLike<number>).slice(0, 50).join(", ")}]`;
      if (typeof (o as { then?: unknown }).then === "function") return "Promise { <pending> }";
      const name = o.constructor && o.constructor !== Object ? o.constructor.name + " " : "";
      const keys = Object.keys(o);
      const items = keys.slice(0, 100).map((k) => `${/^[A-Za-z_$][\w$]*$/.test(k) ? k : q(k)}: ${go((o as Record<string, unknown>)[k], depth + 1, true)}`);
      if (keys.length > 100) items.push(`... ${keys.length - 100} more`);
      return name + wrap("{", items, "}");
    } catch {
      return "[Object]";
    } finally {
      seen.delete(o);
    }
  };
  return go(value, 0, !top);
}

export type LogLine = { level: "log" | "info" | "warn" | "error" | "debug" | "result" | "system"; text: string };

/** Script injected into the HTML playground's iframe to forward console output to the page. */
export function consoleBridge(token: string) {
  return `<script>(function(){var T=${JSON.stringify(token)};var inspect=${inspect.toString()};
function send(l,a){try{parent.postMessage({__pg:T,level:l,text:Array.prototype.map.call(a,function(x){return typeof x==="string"?x:inspect(x)}).join(" ")},"*")}catch(e){}}
["log","info","warn","error","debug"].forEach(function(l){var o=console[l];console[l]=function(){send(l,arguments);o&&o.apply(console,arguments)}});
console.table=function(d){send("log",[d])};
window.addEventListener("error",function(e){send("error",[(e.error&&e.error.stack)||e.message])});
window.addEventListener("unhandledrejection",function(e){send("error",["Unhandled rejection: "+inspect(e.reason)])});
})();</script>`;
}

/** Content Security Policy that blocks every network request from the sandbox. */
export const SANDBOX_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; form-action 'none'";

/** Source of the JavaScript playground worker. */
export function workerSource() {
  return `"use strict";
const inspect = ${inspect.toString()};
const send = (m) => self.postMessage(m);
const fmtArgs = (a) => Array.prototype.map.call(a, (x) => typeof x === "string" ? x : inspect(x)).join(" ");
let indent = "";
const counts = {}, timers = {};
for (const l of ["log", "info", "warn", "error", "debug"]) console[l] = (...a) => send({ type: "log", level: l, text: indent + fmtArgs(a) });
console.dir = (x) => send({ type: "log", level: "log", text: indent + inspect(x) });
console.table = (d) => {
  if (!d || typeof d !== "object") return console.log(d);
  const rows = Object.entries(d);
  const cols = [...new Set(rows.flatMap(([, r]) => r && typeof r === "object" ? Object.keys(r) : ["Values"]))];
  const cell = (v) => typeof v === "string" ? v : inspect(v, false);
  const data = rows.map(([k, r]) => [k, ...cols.map((c) => r && typeof r === "object" ? (c in r ? cell(r[c]) : "") : c === "Values" ? cell(r) : "")]);
  const head = ["(index)", ...cols];
  const w = head.map((h, i) => Math.min(40, Math.max(h.length, ...data.map((r) => String(r[i]).length))));
  const line = (r) => "| " + r.map((x, i) => String(x).slice(0, 40).padEnd(w[i])).join(" | ") + " |";
  send({ type: "log", level: "log", text: [line(head), "|" + w.map((n) => "-".repeat(n + 2)).join("|") + "|", ...data.map(line)].join("\\n") });
};
console.group = console.groupCollapsed = (...a) => { if (a.length) console.log(...a); indent += "  "; };
console.groupEnd = () => { indent = indent.slice(2); };
console.count = (l = "default") => { counts[l] = (counts[l] || 0) + 1; console.log(l + ": " + counts[l]); };
console.countReset = (l = "default") => { counts[l] = 0; };
console.time = (l = "default") => { timers[l] = performance.now(); };
console.timeLog = console.timeEnd = (l = "default") => { if (timers[l] !== undefined) console.log(l + ": " + (performance.now() - timers[l]).toFixed(3) + " ms"); };
console.assert = (c, ...a) => { if (!c) console.error("Assertion failed:", ...a); };
console.clear = () => send({ type: "clear" });
const blocked = (n) => function () { throw new Error(n + " is disabled in this playground (no network access)."); };
for (const n of ["fetch", "XMLHttpRequest", "WebSocket", "EventSource", "importScripts", "Worker", "SharedWorker", "WebTransport", "BroadcastChannel", "indexedDB", "caches", "RTCPeerConnection"]) {
  let p = self;
  while (p) { try { if (Object.prototype.hasOwnProperty.call(p, n)) delete p[n]; } catch (e) {} p = Object.getPrototypeOf(p); }
  try { Object.defineProperty(self, n, { value: blocked(n), writable: false, configurable: false }); } catch (e) {}
}
self.addEventListener("error", (e) => { send({ type: "log", level: "error", text: (e.error && e.error.stack) || e.message }); e.preventDefault(); });
self.addEventListener("unhandledrejection", (e) => { send({ type: "log", level: "error", text: "Uncaught (in promise) " + inspect(e.reason) }); e.preventDefault(); });
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
self.onmessage = async (e) => {
  const t0 = performance.now();
  try {
    const fn = new AsyncFunction(e.data.code + "\\n//# sourceURL=playground.js");
    const r = await fn();
    if (r !== undefined) send({ type: "log", level: "result", text: inspect(r, false) });
  } catch (err) {
    send({ type: "log", level: "error", text: err && err.stack ? String(err.stack).replace(/\\n\\s+at (?:new )?(?:AsyncFunction|eval|self\\.onmessage)[\\s\\S]*/, "") : inspect(err) });
  }
  send({ type: "done", ms: performance.now() - t0 });
};`;
}

/** Insert a tab (two spaces) in a textarea instead of moving focus; Escape then Tab still leaves. */
export function tabKey(e: React.KeyboardEvent<HTMLTextAreaElement>, set: (v: string) => void) {
  const el = e.currentTarget;
  if (e.key === "Escape") {
    el.dataset.escaped = "1";
    return;
  }
  if (e.key !== "Tab" || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
  if (el.dataset.escaped === "1") {
    el.dataset.escaped = "";
    return;
  }
  e.preventDefault();
  const { selectionStart: a, selectionEnd: b, value } = el;
  const next = value.slice(0, a) + "  " + value.slice(b);
  set(next);
  requestAnimationFrame(() => {
    el.selectionStart = el.selectionEnd = a + 2;
  });
}
