"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, type ToolProps } from "./kit";
import { parseJsonOr, sortKeysDeep } from "./_data/json";
import { TextIO } from "./_data/ui";

export default function JsonSortKeys({ t, c }: ToolProps) {
  const [order, setOrder] = useState("asc");
  const [indent, setIndent] = useState("2");
  const [natural, setNatural] = useState(true);
  const [ignoreCase, setIgnoreCase] = useState(false);
  const [arrays, setArrays] = useState(false);
  return (
    <TextIO jsonFix
      t={t}
      c={c}
      accept=".json,application/json,text/plain"
      outName={(b) => `${b ?? "data"}-sorted.json`}
      outDir="ltr"
      initial={'{"zeta":1,"alpha":{"delta":true,"beta":[3,1,2],"Charlie":"c"},"item10":0,"item2":0}'}
      controls={
        <>
          <Select label={t.order} size="sm" containerClassName="w-40" value={order} onChange={setOrder} options={[{ value: "asc", label: t.asc }, { value: "desc", label: t.desc }]} />
          <Select label={t.indent} size="sm" containerClassName="w-36" value={indent} onChange={setIndent} options={[{ value: "2", label: t.spaces2 }, { value: "4", label: t.spaces4 }, { value: "tab", label: t.tabIndent }, { value: "0", label: t.minify }]} />
          <Check label={t.natural} v={natural} set={setNatural} />
          <Check label={t.ignoreCase} v={ignoreCase} set={setIgnoreCase} />
          <Check label={t.sortArrays} v={arrays} set={setArrays} />
        </>
      }
      transform={(s) => {
        const v = sortKeysDeep(parseJsonOr(s, t.invalidAt), { desc: order === "desc", natural, ignoreCase, arrays });
        return indent === "0" ? JSON.stringify(v) : JSON.stringify(v, null, indent === "tab" ? "\t" : Number(indent));
      }}
    />
  );
}
