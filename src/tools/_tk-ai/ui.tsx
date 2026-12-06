"use client";
// Small shared pieces for the tk-ai tools: a run/stop state machine and the Generate bar.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Sparkles, Square } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Kbd } from "@/components/ui/Kbd";
import { aiErrorText, type Ai } from "./engine";

type T = Record<string, string>;

/** busy/err/abort around one AI call at a time. `go` returns the job's value, or undefined on error or stop. */
export function useRunner(t: T) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ac = useRef<AbortController | null>(null);
  useEffect(() => () => ac.current?.abort(), []);
  const go = useCallback(
    async <R,>(job: (signal: AbortSignal) => Promise<R>): Promise<R | undefined> => {
      ac.current?.abort();
      const c = new AbortController();
      ac.current = c;
      setBusy(true);
      setErr(null);
      try {
        return await job(c.signal);
      } catch (e) {
        if (!c.signal.aborted) setErr(aiErrorText(e, t));
        return undefined;
      } finally {
        if (ac.current === c) {
          ac.current = null;
          setBusy(false);
        }
      }
    },
    [t],
  );
  const stop = useCallback(() => {
    ac.current?.abort();
    ac.current = null;
    setBusy(false);
  }, []);
  return { busy, err, setErr, go, stop };
}

/** Primary action with a Stop button while running. Ctrl/Cmd+Enter anywhere in the tool runs it (see useCtrlEnter). */
export function RunBar({ ai, t, label, busy, disabled, onRun, onStop, children }: { ai: Ai; t: T; label: string; busy: boolean; disabled?: boolean; onRun: () => void; onStop: () => void; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="primary" className="gap-1.5" isLoading={busy} disabled={busy || disabled || !ai.ready} onClick={onRun}>
        <Sparkles size={15} aria-hidden="true" />
        {label}
      </Button>
      {busy && (
        <Button type="button" variant="secondary" className="gap-1.5" onClick={onStop}>
          <Square size={14} aria-hidden="true" />
          {t.stop}
        </Button>
      )}
      {!busy && ai.ready && (
        <span className="hidden text-xs text-text-tertiary sm:inline" dir="ltr">
          <Kbd>Ctrl</Kbd> + <Kbd>Enter</Kbd>
        </span>
      )}
      {children}
    </div>
  );
}

/** Ctrl/Cmd+Enter inside the referenced element runs `fn`. */
export function useCtrlEnter(fn: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(fn);
  cb.current = fn;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const on = (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        cb.current();
      }
    };
    el.addEventListener("keydown", on);
    return () => el.removeEventListener("keydown", on);
  }, []);
  return ref;
}

/** Monospace read-only code box with a header slot (copy/download buttons). */
export function CodeBox({ code, label, actions, live }: { code: string; label: ReactNode; actions?: ReactNode; live?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-text-primary">{label}</span>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </div>
      <pre dir="ltr" aria-live={live ? "polite" : undefined} className="code-field max-h-[60vh] overflow-auto whitespace-pre-wrap break-words text-start text-[13px] leading-5">
        {code}
      </pre>
    </div>
  );
}
