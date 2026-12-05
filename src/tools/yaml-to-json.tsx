"use client";
import { useState } from "react";
import yaml from "js-yaml";
import { Select } from "@/components/ui/Select";
import { Check, Segmented, type ToolProps } from "./kit";
import { parseJsonOr, sortKeysDeep } from "./_data/json";
import { TextIO } from "./_data/ui";

const SAMPLE_YAML = "name: Nifkit\nversion: 1\nfeatures:\n  - fast\n  - private\nauthor:\n  name: Ada\n  active: true\n";
const SAMPLE_JSON = '{"name":"Nifkit","features":["fast","private"],"author":{"name":"Ada","active":true}}';

export default function YamlToJson({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"y2j" | "j2y">("y2j");
  const [indent, setIndent] = useState("2");
  const [sort, setSort] = useState(false);
  const [multi, setMulti] = useState(false);
  const [text, setText] = useState(SAMPLE_YAML);
  function convert(m: "y2j" | "j2y", s: string): string {
    if (m === "j2y") {
      let v = parseJsonOr(s, t.invalidAt);
      if (sort) v = sortKeysDeep(v);
      return yaml.dump(v, { lineWidth: 120, indent: indent === "4" ? 4 : 2, noRefs: true });
    }
    let v: unknown;
    try {
      v = multi ? yaml.loadAll(s) : yaml.load(s);
    } catch (e) {
      throw new Error(`${t.invalid}: ${e instanceof Error ? e.message.split("\n")[0] : ""}`);
    }
    if (sort) v = sortKeysDeep(v);
    return indent === "min" ? JSON.stringify(v) : JSON.stringify(v, null, +indent);
  }
  // Switching direction carries the current result over as the new input.
  const flip = (m: "y2j" | "j2y") => {
    if (m === mode) return;
    let next = m === "y2j" ? SAMPLE_YAML : SAMPLE_JSON;
    try {
      if (text.trim()) next = convert(mode, text);
    } catch {
      /* keep the sample */
    }
    if (m === "j2y" && indent === "min") setIndent("2");
    setText(next);
    setMode(m);
  };
  return (
    <TextIO
      t={t}
      c={c}
      accept={mode === "y2j" ? ".yaml,.yml,text/yaml,text/plain" : ".json,application/json,text/plain"}
      outName={(b) => `${b ?? "data"}.${mode === "y2j" ? "json" : "yaml"}`}
      outDir="ltr"
      inputLabel={mode === "y2j" ? "YAML" : "JSON"}
      outputLabel={mode === "y2j" ? "JSON" : "YAML"}
      initial={mode === "y2j" ? SAMPLE_YAML : SAMPLE_JSON}
      value={text}
      onValue={setText}
      controls={
        <>
          <Segmented label={t.direction} value={mode} onChange={flip} options={[{ value: "y2j", label: "YAML → JSON" }, { value: "j2y", label: "JSON → YAML" }]} />
          <Select
            label={t.indent}
            size="sm"
            containerClassName="w-36"
            value={indent}
            onChange={setIndent}
            options={[
              { value: "2", label: `2 ${t.spaces}` },
              { value: "4", label: `4 ${t.spaces}` },
              ...(mode === "y2j" ? [{ value: "min", label: t.minify }] : []),
            ]}
          />
          <Check label={t.sortKeys} v={sort} set={setSort} />
          {mode === "y2j" && <Check label={t.multiDoc} v={multi} set={setMulti} />}
        </>
      }
      transform={(s) => convert(mode, s)}
    />
  );
}
