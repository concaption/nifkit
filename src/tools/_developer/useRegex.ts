"use client";
import { useEffect, useRef, useState } from "react";
import type { RegexJob, RegexResult } from "./regex.worker";

export type RegexState = RegexResult & { busy: boolean; timedOut: boolean };
const EMPTY: RegexState = { id: 0, matches: [], total: 0, replaced: null, error: null, busy: false, timedOut: false };

/** Match a regex in a worker with a time limit. */
export function useRegex(pattern: string, flags: string, text: string, replace: string | null = null, max = 2000, timeoutMs = 1500): RegexState {
  const [state, setState] = useState<RegexState>(EMPTY);
  const seq = useRef(0);
  useEffect(() => {
    if (!pattern) return setState(EMPTY);
    const id = ++seq.current;
    let worker: Worker | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const delay = setTimeout(() => {
      setState((s) => ({ ...s, busy: true }));
      worker = new Worker(new URL("./regex.worker.ts", import.meta.url));
      worker.onmessage = (e: MessageEvent<RegexResult>) => {
        clearTimeout(timer);
        worker?.terminate();
        if (e.data.id === seq.current) setState({ ...e.data, busy: false, timedOut: false });
      };
      timer = setTimeout(() => {
        worker?.terminate();
        if (id === seq.current) setState({ ...EMPTY, id, timedOut: true });
      }, timeoutMs);
      worker.postMessage({ id, pattern, flags, text, replace, max } satisfies RegexJob);
    }, 120);
    return () => {
      clearTimeout(delay);
      clearTimeout(timer);
      worker?.terminate();
    };
  }, [pattern, flags, text, replace, max, timeoutMs]);
  return state;
}
