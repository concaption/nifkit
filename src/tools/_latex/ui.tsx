"use client";
// Small UI pieces shared by the latex pack: KaTeX hook, rendered math, the symbol palette and caret insertion.
import { memo, useEffect, useMemo, useState, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { Segmented } from "../kit";
import { loadKatex } from "./katex";
import { CATS, STRUCTURES, SYMBOLS, type Cat } from "./symbols";

type Katex = Awaited<ReturnType<typeof loadKatex>>;

/** KaTeX module once it has loaded (null until then). */
export function useKatex() {
  const [k, setK] = useState<Katex | null>(null);
  useEffect(() => {
    let live = true;
    loadKatex().then((m) => live && setK(() => m));
    return () => {
      live = false;
    };
  }, []);
  return k;
}

/** Inline-rendered TeX (falls back to the source while KaTeX loads or on error). */
export const MathSpan = memo(function MathSpan({ k, tex, display = false, className }: { k: Katex | null; tex: string; display?: boolean; className?: string }) {
  const html = useMemo(() => {
    if (!k) return null;
    try {
      return k.renderToString(tex, { displayMode: display, throwOnError: true, strict: "ignore", output: "html" });
    } catch {
      return null;
    }
  }, [k, tex, display]);
  if (!html) return <span className={cn("font-mono text-xs", className)} dir="ltr">{tex}</span>;
  return <span className={className} dir="ltr" aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />;
});

/**
 * Insert `snippet` into a textarea at the caret (replacing the selection). A "|" in the snippet marks where the caret
 * ends up; when text was selected it goes in that spot instead. Returns the new value.
 */
export function insertAtCaret(ref: RefObject<HTMLTextAreaElement | null>, value: string, setValue: (v: string) => void, snippet: string) {
  const el = ref.current;
  const start = el ? el.selectionStart : value.length;
  const end = el ? el.selectionEnd : value.length;
  const sel = value.slice(start, end);
  let ins = snippet;
  let caret = snippet.indexOf("|");
  // A lone "|" (the bar symbol itself) is literal.
  if (snippet === "|" || snippet === "\\|") caret = -1;
  if (caret >= 0) ins = snippet.slice(0, caret) + sel + snippet.slice(caret + 1);
  else {
    // Separate a command from a following letter so "\alpha" + "x" does not become "\alphax".
    if (/^\\[a-zA-Z]+$/.test(ins) && /^[a-zA-Z]/.test(value.slice(end))) ins += " ";
  }
  const next = value.slice(0, start) + ins + value.slice(end);
  const pos = caret >= 0 ? start + caret + sel.length : start + ins.length;
  setValue(next);
  requestAnimationFrame(() => {
    if (!el) return;
    el.focus();
    el.setSelectionRange(pos, pos);
  });
  return next;
}

type PaletteCat = "struct" | Cat;

/** Tabbed palette of structures and symbols; clicking a button inserts its LaTeX. */
export function Palette({ k, t, onInsert, cats }: { k: Katex | null; t: Record<string, string>; onInsert: (s: string) => void; cats?: PaletteCat[] }) {
  const list: PaletteCat[] = cats ?? ["struct", ...CATS.filter((c) => c !== "text" && c !== "logic")];
  const [cat, setCat] = useState<PaletteCat>(list[0]);
  const items = cat === "struct" ? STRUCTURES.map((s) => ({ key: s.label, tex: s.tex, insert: s.insert, title: s.tex })) : SYMBOLS.filter((s) => s.cat === cat).map((s) => ({ key: s.cmd, tex: s.cmd, insert: s.cmd, title: s.cmd + (s.pkg ? ` (${s.pkg})` : "") }));
  return (
    <div className="space-y-3">
      <Segmented value={cat} onChange={setCat} label={t.palette} options={list.map((c) => ({ value: c, label: t["cat_" + c] ?? c }))} />
      <div className="flex max-h-56 flex-wrap gap-1.5 overflow-y-auto" dir="ltr">
        {items.map((it) => (
          <button
            key={it.key}
            type="button"
            title={it.title}
            aria-label={it.title}
            onClick={() => onInsert(it.insert)}
            className="flex h-10 min-w-10 items-center justify-center rounded-lg border border-border bg-surface-card px-2 text-text-primary transition-colors hover:border-border-hover hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none"
          >
            <MathSpan k={k} tex={it.tex} className="pointer-events-none text-[15px] leading-none [&_.katex]:text-[1em]" />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Colour swatch input (native picker styled by the shared `color-input` class). */
export function ColorInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div className="min-w-0">
      <label className="label">{label}</label>
      <div className="flex items-center gap-2">
        <input type="color" className="color-input" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />
        <span className="font-mono text-xs text-text-tertiary" dir="ltr">
          {value}
        </span>
      </div>
    </div>
  );
}
