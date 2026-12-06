"use client";
// Collapsible JSON tree. Children render only when a node is open, so very large
// documents stay fast. Arrays and objects with many entries render in pages of 200.
import { createContext, memo, useContext, useState } from "react";
import { ChevronDown, ChevronRight } from "@/components/icons";
import { cn } from "@/lib/utils";
import { copyText, fmt } from "../kit";
import { jsonType, pathJoin } from "./json";

type T = Record<string, string>;

type Ctx = {
  /** Open state keyed by path; missing paths fall back to `depth < defaultDepth`. */
  open: Map<string, boolean>;
  setOpen: (path: string, v: boolean) => void;
  defaultDepth: number;
  query: string;
  t: T;
  onCopyPath?: (path: string) => void;
  /** Paths that match the search (and their ancestors). Null when no search. */
  visible: Set<string> | null;
};

const TreeCtx = createContext<Ctx | null>(null);
const PAGE = 200;

const typeClass: Record<string, string> = {
  string: "text-semantic-success",
  number: "text-brand-primary",
  boolean: "text-semantic-warning",
  null: "text-text-muted",
};

function Primitive({ v }: { v: unknown }) {
  const ty = jsonType(v);
  const s = ty === "string" ? JSON.stringify(v) : String(v);
  return <span className={cn("break-all", typeClass[ty])}>{s}</span>;
}

function highlight(text: string, q: string) {
  if (!q) return text;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-sm bg-brand-primary-light px-0.5 text-text-primary">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

const Node = memo(function Node({ k, v, path, depth }: { k: string | number | null; v: unknown; path: string; depth: number }) {
  const ctx = useContext(TreeCtx)!;
  const [pages, setPages] = useState(1);
  if (ctx.visible && !ctx.visible.has(path)) return null;
  const ty = jsonType(v);
  const isBox = ty === "object" || ty === "array";
  const searching = !!ctx.visible;
  const isOpen = searching ? true : ctx.open.get(path) ?? depth < ctx.defaultDepth;
  const entries: [string | number, unknown][] = isBox ? (Array.isArray(v) ? v.map((x, i) => [i, x]) : Object.entries(v as object)) : [];
  const keyLabel =
    k === null ? null : (
      <button
        type="button"
        className="shrink-0 rounded-sm font-medium text-text-primary hover:underline focus-visible:shadow-focus focus-visible:outline-none"
        title={ctx.t.copyPath}
        onClick={() => ctx.onCopyPath?.(path)}
      >
        {typeof k === "number" ? <span className="text-text-muted">{k}</span> : highlight(k, ctx.query)}
      </button>
    );
  if (!isBox)
    return (
      <div className="flex min-w-0 items-start gap-1.5 py-0.5 ps-5" role="treeitem" aria-selected={false}>
        {keyLabel}
        {keyLabel && <span className="text-text-muted">:</span>}
        {ctx.query && typeof v === "string" ? <span className="break-all text-semantic-success">&quot;{highlight(v, ctx.query)}&quot;</span> : <Primitive v={v} />}
      </div>
    );
  const count = entries.length;
  const shown = entries.slice(0, pages * PAGE);
  return (
    <div role="treeitem" aria-expanded={isOpen} aria-selected={false}>
      <div className="flex min-w-0 items-center gap-1.5 py-0.5">
        <button
          type="button"
          className="grid h-5 w-5 shrink-0 place-items-center rounded-md text-text-tertiary hover:bg-surface-section hover:text-text-primary disabled:opacity-40 touch:h-8 touch:w-8 focus-visible:shadow-focus focus-visible:outline-none"
          aria-label={isOpen ? ctx.t.collapse : ctx.t.expand}
          disabled={searching || !count}
          onClick={() => ctx.setOpen(path, !isOpen)}
        >
          {isOpen ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
        </button>
        {keyLabel}
        {keyLabel && <span className="text-text-muted">:</span>}
        <span className="text-text-muted">{ty === "array" ? "[" : "{"}</span>
        {!isOpen && (
          <button type="button" className="rounded-sm text-xs text-text-tertiary hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none" onClick={() => ctx.setOpen(path, true)}>
            {fmt(ty === "array" ? ctx.t.nItems : ctx.t.nKeys, { n: count })}
          </button>
        )}
        {!isOpen && <span className="text-text-muted">{ty === "array" ? "]" : "}"}</span>}
        {isOpen && <span className="text-xs text-text-muted">{fmt(ty === "array" ? ctx.t.nItems : ctx.t.nKeys, { n: count })}</span>}
      </div>
      {isOpen && (
        <div role="group" className="ms-2.5 border-s border-border ps-2">
          {shown.map(([ck, cv]) => (
            <Node key={String(ck)} k={ck} v={cv} path={pathJoin(path, ck)} depth={depth + 1} />
          ))}
          {count > shown.length && (
            <button type="button" className="rounded-sm py-1 ps-5 text-xs font-medium text-brand-primary hover:underline focus-visible:shadow-focus focus-visible:outline-none" onClick={() => setPages((p) => p + 1)}>
              {fmt(ctx.t.showMore, { n: Math.min(PAGE, count - shown.length), left: count - shown.length })}
            </button>
          )}
          <div className="ps-5 text-text-muted">{ty === "array" ? "]" : "}"}</div>
        </div>
      )}
    </div>
  );
});

/** Collect paths that match `q` (key or primitive value) plus all their ancestors. */
export function searchPaths(data: unknown, q: string, limit = 5000) {
  const out = new Set<string>();
  const needle = q.toLowerCase();
  let hits = 0;
  const walk = (v: unknown, path: string, chain: string[]): void => {
    if (hits >= limit) return;
    const ty = jsonType(v);
    if (ty === "object" || ty === "array") {
      const entries: [string | number, unknown][] = Array.isArray(v) ? v.map((x, i) => [i, x]) : Object.entries(v as object);
      for (const [k, cv] of entries) {
        const p = pathJoin(path, k);
        const keyHit = typeof k === "string" && k.toLowerCase().includes(needle);
        if (keyHit) {
          hits++;
          for (const a of chain) out.add(a);
          out.add(path);
          // include the whole subtree of a key match
          const addAll = (x: unknown, xp: string) => {
            out.add(xp);
            if (x && typeof x === "object") for (const [kk, vv] of Array.isArray(x) ? x.map((y, i) => [i, y] as const) : Object.entries(x)) addAll(vv, pathJoin(xp, kk));
          };
          addAll(cv, p);
        } else walk(cv, p, [...chain, path]);
      }
    } else if (String(v).toLowerCase().includes(needle)) {
      hits++;
      for (const a of chain) out.add(a);
      out.add(path);
    }
  };
  out.add("$");
  walk(data, "$", []);
  return { paths: out, hits };
}

export function JsonTree({
  data,
  t,
  defaultDepth = 1,
  open,
  setOpen,
  query = "",
  visible = null,
  onCopyPath,
  className,
}: {
  data: unknown;
  t: T;
  defaultDepth?: number;
  open: Map<string, boolean>;
  setOpen: (path: string, v: boolean) => void;
  query?: string;
  visible?: Set<string> | null;
  onCopyPath?: (path: string) => void;
  className?: string;
}) {
  return (
    <TreeCtx.Provider value={{ open, setOpen, defaultDepth, query, t, visible, onCopyPath: onCopyPath ?? ((p) => copyText(p)) }}>
      <div role="tree" dir="ltr" className={cn("overflow-auto rounded-xl border border-border bg-surface-card p-3 font-mono text-[13px] leading-5", className)}>
        <Node k={null} v={data} path="$" depth={0} />
      </div>
    </TreeCtx.Provider>
  );
}

/** State for a tree: open map with expand/collapse all and expand-to-depth. */
export function useTreeState(initialDepth = 1) {
  const [open, setMap] = useState<Map<string, boolean>>(new Map());
  const [depth, setDepth] = useState(initialDepth);
  return {
    open,
    depth,
    setOpen: (p: string, v: boolean) => setMap((m) => new Map(m).set(p, v)),
    expandTo: (d: number) => {
      setDepth(d);
      setMap(new Map());
    },
  };
}
