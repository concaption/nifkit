"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, DownloadButton, ErrorText, FileDrop, Segmented, fmt, type ToolProps } from "./kit";
import { flatten, html, infer, jsonSchema, markdown, openapi, parseEndpointPath, toYaml, type Field, type Labels } from "./_utilities-3/apidoc";
import { CodeArea } from "./_utilities-3/ui";

const SAMPLE_RES = `{
  "data": [
    {
      "id": "3f1c2b9e-1a2b-4c3d-8e9f-0a1b2c3d4e5f",
      "email": "ana@example.com",
      "name": "Ana Silva",
      "plan": "pro",
      "createdAt": "2025-03-14T09:30:00Z",
      "tags": ["beta", "eu"],
      "address": { "city": "Lisbon", "postcode": null }
    },
    {
      "id": "9a8b7c6d-5e4f-4a3b-2c1d-0e9f8a7b6c5d",
      "email": "li@example.com",
      "name": "Li Wei",
      "plan": "free",
      "createdAt": "2025-04-02T16:05:00Z",
      "tags": []
    }
  ],
  "page": 1,
  "hasMore": true
}`;
const SAMPLE_REQ = `{
  "email": "ana@example.com",
  "name": "Ana Silva",
  "plan": "pro"
}`;

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];
type Out = "markdown" | "html" | "yaml" | "json" | "schema";

function parse(text: string): { value: unknown; err: string | null } {
  if (!text.trim()) return { value: undefined, err: null };
  try {
    return { value: JSON.parse(text), err: null };
  } catch (e) {
    return { value: undefined, err: (e as Error).message };
  }
}

function FieldTable({ fields, root, descs, setDesc, t }: { fields: Field[]; root: "req" | "res"; descs: Record<string, string>; setDesc: (k: string, v: string) => void; t: Record<string, string> }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-text-secondary">
            <th className="px-2 py-2 text-start font-medium">{t.colField}</th>
            <th className="px-2 py-2 text-start font-medium">{t.colType}</th>
            <th className="px-2 py-2 text-start font-medium">{t.colRequired}</th>
            <th className="min-w-48 px-2 py-2 text-start font-medium">{t.colDescription}</th>
          </tr>
        </thead>
        <tbody>
          {fields.slice(0, 300).map((f) => (
            <tr key={f.path} className="border-b border-border last:border-0 align-top">
              <td className="px-2 py-1.5">
                <code dir="ltr" className="whitespace-nowrap font-mono text-xs text-text-primary" style={{ paddingInlineStart: `${f.depth * 0.75}rem` }}>
                  {f.path}
                </code>
                {f.example && (
                  <p dir="ltr" className="max-w-56 truncate text-start font-mono text-xs text-text-tertiary" title={f.example}>
                    {f.example}
                  </p>
                )}
              </td>
              <td className="px-2 py-1.5">
                <span dir="ltr" className="font-mono text-xs text-text-secondary">
                  {f.type}
                  {f.format ? ` (${f.format})` : ""}
                </span>
                {f.nullable && (
                  <span className="ms-1">
                    <Badge variant="default">{t.nullable}</Badge>
                  </span>
                )}
              </td>
              <td className="px-2 py-1.5">{f.required ? <Badge variant="info">{t.yes}</Badge> : <span className="text-xs text-text-tertiary">{t.no}</span>}</td>
              <td className="px-2 py-1.5">
                <Input aria-label={fmt(t.descFor, { field: f.path })} value={descs[`${root}:${f.path}`] ?? ""} placeholder={t.descPlaceholder} onChange={(e) => setDesc(`${root}:${f.path}`, e.target.value)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {fields.length > 300 && <p className="px-2 py-2 text-xs text-text-tertiary">{fmt(t.tooMany, { n: fields.length - 300 })}</p>}
    </div>
  );
}

export default function ApiDocsFromJson({ t, c }: ToolProps) {
  const [method, setMethod] = useState("GET");
  const [path, setPath] = useState("/v1/users?page=1&limit=20");
  const [summary, setSummary] = useState("List users");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("200");
  const [resText, setResText] = useState(SAMPLE_RES);
  const [reqText, setReqText] = useState(SAMPLE_REQ);
  const [requiredMode, setRequiredMode] = useState<"present" | "none">("present");
  const [examples, setExamples] = useState(true);
  const [includeJson, setIncludeJson] = useState(true);
  const [out, setOut] = useState<Out>("markdown");
  const [descs, setDescs] = useState<Record<string, string>>({});
  const setDesc = (k: string, v: string) => setDescs((d) => ({ ...d, [k]: v }));

  const hasBody = method !== "GET" && method !== "DELETE";
  const res = useMemo(() => parse(resText), [resText]);
  const req = useMemo(() => (hasBody ? parse(reqText) : { value: undefined, err: null }), [reqText, hasBody]);
  const resNode = useMemo(() => (res.value !== undefined ? infer(res.value) : null), [res.value]);
  const reqNode = useMemo(() => (req.value !== undefined ? infer(req.value) : null), [req.value]);
  const resFields = useMemo(() => (resNode ? flatten(resNode, requiredMode) : []), [resNode, requiredMode]);
  const reqFields = useMemo(() => (reqNode ? flatten(reqNode, requiredMode) : []), [reqNode, requiredMode]);

  const L: Labels = {
    field: t.colField,
    type: t.colType,
    required: t.colRequired,
    description: t.colDescription,
    example: t.colExample,
    yes: t.yes,
    no: t.no,
    nullable: t.nullable,
    request: t.requestBody,
    response: t.response,
    pathParams: t.pathParams,
    queryParams: t.queryParams,
    exampleRequest: t.exampleRequest,
    exampleResponse: t.exampleResponse,
    status: t.status,
    in: t.colIn,
  };

  const endpoint = useMemo(() => ({ method, summary: summary.trim(), description: description.trim(), status: status.trim() || "200", request: reqNode, response: resNode, ...parseEndpointPath(path || "/") }), [method, summary, description, status, reqNode, resNode, path]);
  const pretty = (v: unknown) => (v === undefined ? "" : JSON.stringify(v, null, 2));

  const output = useMemo(() => {
    const opts = { required: requiredMode === "present", examples };
    switch (out) {
      case "markdown":
        return markdown(endpoint, reqFields, resFields, descs, L, includeJson ? pretty(req.value) : "", includeJson ? pretty(res.value) : "");
      case "html":
        return html(endpoint, reqFields, resFields, descs, L, includeJson ? pretty(req.value) : "", includeJson ? pretty(res.value) : "");
      case "yaml":
        return toYaml(openapi(endpoint, descs, opts)) + "\n";
      case "json":
        return JSON.stringify(openapi(endpoint, descs, opts), null, 2) + "\n";
      case "schema":
        return resNode ? JSON.stringify(jsonSchema(resNode, summary.trim(), opts), null, 2) + "\n" : "";
    }
    return "";
  }, [out, endpoint, reqFields, resFields, descs, includeJson, req.value, res.value, requiredMode, examples, resNode, summary, t]);

  const ext: Record<Out, [string, string]> = { markdown: ["md", "text/markdown"], html: ["html", "text/html"], yaml: ["yaml", "application/yaml"], json: ["json", "application/json"], schema: ["schema.json", "application/schema+json"] };
  const slug = (endpoint.path.replace(/[{}]/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "api").toLowerCase();

  const onFiles = (which: "res" | "req") => async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    const text = await f.text();
    if (which === "res") setResText(text);
    else setReqText(text);
  };

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <div className="grid gap-3 sm:grid-cols-[8rem_minmax(0,1fr)_7rem]">
          <Select label={t.method} value={method} onChange={setMethod} options={METHODS.map((m) => ({ value: m, label: m }))} />
          <Input label={t.path} dir="ltr" className="font-mono" value={path} placeholder="/v1/users/{id}" onChange={(e) => setPath(e.target.value)} />
          <Input label={t.status} dir="ltr" inputMode="numeric" value={status} onChange={(e) => setStatus(e.target.value.replace(/[^\dX]/gi, "").slice(0, 3))} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label={t.summary} value={summary} onChange={(e) => setSummary(e.target.value)} />
          <Input label={t.description} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <p className="text-xs text-text-tertiary">{t.pathHint}</p>
      </div>

      <div className={`grid gap-4 ${hasBody ? "lg:grid-cols-2" : ""}`}>
        {hasBody && (
          <div className="space-y-2">
            <CodeArea id="api-req" label={t.requestJson} value={reqText} onChange={setReqText} rows={10} placeholder='{"name": "Ana"}' />
            <FileDrop c={c} compact accept=".json,application/json" onFiles={onFiles("req")} hint={t.dropHint} />
            <ErrorText msg={req.err ? fmt(t.invalidJson, { msg: req.err }) : null} />
          </div>
        )}
        <div className="space-y-2">
          <CodeArea id="api-res" label={t.responseJson} value={resText} onChange={setResText} rows={10} placeholder='{"id": 1}' />
          <FileDrop c={c} compact accept=".json,application/json" onFiles={onFiles("res")} hint={t.dropHint} />
          <ErrorText msg={res.err ? fmt(t.invalidJson, { msg: res.err }) : null} />
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-x-5 gap-y-2">
        <div className="w-full sm:w-64">
          <Select
            label={t.requiredRule}
            value={requiredMode}
            onChange={(v) => setRequiredMode(v as "present" | "none")}
            options={[
              { value: "present", label: t.rq_present },
              { value: "none", label: t.rq_none },
            ]}
          />
        </div>
        <Check label={t.includeExamples} v={examples} set={setExamples} />
        <Check label={t.includeJson} v={includeJson} set={setIncludeJson} />
      </div>

      {(reqFields.length > 0 || resFields.length > 0) && (
        <div className="panel space-y-3">
          <p className="text-sm font-medium text-text-primary">{t.fields}</p>
          <p className="text-xs text-text-tertiary">{t.fieldsHint}</p>
          {hasBody && reqFields.length > 0 && (
            <>
              <p className="text-sm font-medium text-text-secondary">{t.requestBody}</p>
              <FieldTable fields={reqFields} root="req" descs={descs} setDesc={setDesc} t={t} />
            </>
          )}
          {resFields.length > 0 && (
            <>
              <p className="text-sm font-medium text-text-secondary">{t.response}</p>
              <FieldTable fields={resFields} root="res" descs={descs} setDesc={setDesc} t={t} />
            </>
          )}
        </div>
      )}

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented
            label={t.output}
            value={out}
            onChange={setOut}
            options={[
              { value: "markdown", label: "Markdown" },
              { value: "html", label: "HTML" },
              { value: "yaml", label: t.o_yaml },
              { value: "json", label: t.o_json },
              { value: "schema", label: t.o_schema },
            ]}
          />
          <div className="flex gap-2">
            <CopyButton c={c} text={output} />
            <DownloadButton c={c} data={output || null} filename={`${slug}.${ext[out][0]}`} type={ext[out][1]} />
          </div>
        </div>
        <pre dir="ltr" className="max-h-[32rem] min-h-40 overflow-auto whitespace-pre rounded-xl bg-surface-section p-3 text-start font-mono text-[13px] leading-[1.45] text-text-primary">
          {output || t.empty}
        </pre>
        <p className="text-xs text-text-tertiary">{t.inferNote}</p>
      </div>
    </div>
  );
}
