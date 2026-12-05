"use client";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { ChevronRight } from "@/components/icons";
import { cn } from "@/lib/utils";
import { CopyButton, ErrorText, Stat, Stats, fmt, type ToolProps } from "./kit";
import { SourceInput } from "./_explain/SourceInput";
import { SchemaView } from "./_explain/SchemaView";
import { analyze, curlFor, example, typeLabel, type Obj, type Op, type Spec } from "./_explain/openapi";

const SAMPLE = `openapi: 3.0.3
info:
  title: Pet Store
  version: 1.2.0
  description: A small sample API.
servers:
  - url: https://api.example.com/v1
tags:
  - name: pets
    description: Everything about pets
  - name: orders
paths:
  /pets:
    get:
      tags: [pets]
      summary: List pets
      operationId: listPets
      parameters:
        - name: limit
          in: query
          description: How many items to return (max 100)
          schema: { type: integer, format: int32, maximum: 100 }
        - name: status
          in: query
          schema: { type: string, enum: [available, pending, sold] }
      responses:
        "200":
          description: A page of pets
          content:
            application/json:
              schema:
                type: array
                items: { $ref: "#/components/schemas/Pet" }
    post:
      tags: [pets]
      summary: Create a pet
      security: [{ bearerAuth: [] }]
      requestBody:
        required: true
        content:
          application/json:
            schema: { $ref: "#/components/schemas/NewPet" }
      responses:
        "201":
          description: Created
          content:
            application/json:
              schema: { $ref: "#/components/schemas/Pet" }
        "422": { $ref: "#/components/responses/Invalid" }
  /pets/{petId}:
    parameters:
      - name: petId
        in: path
        required: true
        schema: { type: string, format: uuid }
    get:
      tags: [pets]
      summary: Get a pet by id
      responses:
        "200":
          description: The pet
          content:
            application/json:
              schema: { $ref: "#/components/schemas/Pet" }
        "404": { description: Not found }
    delete:
      tags: [pets]
      summary: Delete a pet
      deprecated: true
      security: [{ bearerAuth: [] }]
      responses:
        "204": { description: Deleted }
  /orders:
    post:
      tags: [orders]
      summary: Place an order
      requestBody:
        content:
          application/json:
            schema:
              type: object
              required: [petId, quantity]
              properties:
                petId: { type: string, format: uuid }
                quantity: { type: integer, minimum: 1 }
                shipDate: { type: string, format: date-time }
      responses:
        "200": { description: Order placed }
components:
  securitySchemes:
    bearerAuth: { type: http, scheme: bearer, bearerFormat: JWT }
  responses:
    Invalid:
      description: Validation failed
      content:
        application/json:
          schema:
            type: object
            properties:
              message: { type: string, example: name is required }
  schemas:
    NewPet:
      type: object
      required: [name]
      properties:
        name: { type: string, example: Rex }
        tag: { type: string, description: Free-form label }
        owner: { $ref: "#/components/schemas/Owner" }
    Pet:
      allOf:
        - $ref: "#/components/schemas/NewPet"
        - type: object
          required: [id]
          properties:
            id: { type: string, format: uuid, readOnly: true }
            status: { type: string, enum: [available, pending, sold] }
    Owner:
      type: object
      properties:
        email: { type: string, format: email }
        pets:
          type: array
          items: { $ref: "#/components/schemas/Pet" }
`;

const MCOLOR: Record<string, "success" | "info" | "warning" | "error" | "brand" | "default"> = { get: "info", post: "success", put: "warning", patch: "warning", delete: "error", head: "default", options: "default", trace: "default" };

function OpDetail({ spec, op, server, t, c }: { spec: Spec; op: Op; server: string; t: Record<string, string>; c: Record<string, string> }) {
  const [code, setCode] = useState(op.responses[0]?.code ?? "");
  const resp = op.responses.find((r) => r.code === code);
  const pre = "max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-surface-section p-3 font-mono text-[12.5px]";
  const curl = curlFor(spec, op, server || "https://api.example.com");
  return (
    <div className="space-y-4 border-t border-border p-3 sm:p-4">
      {op.description && <p className="whitespace-pre-wrap text-sm text-text-secondary" dir="auto">{op.description}</p>}
      <div className="flex flex-wrap items-center gap-2 text-xs text-text-tertiary">
        {op.operationId && <span className="font-mono" dir="ltr">{op.operationId}</span>}
        {op.security.length > 0 && <Badge variant="default">{fmt(t.auth, { names: op.security.join(", ") })}</Badge>}
        <span className="ms-auto">
          <CopyButton text={curl} c={{ ...c, copy: t.copyCurl }} />
        </span>
      </div>
      {op.params.length > 0 && (
        <section>
          <h4 className="mb-1 text-sm font-semibold">{t.parameters}</h4>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-[13px]">
              <thead className="text-xs text-text-secondary">
                <tr>
                  <th scope="col" className="py-1 pe-3 text-start font-medium">{t.name}</th>
                  <th scope="col" className="py-1 pe-3 text-start font-medium">{t.in}</th>
                  <th scope="col" className="py-1 pe-3 text-start font-medium">{t.type}</th>
                  <th scope="col" className="py-1 text-start font-medium">{t.description}</th>
                </tr>
              </thead>
              <tbody>
                {op.params.map((p) => (
                  <tr key={p.in + p.name} className="border-t border-border align-top">
                    <td className="py-1.5 pe-3 font-mono" dir="ltr">
                      {p.name}
                      {p.required && <span className="text-semantic-error"> *</span>}
                    </td>
                    <td className="py-1.5 pe-3 text-text-secondary">{p.in}</td>
                    <td className="py-1.5 pe-3 font-mono text-xs text-brand-primary" dir="ltr">{typeLabel(spec.doc, p.schema)}</td>
                    <td className="py-1.5 text-text-secondary" dir="auto">
                      {p.description}
                      {Array.isArray(p.schema?.enum) && <span className="block font-mono text-xs text-text-tertiary" dir="ltr">{(p.schema!.enum as unknown[]).map((x) => JSON.stringify(x)).join(" | ")}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {op.body && (
        <section className="space-y-2">
          <h4 className="text-sm font-semibold">
            {t.requestBody}
            {op.body.required && <span className="ms-2 text-xs font-medium text-semantic-error">{t.required}</span>}
          </h4>
          {op.body.description && <p className="text-sm text-text-secondary" dir="auto">{op.body.description}</p>}
          {op.body.content.map((ct) => (
            <div key={ct.type} className="grid gap-3 lg:grid-cols-2">
              <div className="min-w-0">
                <p className="mb-1 font-mono text-xs text-text-tertiary" dir="ltr">{ct.type}</p>
                {ct.schema ? <SchemaView doc={spec.doc} schema={ct.schema} t={t} /> : <p className="text-sm text-text-tertiary">{t.noSchema}</p>}
              </div>
              <div className="min-w-0">
                <p className="mb-1 text-xs text-text-tertiary">{t.example}</p>
                <pre className={pre} dir="ltr">{JSON.stringify(ct.example ?? example(spec.doc, ct.schema), null, 2)}</pre>
              </div>
            </div>
          ))}
        </section>
      )}
      {op.responses.length > 0 && (
        <section className="space-y-2">
          <div className="flex flex-wrap items-end gap-3">
            <h4 className="text-sm font-semibold">{t.responses}</h4>
            <div className="flex flex-wrap gap-1.5">
              {op.responses.map((r) => (
                <button
                  key={r.code}
                  type="button"
                  onClick={() => setCode(r.code)}
                  aria-pressed={r.code === code}
                  className={cn("rounded-lg border px-2 py-0.5 font-mono text-xs focus-visible:shadow-focus focus-visible:outline-none", r.code === code ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border text-text-secondary hover:bg-surface-section", r.code.startsWith("2") ? "" : r.code.startsWith("4") || r.code.startsWith("5") ? "text-semantic-error" : "")}
                >
                  {r.code}
                </button>
              ))}
            </div>
          </div>
          {resp && (
            <div className="space-y-2">
              {resp.description && <p className="text-sm text-text-secondary" dir="auto">{resp.description}</p>}
              {resp.headers.length > 0 && <p className="text-xs text-text-tertiary" dir="ltr">{fmt(t.respHeaders, { names: resp.headers.join(", ") })}</p>}
              {resp.content.length === 0 && <p className="text-sm text-text-tertiary">{t.noContent}</p>}
              {resp.content.map((ct) => (
                <div key={ct.type} className="grid gap-3 lg:grid-cols-2">
                  <div className="min-w-0">
                    <p className="mb-1 font-mono text-xs text-text-tertiary" dir="ltr">{ct.type}</p>
                    {ct.schema ? <SchemaView doc={spec.doc} schema={ct.schema} t={t} /> : <p className="text-sm text-text-tertiary">{t.noSchema}</p>}
                  </div>
                  <div className="min-w-0">
                    <p className="mb-1 text-xs text-text-tertiary">{t.example}</p>
                    <pre className={pre} dir="ltr">{JSON.stringify(ct.example ?? example(spec.doc, ct.schema), null, 2)}</pre>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
      <section>
        <h4 className="mb-1 text-sm font-semibold">cURL</h4>
        <pre className={pre} dir="ltr">{curl}</pre>
      </section>
    </div>
  );
}

export default function OpenapiViewer({ t, c }: ToolProps) {
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("all");
  const [server, setServer] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [yaml, setYaml] = useState<typeof import("js-yaml") | null>(null);
  const [view, setView] = useState("ops");
  const dt = useDeferredValue(text);
  const needsYaml = !!dt.trim() && !/^\s*[{[]/.test(dt);
  useEffect(() => {
    if (needsYaml && !yaml) import("js-yaml").then((m) => setYaml(() => m));
  }, [needsYaml, yaml]);
  const res = useMemo((): { spec: Spec } | { err: string } | null => {
    if (!dt.trim()) return null;
    let doc: unknown;
    try {
      if (needsYaml) {
        if (!yaml) return null;
        doc = yaml.load(dt);
      } else doc = JSON.parse(dt);
    } catch (e) {
      return { err: fmt(t.parseError, { msg: e instanceof Error ? e.message.split("\n")[0] : String(e) }) };
    }
    try {
      return { spec: analyze(doc as Obj) };
    } catch {
      return { err: t.notOpenapi };
    }
  }, [dt, needsYaml, yaml, t]);
  const spec = res && "spec" in res ? res.spec : null;
  useEffect(() => {
    setServer(spec?.servers[0] ?? "");
    setOpen(new Set());
  }, [spec]);
  const groups = useMemo(() => {
    if (!spec) return [];
    const needle = q.trim().toLowerCase();
    const match = (o: Op) => !needle || o.path.toLowerCase().includes(needle) || o.method === needle || (o.summary ?? "").toLowerCase().includes(needle) || (o.operationId ?? "").toLowerCase().includes(needle);
    const names = [...spec.tags.map((x) => x.name), ""];
    return names
      .filter((n) => tag === "all" || n === tag)
      .map((n) => ({ name: n, desc: spec.tags.find((x) => x.name === n)?.description, ops: spec.ops.filter((o) => (n ? o.tags.includes(n) : o.tags.length === 0) && match(o)) }))
      .filter((g) => g.ops.length);
  }, [spec, q, tag]);
  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return (
    <div className="space-y-4">
      <SourceInput
        id="oa-paste"
        text={text}
        setText={setText}
        name={name}
        setName={setName}
        accept=".json,.yaml,.yml,application/json,application/yaml,text/yaml"
        c={c}
        hint={t.dropHint}
        pasteLabel={t.paste}
        placeholder="openapi: 3.1.0"
        loaded={!!spec}
        sample={() => [new File([SAMPLE], "petstore.yaml", { type: "application/yaml" })]}
      />
      {res && "err" in res && <ErrorText msg={res.err} />}
      {spec && (
        <>
          <div className="panel space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-semibold" dir="auto">{spec.title || t.untitled}</h3>
              {spec.apiVersion && <Badge variant="default">{spec.apiVersion}</Badge>}
              <Badge variant="brand">{spec.versionLabel}</Badge>
            </div>
            {spec.description && <p className="line-clamp-4 whitespace-pre-wrap text-sm text-text-secondary" dir="auto">{spec.description}</p>}
          </div>
          <Stats>
            <Stat label={t.endpoints} value={spec.ops.length} />
            <Stat label={t.paths} value={new Set(spec.ops.map((o) => o.path)).size} />
            <Stat label={t.tags} value={spec.tags.length} />
            <Stat label={t.schemas} value={spec.schemas.length} />
          </Stats>
          <div className="panel flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1 basis-56">
              <SearchInput value={q} onChange={setQ} placeholder={t.search} />
            </div>
            {spec.tags.length > 0 && <Select label={t.tag} value={tag} onChange={setTag} options={[{ value: "all", label: t.allTags }, ...spec.tags.map((x) => ({ value: x.name, label: x.name }))]} />}
            {spec.servers.length > 1 && <Select label={t.server} value={server} onChange={setServer} options={spec.servers.map((s) => ({ value: s, label: s }))} />}
            <Select label={t.show} value={view} onChange={setView} options={[{ value: "ops", label: t.endpoints }, { value: "schemas", label: t.schemas }, { value: "security", label: t.security }]} />
          </div>
          {spec.servers.length === 1 && <p className="font-mono text-xs text-text-tertiary break-all" dir="ltr">{spec.servers[0]}</p>}
          {view === "ops" &&
            (groups.length === 0 ? (
              <p className="text-sm text-text-tertiary">{t.noMatch}</p>
            ) : (
              groups.map((g) => (
                <section key={g.name || "_"} className="space-y-2">
                  <h3 className="text-sm font-semibold" dir="auto">
                    {g.name || t.untagged}
                    <span className="ms-2 font-normal text-text-tertiary">{g.ops.length}</span>
                  </h3>
                  {g.desc && <p className="text-xs text-text-secondary" dir="auto">{g.desc}</p>}
                  <ul className="space-y-2">
                    {g.ops.map((o) => {
                      const id = g.name + o.id;
                      const isOpen = open.has(id);
                      return (
                        <li key={id} className={cn("overflow-hidden rounded-2xl border bg-surface-card", o.deprecated ? "border-border opacity-80" : "border-border")}>
                          <button type="button" onClick={() => toggle(id)} aria-expanded={isOpen} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-start hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none">
                            <ChevronRight size={14} aria-hidden="true" className={cn("shrink-0 transition-transform rtl:rotate-180", isOpen && "rotate-90 rtl:rotate-90")} />
                            <Badge variant={MCOLOR[o.method]} className="w-16 justify-center font-mono uppercase">{o.method}</Badge>
                            <code className={cn("min-w-0 break-all font-mono text-[13px]", o.deprecated && "line-through")} dir="ltr">{o.path}</code>
                            {o.summary && <span className="min-w-0 text-sm text-text-secondary" dir="auto">{o.summary}</span>}
                            {o.deprecated && <Badge variant="warning">{t.deprecated}</Badge>}
                          </button>
                          {isOpen && <OpDetail spec={spec} op={o} server={server} t={t} c={c} />}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))
            ))}
          {view === "schemas" && (
            <div className="space-y-3">
              {spec.schemas.length === 0 && <p className="text-sm text-text-tertiary">{t.noMatch}</p>}
              {spec.schemas
                .filter(([n]) => !q || n.toLowerCase().includes(q.toLowerCase()))
                .map(([n, s]) => (
                  <div key={n} className="panel space-y-2">
                    <h4 className="font-mono text-sm font-semibold" dir="ltr">{n}</h4>
                    <SchemaView doc={spec.doc} schema={{ $ref: (spec.version === "3" ? "#/components/schemas/" : "#/definitions/") + n.replace(/~/g, "~0").replace(/\//g, "~1") }} t={t} />
                    {typeof s.description === "string" && <p className="text-xs text-text-secondary" dir="auto">{s.description}</p>}
                  </div>
                ))}
            </div>
          )}
          {view === "security" && (
            <div className="space-y-2">
              {spec.securitySchemes.length === 0 && <p className="text-sm text-text-tertiary">{t.noSecurity}</p>}
              {spec.securitySchemes.map(([n, s]) => (
                <div key={n} className="panel flex flex-wrap items-baseline gap-2 text-sm">
                  <span className="font-mono font-semibold" dir="ltr">{n}</span>
                  <Badge variant="default">{String(s.type)}</Badge>
                  <span className="font-mono text-xs text-text-secondary" dir="ltr">
                    {[s.scheme, s.bearerFormat, s.in && `in ${s.in}`, s.name, s.flow].filter(Boolean).join(" · ")}
                  </span>
                  {typeof s.description === "string" && <span className="basis-full text-xs text-text-tertiary" dir="auto">{s.description}</span>}
                  <span className="basis-full text-xs text-text-tertiary">{fmt(t.usedBy, { n: spec.ops.filter((o) => o.security.includes(n)).length })}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.refNote}</p>
    </div>
  );
}
