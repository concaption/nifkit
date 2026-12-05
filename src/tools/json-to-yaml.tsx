"use client";
import { useCallback, useState } from "react";
import yaml from "js-yaml";
import { Select } from "@/components/ui/Select";
import { Check, MoreOptions, type ToolProps } from "./kit";
import { parseJson, sortKeysDeep } from "./_data-2/convert";
import { TextIO } from "./_data-2/ui";

const SAMPLE = `{
  "name": "nifkit",
  "version": "2.1.0",
  "private": true,
  "scripts": { "dev": "next dev", "build": "next build" },
  "keywords": ["tools", "privacy", "fast"],
  "author": { "name": "Ada Lovelace", "email": null },
  "notes": "Line one\\nLine two"
}`;

export default function JsonToYaml({ t, c }: ToolProps) {
  const [indent, setIndent] = useState("2");
  const [sort, setSort] = useState(false);
  const [quotes, setQuotes] = useState<"auto" | "single" | "double">("auto");
  const [wrap, setWrap] = useState(false);
  const [docs, setDocs] = useState(false);
  const [flow, setFlow] = useState("-1");
  const transform = useCallback(
    (s: string) => {
      let v = parseJson(s, t);
      if (sort) v = sortKeysDeep(v);
      const opts: yaml.DumpOptions = {
        indent: +indent,
        lineWidth: wrap ? 80 : -1,
        noRefs: true,
        quotingType: quotes === "single" ? "'" : '"',
        forceQuotes: quotes !== "auto",
        flowLevel: +flow,
      };
      if (docs && Array.isArray(v)) return v.map((x) => "---\n" + yaml.dump(x, opts)).join("");
      return yaml.dump(v, opts);
    },
    [t, sort, indent, quotes, wrap, docs, flow],
  );
  return (
    <TextIO jsonFix
      t={t}
      c={c}
      initial={SAMPLE}
      accept=".json,application/json,text/plain"
      inputLabel="JSON"
      outputLabel="YAML"
      outName={(b) => `${b ?? "data"}.yaml`}
      transform={transform}
      controls={
        <>
          <Select label={t.indent} size="sm" containerClassName="w-36" value={indent} onChange={setIndent} options={[{ value: "2", label: `2 ${t.spaces}` }, { value: "4", label: `4 ${t.spaces}` }]} />
          <Select
            label={t.quotes}
            size="sm"
            containerClassName="w-48"
            value={quotes}
            onChange={(v) => setQuotes(v as typeof quotes)}
            options={[
              { value: "auto", label: t.quotesAuto },
              { value: "single", label: t.quotesSingle },
              { value: "double", label: t.quotesDouble },
            ]}
          />
          <Check label={t.sortKeys} v={sort} set={setSort} />
          <MoreOptions c={c} className="w-full">
            <Select
              label={t.flow}
              size="sm"
              containerClassName="w-56"
              value={flow}
              onChange={setFlow}
              options={[
                { value: "-1", label: t.flowBlock },
                { value: "2", label: t.flowDeep },
                { value: "1", label: t.flowNested },
              ]}
            />
            <Check label={t.wrap} v={wrap} set={setWrap} />
            <Check label={t.docs} v={docs} set={setDocs} />
          </MoreOptions>
        </>
      }
    />
  );
}
