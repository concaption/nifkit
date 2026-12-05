"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Play, RotateCcw, StopCircle } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Kbd } from "@/components/ui/Kbd";
import { Select } from "@/components/ui/Select";
import { DownloadButton, fmt, type ToolProps } from "./kit";
import { ConsolePane } from "./_developer-2/Console";
import { tabKey, workerSource, type LogLine } from "./_developer-2/sandbox";

const KEY = "toolkit:js-playground";
const SAMPLE = `// Top-level await works. Use return to show a value.
const users = [
  { name: "Ada", born: 1815 },
  { name: "Grace", born: 1906 },
  { name: "Linus", born: 1969 },
];

console.table(users);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
console.time("wait");
await sleep(200);
console.timeEnd("wait");

const byCentury = Object.groupBy(users, (u) => Math.floor(u.born / 100) + 1 + "th century");
console.log(byCentury);

return users.map((u) => u.name).join(", ");`;

export default function JavascriptPlayground({ t }: ToolProps) {
  const [code, setCode] = useState(SAMPLE);
  const [lines, setLines] = useState<LogLine[]>([]);
  const [running, setRunning] = useState(false);
  const [limit, setLimit] = useState("10");
  const worker = useRef<Worker | null>(null);
  const url = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Run the sample once on a first visit so the console is not empty; saved user code waits for Run.
  const [autoRun, setAutoRun] = useState(false);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {
      /* storage unavailable */
    }
    if (saved && saved !== SAMPLE) setCode(saved);
    else setAutoRun(true);
    return () => {
      worker.current?.terminate();
      if (url.current) URL.revokeObjectURL(url.current);
    };
  }, []);
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        localStorage.setItem(KEY, code);
      } catch {
        /* storage unavailable */
      }
    }, 500);
    return () => clearTimeout(id);
  }, [code]);

  const add = (l: LogLine) => setLines((x) => [...x.slice(-999), { ...l, text: l.text.slice(0, 20000) }]);

  const stop = useCallback(
    (msg?: string) => {
      worker.current?.terminate();
      worker.current = null;
      if (timer.current) clearTimeout(timer.current);
      setRunning(false);
      if (msg) add({ level: "system", text: msg });
    },
    [],
  );

  const run = useCallback(() => {
    stop();
    setLines([]);
    if (!url.current) url.current = URL.createObjectURL(new Blob([workerSource()], { type: "text/javascript" }));
    const w = new Worker(url.current);
    worker.current = w;
    setRunning(true);
    w.onmessage = (e: MessageEvent) => {
      const d = e.data as { type?: string; level?: LogLine["level"]; text?: unknown; ms?: number };
      if (d?.type === "log" && typeof d.text === "string") add({ level: d.level ?? "log", text: d.text });
      else if (d?.type === "clear") setLines([]);
      else if (d?.type === "done") {
        if (timer.current) clearTimeout(timer.current);
        setRunning(false);
        add({ level: "system", text: fmt(t.finished, { ms: (d.ms ?? 0).toFixed(1) }) });
      }
    };
    w.onerror = (e) => {
      add({ level: "error", text: e.message || t.workerError });
      e.preventDefault();
    };
    const secs = Number(limit);
    if (secs > 0) timer.current = setTimeout(() => stop(fmt(t.timedOut, { s: secs })), secs * 1000);
    w.postMessage({ code });
  }, [code, limit, stop, t]);

  useEffect(() => {
    if (!autoRun) return;
    setAutoRun(false);
    run();
  }, [autoRun, run]);

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-3">
        {running ? (
          <Button type="button" variant="secondary" className="gap-1.5" onClick={() => stop(t.stopped)}>
            <StopCircle size={15} aria-hidden="true" />
            {t.stop}
          </Button>
        ) : (
          <Button type="button" className="gap-1.5" onClick={run}>
            <Play size={15} aria-hidden="true" />
            {t.run}
          </Button>
        )}
        <span className="hidden text-xs text-text-tertiary sm:inline">
          <Kbd>Ctrl</Kbd> + <Kbd>Enter</Kbd>
        </span>
        <div className="w-40">
          <Select
            label={t.limit}
            value={limit}
            onChange={setLimit}
            options={[
              { value: "5", label: "5 s" },
              { value: "10", label: "10 s" },
              { value: "30", label: "30 s" },
              { value: "120", label: "2 min" },
              { value: "0", label: t.noLimit },
            ]}
          />
        </div>
        <div className="ms-auto flex gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="gap-1.5"
            disabled={code === SAMPLE}
            onClick={() => {
              if (window.confirm(t.resetConfirm)) setCode(SAMPLE);
            }}
          >
            <RotateCcw size={15} aria-hidden="true" />
            {t.reset}
          </Button>
          <DownloadButton data={code} filename="playground.js" type="text/javascript;charset=utf-8" c={{ download: t.downloadJs }} />
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <textarea
          className="code-field min-h-[28rem]"
          dir="ltr"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              run();
              return;
            }
            tabKey(e, setCode);
          }}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          aria-label={t.code}
        />
        <ConsolePane lines={lines} onClear={() => setLines([])} t={t} className="min-h-[28rem]" />
      </div>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
