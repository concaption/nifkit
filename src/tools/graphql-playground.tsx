"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { GraphQLSchema, GraphQLField, GraphQLNamedType, GraphQLType } from "graphql";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Check, CopyButton, ErrorText, PaneHeader, Segmented, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { JsonTree } from "./_explain/JsonTree";

type GQL = typeof import("graphql");
const LS = "nifkit:graphql-playground:endpoint";

const DEFAULT_QUERY = `query Countries($code: ID!) {
  country(code: $code) {
    name
    capital
    currency
    languages { name }
  }
}`;

function parseHeaders(s: string): [string, string][] {
  const tr = s.trim();
  if (!tr) return [];
  if (tr.startsWith("{")) {
    const j = JSON.parse(tr);
    return Object.entries(j).map(([k, v]) => [k, String(v)]);
  }
  return tr
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => {
      const i = l.indexOf(":");
      if (i < 1) throw new Error(l);
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()] as [string, string];
    });
}

function unwrap(g: GQL, t: GraphQLType): GraphQLNamedType {
  return g.getNamedType(t)!;
}

/** A query skeleton for a root field: required args as variables, scalar sub-fields one level deep. */
function skeleton(g: GQL, kind: "query" | "mutation" | "subscription", f: GraphQLField<unknown, unknown>) {
  const req = f.args.filter((a) => g.isNonNullType(a.type));
  const vars = req.map((a) => `$${a.name}: ${String(a.type)}`).join(", ");
  const args = req.map((a) => `${a.name}: $${a.name}`).join(", ");
  const sel = (type: GraphQLType, depth: number): string => {
    const nt = unwrap(g, type);
    if (!g.isObjectType(nt) && !g.isInterfaceType(nt)) return g.isUnionType(nt) ? " { __typename }" : "";
    const fields = Object.values(nt.getFields());
    const scal = fields.filter((x) => { const u = unwrap(g, x.type); return (g.isScalarType(u) || g.isEnumType(u)) && !x.args.some((a) => g.isNonNullType(a.type)); });
    const lines = scal.slice(0, 12).map((x) => "  ".repeat(depth + 1) + x.name);
    if (!lines.length) lines.push("  ".repeat(depth + 1) + "__typename");
    return ` {\n${lines.join("\n")}\n${"  ".repeat(depth)}}`;
  };
  const name = f.name[0].toUpperCase() + f.name.slice(1);
  return `${kind} ${name}${vars ? `(${vars})` : ""} {\n  ${f.name}${args ? `(${args})` : ""}${sel(f.type, 1)}\n}`;
}

export default function GraphqlPlayground({ t, c }: ToolProps) {
  const [g, setG] = useState<GQL | null>(null);
  const [endpoint, setEndpoint] = useState("https://countries.trevorblades.com/");
  const [headers, setHeaders] = useState("");
  const [query, setQuery] = useState(DEFAULT_QUERY);
  const [variables, setVariables] = useState('{\n  "code": "PK"\n}');
  const [opName, setOpName] = useState("");
  const [busy, setBusy] = useState(false);
  const [resp, setResp] = useState<{ status: number; statusText: string; ms: number; size: number; body: unknown; raw: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<"tree" | "raw">("tree");
  const [schema, setSchema] = useState<GraphQLSchema | null>(null);
  const [schemaErr, setSchemaErr] = useState<string | null>(null);
  const [introBusy, setIntroBusy] = useState(false);
  const [typeQ, setTypeQ] = useState("");
  const [typeSel, setTypeSel] = useState("");
  const [validate, setValidate] = useState(true);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    import("graphql").then((m) => setG(() => m));
    try {
      const saved = localStorage.getItem(LS);
      if (saved) setEndpoint(saved);
    } catch {
      /* storage blocked */
    }
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(LS, endpoint);
    } catch {
      /* storage blocked */
    }
  }, [endpoint]);

  const doc = useMemo(() => {
    if (!g || !query.trim()) return null;
    try {
      const d = g.parse(query);
      const ops = d.definitions.filter((x) => x.kind === "OperationDefinition").map((x) => (x as { name?: { value: string } }).name?.value ?? "");
      const issues = schema && validate ? g.validate(schema, d).map((e) => e.message) : [];
      return { d, ops, issues, err: null as string | null };
    } catch (e) {
      return { d: null, ops: [] as string[], issues: [] as string[], err: e instanceof Error ? e.message : String(e) };
    }
  }, [g, query, schema, validate]);
  const ops = doc?.ops ?? [];
  useEffect(() => {
    if (ops.length <= 1) setOpName("");
    else if (!ops.includes(opName)) setOpName(ops.find(Boolean) ?? "");
  }, [ops.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  async function post(body: unknown) {
    let url: URL;
    try {
      url = new URL(endpoint.trim());
      if (!/^https?:$/.test(url.protocol)) throw new Error();
    } catch {
      throw new Error(t.badEndpoint);
    }
    let hs: [string, string][];
    try {
      hs = parseHeaders(headers);
    } catch (e) {
      throw new Error(fmt(t.badHeader, { line: e instanceof Error ? e.message : "" }));
    }
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    const h = new Headers({ "Content-Type": "application/json", Accept: "application/graphql-response+json, application/json" });
    for (const [k, v] of hs) h.set(k, v);
    const t0 = performance.now();
    try {
      const r = await fetch(url, { method: "POST", headers: h, body: JSON.stringify(body), signal: ac.signal, credentials: "omit", mode: "cors" });
      const raw = await r.text();
      let parsed: unknown = raw;
      try {
        parsed = JSON.parse(raw);
      } catch {
        /* not json */
      }
      return { status: r.status, statusText: r.statusText, ms: Math.round(performance.now() - t0), size: new Blob([raw]).size, body: parsed, raw };
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") throw new Error(t.aborted);
      throw new Error(t.networkError);
    }
  }

  async function run() {
    setErr(null);
    let vars: unknown = undefined;
    if (variables.trim()) {
      try {
        vars = JSON.parse(variables);
      } catch (e) {
        setErr(fmt(t.badVars, { msg: e instanceof Error ? e.message : String(e) }));
        return;
      }
    }
    setBusy(true);
    try {
      setResp(await post({ query, variables: vars, ...(opName ? { operationName: opName } : {}) }));
    } catch (e) {
      setResp(null);
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function introspect() {
    if (!g) return;
    setSchemaErr(null);
    setIntroBusy(true);
    try {
      const r = await post({ query: g.getIntrospectionQuery({ descriptions: true, inputValueDeprecation: true }), operationName: "IntrospectionQuery" });
      const data = (r.body as { data?: unknown; errors?: { message: string }[] })?.data;
      if (!data) throw new Error((r.body as { errors?: { message: string }[] })?.errors?.[0]?.message ?? fmt(t.introFailed, { status: r.status }));
      setSchema(g.buildClientSchema(data as never));
      setTypeSel("");
    } catch (e) {
      setSchema(null);
      setSchemaErr(e instanceof Error ? e.message : String(e));
    } finally {
      setIntroBusy(false);
    }
  }

  function prettify() {
    if (!g) return;
    try {
      setQuery(g.print(g.parse(query)));
    } catch {
      /* the parse error is already shown */
    }
    try {
      if (variables.trim()) setVariables(JSON.stringify(JSON.parse(variables), null, 2));
    } catch {
      /* leave as typed */
    }
  }

  const roots = useMemo(() => {
    if (!schema) return [] as { kind: "query" | "mutation" | "subscription"; fields: GraphQLField<unknown, unknown>[] }[];
    const out: { kind: "query" | "mutation" | "subscription"; fields: GraphQLField<unknown, unknown>[] }[] = [];
    const q = schema.getQueryType(), m = schema.getMutationType(), s = schema.getSubscriptionType();
    if (q) out.push({ kind: "query", fields: Object.values(q.getFields()) });
    if (m) out.push({ kind: "mutation", fields: Object.values(m.getFields()) });
    if (s) out.push({ kind: "subscription", fields: Object.values(s.getFields()) });
    return out;
  }, [schema]);
  const types = useMemo(() => (schema ? Object.values(schema.getTypeMap()).filter((x) => !x.name.startsWith("__")).sort((a, b) => a.name.localeCompare(b.name)) : []), [schema]);
  const shownTypes = types.filter((x) => !typeQ || x.name.toLowerCase().includes(typeQ.toLowerCase()));
  const selType = schema && typeSel ? schema.getType(typeSel) : null;
  const kindOf = (x: GraphQLNamedType) => (!g ? "" : g.isObjectType(x) ? "type" : g.isInputObjectType(x) ? "input" : g.isEnumType(x) ? "enum" : g.isInterfaceType(x) ? "interface" : g.isUnionType(x) ? "union" : "scalar");
  const TypeRef = ({ type }: { type: GraphQLType }) => {
    const named = g ? unwrap(g, type) : null;
    return (
      <button type="button" className="font-mono text-xs text-brand-primary hover:underline focus-visible:shadow-focus focus-visible:outline-none" dir="ltr" onClick={() => named && setTypeSel(named.name)}>
        {String(type)}
      </button>
    );
  };
  const errors = resp && typeof resp.body === "object" && resp.body && Array.isArray((resp.body as { errors?: unknown }).errors) ? ((resp.body as { errors: { message: string }[] }).errors) : [];

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-64">
            <label className="label" htmlFor="gq-url">{t.endpoint}</label>
            <input id="gq-url" className="field font-mono" dir="ltr" type="url" inputMode="url" value={endpoint} onChange={(e) => setEndpoint(e.target.value)} placeholder="https://api.example.com/graphql" />
          </div>
          <Button variant="secondary" onClick={introspect} disabled={introBusy || !g}>
            {introBusy ? c.processing : t.loadSchema}
          </Button>
          {busy ? (
            <Button variant="secondary" onClick={() => abort.current?.abort()}>{t.cancel}</Button>
          ) : (
            <Button onClick={run} disabled={!query.trim()}>{t.run}</Button>
          )}
        </div>
        <p className="text-xs text-text-tertiary">{t.corsNote}</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <div>
            <PaneHeader label={t.query} htmlFor="gq-q">
              <Button size="sm" variant="ghost" onClick={prettify} disabled={!g}>{t.prettify}</Button>
              <CopyButton text={query} c={c} variant="ghost" />
            </PaneHeader>
            <textarea
              id="gq-q"
              className="code-field min-h-64"
              dir="ltr"
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  run();
                }
              }}
              placeholder="query { __typename }"
            />
            {doc?.err && <ErrorText msg={doc.err} />}
            {doc && doc.issues.length > 0 && (
              <ul className="mt-2 space-y-0.5 text-xs text-semantic-warning">
                {doc.issues.slice(0, 8).map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-3">
              {ops.length > 1 && <Select label={t.operation} value={opName} onChange={setOpName} options={ops.filter(Boolean).map((o) => ({ value: o, label: o }))} />}
              {schema && <Check label={t.validate} v={validate} set={setValidate} />}
              <span className="text-xs text-text-tertiary">{t.shortcut}</span>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="gq-v">{t.variables}</label>
            <textarea id="gq-v" className="code-field min-h-24" rows={4} dir="ltr" spellCheck={false} value={variables} onChange={(e) => setVariables(e.target.value)} placeholder="{}" />
          </div>
          <div>
            <label className="label" htmlFor="gq-h">{t.headers}</label>
            <textarea id="gq-h" className="code-field min-h-20" rows={3} dir="ltr" spellCheck={false} value={headers} onChange={(e) => setHeaders(e.target.value)} placeholder={"Authorization: Bearer <token>\nX-Api-Key: ..."} />
            <p className="mt-1 text-xs text-text-tertiary">{t.headersHint}</p>
          </div>
        </div>
        <div className="min-w-0 space-y-3">
          <PaneHeader label={t.response}>
            {resp && <Segmented label={t.view} value={view} onChange={setView} options={[{ value: "tree", label: t.tree }, { value: "raw", label: t.raw }]} />}
            {resp && <CopyButton text={typeof resp.body === "string" ? resp.raw : JSON.stringify(resp.body, null, 2)} c={c} />}
          </PaneHeader>
          <ErrorText msg={err} />
          {busy && <p className="text-sm text-text-tertiary" role="status">{c.processing}</p>}
          {resp && (
            <>
              <Stats>
                <Stat label={t.status} value={<span className={resp.status >= 400 ? "text-semantic-error" : "text-semantic-success"}>{resp.status}</span>} hint={resp.statusText} />
                <Stat label={t.time} value={`${resp.ms} ms`} />
                <Stat label={t.size} value={formatBytes(resp.size)} />
                <Stat label={t.errors} value={<span className={errors.length ? "text-semantic-error" : undefined}>{errors.length}</span>} />
              </Stats>
              {errors.length > 0 && (
                <ul className="space-y-1 rounded-xl border border-semantic-error/40 p-3 text-sm text-semantic-error">
                  {errors.slice(0, 10).map((e, i) => (
                    <li key={i} dir="auto">{e.message}</li>
                  ))}
                </ul>
              )}
              {view === "tree" && typeof resp.body === "object" && resp.body !== null ? (
                <JsonTree value={resp.body} className="max-h-[60vh]" />
              ) : (
                <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-all rounded-xl bg-surface-section p-3 font-mono text-[12.5px]" dir="ltr">{typeof resp.body === "string" ? resp.raw : JSON.stringify(resp.body, null, 2)}</pre>
              )}
            </>
          )}
          {!resp && !busy && !err && <p className="panel text-sm text-text-tertiary">{t.emptyResponse}</p>}
        </div>
      </div>
      <ErrorText msg={schemaErr} />
      {schema && g && (
        <section className="panel space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold">{t.schema}</h3>
            <Badge variant="default">{fmt(t.typesN, { n: types.length })}</Badge>
            <span className="ms-auto">
              <CopyButton text={g.printSchema(schema)} c={{ ...c, copy: t.copySdl }} />
            </span>
          </div>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="min-w-0 space-y-3">
              {roots.map((r) => (
                <div key={r.kind}>
                  <p className="mb-1 text-xs font-semibold uppercase text-text-secondary">{t["root_" + r.kind]}</p>
                  <ul className="max-h-72 space-y-1 overflow-auto">
                    {r.fields.map((f) => (
                      <li key={f.name} className="flex flex-wrap items-baseline gap-x-2 rounded-lg px-2 py-1 hover:bg-surface-section">
                        <span className="font-mono text-sm font-medium" dir="ltr">
                          {f.name}
                          {f.args.length > 0 && <span className="text-text-tertiary">({f.args.map((a) => a.name).join(", ")})</span>}
                        </span>
                        <TypeRef type={f.type} />
                        {f.deprecationReason && <Badge variant="warning">{t.deprecated}</Badge>}
                        <Button size="sm" variant="ghost" className="ms-auto" onClick={() => { setQuery(skeleton(g, r.kind, f)); setVariables(""); }}>{t.insert}</Button>
                        {f.description && <span className="basis-full text-xs text-text-tertiary" dir="auto">{f.description}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <div className="min-w-0 space-y-2">
              <SearchInput value={typeQ} onChange={setTypeQ} placeholder={t.searchTypes} size="sm" />
              {!selType && (
                <ul className="flex max-h-80 flex-wrap gap-1.5 overflow-auto">
                  {shownTypes.map((x) => (
                    <li key={x.name}>
                      <button type="button" onClick={() => setTypeSel(x.name)} className="rounded-lg border border-border px-2 py-0.5 font-mono text-xs hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none" dir="ltr">
                        <span className="text-text-tertiary">{kindOf(x)} </span>
                        {x.name}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {selType && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="ghost" onClick={() => setTypeSel("")}>{t.back}</Button>
                    <span className="font-mono text-sm font-semibold" dir="ltr">
                      <span className="text-text-tertiary">{kindOf(selType)} </span>
                      {selType.name}
                    </span>
                  </div>
                  {selType.description && <p className="text-xs text-text-secondary" dir="auto">{selType.description}</p>}
                  <ul className="max-h-80 space-y-1 overflow-auto">
                    {(g.isObjectType(selType) || g.isInterfaceType(selType) || g.isInputObjectType(selType)) &&
                      Object.values(selType.getFields()).map((f) => (
                        <li key={f.name} className="flex flex-wrap items-baseline gap-x-2 px-2 py-0.5">
                          <span className="font-mono text-sm" dir="ltr">
                            {f.name}
                            {"args" in f && (f as GraphQLField<unknown, unknown>).args.length > 0 && <span className="text-text-tertiary">({(f as GraphQLField<unknown, unknown>).args.map((a) => `${a.name}: ${String(a.type)}`).join(", ")})</span>}
                          </span>
                          <TypeRef type={f.type} />
                          {f.description && <span className="basis-full text-xs text-text-tertiary" dir="auto">{f.description}</span>}
                        </li>
                      ))}
                    {g.isEnumType(selType) &&
                      selType.getValues().map((v) => (
                        <li key={v.name} className={cn("px-2 py-0.5 font-mono text-sm", v.deprecationReason && "line-through")} dir="ltr">
                          {v.name}
                          {v.description && <span className="block font-sans text-xs text-text-tertiary" dir="auto">{v.description}</span>}
                        </li>
                      ))}
                    {g.isUnionType(selType) &&
                      selType.getTypes().map((x) => (
                        <li key={x.name} className="px-2 py-0.5">
                          <TypeRef type={x} />
                        </li>
                      ))}
                    {g.isScalarType(selType) && <li className="px-2 text-sm text-text-tertiary">{t.scalar}</li>}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
