"use client";
// Find and replace over the document's linear text. Matches are painted with the CSS Custom Highlight API
// (no DOM changes), so the document and its undo history stay untouched until a replace.
import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Close } from "@/components/icons";
import { cn } from "@/lib/utils";
import { fmt } from "../kit";
import type { Engine } from "./engine";

type T = Record<string, string>;
type Match = ReturnType<Engine["find"]>[number];

type HL = { highlights?: Map<string, unknown> };
const hlApi = (): HL["highlights"] | null => (typeof CSS !== "undefined" && "highlights" in CSS ? (CSS as unknown as HL).highlights ?? null : null);
const HighlightCtor = (): (new (...r: Range[]) => unknown) | null => ((globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight ?? null);

export function clearFindHighlights() {
  const h = hlApi();
  h?.delete("wd-find");
  h?.delete("wd-find-cur");
}

export function FindBar({ t, eng, ver, replace, onClose, reveal, seed }: { t: T; eng: Engine; ver: number; replace: boolean; onClose: () => void; reveal: (r: Range) => void; seed: string }) {
  const [q, setQ] = useState(seed);
  const [repl, setRepl] = useState("");
  const [cs, setCs] = useState(false);
  const [ww, setWw] = useState(false);
  const [rx, setRx] = useState(false);
  const [showRepl, setShowRepl] = useState(replace);
  const [matches, setMatches] = useState<Match[]>([]);
  const [idx, setIdx] = useState(0);
  const [msg, setMsg] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const badRx = rx && q !== "" && (() => {
    try {
      new RegExp(q, "u");
      return false;
    } catch {
      return true;
    }
  })();

  useEffect(() => setShowRepl(replace), [replace]);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [replace]);

  // recompute on query / option / document change
  useEffect(() => {
    const id = setTimeout(() => {
      const ms = eng.find(q, { caseSensitive: cs, wholeWord: ww, regex: rx });
      setMatches(ms);
      setIdx((i) => (ms.length ? Math.min(i, ms.length - 1) : 0));
    }, 120);
    return () => clearTimeout(id);
  }, [q, cs, ww, rx, ver, eng]);

  // paint
  useEffect(() => {
    const h = hlApi();
    const Ctor = HighlightCtor();
    if (!h || !Ctor) return;
    if (!matches.length) return clearFindHighlights();
    const toks = eng.tokens();
    const ranges = matches.slice(0, 2000).map((m) => eng.rangeOf(m.s, m.e, toks));
    h.set("wd-find", new Ctor(...ranges));
    const cur = matches[idx] ? eng.rangeOf(matches[idx].s, matches[idx].e, toks) : null;
    if (cur) h.set("wd-find-cur", new Ctor(cur));
    else h.delete("wd-find-cur");
  }, [matches, idx, eng]);
  useEffect(() => clearFindHighlights, []);

  const go = (d: 1 | -1) => {
    if (!matches.length) return;
    const n = (idx + d + matches.length) % matches.length;
    setIdx(n);
    reveal(eng.rangeOf(matches[n].s, matches[n].e));
  };
  const close = () => {
    const m = matches[idx];
    clearFindHighlights();
    onClose();
    if (m) eng.setSel(m.s, m.e);
  };
  const replaceOne = () => {
    const m = matches[idx];
    if (!m) return;
    eng.replaceMatch(m, repl, rx);
    setMsg("");
  };
  const replaceAll = () => {
    const n = eng.replaceAll(matches, repl, rx);
    setMsg(fmt(t.replacedN, { n }));
  };

  const opt = (on: boolean, set: (b: boolean) => void, label: string, glyph: string) => (
    <button
      type="button"
      aria-pressed={on}
      title={label}
      aria-label={label}
      onClick={() => set(!on)}
      className={cn("grid h-8 min-w-8 place-items-center rounded-lg px-1.5 font-mono text-xs text-text-secondary hover:bg-surface-section touch:h-10", on && "bg-brand-primary-light text-brand-primary")}
    >
      {glyph}
    </button>
  );
  const field = "h-8 min-w-0 flex-1 rounded-lg border border-border bg-surface-card px-2.5 text-sm text-text-primary outline-none focus:border-brand-primary focus:shadow-focus touch:h-10";
  const count = q ? (badRx ? t.badRegex : matches.length ? fmt(t.matchOf, { i: idx + 1, n: matches.length }) : t.noMatches) : "";

  return (
    <div
      role="search"
      aria-label={t.findReplace}
      className="flex flex-col gap-1.5 border-b border-border bg-surface-card px-2 py-1.5"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
    >
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" aria-label={t.toggleReplace} title={t.toggleReplace} aria-expanded={showRepl} onClick={() => setShowRepl(!showRepl)} className="grid h-8 w-6 place-items-center rounded text-text-tertiary hover:text-text-primary">
          <ChevronDown size={14} className={cn("transition-transform", !showRepl && "-rotate-90 rtl:rotate-90")} aria-hidden="true" />
        </button>
        <input
          ref={input}
          className={cn(field, "max-w-80", badRx && "border-semantic-error")}
          placeholder={t.findPh}
          aria-label={t.findPh}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              go(e.shiftKey ? -1 : 1);
            }
          }}
        />
        <span className="min-w-20 text-xs tabular-nums text-text-tertiary" aria-live="polite">
          {count}
        </span>
        {opt(cs, setCs, t.matchCase, "Aa")}
        {opt(ww, setWw, t.wholeWord, "ab")}
        {opt(rx, setRx, t.useRegex, ".*")}
        <button type="button" aria-label={t.prevMatch} title={t.prevMatch} onClick={() => go(-1)} className="grid h-8 w-8 place-items-center rounded-lg text-text-secondary hover:bg-surface-section">
          <ChevronUp size={16} aria-hidden="true" />
        </button>
        <button type="button" aria-label={t.nextMatch} title={t.nextMatch} onClick={() => go(1)} className="grid h-8 w-8 place-items-center rounded-lg text-text-secondary hover:bg-surface-section">
          <ChevronDown size={16} aria-hidden="true" />
        </button>
        <button type="button" aria-label={t.close} title={t.close} onClick={close} className="ms-auto grid h-8 w-8 place-items-center rounded-lg text-text-secondary hover:bg-surface-section">
          <Close size={16} aria-hidden="true" />
        </button>
      </div>
      {showRepl && (
        <div className="flex flex-wrap items-center gap-1 ps-7">
          <input
            className={cn(field, "max-w-80")}
            placeholder={t.replacePh}
            aria-label={t.replacePh}
            value={repl}
            onChange={(e) => setRepl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (e.ctrlKey || e.metaKey) replaceAll();
                else replaceOne();
              }
            }}
          />
          <button type="button" onClick={replaceOne} disabled={!matches.length} className="h-8 rounded-lg border border-border px-2.5 text-sm text-text-primary hover:bg-surface-section disabled:opacity-40">
            {t.replace}
          </button>
          <button type="button" onClick={replaceAll} disabled={!matches.length} className="h-8 rounded-lg border border-border px-2.5 text-sm text-text-primary hover:bg-surface-section disabled:opacity-40">
            {t.replaceAll}
          </button>
          {rx && <span className="text-xs text-text-tertiary">{t.regexHint}</span>}
          {msg && (
            <span className="text-xs text-text-secondary" aria-live="polite">
              {msg}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
