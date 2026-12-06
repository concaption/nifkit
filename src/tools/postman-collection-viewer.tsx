"use client";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { SearchInput } from "@/components/ui/SearchInput";
import { Tabs } from "@/components/ui/Tabs";
import { ChevronRight } from "@/components/icons";
import { cn } from "@/lib/utils";
import { CopyButton, DataTable, Disclosure, DownloadButton, ErrorText, fmt, Stat, Stats, type ToolProps } from "./kit";
import { SourceInput } from "./_explain/SourceInput";
import { curlOf, parseCollection, resolve, type Collection, type KV, type PmFolder, type PmRequest } from "./_explain/postman";

const SAMPLE = JSON.stringify({
  info: { name: "Acme API", schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json", description: "Sample collection" },
  auth: { type: "bearer", bearer: [{ key: "token", value: "{{token}}", type: "string" }] },
  variable: [
    { key: "baseUrl", value: "https://api.example.com" },
    { key: "token", value: "" },
  ],
  item: [
    {
      name: "Users",
      item: [
        { name: "List users", request: { method: "GET", header: [{ key: "Accept", value: "application/json" }], url: { raw: "{{baseUrl}}/users?page=1&limit=20", host: ["{{baseUrl}}"], path: ["users"], query: [{ key: "page", value: "1" }, { key: "limit", value: "20" }] } }, response: [{ name: "OK", status: "OK", code: 200, header: [{ key: "Content-Type", value: "application/json" }], body: '[{"id":1,"name":"Ada"}]' }] },
        { name: "Get user", request: { method: "GET", url: { raw: "{{baseUrl}}/users/:id", host: ["{{baseUrl}}"], path: ["users", ":id"], variable: [{ key: "id", value: "{{userId}}" }] } } },
        { name: "Create user", event: [{ listen: "test", script: { exec: ["pm.test('201', () => pm.response.to.have.status(201));"] } }], request: { method: "POST", header: [], body: { mode: "raw", raw: '{\n  "name": "Grace",\n  "email": "grace@example.com"\n}', options: { raw: { language: "json" } } }, url: "{{baseUrl}}/users" } },
      ],
    },
    {
      name: "Auth",
      auth: { type: "noauth" },
      item: [{ name: "Login", request: { method: "POST", body: { mode: "urlencoded", urlencoded: [{ key: "username", value: "demo" }, { key: "password", value: "{{password}}" }] }, url: "{{baseUrl}}/login" } }],
    },
    { name: "Upload avatar", request: { method: "PUT", body: { mode: "formdata", formdata: [{ key: "file", type: "file", src: "avatar.png" }, { key: "alt", value: "me", type: "text" }] }, url: "{{baseUrl}}/me/avatar" } },
  ],
});

const MCOLOR: Record<string, "success" | "info" | "warning" | "error" | "default"> = { GET: "info", POST: "success", PUT: "warning", PATCH: "warning", DELETE: "error" };
const VARRE = /\{\{\s*([^{}$][^{}]*?)\s*\}\}/g;

function matches(r: PmRequest, q: string) {
  return !q || r.name.toLowerCase().includes(q) || r.url.toLowerCase().includes(q) || r.method.toLowerCase() === q;
}
function countMatches(f: PmFolder, q: string): number {
  return f.children.reduce((s, ch) => s + ("children" in ch ? countMatches(ch, q) : matches(ch, q) ? 1 : 0), 0);
}

function Tree({ folder, depth, q, sel, setSel, closed, toggle }: { folder: PmFolder; depth: number; q: string; sel: string; setSel: (id: string) => void; closed: Set<string>; toggle: (id: string) => void }) {
  return (
    <ul>
      {folder.children.map((ch) => {
        if ("children" in ch) {
          const n = countMatches(ch, q);
          if (q && !n) return null;
          const open = q ? true : !closed.has(ch.id);
          return (
            <li key={ch.id}>
              <button type="button" onClick={() => toggle(ch.id)} aria-expanded={open} className="flex w-full items-center gap-1.5 rounded-lg py-1 pe-2 text-start text-sm font-medium hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none" style={{ paddingInlineStart: depth * 14 + 4 }}>
                <ChevronRight size={13} aria-hidden="true" className={cn("shrink-0 transition-transform rtl:rotate-180", open && "rotate-90 rtl:rotate-90")} />
                <span className="min-w-0 truncate" dir="auto">{ch.name}</span>
                <span className="ms-auto text-xs font-normal text-text-tertiary">{n}</span>
              </button>
              {open && <Tree folder={ch} depth={depth + 1} q={q} sel={sel} setSel={setSel} closed={closed} toggle={toggle} />}
            </li>
          );
        }
        if (!matches(ch, q)) return null;
        return (
          <li key={ch.id}>
            <button type="button" onClick={() => setSel(ch.id)} aria-current={sel === ch.id} className={cn("flex w-full items-center gap-2 rounded-lg py-1 pe-2 text-start text-sm hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none", sel === ch.id && "bg-brand-primary-light/60")} style={{ paddingInlineStart: depth * 14 + 22 }}>
              <span className={cn("w-12 shrink-0 font-mono text-[11px] font-semibold", ch.method === "GET" ? "text-semantic-info" : ch.method === "POST" ? "text-semantic-success" : ch.method === "DELETE" ? "text-semantic-error" : "text-semantic-warning")}>{ch.method}</span>
              <span className="min-w-0 truncate" dir="auto">{ch.name}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export default function PostmanCollectionViewer({ t, c }: ToolProps) {
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState("");
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [over, setOver] = useState<Record<string, string>>({});
  const [tab, setTab] = useState("request");
  const dt = useDeferredValue(text);
  const res = useMemo((): { col: Collection } | { err: string } | null => {
    if (!dt.trim()) return null;
    let j: unknown;
    try {
      j = JSON.parse(dt);
    } catch (e) {
      return { err: fmt(t.badJson, { msg: e instanceof Error ? e.message : String(e) }) };
    }
    try {
      return { col: parseCollection((j as { collection?: unknown }).collection ?? j) };
    } catch {
      return { err: t.notCollection };
    }
  }, [dt, t]);
  const col = res && "col" in res ? res.col : null;
  useEffect(() => {
    setSel(col?.requests[0]?.id ?? "");
    setOver({});
  }, [col]);
  // every {{name}} used anywhere, plus declared collection variables
  const varNames = useMemo(() => {
    if (!col) return [] as { key: string; declared?: KV }[];
    const used = new Set<string>();
    for (const m of dt.matchAll(VARRE)) used.add(m[1]);
    const out = col.variables.filter((v) => v.key).map((v) => ({ key: v.key, declared: v }));
    for (const k of used) if (!out.some((o) => o.key === k)) out.push({ key: k, declared: undefined as unknown as KV });
    return out;
  }, [col, dt]);
  const vars = useMemo(() => {
    const m = new Map<string, string>();
    for (const v of varNames) {
      const val = over[v.key] ?? v.declared?.value;
      if (val !== undefined && val !== "") m.set(v.key, val);
    }
    // variables can reference other variables
    for (let i = 0; i < 3; i++) for (const [k, v] of m) m.set(k, v.replace(VARRE, (s, n: string) => (n !== k && m.has(n) ? m.get(n)! : s)));
    return m;
  }, [varNames, over]);
  const cur = col?.requests.find((r) => r.id === sel) ?? null;
  const resolved = cur ? resolve(cur, vars) : null;
  const curl = cur ? curlOf(cur, vars) : "";
  const script = useMemo(() => (col ? `#!/usr/bin/env bash\n# ${col.name}\nset -euo pipefail\n\n` + col.requests.map((r) => `# ${[...r.path, r.name].join(" / ")}\n${curlOf(r, vars)}\n`).join("\n") : ""), [col, vars]);
  const ql = q.trim().toLowerCase();
  const kvTable = (rows: KV[]) =>
    rows.length ? (
      <DataTable
        dense
        hideHeader
        rowHeader
        framed={false}
        maxHeight={null}
        rows={rows}
        rowClassName={(h) => (h.disabled ? "opacity-50" : undefined)}
        columns={[
          {
            key: "key",
            header: "",
            mono: true,
            width: "11rem",
            className: "text-text-secondary",
            render: (h) => (
              <>
                {h.key}
                {h.disabled && <span className="ms-1 font-sans text-xs">({t.disabled})</span>}
              </>
            ),
          },
          {
            key: "value",
            header: "",
            mono: true,
            wrap: true,
            render: (h) => (
              <>
                {h.type === "file" ? `@${h.value}` : h.value}
                {h.description && <span className="block font-sans text-xs text-text-tertiary" dir="auto">{h.description}</span>}
              </>
            ),
          },
        ]}
      />
    ) : (
      <p className="text-sm text-text-tertiary">{t.none}</p>
    );
  const pre = "max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-surface-section p-3 font-mono text-[13px]";
  return (
    <div className="space-y-4">
      <SourceInput
        id="pm-paste"
        text={text}
        setText={setText}
        name={name}
        setName={setName}
        accept=".json,.postman_collection,application/json"
        c={c}
        hint={t.dropHint}
        pasteLabel={t.paste}
        placeholder='{"info":{...},"item":[...]}'
        loaded={!!col}
        sample={() => [new File([SAMPLE], "acme.postman_collection.json", { type: "application/json" })]}
      />
      {res && "err" in res && <ErrorText msg={res.err} />}
      {col && (
        <>
          <div className="panel space-y-1">
            <h3 className="text-lg font-semibold" dir="auto">{col.name || t.untitled}</h3>
            {col.schema && <p className="font-mono text-xs text-text-tertiary break-all" dir="ltr">{/v2\.1/.test(col.schema) ? "Collection v2.1" : /v2\.0/.test(col.schema) ? "Collection v2.0" : col.schema}</p>}
            {col.description && <p className="line-clamp-4 whitespace-pre-wrap text-sm text-text-secondary" dir="auto">{col.description}</p>}
          </div>
          <Stats>
            <Stat label={t.requests} value={col.requests.length} />
            <Stat label={t.folders} value={(function count(f: PmFolder): number { return f.children.reduce((s, ch) => s + ("children" in ch ? 1 + count(ch) : 0), 0); })(col.root)} />
            <Stat label={t.variables} value={varNames.length} />
            <Stat label={t.withExamples} value={col.requests.filter((r) => r.examples.length).length} />
          </Stats>
          {varNames.length > 0 && (
            <Disclosure defaultOpen={varNames.some((v) => !vars.has(v.key))} summary={t.variables}>
              <p className="text-xs text-text-tertiary">{t.varsHint}</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {varNames.map((v) => (
                  <div key={v.key} className="min-w-0">
                    <label className="label font-mono" htmlFor={`pv-${v.key}`} dir="ltr">
                      {v.key}
                      {!v.declared && <span className="ms-2 font-sans text-xs font-normal text-text-tertiary">{t.undeclared}</span>}
                    </label>
                    <input id={`pv-${v.key}`} className={cn("field font-mono", !vars.has(v.key) && "border-semantic-warning")} dir="ltr" value={over[v.key] ?? v.declared?.value ?? ""} onChange={(e) => setOver((o) => ({ ...o, [v.key]: e.target.value }))} placeholder={t.unset} />
                  </div>
                ))}
              </div>
            </Disclosure>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <DownloadButton data={script} filename={`${(col.name || "collection").replace(/[^\w.-]+/g, "-")}.sh`} c={c} label={t.exportAll} />
          </div>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
            <div className="panel min-w-0 space-y-2 lg:max-h-[75vh] lg:overflow-auto">
              <SearchInput value={q} onChange={setQ} placeholder={t.search} size="sm" />
              <nav aria-label={t.requests}>
                <Tree folder={col.root} depth={0} q={ql} sel={sel} setSel={setSel} closed={closed} toggle={(id) => setClosed((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; })} />
              </nav>
              {ql && countMatches(col.root, ql) === 0 && <p className="text-sm text-text-tertiary">{t.noMatch}</p>}
            </div>
            {cur && resolved && (
              <div className="panel min-w-0 space-y-3">
                {cur.path.length > 0 && <p className="text-xs text-text-tertiary" dir="auto">{cur.path.join(" / ")}</p>}
                <h3 className="text-base font-semibold" dir="auto">{cur.name}</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={MCOLOR[cur.method] ?? "default"} className="font-mono">{cur.method}</Badge>
                  <code className="min-w-0 flex-1 break-all font-mono text-xs" dir="ltr">{resolved.url}</code>
                  <CopyButton text={curl} c={{ ...c, copy: t.copyCurl }} />
                </div>
                {resolved.missing.length > 0 && <p className="text-xs text-semantic-warning" dir="ltr">{fmt(t.missingVars, { names: resolved.missing.join(", ") })}</p>}
                {cur.auth && cur.auth.type !== "noauth" && (
                  <p className="text-xs text-text-secondary">
                    {fmt(t.authIs, { type: cur.auth.type })}
                    {cur.authFrom && ` ${fmt(t.inherited, { from: cur.authFrom === "collection" ? t.collection : cur.authFrom })}`}
                  </p>
                )}
                {cur.description && <p className="whitespace-pre-wrap text-sm text-text-secondary" dir="auto">{cur.description}</p>}
                <Tabs
                  activeTab={tab}
                  onChange={setTab}
                  tabs={[
                    { id: "request", label: t.tabRequest },
                    { id: "curl", label: "cURL" },
                    { id: "examples", label: t.tabExamples, count: cur.examples.length },
                    { id: "scripts", label: t.tabScripts, count: cur.scripts.length },
                  ]}
                />
                {tab === "request" && (
                  <div className="space-y-3">
                    {cur.query.length > 0 && (
                      <>
                        <p className="text-xs font-medium text-text-secondary">{t.query}</p>
                        {kvTable(cur.query)}
                      </>
                    )}
                    <p className="text-xs font-medium text-text-secondary">{t.headers}</p>
                    {kvTable(resolved.headers.map(([key, value]) => ({ key, value })))}
                    <p className="text-xs font-medium text-text-secondary">
                      {t.body}
                      {cur.body && <span className="ms-2 font-mono font-normal text-text-tertiary">{cur.body.mode}{cur.body.language ? ` (${cur.body.language})` : ""}</span>}
                    </p>
                    {!cur.body ? (
                      <p className="text-sm text-text-tertiary">{t.none}</p>
                    ) : cur.body.fields ? (
                      kvTable(cur.body.fields)
                    ) : cur.body.graphql ? (
                      <>
                        <pre className={pre} dir="ltr">{cur.body.graphql.query}</pre>
                        {cur.body.graphql.variables && <pre className={pre} dir="ltr">{cur.body.graphql.variables}</pre>}
                      </>
                    ) : cur.body.file ? (
                      <p className="font-mono text-sm" dir="ltr">@{cur.body.file}</p>
                    ) : (
                      <pre className={pre} dir="ltr">{resolved.body}</pre>
                    )}
                  </div>
                )}
                {tab === "curl" && <pre className={pre} dir="ltr">{curl}</pre>}
                {tab === "examples" &&
                  (cur.examples.length === 0 ? (
                    <p className="text-sm text-text-tertiary">{t.none}</p>
                  ) : (
                    cur.examples.map((e, i) => (
                      <div key={i} className="space-y-1">
                        <p className="text-sm font-medium" dir="auto">
                          {e.name}
                          {e.code !== undefined && <Badge variant={e.code >= 400 ? "error" : "success"} className="ms-2">{`${e.code} ${e.status}`}</Badge>}
                        </p>
                        <pre className={pre} dir="ltr">{(() => { try { return JSON.stringify(JSON.parse(e.body), null, 2); } catch { return e.body; } })()}</pre>
                      </div>
                    ))
                  ))}
                {tab === "scripts" &&
                  (cur.scripts.length === 0 ? (
                    <p className="text-sm text-text-tertiary">{t.none}</p>
                  ) : (
                    cur.scripts.map((s, i) => (
                      <div key={i} className="space-y-1">
                        <p className="text-xs font-medium text-text-secondary">{s.listen === "prerequest" ? t.preRequest : s.listen === "test" ? t.tests : s.listen}</p>
                        <pre className={pre} dir="ltr">{s.code}</pre>
                      </div>
                    ))
                  ))}
              </div>
            )}
          </div>
          {col.scripts.length > 0 && <p className="text-xs text-text-tertiary">{fmt(t.collScripts, { n: col.scripts.length })}</p>}
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.scriptNote}</p>
    </div>
  );
}
