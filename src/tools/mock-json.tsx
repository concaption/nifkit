"use client";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Refresh, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Controls, Field, Output, Segmented, type ToolProps } from "./kit";
import { TYPES, makeRows, type FieldSpec, type FieldType } from "./_developer-2/fake";

const START: FieldSpec[] = [
  { name: "id", type: "id", opt: "1" },
  { name: "uuid", type: "uuid", opt: "" },
  { name: "name", type: "fullName", opt: "" },
  { name: "email", type: "email", opt: "" },
  { name: "age", type: "int", opt: "18-80" },
  { name: "active", type: "boolean", opt: "70" },
  { name: "plan", type: "enum", opt: "free, pro, team" },
  { name: "address.city", type: "city", opt: "" },
  { name: "address.country", type: "country", opt: "" },
  { name: "createdAt", type: "datetime", opt: "2024-2026" },
];

const HAS_OPT: Partial<Record<FieldType, string>> = { id: "optStart", int: "optRange", float: "optRange", price: "optRange", boolean: "optPct", date: "optYears", datetime: "optYears", timestamp: "optYears", sentence: "optWords", paragraph: "optSentences", enum: "optEnum", constant: "optConst", email: "optDomain", url: "optDomain" };

export default function MockJson({ t, c }: ToolProps) {
  const [fields, setFields] = useState<FieldSpec[]>(START);
  const [count, setCount] = useState<number | null>(10);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9));
  const [nullPct, setNullPct] = useState<number | null>(0);
  const [shape, setShape] = useState<"pretty" | "compact" | "ndjson">("pretty");
  const [root, setRoot] = useState("");
  const upd = (i: number, p: Partial<FieldSpec>) => setFields(fields.map((f, j) => (j === i ? { ...f, ...p } : f)));
  const move = (i: number, d: number) => {
    const a = [...fields];
    const j = i + d;
    if (j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]];
    setFields(a);
  };

  const out = useMemo(() => {
    const rows = makeRows(fields, Math.min(count ?? 0, 10000), seed, nullPct ?? 0);
    if (shape === "ndjson") return rows.map((r) => JSON.stringify(r)).join("\n");
    const data = root.trim() ? { [root.trim()]: rows } : rows;
    return JSON.stringify(data, null, shape === "pretty" ? 2 : 0);
  }, [fields, count, seed, nullPct, shape, root]);

  const typeOptions = TYPES.map((x) => ({ value: x, label: t[`ty_${x}`] ?? x }));

  return (
    <div className="space-y-4">
      <div className="panel space-y-2">
        <span className="label">{t.schema}</span>
        {fields.map((f, i) => {
          const optKey = HAS_OPT[f.type];
          return (
            <div key={i} className="flex flex-wrap items-center gap-2 border-b border-border pb-2 last:border-0 sm:flex-nowrap">
              <input className="field min-w-0 flex-1 font-mono text-[13px]" dir="ltr" value={f.name} onChange={(e) => upd(i, { name: e.target.value })} aria-label={t.fieldName} placeholder={t.fieldName} spellCheck={false} />
              <div className="w-44 shrink-0">
                <Select aria-label={t.type} value={f.type} onChange={(v) => upd(i, { type: v as FieldType, opt: "" })} options={typeOptions} size="md" />
              </div>
              <input className="field min-w-0 flex-1 font-mono text-[13px] disabled:opacity-40" dir="ltr" value={f.opt} onChange={(e) => upd(i, { opt: e.target.value })} aria-label={t.options} placeholder={optKey ? t[optKey] : ""} disabled={!optKey} spellCheck={false} />
              <div className="flex shrink-0">
                <IconButton label={c.moveUp} onClick={() => move(i, -1)} disabled={i === 0}>
                  <ArrowUp size={15} aria-hidden="true" />
                </IconButton>
                <IconButton label={c.moveDown} onClick={() => move(i, 1)} disabled={i === fields.length - 1}>
                  <ArrowDown size={15} aria-hidden="true" />
                </IconButton>
                <IconButton label={c.remove} variant="danger" onClick={() => setFields(fields.filter((_, j) => j !== i))}>
                  <Trash2 size={15} aria-hidden="true" />
                </IconButton>
              </div>
            </div>
          );
        })}
        <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => setFields([...fields, { name: `field${fields.length + 1}`, type: "word", opt: "" }])}>
          <Plus size={15} aria-hidden="true" />
          {t.addField}
        </Button>
        <p className="text-xs text-text-tertiary">{t.nestHint}</p>
      </div>
      <Controls>
        <div className="w-36">
          <NumberField label={t.count} value={count} onChange={setCount} min={1} max={10000} />
        </div>
        <div className="w-36">
          <NumberField label={t.nulls} value={nullPct} onChange={setNullPct} min={0} max={100} suffix="%" />
        </div>
        <Field label={t.format}>
          <Segmented label={t.format} value={shape} onChange={setShape} options={[{ value: "pretty", label: t.pretty }, { value: "compact", label: t.compact }, { value: "ndjson", label: "JSON Lines" }]} />
        </Field>
        <Field label={t.root} className="w-36">
          <input className="field font-mono text-[13px]" dir="ltr" value={root} onChange={(e) => setRoot(e.target.value)} placeholder="data" disabled={shape === "ndjson"} />
        </Field>
        <Button type="button" variant="secondary" className="gap-1.5" onClick={() => setSeed(Math.floor(Math.random() * 1e9))}>
          <Refresh size={15} aria-hidden="true" />
          {t.regenerate}
        </Button>
      </Controls>
      <Output value={out} c={c} label={t.result} rows={16} filename={shape === "ndjson" ? "mock.jsonl" : "mock.json"} />
    </div>
  );
}
