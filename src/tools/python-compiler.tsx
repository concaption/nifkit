"use client";
// Online Python compiler: real CPython 3.13 (Pyodide) running in a Web Worker on this device. CodeMirror
// editor, Ctrl+Enter to run, Stop that really stops, an Input box for input(), live output, clickable
// traceback lines, numpy/pandas/matplotlib installed on first import, plots shown as images. Code is kept
// on this device and can be shared as a link (the code travels in the URL hash, never to a server).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Link, Play, Square, Trash2, Upload } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Kbd } from "@/components/ui/Kbd";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { CopyButton, Segmented, copyText, download, fmt, type ToolProps, useRecordFiles } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { useDarkTheme } from "./_ed-code-editor/shell";
import { EXAMPLES, PYODIDE_VERSION, PythonRunner, cleanTraceback, type Msg } from "./_compilers/python";

type CM = typeof import("./_ed-code-editor/cm");
type Seg = { k: "out" | "err" | "info"; s: string };
type Status = "idle" | "loading" | "ready" | "running";

const CODE_KEY = "nifkit:python:code";
const STDIN_KEY = "nifkit:python:stdin";
const DEFAULTS = { font: 14, wrap: false, tab: "4", clearOnRun: true, autoPkgs: true, layout: "side", autoSave: true };

const b64e = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64d = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0)));

/** Read code (and input) shared through the URL hash: #code=...&stdin=... */
function fromHash(): { code?: string; stdin?: string } {
  try {
    const h = new URLSearchParams(location.hash.slice(1));
    const code = h.get("code");
    const stdin = h.get("stdin");
    return { code: code ? b64d(code) : undefined, stdin: stdin ? b64d(stdin) : undefined };
  } catch {
    return {};
  }
}

export default function PythonCompiler({ t, c }: ToolProps) {
  const [s, set, reset, changed] = useStoredSettings("python-compiler", DEFAULTS);
  const dark = useDarkTheme();
  const [code, setCode] = useState(EXAMPLES[0].code);
  const [stdin, setStdin] = useState("");
  const [segs, setSegs] = useState<Seg[]>([]);
  const [figs, setFigs] = useState<string[]>([]);
  const [status, setStatus] = useState<Status>("idle");
  const [version, setVersion] = useState("");
  const [ms, setMs] = useState<number | null>(null);
  const [tick, setTick] = useState(0);
  const [example, setExample] = useState("");
  const [shared, setShared] = useState(false);
  const [exitErr, setExitErr] = useState(false);

  const host = useRef<HTMLDivElement>(null);
  const view = useRef<import("./_ed-code-editor/cm").EditorView | null>(null);
  const cm = useRef<CM | null>(null);
  const runner = useRef<PythonRunner | null>(null);
  const started = useRef(0);
  const outRef = useRef<HTMLPreElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // Recorded only: the compiler keeps its own code across reloads.
  const record = useRecordFiles();
  const runRef = useRef<() => void>(() => {});
  const sRef = useRef(s);
  sRef.current = s;
  const queued = useRef(false);
  const tRef = useRef(t);
  tRef.current = t;

  const editorSettings = useMemo(() => ({ dark, wrap: s.wrap, tabSize: Number(s.tab), useTabs: false }), [dark, s.wrap, s.tab]);

  // ---- restore code: link hash first, then this device, then the hello example
  const initial = useRef<{ code: string; stdin: string } | null>(null);
  if (initial.current === null && typeof window !== "undefined") {
    const h = fromHash();
    let saved: string | null = null,
      savedIn: string | null = null;
    try {
      saved = localStorage.getItem(CODE_KEY);
      savedIn = localStorage.getItem(STDIN_KEY);
    } catch {
      /* storage blocked */
    }
    initial.current = { code: h.code ?? saved ?? EXAMPLES[0].code, stdin: h.stdin ?? savedIn ?? "" };
  }

  // ---- editor
  useEffect(() => {
    let dead = false;
    (async () => {
      const m = await import("./_ed-code-editor/cm");
      const lang = await m.loadLang("python");
      if (dead || !host.current) return;
      cm.current = m;
      const doc = initial.current?.code ?? EXAMPLES[0].code;
      setCode(doc);
      setStdin(initial.current?.stdin ?? "");
      const keys = m.keymap.of([
        { key: "Mod-Enter", run: () => (runRef.current(), true) },
        { key: "Shift-Enter", run: () => (runRef.current(), true) },
      ]);
      const st = m.createState(doc, lang, editorSettings, {}, (u) => u.docChanged && setCode(u.state.doc.toString()), keys);
      view.current = new m.EditorView({ state: st, parent: host.current });
    })();
    return () => {
      dead = true;
      view.current?.destroy();
      view.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (view.current && cm.current) view.current.dispatch({ effects: cm.current.settingsEffects(editorSettings) });
  }, [editorSettings]);

  // ---- keep code on this device
  useEffect(() => {
    if (!s.autoSave) return;
    const id = setTimeout(() => {
      try {
        localStorage.setItem(CODE_KEY, code);
        localStorage.setItem(STDIN_KEY, stdin);
      } catch {
        /* ignore */
      }
    }, 400);
    return () => clearTimeout(id);
  }, [code, stdin, s.autoSave]);

  // ---- runner
  const onMsg = useCallback((m: Msg) => {
    const add = (seg: Seg) =>
      setSegs((p) => {
        const last = p[p.length - 1];
        if (last && last.k === seg.k) return [...p.slice(0, -1), { k: seg.k, s: last.s + seg.s }];
        return [...p, seg];
      });
    switch (m.type) {
      case "ready":
        setVersion(m.py);
        setStatus(queued.current ? "running" : "ready");
        break;
      case "fatal":
        add({ k: "err", s: m.s + "\n" });
        setStatus("idle");
        runner.current?.dispose();
        runner.current = null;
        break;
      case "out":
        add({ k: "out", s: m.s });
        break;
      case "err":
        add({ k: "err", s: m.s });
        break;
      case "pkg":
        // Pyodide says "Loading a, b" then "Loaded a, b"; one line is enough.
        if (/^Loading /.test(m.s)) add({ k: "info", s: fmt(tRef.current.installing, { p: m.s.replace(/^Loading /, "").trim() }) + "\n" });
        else if (!/^Loaded /.test(m.s)) add({ k: "info", s: m.s.trimEnd() + "\n" });
        break;
      case "error":
        setExitErr(true);
        add({ k: "err", s: cleanTraceback(m.s) + "\n" });
        break;
      case "done":
        queued.current = false;
        setMs(m.ms);
        setFigs(m.figs ?? []);
        setStatus("ready");
        break;
    }
  }, []);
  useEffect(() => () => runner.current?.dispose(), []);

  // live timer while running
  useEffect(() => {
    if (status !== "running") return;
    const id = setInterval(() => setTick((n) => n + 1), 100);
    return () => clearInterval(id);
  }, [status]);

  // follow the output
  useEffect(() => {
    const el = outRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [segs]);

  const run = useCallback(() => {
    if (queued.current) return;
    const src = view.current?.state.doc.toString() ?? code;
    if (sRef.current.clearOnRun) {
      setSegs([]);
      setFigs([]);
    }
    setExitErr(false);
    setMs(null);
    if (!runner.current) {
      runner.current = new PythonRunner(onMsg);
      setStatus("loading");
    } else setStatus("running");
    queued.current = true;
    started.current = performance.now();
    runner.current.run(src, stdin, sRef.current.autoPkgs);
  }, [code, stdin, onMsg]);
  runRef.current = run;

  const stop = () => {
    if (!runner.current) return;
    runner.current.restart();
    queued.current = false;
    setSegs((p) => [...p, { k: "info", s: t.stopped + "\n" }]);
    setStatus("loading");
  };

  const setDoc = (text: string) => {
    if (view.current && cm.current) cm.current.replaceDoc(view.current, text);
    else setCode(text);
  };

  const goLine = (n: number) => {
    const v = view.current;
    if (!v || !cm.current) return;
    const line = v.state.doc.line(Math.min(Math.max(1, n), v.state.doc.lines));
    v.dispatch({ selection: cm.current.EditorSelection.range(line.from, line.to), scrollIntoView: true });
    v.focus();
  };

  const loadExample = (id: string) => {
    const ex = EXAMPLES.find((e) => e.id === id);
    if (!ex) return;
    setExample("");
    setDoc(ex.code);
    setStdin(ex.stdin ?? "");
    view.current?.focus();
  };

  const openFile = async (f: File | undefined) => {
    if (!f) return;
    setDoc(await f.text());
  };

  const share = async () => {
    const h = `code=${b64e(code)}${stdin ? `&stdin=${b64e(stdin)}` : ""}`;
    const url = `${location.origin}${location.pathname}#${h}`;
    history.replaceState(null, "", `#${h}`);
    await copyText(url);
    setShared(true);
    setTimeout(() => setShared(false), 1800);
  };

  const outText = segs.map((g) => g.s).join("");
  const busy = status === "loading" || status === "running";
  const elapsed = status === "running" || status === "loading" ? (performance.now() - started.current) / 1000 : null;
  void tick;
  const needsInput = /\binput\s*\(/.test(code) && !stdin.trim();

  // Render a traceback with "line N" of main.py as buttons that jump to the line.
  const renderErr = (text: string, key: number) => {
    const parts = text.split(/(File "main\.py", line \d+)/g);
    return (
      <span key={key} className="text-semantic-error">
        {parts.map((p, i) => {
          const m = /^File "main\.py", line (\d+)$/.exec(p);
          if (!m) return p;
          return (
            <button key={i} type="button" onClick={() => goLine(Number(m[1]))} className="rounded-sm underline decoration-dotted underline-offset-2 hover:bg-semantic-error/10 focus-visible:outline-2 focus-visible:outline-brand-primary">
              {fmt(t.lineLink, { n: m[1] })}
            </button>
          );
        })}
      </span>
    );
  };

  const statusText =
    status === "loading" && !version
      ? t.downloading
      : status === "loading"
        ? t.restarting
        : status === "running"
          ? fmt(t.running, { s: (elapsed ?? 0).toFixed(1) })
          : ms !== null
            ? fmt(exitErr ? t.finishedErr : t.finished, { s: (ms / 1000).toFixed(ms < 1000 ? 3 : 2) })
            : version
              ? fmt(t.readyVersion, { v: version })
              : t.idle;

  const side = s.layout === "side";

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-3">
        {/* toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          {busy && status === "running" ? (
            <Button type="button" variant="secondary" onClick={stop} className="gap-1.5">
              <Square size={14} aria-hidden="true" />
              {t.stop}
            </Button>
          ) : (
            <Button type="button" onClick={run} isLoading={status === "loading"} className="gap-1.5">
              <Play size={15} aria-hidden="true" />
              {t.run}
              <Kbd className="ms-1 hidden [direction:ltr] sm:inline-flex">Ctrl+Enter</Kbd>
            </Button>
          )}
          {status === "loading" && version && (
            <Button type="button" variant="ghost" size="sm" onClick={stop}>
              {t.stop}
            </Button>
          )}
          <div className="w-48">
            <Select
              aria-label={t.examples}
              placeholder={t.examples}
              value={example}
              onChange={loadExample}
              options={EXAMPLES.map((e) => ({ value: e.id, label: t[`ex_${e.id}`] ?? e.id }))}
            />
          </div>
          <div className="ms-auto flex items-center gap-1">
            <IconButton label={t.open} variant="ghost" size="sm" onClick={() => fileRef.current?.click()}>
              <Upload size={16} />
            </IconButton>
            <input ref={fileRef} type="file" accept=".py,.pyw,.txt,text/x-python,text/plain" className="hidden" onChange={(e) => (openFile(record(e.target.files)[0]), (e.target.value = ""))} />
            <IconButton label={t.downloadPy} variant="ghost" size="sm" onClick={() => download(code, "main.py", "text/x-python;charset=utf-8")}>
              <Download size={16} />
            </IconButton>
            <IconButton label={shared ? t.linkCopied : t.share} variant="ghost" size="sm" onClick={share}>
              <Link size={16} />
            </IconButton>
          </div>
        </div>
        {shared && (
          <p role="status" className="text-xs text-text-secondary">
            {t.linkCopied}
          </p>
        )}

        <div className={cn("grid gap-3", side && "xl:grid-cols-2")}>
          {/* editor */}
          <div className="min-w-0 overflow-hidden rounded-xl border border-border" style={{ ["--ced-font" as string]: `${s.font}px` }}>
            <div className="flex items-center justify-between border-b border-border bg-surface-section px-3 py-1.5 text-xs text-text-secondary">
              <span className="font-mono">main.py</span>
              <span>{fmt(t.lines, { n: code.split("\n").length })}</span>
            </div>
            <div ref={host} dir="ltr" className={cn("min-h-0", side ? "h-[26rem] xl:h-[34rem]" : "h-[26rem]")} aria-label={t.editor} />
          </div>

          {/* input + output */}
          <div className="flex min-w-0 flex-col gap-3">
            <div className="rounded-xl border border-border">
              <label htmlFor="py-stdin" className="flex items-center justify-between border-b border-border bg-surface-section px-3 py-1.5 text-xs text-text-secondary">
                <span>{t.input}</span>
                <span className="text-text-tertiary">{t.inputHint}</span>
              </label>
              <textarea
                id="py-stdin"
                dir="auto"
                value={stdin}
                onChange={(e) => setStdin(e.target.value)}
                rows={3}
                spellCheck={false}
                placeholder={t.inputPlaceholder}
                className="block w-full resize-y rounded-b-xl bg-surface-card px-3 py-2 font-mono text-text-primary placeholder:text-text-tertiary focus:outline-none [unicode-bidi:plaintext]"
                style={{ fontSize: s.font - 1 }}
              />
            </div>
            {needsInput && <p className="-mt-1 text-xs text-semantic-warning">{t.needsInput}</p>}

            <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border">
              <div className="flex items-center justify-between gap-2 border-b border-border bg-surface-section px-3 py-1.5 text-xs">
                <span className="flex min-w-0 items-center gap-2 text-text-secondary" aria-live="polite">
                  <span
                    className={cn(
                      "size-2 shrink-0 rounded-full",
                      status === "running" || status === "loading" ? "animate-pulse bg-semantic-warning" : exitErr ? "bg-semantic-error" : ms !== null ? "bg-semantic-success" : "bg-text-tertiary/50",
                    )}
                    aria-hidden="true"
                  />
                  <span className="truncate">{statusText}</span>
                </span>
                <span className="flex items-center gap-1">
                  {outText && <CopyButton text={outText} c={c} variant="ghost" />}
                  <IconButton label={t.clear} variant="ghost" size="sm" onClick={() => (setSegs([]), setFigs([]), setMs(null), setExitErr(false))} disabled={!segs.length && !figs.length}>
                    <Trash2 size={15} />
                  </IconButton>
                </span>
              </div>
              <pre
                ref={outRef}
                dir="ltr"
                tabIndex={0}
                aria-label={t.output}
                className={cn("min-h-40 flex-1 overflow-auto whitespace-pre-wrap break-words bg-surface-card px-3 py-2 font-mono text-text-primary [unicode-bidi:plaintext]", side ? "max-h-[26rem] xl:max-h-none" : "max-h-[26rem]")}
                style={{ fontSize: s.font - 1 }}
              >
                {segs.length ? (
                  segs.map((g, i) => (g.k === "err" ? renderErr(g.s, i) : g.k === "info" ? <span key={i} className="text-text-tertiary">{g.s}</span> : <span key={i}>{g.s}</span>))
                ) : (
                  <span className="text-text-tertiary">{status === "loading" && !version ? fmt(t.firstRun, { v: PYODIDE_VERSION }) : t.outputEmpty}</span>
                )}
              </pre>
            </div>
          </div>
        </div>

        {figs.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            {figs.map((b, i) => (
              // White ground: matplotlib figures are drawn for a white page (content, not chrome).
              <figure key={i} className="overflow-hidden rounded-xl border border-border bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`data:image/png;base64,${b}`} alt={fmt(t.figure, { n: i + 1 })} className="w-full" />
                <figcaption className="flex items-center justify-between border-t border-border bg-surface-section px-3 py-1.5 text-xs text-text-secondary">
                  {fmt(t.figure, { n: i + 1 })}
                  <button
                    type="button"
                    onClick={() => download(new Blob([Uint8Array.from(atob(b), (ch) => ch.charCodeAt(0))], { type: "image/png" }), `figure-${i + 1}.png`)}
                    className="rounded font-medium text-brand-primary hover:underline focus-visible:shadow-focus focus-visible:outline-none"
                  >
                    {t.savePng}
                  </button>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset}>
        <Group title={t.editorGroup}>
          <Slider label={t.fontSize} value={s.font} onChange={(v) => set({ font: v })} min={11} max={22} step={1} showValue formatValue={(v) => `${v}px`} thumbLabel={t.fontSize} />
          <div className="space-y-1.5">
            <div className="text-sm text-text-primary">{t.tabSize}</div>
            <Segmented value={s.tab} onChange={(v) => set({ tab: v })} label={t.tabSize} options={[{ value: "2", label: "2" }, { value: "4", label: "4" }]} />
          </div>
          <div className="space-y-1.5">
            <div className="text-sm text-text-primary">{t.layout}</div>
            <Segmented value={s.layout} onChange={(v) => set({ layout: v })} label={t.layout} options={[{ value: "side", label: t.layoutSide }, { value: "stack", label: t.layoutStack }]} />
          </div>
          <Toggle label={t.wrap} v={s.wrap} set={(v) => set({ wrap: v })} />
        </Group>
        <Group title={t.runGroup}>
          <Toggle label={t.clearOnRun} v={s.clearOnRun} set={(v) => set({ clearOnRun: v })} />
          <Toggle label={t.autoPkgs} hint={t.autoPkgsHint} v={s.autoPkgs} set={(v) => set({ autoPkgs: v })} />
          <Toggle label={t.autoSave} hint={t.autoSaveHint} v={s.autoSave} set={(v) => set({ autoSave: v })} />
        </Group>
        <Group title={t.keysGroup}>
          <ul className="space-y-1.5 text-sm text-text-secondary">
            <li className="flex justify-between gap-2">
              {t.run} <Kbd className="[direction:ltr]">Ctrl+Enter</Kbd>
            </li>
            <li className="flex justify-between gap-2">
              {t.keyFind} <Kbd className="[direction:ltr]">Ctrl+F</Kbd>
            </li>
            <li className="flex justify-between gap-2">
              {t.keyComment} <Kbd className="[direction:ltr]">Ctrl+/</Kbd>
            </li>
          </ul>
        </Group>
        {version && (
          <p className="text-xs text-text-tertiary">
            {fmt(t.about, { v: version, p: PYODIDE_VERSION })}
          </p>
        )}
      </SettingsPanel>
    </div>
  );
}
