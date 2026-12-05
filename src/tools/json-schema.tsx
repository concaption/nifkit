"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, type ToolProps } from "./kit";
import { parseJsonOr } from "./_data/json";
import { inferSchema } from "./_data/jsonschema";
import { TextIO } from "./_data/ui";

const SAMPLE = JSON.stringify(
  {
    id: "7f3c2a10-5b8e-4c1d-9a2f-0e6b7c8d9a01",
    email: "ada@example.com",
    name: "Ada",
    age: 36,
    score: 9.5,
    verified: true,
    signedUpAt: "2026-03-14T09:30:00Z",
    website: "https://example.com",
    tags: ["admin", "beta"],
    orders: [
      { sku: "A-100", qty: 2, note: "gift" },
      { sku: "B-200", qty: 1 },
    ],
  },
  null,
  2,
);

export default function JsonSchema({ t, c }: ToolProps) {
  const [draft, setDraft] = useState<"2020-12" | "07">("2020-12");
  const [title, setTitle] = useState("");
  const [required, setRequired] = useState(true);
  const [formats, setFormats] = useState(true);
  const [noExtra, setNoExtra] = useState(false);
  return (
    <TextIO jsonFix
      t={t}
      c={c}
      accept=".json,application/json,text/plain"
      outName={(b) => `${b ?? "data"}.schema.json`}
      outDir="ltr"
      initial={SAMPLE}
      inputLabel={t.sample}
      outputLabel={t.schema}
      controls={
        <>
          <Select label={t.draft} size="sm" containerClassName="w-44" value={draft} onChange={(v) => setDraft(v as "2020-12" | "07")} options={[{ value: "2020-12", label: "Draft 2020-12" }, { value: "07", label: "Draft-07" }]} />
          <div className="w-48">
            <Input label={t.title} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t.optional} dir="auto" />
          </div>
          <Check label={t.required} v={required} set={setRequired} />
          <Check label={t.formats} v={formats} set={setFormats} />
          <Check label={t.noExtra} v={noExtra} set={setNoExtra} />
        </>
      }
      transform={(s) => JSON.stringify(inferSchema(parseJsonOr(s, t.invalidAt), { draft, required, formats, noExtra, examples: false, title: title.trim() || undefined }), null, 2)}
    />
  );
}
