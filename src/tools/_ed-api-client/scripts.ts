// Main-thread side of the script sandbox: one throwaway worker per run, killed after a time limit.
import type { Draft } from "./prepare";

export type ScriptVars = { globals: Record<string, string>; environment: Record<string, string> | null; collection: Record<string, string> };
export type ScriptOut = {
  vars: ScriptVars;
  request: Draft;
  tests: { name: string; pass: boolean; error?: string }[];
  logs: { level: "log" | "info" | "warn" | "error"; text: string; at: number }[];
  error: string | null;
};

export const SCRIPT_TIMEOUT_MS = 5000;

export function runScripts(input: {
  phase: "pre" | "post";
  scripts: { label: string; code: string }[];
  vars: ScriptVars;
  request: Draft;
  response?: { code: number; status: string; headers: [string, string][]; body: string; responseTime: number; size: number };
  requestName: string;
}): Promise<ScriptOut> {
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL("./script.worker.ts", import.meta.url));
    } catch (e) {
      resolve({ vars: input.vars, request: input.request, tests: [], logs: [], error: `Scripts cannot run in this browser: ${(e as Error).message}` });
      return;
    }
    const timer = setTimeout(() => {
      worker.terminate();
      resolve({ vars: input.vars, request: input.request, tests: [], logs: [], error: `timeout` });
    }, SCRIPT_TIMEOUT_MS);
    worker.onmessage = (e: MessageEvent<ScriptOut>) => {
      clearTimeout(timer);
      worker.terminate();
      const d = e.data;
      if (!d || typeof d !== "object" || !d.vars || !d.request) return resolve({ vars: input.vars, request: input.request, tests: [], logs: [], error: "bad result" });
      resolve(d);
    };
    worker.onerror = (e) => {
      clearTimeout(timer);
      worker.terminate();
      e.preventDefault();
      resolve({ vars: input.vars, request: input.request, tests: [], logs: [], error: e.message || "Script error" });
    };
    worker.postMessage(input);
  });
}
