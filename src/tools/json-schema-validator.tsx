"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Controls, Segmented, fmt, type ToolProps } from "./kit";
import { CodeInput, IssuesPanel, lineColAt, useDeferred, type Issue } from "./_dev-validate/ui";
import { JsonPosError, locatePtr, parseJsonPos } from "./_dev-validate/jsonpos";
import { loadYaml, useAsync } from "./_dev-validate/yaml";

const DATA = `{
  "id": 42,
  "name": "Desk lamp",
  "price": -5,
  "tags": ["home", "home"],
  "email": "sales@example",
  "dimensions": { "width": 20 },
  "color": "purple"
}`;
const SCHEMA = `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "required": ["id", "name", "price"],
  "properties": {
    "id": { "type": "integer" },
    "name": { "type": "string", "minLength": 1 },
    "price": { "type": "number", "minimum": 0 },
    "tags": { "type": "array", "items": { "type": "string" }, "uniqueItems": true },
    "email": { "type": "string", "format": "email" },
    "dimensions": {
      "type": "object",
      "required": ["width", "height"],
      "properties": { "width": { "type": "number" }, "height": { "type": "number" } }
    },
    "color": { "enum": ["red", "green", "blue"] }
  },
  "additionalProperties": false
}`;

type Draft = "auto" | "07" | "2019" | "2020";
type Fmt = "auto" | "json" | "yaml";

async function load(text: string, f: Fmt) {
  const asJson = f === "json" || (f === "auto" && /^\s*[[{"0-9tfn-]/.test(text));
  if (asJson) {
    try {
      const p = parseJsonPos(text);
      return { value: p.value, at: (ptr: string) => locatePtr(text, p, ptr), error: null as Issue | null };
    } catch (e) {
      if (e instanceof JsonPosError) return { value: undefined, at: () => ({ line: 1, col: 1 }), error: { severity: "error", message: e.message, ...lineColAt(text, e.offset) } as Issue };
      throw e;
    }
  }
  const y = await loadYaml(text);
  const err = y.issues.find((i) => i.severity === "error");
  const doc = y.docs[0];
  return {
    value: doc?.value,
    at: (ptr: string) => (doc ? doc.at(ptr.split("/").slice(1).map((s) => s.replace(/~1/g, "/").replace(/~0/g, "~"))) : { line: 1, col: 1 }),
    error: err ?? null,
  };
}

export default function JsonSchemaValidator({ t, c }: ToolProps) {
  const [data, setData] = useState(DATA);
  const [schema, setSchema] = useState(SCHEMA);
  const [draft, setDraft] = useState<Draft>("auto");
  const [format, setFormat] = useState<Fmt>("auto");
  const [formats, setFormats] = useState(true);
  const [allErrors, setAllErrors] = useState(true);
  const [strict, setStrict] = useState(false);
  const dd = useDeferred(data);
  const ds = useDeferred(schema);
  const res = useAsync(async () => {
    if (!dd.trim() || !ds.trim()) return null;
    const s = await load(ds, format);
    if (s.error) return { data: [] as Issue[], schema: [s.error], usedDraft: "" };
    const d = await load(dd, format);
    if (d.error) return { data: [d.error], schema: [] as Issue[], usedDraft: "" };
    const sv = s.value as Record<string, unknown> | boolean;
    const decl = typeof sv === "object" && sv ? String(sv.$schema ?? "") : "";
    const use: Exclude<Draft, "auto"> = draft !== "auto" ? draft : /2020-12/.test(decl) ? "2020" : /2019-09/.test(decl) ? "2019" : "07";
    const mod = use === "2020" ? await import("ajv/dist/2020") : use === "2019" ? await import("ajv/dist/2019") : await import("ajv");
    const AjvClass = mod.default;
    const ajv = new AjvClass({ allErrors, strict, verbose: true, allowUnionTypes: true, validateFormats: formats });
    if (formats) (await import("ajv-formats")).default(ajv as never);
    let schemaIssues: Issue[] = [];
    if (/draft-0[46]/.test(decl) && draft === "auto") schemaIssues.push({ severity: "info", code: "oldDraft", vars: { d: decl } });
    let validate;
    try {
      const copy = typeof sv === "object" && sv ? { ...sv } : sv;
      if (typeof copy === "object" && copy && /draft-0[46]/.test(String(copy.$schema))) delete copy.$schema;
      validate = ajv.compile(copy as object);
    } catch (e) {
      schemaIssues = [...schemaIssues, { severity: "error", code: "schemaBad", vars: { m: (e as Error).message } }];
      return { data: [] as Issue[], schema: schemaIssues, usedDraft: use };
    }
    validate(d.value);
    const dataIssues: Issue[] = (validate.errors ?? []).map((e) => {
      const p = e.params as Record<string, unknown>;
      const extra = p.missingProperty ? ` (${p.missingProperty})` : p.additionalProperty ? ` (${p.additionalProperty})` : p.allowedValues ? `: ${(p.allowedValues as unknown[]).map((x) => JSON.stringify(x)).join(", ")}` : "";
      return { severity: "error", message: (e.message ?? e.keyword) + extra, rule: e.keyword, path: e.instancePath || "/", ...d.at(e.instancePath) } as Issue;
    });
    return { data: dataIssues, schema: schemaIssues, usedDraft: use };
  }, [dd, ds, draft, format, formats, allErrors, strict]);
  const v = res.value;
  const schemaErr = v?.schema.some((i) => i.severity === "error");
  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.draft}
          value={draft}
          onChange={(x) => setDraft(x as Draft)}
          containerClassName="w-full sm:w-56"
          options={[
            { value: "auto", label: t.auto },
            { value: "07", label: "Draft 7" },
            { value: "2019", label: "2019-09" },
            { value: "2020", label: "2020-12" },
          ]}
        />
        <Segmented value={format} onChange={setFormat} label={t.format} showLabel options={[{ value: "auto", label: t.auto }, { value: "json", label: "JSON" }, { value: "yaml", label: "YAML" }]} />
        <Check label={t.formats} v={formats} set={setFormats} />
        <Check label={t.allErrors} v={allErrors} set={setAllErrors} />
        <Check label={t.strict} v={strict} set={setStrict} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <CodeInput id="jsv-data" value={data} onChange={setData} label={t.data} accept=".json,.yaml,.yml,application/json,text/plain" sample={DATA} t={t} c={c} placeholder={t.dataPh} />
        <CodeInput id="jsv-schema" value={schema} onChange={setSchema} label={t.schema} accept=".json,.yaml,.yml,application/json,text/plain" sample={SCHEMA} t={t} c={c} placeholder={t.schemaPh} />
      </div>
      {v && v.schema.length > 0 && <IssuesPanel issues={v.schema} t={t} c={c} targetId="jsv-schema" okText={t.schemaOk} />}
      {!schemaErr && (
        <IssuesPanel
          issues={v ? v.data : null}
          t={t}
          c={c}
          targetId="jsv-data"
          okText={v?.usedDraft ? fmt(t.passes, { d: v.usedDraft === "07" ? "Draft 7" : v.usedDraft === "2019" ? "2019-09" : "2020-12" }) : t.valid}
          reportName="schema-errors.txt"
        />
      )}
      {res.error && <p className="text-sm text-semantic-error">{res.error}</p>}
    </div>
  );
}
