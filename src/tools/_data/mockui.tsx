"use client";
// Schema editor shared by mock-data-generator and mock-csv.
// Reads t keys: fields, fieldName, fieldType, fieldOptions, optionsHint, addField, ft_<type>.
import { ArrowDown, ArrowUp, Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { type Common } from "../kit";
import { FIELD_TYPES, OPT_PLACEHOLDER, type Field, type FieldType } from "./mock";

type T = Record<string, string>;

export function FieldEditor({ fields, onChange, t, c }: { fields: Field[]; onChange: (f: Field[]) => void; t: T; c: Common }) {
  const update = (i: number, p: Partial<Field>) => onChange(fields.map((f, j) => (j === i ? { ...f, ...p } : f)));
  const move = (i: number, d: number) => {
    const next = [...fields];
    const [x] = next.splice(i, 1);
    next.splice(i + d, 0, x);
    onChange(next);
  };
  const typeOptions = FIELD_TYPES.map((v) => ({ value: v, label: t[`ft_${v}`] ?? v }));
  return (
    <div className="space-y-2">
      <h2 className="text-sm font-medium text-text-primary">{t.fields}</h2>
      <div className="space-y-2">
        {fields.map((f, i) => (
          <div key={i} className="grid grid-cols-2 items-center gap-2 rounded-xl border border-border p-2 sm:grid-cols-[minmax(0,1.3fr)_10rem_minmax(0,1fr)_auto] sm:border-0 sm:p-0">
            <input className="field font-mono text-sm" dir="ltr" aria-label={`${t.fieldName} ${i + 1}`} placeholder={t.fieldName} value={f.name} onChange={(e) => update(i, { name: e.target.value })} />
            <Select size="sm" searchable value={f.type} onChange={(v) => update(i, { type: v as FieldType, opt: "" })} options={typeOptions} />
            <input
              className="field font-mono text-sm disabled:opacity-40"
              dir="ltr"
              aria-label={`${t.fieldOptions} ${i + 1}`}
              placeholder={OPT_PLACEHOLDER[f.type] ?? ""}
              disabled={!OPT_PLACEHOLDER[f.type]}
              value={f.opt ?? ""}
              onChange={(e) => update(i, { opt: e.target.value })}
            />
            <div className="flex items-center justify-end gap-0.5">
              <IconButton label={c.moveUp} size="sm" disabled={i === 0} onClick={() => move(i, -1)}>
                <ArrowUp size={15} />
              </IconButton>
              <IconButton label={c.moveDown} size="sm" disabled={i === fields.length - 1} onClick={() => move(i, 1)}>
                <ArrowDown size={15} />
              </IconButton>
              <IconButton label={c.remove} size="sm" variant="danger" onClick={() => onChange(fields.filter((_, j) => j !== i))}>
                <Trash2 size={15} />
              </IconButton>
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs text-text-tertiary">{t.optionsHint}</p>
      <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => onChange([...fields, { name: `field_${fields.length + 1}`, type: "word" }])}>
        <Plus size={15} aria-hidden="true" />
        {t.addField}
      </Button>
    </div>
  );
}
