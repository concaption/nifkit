"use client";
import { useCallback, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Check, MoreOptions, type ToolProps } from "./kit";
import { parseJson } from "./_data-2/convert";
import { TextIO } from "./_data-2/ui";
import { jsonToGraphql } from "./_data-3/graphql";

const SAMPLE = `{
  "id": "usr_42",
  "name": "Ada Lovelace",
  "email": "ada@example.com",
  "age": 36,
  "rating": 4.8,
  "verified": true,
  "createdAt": "2026-12-05T09:30:00Z",
  "address": { "city": "London", "country": "UK", "postcode": null },
  "orders": [
    { "id": 1001, "total": 36.5, "items": [{ "sku": "PEN-01", "qty": 2 }] },
    { "id": 1002, "total": 6, "coupon": "WELCOME", "items": [] }
  ],
  "tags": ["vip", "beta"]
}`;

export default function JsonToGraphql({ t, c }: ToolProps) {
  const [root, setRoot] = useState("User");
  const [required, setRequired] = useState(true);
  const [ids, setIds] = useState(true);
  const [dateTime, setDateTime] = useState(false);
  const [inputs, setInputs] = useState(false);
  const [query, setQuery] = useState(false);
  const transform = useCallback(
    (s: string) => {
      const v = parseJson(s, t);
      try {
        const r = jsonToGraphql(v, { root: root.trim() || "Root", required, ids, dateTime, inputs, query });
        return { text: r.sdl, notes: r.notes };
      } catch {
        throw new Error(t.needObject);
      }
    },
    [t, root, required, ids, dateTime, inputs, query],
  );
  return (
    <TextIO jsonFix
      t={t}
      c={c}
      initial={SAMPLE}
      accept=".json,application/json,text/plain"
      inputLabel="JSON"
      outputLabel="GraphQL SDL"
      outName={(b) => `${b ?? "schema"}.graphql`}
      transform={transform}
      controls={
        <>
          <div className="w-40">
            <Input label={t.root} value={root} onChange={(e) => setRoot(e.target.value)} dir="ltr" />
          </div>
          <Check label={t.required} v={required} set={setRequired} />
          <Check label={t.ids} v={ids} set={setIds} />
          <MoreOptions c={c} className="w-full">
            <Check label={t.dateTime} v={dateTime} set={setDateTime} />
            <Check label={t.inputs} v={inputs} set={setInputs} />
            <Check label={t.query} v={query} set={setQuery} />
          </MoreOptions>
        </>
      }
    />
  );
}
