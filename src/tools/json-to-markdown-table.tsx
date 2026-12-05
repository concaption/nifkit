"use client";
import { useCallback, useState } from "react";
import { Select } from "@/components/ui/Select";
import { type ToolProps } from "./kit";
import { isObj, objectsToTable, parseJson } from "./_data-2/convert";
import { MdTableTool } from "./_data-2/mdtable";

const SAMPLE = `[
  { "endpoint": "/users", "method": "GET", "auth": true, "rateLimit": 100, "owner": { "team": "core" } },
  { "endpoint": "/users/{id}", "method": "PATCH", "auth": true, "rateLimit": 30, "owner": { "team": "core" } },
  { "endpoint": "/health", "method": "GET", "auth": false, "rateLimit": 1000 }
]`;

export default function JsonToMarkdownTable({ t, c }: ToolProps) {
  const [nested, setNested] = useState<"flatten" | "json">("flatten");
  const toGrid = useCallback(
    (s: string) => {
      const v = parseJson(s, t);
      if (Array.isArray(v)) {
        // An array of arrays: first row is the header.
        if (v.length && v.every(Array.isArray)) {
          const rows = v as unknown[][];
          return { headers: (rows[0] ?? []).map((x) => String(x ?? "")), rows: rows.slice(1) };
        }
        return objectsToTable(v, nested);
      }
      if (isObj(v)) {
        // An object of arrays: pick the first array; otherwise show the object as key / value rows.
        const arr = Object.values(v).find(Array.isArray);
        if (arr && Object.keys(v).length === 1) return objectsToTable(arr, nested);
        return { headers: [t.key, t.value], rows: Object.entries(v).map(([k, x]) => [k, x]) };
      }
      throw new Error(t.needArray);
    },
    [t, nested],
  );
  return (
    <MdTableTool
      t={t}
      c={c}
      initial={SAMPLE}
      accept=".json,application/json,text/plain"
      inputLabel="JSON"
      toGrid={toGrid}
      deps={[toGrid]}
      controls={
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
      }
    />
  );
}
