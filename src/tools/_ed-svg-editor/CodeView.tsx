"use client";
// Live source view: the document as pretty SVG. Editing the code replaces the drawing as soon as it parses
// (debounced); invalid markup shows the parser's message and leaves the drawing untouched.
import { useEffect, useRef, useState } from "react";
import { ErrorText, fmt } from "../kit";
import { SvgError, parseSvg, serialize } from "./svgdoc";
import type { Editor } from "./store";

export function CodeView({ ed, t }: { ed: Editor; t: Record<string, string> }) {
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const editing = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const v = ed.version;

  // Follow the canvas unless the user is typing here.
  useEffect(() => {
    if (editing.current || !ed.root) return;
    setText(serialize(ed.root, { pretty: true }));
    setErr("");
  }, [v, ed]);

  const apply = (src: string) => {
    try {
      const { root, removed } = parseSvg(src);
      ed.replaceRoot(root);
      setErr(removed ? fmt(t.sanitized, { n: removed }) : "");
    } catch (e) {
      setErr(fmt(t.codeError, { error: e instanceof SvgError ? e.message : String(e) }));
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface-card">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-1.5 text-[11px] text-text-tertiary">
        <span>{t.codeHint}</span>
        <span aria-live="polite" className={err ? "text-semantic-error" : "text-semantic-success"}>
          {err ? t.codeInvalid : t.codeSynced}
        </span>
      </div>
      <textarea
        aria-label={t.sourceCode}
        spellCheck={false}
        dir="ltr"
        className="min-h-0 w-full flex-1 resize-none bg-surface-card p-3 font-mono text-[12px] leading-relaxed text-text-primary outline-none"
        value={text}
        onFocus={() => (editing.current = true)}
        onBlur={() => {
          editing.current = false;
          if (timer.current) {
            clearTimeout(timer.current);
            timer.current = null;
            apply(text);
          }
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Tab") {
            e.preventDefault();
            const ta = e.currentTarget;
            const s = ta.selectionStart;
            const next = text.slice(0, s) + "  " + text.slice(ta.selectionEnd);
            setText(next);
            requestAnimationFrame(() => ta.setSelectionRange(s + 2, s + 2));
          }
        }}
        onChange={(e) => {
          const src = e.target.value;
          setText(src);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => {
            timer.current = null;
            apply(src);
          }, 450);
        }}
      />
      {err && (
        <div className="border-t border-border px-3 py-1.5">
          <ErrorText msg={err} />
        </div>
      )}
    </div>
  );
}
