"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { NumberField } from "@/components/ui/NumberField";
import { Check, type ToolProps } from "./kit";
import { flattenJson, parseJsonOr } from "./_data/json";
import { TextIO } from "./_data/ui";

export default function JsonFlatten({ t, c }: ToolProps) {
  const [sep, setSep] = useState(".");
  const [brackets, setBrackets] = useState(false);
  const [keepEmpty, setKeepEmpty] = useState(true);
  const [depth, setDepth] = useState<number | null>(null);
  return (
    <TextIO jsonFix
      t={t}
      c={c}
      accept=".json,application/json,text/plain"
      outName={(b) => `${b ?? "data"}-flat.json`}
      outDir="ltr"
      initial={'{"user":{"name":"Ada","address":{"city":"London","zip":"N1"},"tags":["admin","dev"]},"active":true,"meta":{}}'}
      controls={
        <>
          <Select label={t.separator} size="sm" containerClassName="w-40" value={sep} onChange={setSep} options={[{ value: ".", label: ". (dot)" }, { value: "/", label: "/ (slash)" }, { value: "_", label: "_ (underscore)" }, { value: "__", label: "__" }, { value: ":", label: ": (colon)" }]} />
          <div className="w-40">
            <NumberField label={t.maxDepth} value={depth} onChange={setDepth} min={1} max={50} allowEmpty placeholder={t.unlimited} />
          </div>
          <Check label={t.brackets} v={brackets} set={setBrackets} />
          <Check label={t.keepEmpty} v={keepEmpty} set={setKeepEmpty} />
        </>
      }
      transform={(s) => {
        const v = parseJsonOr(s, t.invalidAt);
        return JSON.stringify(flattenJson(v, { sep, brackets, keepEmpty, maxDepth: depth ?? undefined }), null, 2);
      }}
    />
  );
}
