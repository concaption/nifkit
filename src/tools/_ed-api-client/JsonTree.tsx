"use client";
// Collapsible JSON tree for responses. Children render only when expanded, so big payloads stay fast.
import { memo, useState } from "react";
import { ChevronDown, ChevronRight } from "@/components/icons";
import { cn } from "@/lib/utils";

const PAGE = 200;

function matches(v: unknown, q: string): boolean {
  if (!q) return false;
  if (v === null || typeof v !== "object") return String(v).toLowerCase().includes(q);
  return Object.entries(v as object).some(([k, x]) => k.toLowerCase().includes(q) || matches(x, q));
}

function Mark({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const i = text.toLowerCase().indexOf(q);
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-sm bg-semantic-warning/40 text-inherit">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

function Scalar({ v, q }: { v: unknown; q: string }) {
  if (v === null) return <span className="text-text-muted">null</span>;
  if (typeof v === "string")
    return (
      <span className="break-all text-semantic-success">
        &quot;
        <Mark text={v} q={q} />
        &quot;
      </span>
    );
  if (typeof v === "number") return <span className="text-brand-primary"><Mark text={String(v)} q={q} /></span>;
  if (typeof v === "boolean") return <span className="text-semantic-warning"><Mark text={String(v)} q={q} /></span>;
  return <span>{String(v)}</span>;
}

const Row = memo(function Row({ k, v, depth, q, path, more }: { k: string | null; v: unknown; depth: number; q: string; path: string; more: string }) {
  const isObj = v !== null && typeof v === "object";
  const [open, setOpen] = useState(depth < 2);
  const [limit, setLimit] = useState(PAGE);
  const expanded = open || (!!q && isObj && matches(v, q));
  const entries = isObj ? Object.entries(v as object) : [];
  const isArr = Array.isArray(v);
  const keyEl = k !== null && (
    <span className="text-text-primary">
      {isNaN(Number(k)) || !path.endsWith("]") ? (
        <>
          &quot;
          <Mark text={k} q={q} />
          &quot;
        </>
      ) : (
        <span className="text-text-muted">{k}</span>
      )}
      <span className="text-text-muted">: </span>
    </span>
  );
  if (!isObj)
    return (
      <div className="leading-6" style={{ paddingInlineStart: depth * 14 + 20 }} title={path}>
        {keyEl}
        <Scalar v={v} q={q} />
      </div>
    );
  return (
    <div>
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center text-start leading-6 hover:bg-surface-section" style={{ paddingInlineStart: depth * 14 + 4 }} title={path} aria-expanded={expanded}>
        <span className="me-0.5 grid w-4 place-items-center text-text-muted">{expanded ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" className="rtl:rotate-180" />}</span>
        {keyEl}
        <span className="text-text-muted">
          {isArr ? "[" : "{"}
          {!expanded && <span className="mx-1 rounded-sm bg-surface-section px-1 text-[11px]">{entries.length}</span>}
          {!expanded && (isArr ? "]" : "}")}
        </span>
      </button>
      {expanded && (
        <>
          {entries.slice(0, limit).map(([ck, cv]) => (
            <Row key={ck} k={ck} v={cv} depth={depth + 1} q={q} path={isArr ? `${path}[${ck}]` : `${path}.${/^[A-Za-z_$][\w$]*$/.test(ck) ? ck : JSON.stringify(ck)}`} more={more} />
          ))}
          {entries.length > limit && (
            <button type="button" onClick={() => setLimit((l) => l + PAGE * 5)} className="text-xs text-brand-primary hover:underline" style={{ paddingInlineStart: (depth + 1) * 14 + 20 }}>
              {more.replace("{n}", String(entries.length - limit))}
            </button>
          )}
          <div className="leading-6 text-text-muted" style={{ paddingInlineStart: depth * 14 + 20 }}>
            {isArr ? "]" : "}"}
          </div>
        </>
      )}
    </div>
  );
});

export function JsonTree({ data, query, more, className }: { data: unknown; query: string; more: string; className?: string }) {
  return (
    <div dir="ltr" className={cn("overflow-auto font-mono text-[13px] text-text-secondary", className)}>
      <Row k={null} v={data} depth={0} q={query.toLowerCase()} path="$" more={more} />
    </div>
  );
}
