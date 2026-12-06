"use client";
// The shared two-pane shell of every dev-format tool: code in, formatted (or minified) code out,
// recomputed live with a short debounce. The formatter may be async (Prettier, WebAssembly engines).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { FileText } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Controls, CopyButton, DownloadButton, ErrorText, PaneHeader, Stat, Stats, fmt, formatBytes, type Common, useRecordFiles } from "../kit";

const bytes = (s: string) => new TextEncoder().encode(s).length;
const lineCount = (s: string) => (s ? s.split("\n").length - (s.endsWith("\n") ? 1 : 0) : 0);

/** Turn a formatter exception into one readable message (Prettier puts a code frame after the first line). */
export function errorMessage(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  const first = raw.split("\n").find((l) => l.trim()) ?? raw;
  return first.replace(/\u001b\[[0-9;]*m/g, "").slice(0, 400);
}

export function CodeFormatter({
  t,
  c,
  accept,
  sample,
  outName,
  run,
  deps,
  controls,
  engine,
  minify = false,
}: {
  t: Record<string, string>;
  c: Common;
  /** File types the "Open file" button takes. */
  accept: string;
  sample: string;
  outName: string;
  run: (src: string) => string | Promise<string>;
  /** Option values: a change re-runs the formatter. */
  deps: unknown[];
  controls?: ReactNode;
  /** One line about the engine (e.g. which formatter, and any one-time download). */
  engine?: ReactNode;
  /** Minifier: the stats show the saving instead of line counts. */
  minify?: boolean;
}) {
  const [input, setInput] = useState(sample);
  const [output, setOutput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(outName);
  useEffect(() => setName(outName), [outName]);
  const fileRef = useRef<HTMLInputElement>(null);
  const record = useRecordFiles({ accept, restore: (fs) => void openFile(fs[0]) });
  const runRef = useRef(run);
  runRef.current = run;
  const seq = useRef(0);

  useEffect(() => {
    const id = ++seq.current;
    if (!input.trim()) {
      setOutput("");
      setError(null);
      setBusy(false);
      return;
    }
    const delay = input.length > 100_000 ? 500 : 200;
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const out = await runRef.current(input);
        if (id !== seq.current) return;
        setOutput(out);
        setError(null);
      } catch (e) {
        if (id !== seq.current) return;
        setError(errorMessage(e));
      } finally {
        if (id === seq.current) setBusy(false);
      }
    }, delay);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, ...deps]);

  async function openFile(f: File | undefined) {
    if (!f) return;
    setInput(await f.text());
    const dot = outName.lastIndexOf(".");
    const ext = dot > 0 ? outName.slice(dot) : "";
    const base = f.name.replace(/\.[^.]+$/, "");
    setName(minify ? `${base}.min${ext.replace(/^\.min/, "")}` : f.name.includes(".") ? f.name : base + ext);
  }

  const inB = bytes(input);
  const outB = output ? bytes(output) : 0;
  const saved = inB && outB ? Math.round((1 - outB / inB) * 1000) / 10 : 0;

  return (
    <div className="space-y-4">
      {controls && <Controls>{controls}</Controls>}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={c.input} htmlFor="df-in">
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => fileRef.current?.click()}>
              <FileText size={15} aria-hidden="true" />
              {t.openFile}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={!input} onClick={() => setInput("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <input ref={fileRef} type="file" hidden accept={accept} onChange={(e) => (openFile(record(e.target.files)[0]), (e.target.value = ""))} />
          <textarea
            id="df-in"
            className="code-field min-h-80 max-lg:min-h-52"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            dir="ltr"
            placeholder={t.placeholder}
          />
        </div>
        <div className="min-w-0">
          <PaneHeader label={<span className="inline-flex items-center gap-2">{c.output}{busy && <Spinner size="sm" label={t.working} />}</span>} htmlFor="df-out">
            <DownloadButton data={output} filename={name} c={c} />
            <CopyButton text={output} c={c} />
          </PaneHeader>
          <textarea
            id="df-out"
            className={cn("code-field min-h-80 bg-surface-section max-lg:min-h-52", error && "opacity-60")}
            value={output}
            readOnly
            spellCheck={false}
            dir="ltr"
          />
          <ErrorText msg={error ? fmt(t.errorAt, { msg: error }) : null} />
        </div>
      </div>
      {output && (
        <Stats>
          {minify ? (
            <>
              <Stat label={t.statIn} value={formatBytes(inB)} />
              <Stat label={t.statOut} value={formatBytes(outB)} />
              <Stat label={t.statSaved} value={`${saved}%`} />
              <Stat label={t.statLines} value={`${lineCount(input)} → ${lineCount(output)}`} />
            </>
          ) : (
            <>
              <Stat label={t.statLines} value={`${lineCount(input)} → ${lineCount(output)}`} />
              <Stat label={t.statIn} value={formatBytes(inB)} />
              <Stat label={t.statOut} value={formatBytes(outB)} />
              <Stat label={t.statChanged} value={input === output ? t.no : t.yes} />
            </>
          )}
        </Stats>
      )}
      {engine && <p className="text-xs text-text-tertiary">{engine}</p>}
    </div>
  );
}
