"use client";
// Expandable schema tree for the OpenAPI viewer. Follows local $refs lazily and stops at cycles.
import { useState } from "react";
import { ChevronRight } from "@/components/icons";
import { cn } from "@/lib/utils";
import { deref, flatten, refName, typeLabel, type Obj } from "./openapi";

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

function children(doc: Obj, s: unknown): { rows: [string, unknown, boolean][]; variants?: { kind: string; list: unknown[] } } {
  const f = flatten(doc, s);
  if (f.oneOf || f.anyOf) return { rows: [], variants: { kind: f.oneOf ? "oneOf" : "anyOf", list: (f.oneOf ?? f.anyOf) as unknown[] } };
  if (f.type === "array" || f.items) {
    const item = flatten(doc, f.items);
    if (item.properties || item.oneOf || item.anyOf) return children(doc, f.items);
    return { rows: [] };
  }
  const req = new Set((f.required as string[]) ?? []);
  const rows: [string, unknown, boolean][] = Object.entries((f.properties as Obj) ?? {}).map(([k, v]) => [k, v, req.has(k)]);
  if (isObj(f.additionalProperties)) rows.push(["[key: string]", f.additionalProperties, false]);
  return { rows };
}

function Row({ doc, name, schema, required, depth, seen, t }: { doc: Obj; name: string; schema: unknown; required: boolean; depth: number; seen: string[]; t: Record<string, string> }) {
  const ref = isObj(schema) && typeof schema.$ref === "string" ? schema.$ref : isObj(schema) && isObj(schema.items) && typeof schema.items.$ref === "string" ? schema.items.$ref : undefined;
  const cyclic = !!ref && seen.includes(ref);
  const { v } = deref<Obj>(doc, schema);
  const kids = cyclic ? { rows: [] } : children(doc, schema);
  const has = kids.rows.length > 0 || !!kids.variants;
  const [open, setOpen] = useState(depth < 1);
  const desc = (isObj(schema) ? schema.description : undefined) ?? v?.description;
  const en = v?.enum as unknown[] | undefined;
  return (
    <li>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 py-1" style={{ paddingInlineStart: depth * 14 }}>
        {has ? (
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="inline-flex items-center gap-1 rounded-sm focus-visible:shadow-focus focus-visible:outline-none">
            <ChevronRight size={13} aria-hidden="true" className={cn("transition-transform rtl:rotate-180", open && "rotate-90 rtl:rotate-90")} />
            <span className="font-mono font-medium text-text-primary">{name}</span>
          </button>
        ) : (
          <span className="ps-[17px] font-mono font-medium text-text-primary">{name}</span>
        )}
        <span className="font-mono text-xs text-brand-primary" dir="ltr">{typeLabel(doc, schema)}</span>
        {required && <span className="text-xs font-medium text-semantic-error">{t.required}</span>}
        {v?.readOnly === true && <span className="text-xs text-text-tertiary">{t.readOnly}</span>}
        {v?.deprecated === true && <span className="text-xs text-semantic-warning">{t.deprecated}</span>}
        {cyclic && <span className="text-xs text-text-tertiary">{t.circular}</span>}
        {typeof desc === "string" && desc && <span className="basis-full ps-[17px] text-xs text-text-secondary" dir="auto">{desc}</span>}
        {en && <span className="basis-full ps-[17px] font-mono text-xs text-text-tertiary break-all" dir="ltr">{en.map((x) => JSON.stringify(x)).join(" | ")}</span>}
      </div>
      {open && has && <Children doc={doc} schema={schema} depth={depth + 1} seen={ref ? [...seen, ref] : seen} t={t} kids={kids} />}
    </li>
  );
}

function Children({ doc, schema, depth, seen, t, kids }: { doc: Obj; schema: unknown; depth: number; seen: string[]; t: Record<string, string>; kids: ReturnType<typeof children> }) {
  void schema;
  if (kids.variants)
    return (
      <ul>
        {kids.variants.list.map((s, i) => (
          <Row key={i} doc={doc} name={`${kids.variants!.kind} ${i + 1}`} schema={s} required={false} depth={depth} seen={seen} t={t} />
        ))}
      </ul>
    );
  return (
    <ul>
      {kids.rows.map(([k, s, r]) => (
        <Row key={k} doc={doc} name={k} schema={s} required={r} depth={depth} seen={seen} t={t} />
      ))}
    </ul>
  );
}

export function SchemaView({ doc, schema, t }: { doc: Obj; schema: unknown; t: Record<string, string> }) {
  const ref = isObj(schema) && typeof schema.$ref === "string" ? schema.$ref : undefined;
  const kids = children(doc, schema);
  return (
    <div className="rounded-xl border border-border bg-surface-section/50 p-2 text-[13px]">
      <p className="px-1 font-mono text-xs text-brand-primary" dir="ltr">
        {typeLabel(doc, schema)}
        {ref && refName(ref) !== typeLabel(doc, schema) ? ` (${refName(ref)})` : ""}
      </p>
      {kids.rows.length > 0 || kids.variants ? <Children doc={doc} schema={schema} depth={0} seen={ref ? [ref] : []} t={t} kids={kids} /> : null}
    </div>
  );
}
