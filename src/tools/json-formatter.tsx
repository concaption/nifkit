"use client";
import { useState } from "react";
import { Wand2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, Stat, Stats, formatBytes, type ToolProps } from "./kit";
import { byteSize, parseJsonOr, sortKeysDeep, repairJson } from "./_data/json";
import { TextIO } from "./_data/ui";

export default function JsonFormatter({ t, c }: ToolProps) {
  const [indent, setIndent] = useState("2");
  const [sort, setSort] = useState(false);
  const [escape, setEscape] = useState(false);
  return (
    <TextIO
      t={t}
      c={c}
      accept=".json,application/json,text/plain"
      outName={(b) => `${b ?? "data"}${indent === "min" ? ".min" : ""}.json`}
      outDir="ltr"
      initial={'{"name":"Nifkit","tools":44,"free":true,"tags":["json","format"],"author":{"name":"Ada","since":2024}}'}
      controls={
        <>
          <Select
            label={t.indent}
            size="sm"
            containerClassName="w-40"
            value={indent}
            onChange={setIndent}
            options={[
              { value: "2", label: `2 ${t.spaces}` },
              { value: "4", label: `4 ${t.spaces}` },
              { value: "tab", label: t.tab },
              { value: "min", label: t.minify },
            ]}
          />
          <Check label={t.sortKeys} v={sort} set={setSort} />
          <Check label={t.escapeUnicode} v={escape} set={setEscape} />
        </>
      }
      errorAction={(input, set) => {
        const fixed = repairJson(input);
        return fixed ? (
          <Button type="button" size="sm" variant="primary" className="mt-2 gap-1.5" onClick={() => set(fixed)}>
            <Wand2 size={15} aria-hidden="true" />
            {t.autoFix}
          </Button>
        ) : null;
      }}
      transform={(s) => {
        let v = parseJsonOr(s, t.invalidAt);
        if (sort) v = sortKeysDeep(v);
        let out = indent === "min" ? JSON.stringify(v) : JSON.stringify(v, null, indent === "tab" ? "\t" : +indent);
        if (escape) out = out.replace(/[\u007f-￿]/g, (ch) => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0"));
        return out;
      }}
      footer={(input, output) =>
        output ? (
          <Stats>
            <Stat label={t.inputSize} value={formatBytes(byteSize(input))} />
            <Stat label={t.outputSize} value={formatBytes(byteSize(output))} />
            <Stat label={t.lines} value={output.split("\n").length} />
          </Stats>
        ) : null
      }
    />
  );
}
