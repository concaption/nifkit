"use client";
// A CodeMirror box for bodies, scripts and responses. CodeMirror loads on first use; until then a plain
// monospace textarea is shown so typing never waits on the download.
import { useEffect, useRef, useState } from "react";
import type { EditorView } from "@codemirror/view";
import { useDarkTheme } from "../_ed-code-editor/shell";
import type { VarLookup } from "./cmx";
import { cn } from "@/lib/utils";

type CMX = typeof import("./cmx");
let cmxP: Promise<CMX> | null = null;
export const loadCmx = () => (cmxP ??= import("./cmx"));

export type CodeLang = "json" | "javascript" | "xml" | "html" | "plain" | "python" | "go" | "php" | "java" | "cpp";

export function CodeArea({
  value,
  onChange,
  lang,
  readOnly = false,
  wrap = true,
  vars,
  varsKey = "",
  label,
  className,
  labels,
  onView,
}: {
  value: string;
  onChange?: (v: string) => void;
  lang: CodeLang;
  readOnly?: boolean;
  wrap?: boolean;
  vars?: VarLookup | null;
  varsKey?: string;
  label: string;
  className?: string;
  labels: { unresolved: string; secret: string };
  onView?: (v: EditorView | null) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const cmx = useRef<CMX | null>(null);
  const [ready, setReady] = useState(false);
  const dark = useDarkTheme();
  const cb = useRef({ onChange, vars, onView });
  cb.current = { onChange, vars, onView };
  const valueRef = useRef(value);
  valueRef.current = value;

  // Create (and re-create on language / read-only change).
  useEffect(() => {
    let live = true;
    (async () => {
      const m = await loadCmx();
      const langExt = await m.loadLang(lang === "plain" ? "plain" : lang);
      if (!live || !host.current) return;
      cmx.current = m;
      const state = m.makeState({
        doc: valueRef.current,
        lang: langExt,
        dark: document.documentElement.classList.contains("dark"),
        readOnly,
        wrap,
        vars: () => cb.current.vars ?? null,
        labels,
        keys: [],
        onChange: (u) => {
          if (u.docChanged && !readOnly) {
            const s = u.state.doc.toString();
            valueRef.current = s;
            cb.current.onChange?.(s);
          }
        },
      });
      view.current?.destroy();
      view.current = new m.EditorView({ state, parent: host.current });
      view.current.contentDOM.setAttribute("aria-label", label);
      cb.current.onView?.(view.current);
      setReady(true);
    })();
    return () => {
      live = false;
      view.current?.destroy();
      view.current = null;
      cb.current.onView?.(null);
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, readOnly]);

  // Outside value changes.
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const cur = v.state.doc.toString();
    if (cur !== value) v.dispatch({ changes: { from: 0, to: cur.length, insert: value } });
  }, [value, ready]);

  useEffect(() => {
    const v = view.current;
    if (v && cmx.current) v.dispatch({ effects: cmx.current.settingsEffects({ dark, wrap, tabSize: 2, useTabs: false }) });
  }, [dark, wrap, ready]);

  useEffect(() => {
    const v = view.current;
    if (v && cmx.current) v.dispatch({ effects: cmx.current.refreshVars.of(null) });
  }, [varsKey, ready]);

  return (
    <div dir="ltr" className={cn("relative min-h-0 overflow-hidden rounded-xl border border-border bg-surface-card", className)}>
      <div ref={host} className={cn("h-full", !ready && "hidden")} />
      {!ready && (
        <textarea
          aria-label={label}
          className="code-field h-full w-full resize-none rounded-none border-0"
          value={value}
          readOnly={readOnly}
          spellCheck={false}
          onChange={(e) => onChange?.(e.target.value)}
        />
      )}
    </div>
  );
}
