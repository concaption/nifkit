"use client";
// A one-line input that highlights {{variables}} (known in brand colour, unknown in red), shows the value on hover,
// and offers completions: variable names after "{{", or a fixed list (header names, values).
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import { DYNAMIC, lookup, mask, segments, type VarScope } from "./vars";

export type VarCtxValue = { scope: VarScope; t: Record<string, string> };
export const VarCtx = createContext<VarCtxValue>({ scope: {}, t: {} });

let canvas: HTMLCanvasElement | null = null;
function textWidth(text: string, font: string) {
  canvas ??= document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  ctx.font = font;
  return ctx.measureText(text).width;
}

export function VarInput({
  value,
  onChange,
  placeholder,
  label,
  suggest,
  bare = false,
  className,
  inputClassName,
  onEnter,
  type = "text",
  autoFocus,
  onBlur,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  label: string;
  suggest?: string[];
  bare?: boolean;
  className?: string;
  inputClassName?: string;
  onEnter?: () => void;
  type?: "text" | "password";
  autoFocus?: boolean;
  onBlur?: () => void;
}) {
  const { scope, t } = useContext(VarCtx);
  const input = useRef<HTMLInputElement>(null);
  const mirror = useRef<HTMLDivElement>(null);
  const [focus, setFocus] = useState(false);
  const [caret, setCaret] = useState(0);
  const [sel, setSel] = useState(0);
  const [closed, setClosed] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const segs = useMemo(() => segments(value, scope), [value, scope]);
  const hasVars = segs.some((s) => s.name);

  // Completion source
  const before = value.slice(0, caret);
  const varCtx = before.match(/\{\{\s*([^{}\s]*)$/);
  const items = useMemo(() => {
    if (!focus || closed) return [];
    if (varCtx) {
      const q = varCtx[1].toLowerCase();
      const names = [...Object.keys(scope), ...Object.keys(DYNAMIC)];
      return names.filter((n) => n.toLowerCase().includes(q)).slice(0, 30);
    }
    if (!suggest?.length) return [];
    const q = value.toLowerCase();
    return suggest.filter((s) => s.toLowerCase().includes(q) && s !== value).slice(0, 30);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, closed, varCtx?.[1], value, suggest, scope]);

  useLayoutEffect(() => {
    if (!items.length || !input.current) return setPos(null);
    const r = input.current.getBoundingClientRect();
    setPos({ top: r.bottom + 4, left: r.left, width: Math.max(r.width, 220) });
  }, [items.length, focus]);

  const syncScroll = () => {
    if (mirror.current && input.current) mirror.current.style.transform = `translateX(${-input.current.scrollLeft}px)`;
  };

  const pick = (s: string) => {
    let next: string;
    let at: number;
    if (varCtx) {
      const start = caret - varCtx[0].length;
      const after = value.slice(caret).replace(/^[^{}\s]*\s*\}\}/, "");
      next = `${value.slice(0, start)}{{${s}}}${after}`;
      at = start + s.length + 4;
    } else {
      next = s;
      at = s.length;
    }
    onChange(next);
    setClosed(true);
    requestAnimationFrame(() => {
      input.current?.setSelectionRange(at, at);
      setCaret(at);
      syncScroll();
    });
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (items.length && pos) {
      if (e.key === "ArrowDown") return e.preventDefault(), setSel((i) => (i + 1) % items.length);
      if (e.key === "ArrowUp") return e.preventDefault(), setSel((i) => (i - 1 + items.length) % items.length);
      if ((e.key === "Enter" || e.key === "Tab") && !e.ctrlKey && !e.metaKey) return e.preventDefault(), pick(items[Math.min(sel, items.length - 1)]);
      if (e.key === "Escape") return e.preventDefault(), e.stopPropagation(), setClosed(true);
    }
    if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && onEnter) {
      e.preventDefault();
      onEnter();
    }
  };

  const onMove = (e: React.MouseEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    if (!hasVars) {
      if (el.title) el.title = "";
      return;
    }
    const cs = getComputedStyle(el);
    const x = e.clientX - el.getBoundingClientRect().left - parseFloat(cs.paddingLeft) + el.scrollLeft;
    const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    let lo = 0;
    let hi = value.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (textWidth(value.slice(0, mid + 1), font) < x) lo = mid + 1;
      else hi = mid;
    }
    let off = 0;
    let tip = "";
    for (const s of segs) {
      if (lo >= off && lo < off + s.text.length && s.name) {
        const v = lookup(scope, s.name);
        tip = v ? `${s.name} = ${v.secret ? mask(v.value) : v.value} (${t[`src_${v.source}`] ?? v.source})` : `${s.name}: ${t.varUnresolved}`;
        break;
      }
      off += s.text.length;
    }
    if (el.title !== tip) el.title = tip;
  };

  return (
    <div
      className={cn(
        "relative min-w-0 overflow-hidden",
        bare ? "rounded-md hover:bg-surface-section focus-within:bg-surface-card focus-within:shadow-focus" : "rounded-lg border border-border bg-surface-card shadow-xs hover:border-border-hover focus-within:border-brand-primary focus-within:shadow-focus",
        className,
      )}
    >
      {hasVars && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div ref={mirror} className={cn("whitespace-pre px-2.5 py-1.5 font-mono text-[13px] text-transparent", inputClassName)}>
            {segs.map((s, i) =>
              s.name ? (
                <span key={i} className={cn("rounded-sm", s.known ? "bg-brand-primary/15" : "bg-semantic-error/20 underline decoration-semantic-error decoration-wavy")}>
                  {s.text}
                </span>
              ) : (
                <span key={i}>{s.text}</span>
              ),
            )}
          </div>
        </div>
      )}
      <input
        ref={input}
        type={type}
        dir="ltr"
        value={value}
        aria-label={label}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        autoFocus={autoFocus}
        onChange={(e) => {
          onChange(e.target.value);
          setCaret(e.target.selectionStart ?? e.target.value.length);
          setClosed(false);
          setSel(0);
          requestAnimationFrame(syncScroll);
        }}
        onSelect={(e) => {
          setCaret(e.currentTarget.selectionStart ?? 0);
          syncScroll();
        }}
        onScroll={syncScroll}
        onKeyDown={onKey}
        onKeyUp={syncScroll}
        onFocus={() => {
          setFocus(true);
          setClosed(false);
        }}
        onBlur={() => {
          setTimeout(() => setFocus(false), 120);
          onBlur?.();
        }}
        onMouseMove={onMove}
        className={cn("relative w-full min-w-0 bg-transparent px-2.5 py-1.5 font-mono text-[13px] text-text-primary outline-none placeholder:text-text-muted", inputClassName)}
      />
      {pos && items.length > 0 && (
        <ul
          role="listbox"
          aria-label={label}
          style={{ position: "fixed", top: pos.top, left: pos.left, width: pos.width }}
          className="z-[80] max-h-60 overflow-y-auto rounded-xl border border-border bg-surface-card p-1 shadow-elevated"
        >
          {items.map((s, i) => {
            const v = varCtx ? lookup(scope, s) : null;
            return (
              <li key={s}>
                <button
                  type="button"
                  role="option"
                  aria-selected={i === sel}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(s);
                  }}
                  className={cn("flex w-full items-center justify-between gap-3 rounded-lg px-2 py-1 text-start font-mono text-[12px]", i === sel ? "bg-brand-primary-light text-text-primary" : "text-text-secondary hover:bg-surface-section")}
                >
                  <span className="truncate">{s}</span>
                  {varCtx && v && <span className="max-w-[50%] truncate text-text-muted">{v.source === "dynamic" ? t.dynamicVar : v.secret ? mask(v.value) : v.value}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
