"use client";
// Shared context for the calculator panels: strings, settings, loaded math engines and app actions.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Common } from "../kit";
import { cas } from "./cas";
import type { M } from "./math";
import type { Mode, Settings } from "./store";
import { evaluateSheet, type CasEntry, type CasReq, type EvalOut, type Line } from "./worksheet";

export type Calc = {
  t: Record<string, string>;
  c: Common;
  settings: Settings;
  /** Engine configured with the user's number type and angle unit. */
  m: M | null;
  /** Float engine with the user's angle unit. */
  mf: M | null;
  pushHistory: (expr: string, result: string, source: Mode) => void;
  /** Append a line to the active worksheet and switch to it. */
  sendToSheet: (expr: string) => void;
  notify: (msg: string, tone?: "info" | "error") => void;
  memory: number;
  setMemory: (n: number) => void;
};

export const CalcCtx = createContext<Calc | null>(null);
export function useCalc() {
  const v = useContext(CalcCtx);
  if (!v) throw new Error("CalcCtx missing");
  return v;
}

/** Evaluate lines live, dispatching symbolic requests to the CAS worker and re-evaluating as answers arrive. */
export function useEvaluated(lines: Line[]): EvalOut | null {
  return useEvaluatedFor(useCalc(), lines);
}

export function useEvaluatedFor(calc: Calc, lines: Line[]): EvalOut | null {
  const { m, mf, settings, t } = calc;
  const cache = useRef(new Map<string, CasEntry>());
  const inflight = useRef(new Set<string>());
  const [tick, setTick] = useState(0);
  const [out, setOut] = useState<EvalOut | null>(null);

  useEffect(() => {
    if (!m || !mf) return;
    const r = evaluateSheet(m, mf, settings.num, lines, { fmt: settings.fmt, digits: settings.num === "big" ? settings.digits : Math.min(17, settings.digits) }, t, cache.current);
    setOut(r);
    for (const req of r.requests) dispatch(req);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, mf, lines, settings, tick, t]);

  const dispatch = useCallback((req: CasReq) => {
    if (inflight.current.has(req.key)) return;
    inflight.current.add(req.key);
    cas(req.op, req.args)
      .then((items) => cache.current.set(req.key, { items }))
      .catch((e: Error) => cache.current.set(req.key, { error: e.message }))
      .finally(() => {
        inflight.current.delete(req.key);
        if (cache.current.size > 400) {
          const first = cache.current.keys().next().value as string;
          cache.current.delete(first);
        }
        setTick((x) => x + 1);
      });
  }, []);
  return out;
}
