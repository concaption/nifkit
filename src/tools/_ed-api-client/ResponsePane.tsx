"use client";
// The response: status line, Body (tree / pretty / raw / preview with search), Headers, Test results and Console.
import { useEffect, useMemo, useRef, useState } from "react";
import type { EditorView } from "@codemirror/view";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Copy, Download, Search, Terminal, XCircle } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/utils";
import { copyText, download, fmt, formatBytes } from "../kit";
import { CodeArea, loadCmx, type CodeLang } from "./CodeArea";
import { extFor, kindOf, prettyJson, prettyMarkup, statusTone, type Kind } from "./format";
import { JsonTree } from "./JsonTree";
import type { RunResult } from "./types";

type View = "tree" | "pretty" | "raw" | "preview";
export type ResTab = "body" | "headers" | "tests" | "console";

export function ResponsePane({
  result,
  busy,
  t,
  c,
  onCopyCurl,
  tab,
  setTab,
  name,
}: {
  result: RunResult | null;
  busy: boolean;
  t: Record<string, string>;
  c: Record<string, string>;
  onCopyCurl: () => void;
  tab: ResTab;
  setTab: (t: ResTab) => void;
  name: string;
}) {
  const res = result?.response ?? null;
  const kind: Kind = useMemo(() => (res ? (res.body === null && !res.text ? "text" : kindOf(res.type, res.text.slice(0, 4096))) : "text"), [res]);
  const views: View[] = kind === "json" ? ["tree", "pretty", "raw"] : kind === "html" ? ["pretty", "raw", "preview"] : kind === "xml" ? ["pretty", "raw"] : kind === "text" ? ["raw"] : ["preview", "raw"];
  const [view, setView] = useState<View>("pretty");
  const curView = views.includes(view) ? view : views[0];
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState(0);
  const cmView = useRef<EditorView | null>(null);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!busy) return;
    const t0 = Date.now();
    setElapsed(0);
    const iv = setInterval(() => setElapsed(Date.now() - t0), 100);
    return () => clearInterval(iv);
  }, [busy]);

  const shown = useMemo(() => {
    if (!res) return "";
    if (curView === "pretty") {
      if (kind === "json") return prettyJson(res.text) ?? res.text;
      if (kind === "xml" || kind === "html") return res.text.length > 3_000_000 ? res.text : prettyMarkup(res.text, kind === "html");
    }
    return res.text;
  }, [res, curView, kind]);
  const parsed = useMemo(() => {
    if (!res || kind !== "json" || curView !== "tree") return undefined;
    try {
      return { v: JSON.parse(res.text) as unknown };
    } catch {
      return undefined;
    }
  }, [res, kind, curView]);

  const blobUrl = useMemo(() => (res?.body && (kind === "image" || kind === "pdf" || kind === "audio" || kind === "video") ? URL.createObjectURL(res.body) : null), [res, kind]);
  useEffect(() => () => void (blobUrl && URL.revokeObjectURL(blobUrl)), [blobUrl]);

  // Search inside CodeMirror views
  useEffect(() => {
    const v = cmView.current;
    if (!v || curView === "tree" || curView === "preview") return;
    let live = true;
    loadCmx().then((m) => {
      if (!live || !cmView.current) return;
      cmView.current.dispatch({ effects: m.setSearchQuery.of(new m.SearchQuery({ search: query, caseSensitive: false })) });
      setHits(query ? m.countMatches(cmView.current, query) : 0);
    });
    return () => {
      live = false;
    };
  }, [query, curView, shown]);
  const step = (dir: 1 | -1) =>
    loadCmx().then((m) => {
      const v = cmView.current;
      if (v) (dir === 1 ? m.findNext : m.findPrevious)(v);
    });

  const passed = result?.tests.filter((x) => x.pass).length ?? 0;
  const total = result?.tests.length ?? 0;
  const ext = res ? extFor(res.type, kind) : "txt";
  const fileName = `${(name || "response").replace(/[^\w.-]+/g, "-").slice(0, 60) || "response"}.${ext}`;
  const cmLang: CodeLang = kind === "json" ? "json" : kind === "xml" ? "xml" : kind === "html" ? "html" : "plain";
  const labels = { unresolved: t.varUnresolved, secret: t.secretValue };

  const tabs: { id: ResTab; label: string; extra?: React.ReactNode }[] = [
    { id: "body", label: t.body },
    { id: "headers", label: t.headers, extra: res ? <span className="rounded-full bg-surface-section px-1.5 text-[10px]">{res.headers.length}</span> : null },
    {
      id: "tests",
      label: t.testResults,
      extra: total ? <span className={cn("rounded-full px-1.5 text-[10px]", passed === total ? "bg-semantic-success/15 text-semantic-success" : "bg-semantic-error/15 text-semantic-error")}>{`${passed}/${total}`}</span> : null,
    },
    { id: "console", label: t.console, extra: result?.logs.length ? <span className="rounded-full bg-surface-section px-1.5 text-[10px]">{result.logs.length}</span> : null },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col" aria-live="polite">
      <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-x-1 gap-y-1 border-b border-border px-2">
        <div role="tablist" aria-label={t.response} className="flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
          {tabs.map((x) => (
            <button
              key={x.id}
              type="button"
              role="tab"
              aria-selected={tab === x.id}
              onClick={() => setTab(x.id)}
              className={cn("relative flex shrink-0 items-center gap-1.5 px-2.5 py-2 text-[13px] font-medium", tab === x.id ? "text-text-primary" : "text-text-tertiary hover:text-text-primary")}
            >
              {x.label}
              {x.extra}
              {tab === x.id && <span className="absolute inset-x-1.5 bottom-0 h-0.5 rounded-full bg-brand-primary" aria-hidden="true" />}
            </button>
          ))}
        </div>
        {res && (
          <div className="ms-auto flex shrink-0 items-center gap-3 px-1 text-xs text-text-secondary" dir="ltr">
            <Badge variant={statusTone(res.status)} className="font-mono">{`${res.status} ${res.statusText}`.trim()}</Badge>
            <span title={t.time}>{res.ms} ms</span>
            <span title={t.size}>{formatBytes(res.size)}</span>
          </div>
        )}
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden">
        {busy && (
          <div className="absolute inset-0 z-10 grid place-items-center bg-surface-card/70">
            <div className="flex items-center gap-2 text-sm text-text-secondary">
              <Spinner size="sm" />
              {fmt(t.sending, { s: (elapsed / 1000).toFixed(1) })}
            </div>
          </div>
        )}

        {tab === "body" && (
          <div className="flex h-full min-h-0 flex-col">
            {!result && !busy && (
              <div className="grid h-full place-items-center p-6 text-center text-sm text-text-tertiary">
                <div className="space-y-1">
                  <p>{t.emptyResponse}</p>
                  <p className="text-xs">{t.emptyResponseHint}</p>
                </div>
              </div>
            )}
            {result?.error && <ErrorPanel error={result.error} t={t} onCopyCurl={onCopyCurl} />}
            {res && (
              <>
                <div className="flex shrink-0 flex-wrap items-center gap-2 px-3 py-2">
                  <div role="radiogroup" aria-label={t.bodyView} className="flex items-center gap-0.5 rounded-lg bg-surface-section p-0.5">
                    {views.map((v) => (
                      <button
                        key={v}
                        type="button"
                        role="radio"
                        aria-checked={curView === v}
                        onClick={() => setView(v)}
                        className={cn("rounded-md px-2 py-0.5 text-xs font-medium", curView === v ? "bg-surface-card text-text-primary shadow-xs" : "text-text-secondary hover:text-text-primary")}
                      >
                        {t[`view_${v}`]}
                      </button>
                    ))}
                  </div>
                  {curView !== "preview" && (
                    <div className="flex min-w-0 flex-1 items-center gap-1 sm:max-w-72">
                      <div className="relative min-w-0 flex-1">
                        <Search size={13} aria-hidden="true" className="pointer-events-none absolute start-2 top-1/2 -translate-y-1/2 text-text-muted" />
                        <input
                          dir="auto"
                          aria-label={t.searchBody}
                          placeholder={t.searchBody}
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              step(e.shiftKey ? -1 : 1);
                            }
                          }}
                          className="w-full rounded-lg border border-border bg-surface-card py-1 pe-2 ps-7 text-xs outline-none focus:border-brand-primary"
                        />
                      </div>
                      {query && curView !== "tree" && (
                        <>
                          <span className="shrink-0 text-[11px] text-text-tertiary">{hits}</span>
                          <IconButton size="sm" label={t.prevMatch} onClick={() => step(-1)}>
                            <ChevronUp size={14} aria-hidden="true" />
                          </IconButton>
                          <IconButton size="sm" label={t.nextMatch} onClick={() => step(1)}>
                            <ChevronDown size={14} aria-hidden="true" />
                          </IconButton>
                        </>
                      )}
                    </div>
                  )}
                  <div className="ms-auto flex items-center gap-1">
                    {kind !== "binary" && res.text && (
                      <IconButton size="sm" label={c.copy} title={c.copy} onClick={() => copyText(shown)}>
                        <Copy size={14} aria-hidden="true" />
                      </IconButton>
                    )}
                    <IconButton size="sm" label={t.saveResponse} title={t.saveResponse} disabled={!res.body && !res.text} onClick={() => download(res.body ?? res.text, fileName, res.type || "text/plain")}>
                      <Download size={14} aria-hidden="true" />
                    </IconButton>
                  </div>
                </div>
                {res.redirected && (
                  <p className="truncate px-3 pb-1 text-[11px] text-text-tertiary" dir="ltr">
                    {fmt(t.redirectedTo, { url: res.url })}
                  </p>
                )}
                {!res.body && res.size > 0 && <p className="px-3 pb-1 text-[11px] text-text-tertiary">{t.bodyNotKept}</p>}
                <div className="min-h-0 flex-1 px-3 pb-3">
                  {curView === "tree" && parsed && <JsonTree className="h-full rounded-xl border border-border p-2" data={parsed.v} query={query} more={t.showMore} />}
                  {curView === "tree" && !parsed && <p className="text-sm text-semantic-error">{t.invalidJson}</p>}
                  {(curView === "pretty" || curView === "raw") &&
                    (kind === "binary" || kind === "image" || kind === "pdf" || kind === "audio" || kind === "video" ? (
                      curView === "raw" && res.size > 2_000_000 ? (
                        <p className="text-sm text-text-tertiary">{t.binaryTooBig}</p>
                      ) : (
                        <CodeArea className="h-full" lang="plain" readOnly value={res.text} label={t.body} labels={labels} onView={(v) => (cmView.current = v)} />
                      )
                    ) : (
                      <CodeArea className="h-full" lang={curView === "raw" ? "plain" : cmLang} readOnly value={shown} label={t.body} labels={labels} onView={(v) => (cmView.current = v)} />
                    ))}
                  {curView === "preview" && (
                    <div className="h-full overflow-auto rounded-xl border border-border bg-surface-section">
                      {kind === "html" && <iframe title={t.preview} sandbox="" className="h-full min-h-64 w-full bg-white" srcDoc={`<base href="${res.url.replace(/"/g, "&quot;")}">${res.text}`} />}
                      {kind === "image" && blobUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={blobUrl} alt={t.imageAlt} className="m-auto max-h-full max-w-full p-3" />
                      )}
                      {kind === "pdf" && blobUrl && <iframe title={t.preview} src={blobUrl} className="h-full min-h-96 w-full" />}
                      {kind === "audio" && blobUrl && <audio controls src={blobUrl} className="m-4 w-[calc(100%-2rem)]" />}
                      {kind === "video" && blobUrl && <video controls src={blobUrl} className="m-auto max-h-full max-w-full" />}
                      {kind === "binary" && (
                        <div className="grid h-full place-items-center p-6 text-center text-sm text-text-tertiary">
                          <div className="space-y-2">
                            <p>{fmt(t.binaryBody, { type: res.type || "application/octet-stream", size: formatBytes(res.size) })}</p>
                            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => res.body && download(res.body, fileName, res.type)}>
                              <Download size={14} aria-hidden="true" />
                              {t.saveResponse}
                            </Button>
                          </div>
                        </div>
                      )}
                      {!blobUrl && kind !== "html" && kind !== "binary" && <p className="p-4 text-sm text-text-tertiary">{t.bodyNotKept}</p>}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {tab === "headers" && (
          <div className="h-full overflow-auto p-3">
            {res ? (
              <>
                <table className="w-full border-collapse text-[13px]" dir="ltr">
                  <tbody>
                    {res.headers.map(([k, v], i) => (
                      <tr key={i} className="border-b border-border align-top">
                        <td className="w-1/3 py-1.5 pe-3 font-mono font-medium text-text-primary">{k}</td>
                        <td className="break-all py-1.5 font-mono text-text-secondary">{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-3 text-xs text-text-tertiary">{t.exposedHeadersNote}</p>
              </>
            ) : (
              <p className="text-sm text-text-tertiary">{t.emptyResponse}</p>
            )}
          </div>
        )}

        {tab === "tests" && (
          <div className="h-full overflow-auto p-3">
            {!total ? (
              <p className="text-sm text-text-tertiary">{t.noTests}</p>
            ) : (
              <>
                <p className="mb-2 text-sm text-text-secondary">{fmt(t.testsSummary, { passed, total })}</p>
                <ul className="space-y-1">
                  {result!.tests.map((x, i) => (
                    <li key={i} className="flex items-start gap-2 rounded-lg border border-border px-3 py-2 text-[13px]">
                      {x.pass ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-semantic-success" aria-label={t.pass} /> : <XCircle size={16} className="mt-0.5 shrink-0 text-semantic-error" aria-label={t.fail} />}
                      <div className="min-w-0">
                        <p className="text-text-primary" dir="auto">
                          {x.name}
                          {x.phase === "pre" && <span className="ms-2 text-[11px] text-text-tertiary">{t.preRequest}</span>}
                        </p>
                        {x.error && <p className={cn("break-words font-mono text-xs", x.pass ? "text-text-tertiary" : "text-semantic-error")}>{x.error}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        {tab === "console" && (
          <div className="h-full overflow-auto p-2 font-mono text-xs" dir="ltr">
            {!result?.logs.length ? (
              <p className="p-1 font-sans text-sm text-text-tertiary">{t.consoleEmpty}</p>
            ) : (
              result.logs.map((l, i) => (
                <div
                  key={i}
                  className={cn(
                    "flex gap-2 border-b border-border/60 px-1 py-1",
                    l.level === "error" && "bg-semantic-error/5 text-semantic-error",
                    l.level === "warn" && "bg-semantic-warning/5 text-semantic-warning",
                    l.level === "net" && "text-brand-primary",
                    (l.level === "log" || l.level === "info") && "text-text-primary",
                  )}
                >
                  <span className="shrink-0 text-text-muted">{new Date(l.at).toLocaleTimeString([], { hour12: false })}</span>
                  {l.level === "net" ? <Terminal size={12} className="mt-0.5 shrink-0" aria-hidden="true" /> : null}
                  <pre className="min-w-0 flex-1 whitespace-pre-wrap break-all">{l.text}</pre>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ErrorPanel({ error, t, onCopyCurl }: { error: NonNullable<RunResult["error"]>; t: Record<string, string>; onCopyCurl: () => void }) {
  const title = { cors: t.errCorsTitle, timeout: t.errTimeout, cancelled: t.errCancelled, url: t.errUrl, script: t.errScript, other: t.errOther }[error.kind];
  return (
    <div className="m-3 space-y-2 rounded-xl border border-semantic-error/30 bg-semantic-error/5 p-4 text-sm">
      <p className="flex items-center gap-2 font-semibold text-semantic-error">
        <AlertTriangle size={16} aria-hidden="true" />
        {title}
      </p>
      {error.kind === "cors" && (
        <>
          <p className="text-text-secondary">{t.errCorsBody}</p>
          <ul className="list-disc space-y-1 ps-5 text-text-secondary">
            <li>{t.errCors1}</li>
            <li>{t.errCors2}</li>
            <li>{t.errCors3}</li>
            <li>{t.errCors4}</li>
          </ul>
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={onCopyCurl}>
            <Copy size={14} aria-hidden="true" />
            {t.copyAsCurl}
          </Button>
        </>
      )}
      {error.kind !== "cors" && error.kind !== "cancelled" && <p className="break-all font-mono text-xs text-text-secondary" dir="ltr">{error.message}</p>}
    </div>
  );
}
