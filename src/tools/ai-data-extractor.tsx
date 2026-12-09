"use client";
import { useMemo, useState } from "react";
import { Plus, Trash2, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { ChipGroup, CopyButton, DataTable, DownloadButton, ErrorText, Field, FileDrop, fmt, formatBytes, Segmented, TextInput, type ToolProps } from "./kit";
import { AiEngine, useAi } from "./_tk-ai/engine";
import { filePart, MAX_INLINE_BYTES, parseJsonReply } from "./_tk-ai/gemini";
import { RunBar, useCtrlEnter, useRunner } from "./_tk-ai/ui";

type FType = "text" | "number" | "date" | "boolean" | "list";
type FieldDef = { name: string; type: FType; hint: string };
type Rec = Record<string, unknown>;
const TYPES: FType[] = ["text", "number", "date", "boolean", "list"];

const PRESETS: Record<string, FieldDef[]> = {
  receipt: [
    { name: "merchant", type: "text", hint: "" },
    { name: "date", type: "date", hint: "" },
    { name: "total", type: "number", hint: "grand total paid" },
    { name: "tax", type: "number", hint: "" },
    { name: "currency", type: "text", hint: "ISO code" },
    { name: "items", type: "list", hint: "each line item with its price" },
  ],
  invoice: [
    { name: "invoice_number", type: "text", hint: "" },
    { name: "vendor", type: "text", hint: "" },
    { name: "customer", type: "text", hint: "" },
    { name: "issue_date", type: "date", hint: "" },
    { name: "due_date", type: "date", hint: "" },
    { name: "total", type: "number", hint: "" },
    { name: "currency", type: "text", hint: "ISO code" },
  ],
  contact: [
    { name: "name", type: "text", hint: "" },
    { name: "title", type: "text", hint: "job title" },
    { name: "company", type: "text", hint: "" },
    { name: "email", type: "text", hint: "" },
    { name: "phone", type: "text", hint: "" },
    { name: "website", type: "text", hint: "" },
  ],
  job: [
    { name: "title", type: "text", hint: "" },
    { name: "company", type: "text", hint: "" },
    { name: "location", type: "text", hint: "" },
    { name: "remote", type: "boolean", hint: "" },
    { name: "salary_min", type: "number", hint: "" },
    { name: "salary_max", type: "number", hint: "" },
    { name: "skills", type: "list", hint: "" },
  ],
  event: [
    { name: "event", type: "text", hint: "" },
    { name: "date", type: "date", hint: "" },
    { name: "time", type: "text", hint: "HH:MM" },
    { name: "venue", type: "text", hint: "" },
    { name: "price", type: "number", hint: "" },
  ],
};

function propOf(f: FieldDef) {
  const d = f.hint ? { description: f.hint } : {};
  switch (f.type) {
    case "number":
      return { type: "number", ...d };
    case "boolean":
      return { type: "boolean", ...d };
    case "list":
      return { type: "array", items: { type: "string" }, ...d };
    case "date":
      return { type: "string", description: `date as YYYY-MM-DD${f.hint ? `; ${f.hint}` : ""}` };
    default:
      return { type: "string", ...d };
  }
}

const cell = (v: unknown): string => (v == null ? "" : Array.isArray(v) ? v.map(cell).join("; ") : typeof v === "object" ? JSON.stringify(v) : String(v));
const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export default function AiDataExtractor({ t, c }: ToolProps) {
  const ai = useAi({ device: true });
  const run = useRunner(t);
  const [text, setText] = useState(t.sample);
  const [file, setFile] = useState<File | null>(null);
  const [fields, setFields] = useState<FieldDef[]>(PRESETS.receipt);
  const [many, setMany] = useState<"one" | "many">("one");
  const [recs, setRecs] = useState<Rec[] | null>(null);

  const valid = fields.filter((f) => f.name.trim());
  const schema = useMemo(() => {
    const props = Object.fromEntries(valid.map((f) => [f.name.trim(), propOf(f)]));
    return { type: "object", properties: { records: { type: "array", items: { type: "object", properties: props } } }, required: ["records"] };
  }, [valid]);
  const needsGemini = !!file && ai.engine !== "gemini";

  async function go() {
    if ((!text.trim() && !file) || !valid.length || needsGemini) return;
    const parts = file ? [await filePart(file).catch(() => null)].filter((p): p is NonNullable<typeof p> => !!p) : [];
    if (file && !parts.length) return run.setErr(t.gErrTooBig);
    const r = await run.go((signal) =>
      ai.run({
        system: `You extract structured data. Fill the fields from the ${file ? "attached file" : "text"} exactly as written; use null when a value is not present, never guess. Numbers without currency symbols or thousands separators. ${many === "one" ? "Return exactly one record." : "Return one record per item (row, person, product, event) you find."} Reply in JSON.`,
        prompt: `Fields: ${valid.map((f) => `${f.name.trim()} (${f.type}${f.hint ? `: ${f.hint}` : ""})`).join(", ")}${text.trim() && !file ? `\n\nText:\n${text.trim()}` : text.trim() ? `\n\nExtra context:\n${text.trim()}` : ""}`,
        parts,
        schema,
        temperature: 0,
        signal,
      }),
    );
    if (r == null) return;
    try {
      const j = parseJsonReply<{ records?: Rec[] } | Rec[]>(r);
      const list = Array.isArray(j) ? j : (j.records ?? []);
      setRecs(list.filter((x) => x && typeof x === "object"));
    } catch {
      run.setErr(t.gErrJson);
    }
  }
  const ref = useCtrlEnter(go);

  const cols = valid.map((f) => f.name.trim());
  const json = recs ? JSON.stringify(many === "one" && recs.length === 1 ? recs[0] : recs, null, 2) : "";
  const csv = recs ? [cols.map(csvCell).join(","), ...recs.map((r) => cols.map((k) => csvCell(cell(r[k]))).join(","))].join("\n") : "";
  const setF = (i: number, p: Partial<FieldDef>) => setFields((fs) => fs.map((f, k) => (k === i ? { ...f, ...p } : f)));

  return (
    <div className="space-y-4" ref={ref}>
      <AiEngine ai={ai} t={t} c={c} />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-3">
          {file ? (
            <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface-card px-4 py-3 text-sm">
              <span className="min-w-0 flex-1 truncate text-text-primary" dir="auto">
                {file.name} <span className="text-text-tertiary">({formatBytes(file.size)})</span>
              </span>
              <IconButton label={c.remove} size="sm" onClick={() => setFile(null)}>
                <X size={16} />
              </IconButton>
            </div>
          ) : (
            <TextInput value={text} set={setText} c={c} label={t.input} openLabel={t.open} placeholder={t.inputPh} example={t.sample} exampleLabel={t.example} rows={8} />
          )}
          {!file && (
            <FileDrop compact accept="image/png,image/jpeg,image/webp,image/heic,application/pdf,.pdf" onFiles={(f) => (f[0].size > MAX_INLINE_BYTES ? run.setErr(t.gErrTooBig) : setFile(f[0]))} c={c} hint={t.fileHint} />
          )}
          {needsGemini && <p className="text-sm text-semantic-warning">{t.fileNeedsGemini}</p>}
        </div>
        <div className="min-w-0 space-y-3">
          <ChipGroup size="sm" label={t.presets} showLabel options={Object.keys(PRESETS).map((k) => ({ value: k, label: t[`p_${k}`] }))} onPick={(k) => setFields(PRESETS[k])} />
          <div className="space-y-2" role="group" aria-label={t.fields}>
            {fields.map((f, i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_7.5rem_auto] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_7.5rem_minmax(0,1fr)_auto]">
                <Input aria-label={t.fieldName} value={f.name} onChange={(e) => setF(i, { name: e.target.value.replace(/\s+/g, "_") })} placeholder={t.fieldName} dir="ltr" />
                <Select size="sm" aria-label={t.fieldType} value={f.type} onChange={(v) => setF(i, { type: v as FType })} options={TYPES.map((ty) => ({ value: ty, label: t[`ty_${ty}`] }))} />
                <Input aria-label={t.fieldHint} value={f.hint} onChange={(e) => setF(i, { hint: e.target.value })} placeholder={t.fieldHint} className="hidden sm:block" dir="auto" />
                <IconButton label={c.remove} size="sm" onClick={() => setFields((fs) => fs.filter((_, k) => k !== i))}>
                  <Trash2 size={15} />
                </IconButton>
              </div>
            ))}
            <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => setFields((fs) => [...fs, { name: "", type: "text", hint: "" }])}>
              <Plus size={14} aria-hidden="true" />
              {t.addField}
            </Button>
          </div>
          <Segmented
            label={t.records}
            showLabel
            value={many}
            onChange={setMany}
            options={[
              { value: "one", label: t.one },
              { value: "many", label: t.many },
            ]}
          />
        </div>
      </div>
      <RunBar ai={ai} t={t} label={t.extract} busy={run.busy} disabled={(!text.trim() && !file) || !valid.length || needsGemini} onRun={go} onStop={run.stop} />
      <ErrorText msg={run.err} />
      {recs && (
        <div className="space-y-3" aria-live="polite">
          <DataTable
            title={fmt(t.found, { n: recs.length })}
            actions={
              <>
                <DownloadButton data={csv} filename="extracted.csv" type="text/csv;charset=utf-8" c={c} label="CSV" />
                <DownloadButton data={json} filename="extracted.json" type="application/json" c={c} label="JSON" />
              </>
            }
            columns={cols.map((k) => ({ key: k, header: <span dir="ltr">{k}</span>, render: (r: Rec) => <span dir="auto">{cell(r[k])}</span> }))}
            rows={recs}
            empty={t.noneFound}
          />
          <Field label="JSON" htmlFor="dx-json">
            <div className="relative">
              <pre id="dx-json" dir="ltr" className="code-field max-h-80 overflow-auto text-start text-[13px]">
                {json}
              </pre>
              <div className="absolute end-2 top-2">
                <CopyButton text={json} c={c} />
              </div>
            </div>
          </Field>
        </div>
      )}
    </div>
  );
}
