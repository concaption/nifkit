"use client";
import { useCallback, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { type ToolProps } from "./kit";
import { fill, isObj, objectsToTable, parseJson } from "./_data-2/convert";
import { BookWriter } from "./_data-2/BookWriter";
import type { SheetData } from "./_data-2/sheet";

const SAMPLE = `[
  { "id": 1, "name": "Ada Lovelace", "email": "ada@example.com", "plan": "pro", "seats": 5, "address": { "city": "London", "country": "UK" } },
  { "id": 2, "name": "Linus Torvalds", "email": "linus@example.com", "plan": "free", "seats": 1, "address": { "city": "Portland", "country": "US" } },
  { "id": 3, "name": "Grace Hopper", "email": "grace@example.com", "plan": "team", "seats": 12, "tags": ["navy", "cobol"] }
]`;

export default function JsonToExcel({ t, c }: ToolProps) {
  const [nested, setNested] = useState<"flatten" | "json">("flatten");
  const [sheetName, setSheetName] = useState("Data");
  const parse = useCallback(
    (s: string) => {
      const v = parseJson(s, t);
      const notes: string[] = [];
      const sheets: SheetData[] = [];
      const add = (name: string, arr: unknown[]) => sheets.push({ name, ...objectsToTable(arr, nested) });
      if (Array.isArray(v)) add(sheetName || "Data", v);
      else if (isObj(v)) {
        const arrays = Object.entries(v).filter(([, x]) => Array.isArray(x));
        // An object of arrays becomes one sheet per key; anything else is a single row.
        if (arrays.length && arrays.length === Object.keys(v).length) {
          for (const [k, x] of arrays) add(k, x as unknown[]);
          notes.push(fill(t.sheetPerKey, { n: arrays.length }));
        } else add(sheetName || "Data", [v]);
      } else throw new Error(t.needArray);
      return { sheets, notes };
    },
    [t, nested, sheetName],
  );
  return (
    <BookWriter
      t={t}
      c={c}
      initial={SAMPLE}
      accept=".json,application/json,text/plain"
      inputLabel="JSON"
      parse={parse}
      controls={
        <>
          <Select
            label={t.nested}
            size="sm"
            containerClassName="w-60"
            value={nested}
            onChange={(v) => setNested(v as typeof nested)}
            options={[
              { value: "flatten", label: t.nestedFlatten },
              { value: "json", label: t.nestedJson },
            ]}
          />
          <div className="w-40">
            <Input label={t.sheetName} value={sheetName} maxLength={31} onChange={(e) => setSheetName(e.target.value)} dir="auto" />
          </div>
        </>
      }
    />
  );
}
