"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, type ToolProps } from "./kit";
import { parseJsonOr, unflattenJson } from "./_data/json";
import { TextIO } from "./_data/ui";

export default function JsonUnflatten({ t, c }: ToolProps) {
  const [sep, setSep] = useState(".");
  const [arrays, setArrays] = useState(true);
  return (
    <TextIO jsonFix
      t={t}
      c={c}
      accept=".json,application/json,text/plain"
      outName={(b) => `${b ?? "data"}-nested.json`}
      outDir="ltr"
      initial={'{\n  "user.name": "Ada",\n  "user.address.city": "London",\n  "user.tags.0": "admin",\n  "user.tags[1]": "dev",\n  "active": true\n}'}
      controls={
        <>
          <Select label={t.separator} size="sm" containerClassName="w-40" value={sep} onChange={setSep} options={[{ value: ".", label: ". (dot)" }, { value: "/", label: "/ (slash)" }, { value: "_", label: "_ (underscore)" }, { value: "__", label: "__" }, { value: ":", label: ": (colon)" }]} />
          <Check label={t.arrays} v={arrays} set={setArrays} />
        </>
      }
      transform={(s) => {
        const v = parseJsonOr(s, t.invalidAt);
        if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error(t.needObject);
        return JSON.stringify(unflattenJson(v as Record<string, unknown>, { sep, arrays }), null, 2);
      }}
    />
  );
}
