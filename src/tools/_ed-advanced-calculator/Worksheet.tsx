"use client";
// The expression worksheet: a notebook of lines that evaluate live, with results beside each line.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Trash2 } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { copyText, fmt } from "../kit";
import { isMac } from "../_ed-code-editor/shell";
import { useCalc } from "./ctx";
import { uid } from "./store";
import { Tex } from "./Tex";
import type { EvalOut, Line, LineResult } from "./worksheet";

export type SheetApi = {
  insert: (text: string, back?: number) => void;
  backspace: () => void;
  clearLine: () => void;
  enter: () => void;
  move: (dir: -1 | 1) => void;
  /** Numeric value of the active line, else of the last line with a number. */
  currentNumber: () => number | null;
  focus: () => void;
};

type Props = { lines: Line[]; out: EvalOut | null; osKeyboard?: boolean; onChange: (lines: Line[]) => void; onCommit: (expr: string, result: string) => void };

export function resultText(r: LineResult | undefined): string {
  if (!r) return "";
  if (r.kind === "value") return r.shown.text;
  if (r.kind === "func") return r.text;
  if (r.kind === "cas") return r.items.map((i) => i.text).join("; ");
  if (r.kind === "error") return r.error;
  return "";
}

export const Worksheet = forwardRef<SheetApi, Props>(function Worksheet({ lines, out, osKeyboard = true, onChange, onCommit }, ref) {
  const { t, settings, m } = useCalc();
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const [active, setActive] = useState<string>(lines[lines.length - 1]?.id ?? "");
  const pendingFocus = useRef<{ id: string; pos: number | "end" } | null>(null);
  const linesRef = useRef(lines);
  linesRef.current = lines;
  const outRef = useRef(out);
  outRef.current = out;

  useEffect(() => {
    const p = pendingFocus.current;
    if (!p) return;
    const el = inputs.current.get(p.id);
    if (!el) return;
    pendingFocus.current = null;
    el.focus({ preventScroll: false });
    const pos = p.pos === "end" ? el.value.length : p.pos;
    el.setSelectionRange(pos, pos);
    el.scrollIntoView({ block: "nearest" });
  });

  const focusLine = (id: string, pos: number | "end" = "end") => {
    pendingFocus.current = { id, pos };
    setActive(id);
    // Trigger the effect even when nothing else re-renders.
    requestAnimationFrame(() => {
      const p = pendingFocus.current;
      if (!p) return;
      const el = inputs.current.get(p.id);
      if (!el) return;
      pendingFocus.current = null;
      el.focus();
      const at = p.pos === "end" ? el.value.length : p.pos;
      el.setSelectionRange(at, at);
    });
  };

  const setSrc = (id: string, src: string) => onChange(linesRef.current.map((l) => (l.id === id ? { ...l, src } : l)));
  const idx = (id: string) => linesRef.current.findIndex((l) => l.id === id);
  const resultOf = (id: string) => outRef.current?.results[idx(id)];

  const commit = (id: string) => {
    const i = idx(id);
    const line = linesRef.current[i];
    const r = resultOf(id);
    if (line && line.src.trim() && r && (r.kind === "value" || r.kind === "cas" || r.kind === "func")) onCommit(line.src.trim(), resultText(r));
    // Move to the next line, adding one at the end when needed.
    const next = linesRef.current[i + 1];
    if (next && !next.src.trim()) focusLine(next.id);
    else {
      const nl = { id: uid(), src: "" };
      const copy = linesRef.current.slice();
      copy.splice(i + 1, 0, nl);
      onChange(copy);
      focusLine(nl.id);
    }
  };
  const removeLine = (id: string, focusPrev = true) => {
    const i = idx(id);
    if (linesRef.current.length <= 1) {
      onChange([{ id: linesRef.current[0].id, src: "" }]);
      focusLine(linesRef.current[0].id);
      return;
    }
    const copy = linesRef.current.filter((l) => l.id !== id);
    onChange(copy);
    const target = copy[Math.max(0, focusPrev ? i - 1 : i)] ?? copy[0];
    focusLine(target.id);
  };
  const moveLine = (id: string, dir: -1 | 1) => {
    const i = idx(id);
    const j = i + dir;
    if (j < 0 || j >= linesRef.current.length) return;
    const copy = linesRef.current.slice();
    [copy[i], copy[j]] = [copy[j], copy[i]];
    onChange(copy);
    const el = inputs.current.get(id);
    focusLine(id, el?.selectionStart ?? "end");
  };
  const duplicate = (id: string) => {
    const i = idx(id);
    const copy = linesRef.current.slice();
    const nl = { id: uid(), src: copy[i].src };
    copy.splice(i + 1, 0, nl);
    onChange(copy);
    focusLine(nl.id);
  };

  const activeEl = () => inputs.current.get(active) ?? inputs.current.get(linesRef.current[linesRef.current.length - 1]?.id);
  const activeId = () => (inputs.current.has(active) ? active : linesRef.current[linesRef.current.length - 1]?.id);

  useImperativeHandle(ref, () => ({
    insert(text, back = 0) {
      const id = activeId();
      const el = activeEl();
      if (!id || !el) return;
      const s = el.selectionStart ?? el.value.length;
      const e = el.selectionEnd ?? s;
      const cur = el.value;
      // Wrap a selection in a function call: "sin(" + selection + ")".
      let ins = text;
      let caret = s + text.length - back;
      if (s !== e && text.endsWith("(")) {
        ins = text + cur.slice(s, e) + ")";
        caret = s + ins.length;
      }
      const v = cur.slice(0, s) + ins + cur.slice(e);
      setSrc(id, v);
      focusLine(id, caret);
    },
    backspace() {
      const id = activeId();
      const el = activeEl();
      if (!id || !el) return;
      const s = el.selectionStart ?? el.value.length;
      const e = el.selectionEnd ?? s;
      if (s === e && s === 0) return;
      const from = s === e ? s - 1 : s;
      setSrc(id, el.value.slice(0, from) + el.value.slice(e));
      focusLine(id, from);
    },
    clearLine() {
      const id = activeId();
      if (!id) return;
      setSrc(id, "");
      focusLine(id, 0);
    },
    enter() {
      const id = activeId();
      if (id) commit(id);
    },
    move(dir) {
      const i = idx(activeId() ?? "");
      const target = linesRef.current[i + dir];
      if (target) focusLine(target.id);
    },
    currentNumber() {
      const res = outRef.current?.results ?? [];
      const asNum = (r: LineResult | undefined) => {
        if (!r || r.kind !== "value" || !m) return null;
        try {
          const n = Number((m as unknown as { number: (x: unknown) => unknown }).number(r.value));
          return isFinite(n) ? n : null;
        } catch {
          return null;
        }
      };
      const own = asNum(res[idx(activeId() ?? "")]);
      if (own !== null) return own;
      for (let i = res.length - 1; i >= 0; i--) {
        const n = asNum(res[i]);
        if (n !== null) return n;
      }
      return null;
    },
    focus() {
      const id = activeId();
      if (id) focusLine(id);
    },
  }));

  const onKey = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>, line: Line) => {
      const mod = isMac() ? e.metaKey : e.ctrlKey;
      const el = e.currentTarget;
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        commit(line.id);
      } else if (e.key === "Backspace" && !el.value && linesRef.current.length > 1) {
        e.preventDefault();
        removeLine(line.id);
      } else if (e.altKey && !e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault();
        moveLine(line.id, e.key === "ArrowUp" ? -1 : 1);
      } else if (e.altKey && e.shiftKey && e.key === "ArrowDown") {
        e.preventDefault();
        duplicate(line.id);
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        removeLine(line.id);
      } else if (!e.altKey && !mod && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        const target = linesRef.current[idx(line.id) + (e.key === "ArrowUp" ? -1 : 1)];
        if (target) {
          e.preventDefault();
          focusLine(target.id, Math.min(el.selectionStart ?? 0, target.src.length));
        }
      } else if (e.key === "Escape") el.blur();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onChange],
  );

  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>, line: Line) => {
    const text = e.clipboardData.getData("text/plain");
    if (!text.includes("\n")) return;
    e.preventDefault();
    const parts = text.replace(/\r/g, "").split("\n");
    const el = e.currentTarget;
    const s = el.selectionStart ?? el.value.length;
    const before = el.value.slice(0, s);
    const after = el.value.slice(el.selectionEnd ?? s);
    const i = idx(line.id);
    const copy = linesRef.current.slice();
    const news = parts.map((p, k) => ({ id: k === 0 ? line.id : uid(), src: (k === 0 ? before : "") + p + (k === parts.length - 1 ? after : "") }));
    copy.splice(i, 1, ...news);
    onChange(copy);
    focusLine(news[news.length - 1].id);
  };

  const pretty = settings.fmt === "fraction";
  return (
    <div className="min-w-0" dir="ltr">
      <ol className="divide-y divide-border/70">
        {lines.map((line, i) => {
          const r = out?.results[i];
          const isComment = r?.kind === "comment" || line.src.trim().startsWith("#") || line.src.trim().startsWith("//");
          const text = resultText(r);
          return (
            <li key={line.id} className={cn("group flex min-w-0 items-start gap-1.5 px-1.5 py-1 sm:items-center", active === line.id && "bg-brand-primary-light/30")}>
              <span aria-hidden="true" className="w-6 shrink-0 select-none pt-2 text-end font-mono text-[11px] text-text-tertiary sm:pt-0">
                {i + 1}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-3">
                <input
                  ref={(el) => {
                    if (el) inputs.current.set(line.id, el);
                    else inputs.current.delete(line.id);
                  }}
                  value={line.src}
                  onChange={(e) => setSrc(line.id, e.target.value)}
                  onFocus={() => setActive(line.id)}
                  onKeyDown={(e) => onKey(e, line)}
                  onPaste={(e) => onPaste(e, line)}
                  aria-label={fmt(t.lineLabel, { n: i + 1 })}
                  placeholder={i === lines.length - 1 && !line.src ? t.linePlaceholder : undefined}
                  spellCheck={false}
                  autoComplete="off"
                  autoCapitalize="off"
                  // With the on-screen keypad on a phone, keep the system keyboard closed.
                  inputMode={osKeyboard ? "text" : "none"}
                  className={cn(
                    "h-9 min-w-0 flex-1 rounded-md bg-transparent px-2 font-mono text-[14px] text-text-primary outline-none placeholder:text-text-muted focus-visible:bg-surface-card focus-visible:shadow-focus",
                    isComment && "italic text-text-tertiary",
                  )}
                />
                <div className="flex min-w-0 items-center justify-end gap-1 ps-2 sm:max-w-[48%] sm:ps-0" aria-live="polite">
                  <LineOutput r={r} pretty={pretty} />
                  {text && r?.kind !== "error" && (
                    <IconButton label={t.copyResult} size="sm" className="opacity-60 group-hover:opacity-100 group-focus-within:opacity-100" onClick={() => copyText(text)}>
                      <Copy size={14} aria-hidden="true" />
                    </IconButton>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 items-center opacity-70 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 sm:opacity-0">
                <IconButton label={t.moveLineUp} size="sm" disabled={i === 0} onClick={() => moveLine(line.id, -1)}>
                  <ArrowUp size={14} aria-hidden="true" />
                </IconButton>
                <IconButton label={t.moveLineDown} size="sm" disabled={i === lines.length - 1} onClick={() => moveLine(line.id, 1)}>
                  <ArrowDown size={14} aria-hidden="true" />
                </IconButton>
                <IconButton label={t.deleteLine} size="sm" variant="danger" onClick={() => removeLine(line.id)}>
                  <Trash2 size={14} aria-hidden="true" />
                </IconButton>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
});

function LineOutput({ r, pretty }: { r: LineResult | undefined; pretty: boolean }) {
  const { t } = useCalc();
  if (!r || r.kind === "empty" || r.kind === "comment") return null;
  if (r.kind === "error") return <span className="min-w-0 text-end text-[12.5px] leading-snug text-semantic-error">{r.error}</span>;
  if (r.kind === "func")
    return (
      <span className="min-w-0 truncate text-[13px] text-text-secondary">
        <Tex tex={r.tex} fallback={r.text} />
      </span>
    );
  if (r.kind === "cas") {
    if (r.pending) return <span className="animate-pulse text-[13px] text-text-tertiary">{t.working}</span>;
    return (
      <span className="flex min-w-0 flex-col items-end gap-0.5 text-[14px] text-text-primary">
        {r.items.map((it, k) => (
          <span key={k} className="max-w-full overflow-x-auto">
            <span className="text-text-tertiary">= </span>
            <Tex tex={it.tex} fallback={it.text} />
            {it.note && <span className="ms-2 font-mono text-[12px] text-text-tertiary">{it.note}</span>}
          </span>
        ))}
        {r.note && <span className="text-[11px] text-text-tertiary">{r.note}</span>}
      </span>
    );
  }
  const s = r.shown;
  const useTex = s.tex && (s.kind === "symbolic" || s.kind === "matrix" || (pretty && (s.kind === "number" || s.kind === "complex")));
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-[14px] font-semibold text-text-primary">
      {r.approx && (
        <span title={t.approxHint} className="rounded bg-surface-section px-1 text-[11px] font-normal text-text-tertiary">
          ≈
        </span>
      )}
      <span className="font-normal text-text-tertiary">{r.name ? `${r.name} =` : "="}</span>
      <span className="min-w-0 max-w-full overflow-x-auto whitespace-nowrap">{useTex ? <Tex tex={s.tex} fallback={s.text} /> : <span className="font-mono">{s.text}</span>}</span>
    </span>
  );
}
