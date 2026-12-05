"use client";
import { useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { CodeIO } from "./_codegen/ui";
import { OPENAPI_SAMPLE, openApiToTs, OpenApiError } from "./_codegen/openapi";

type Yaml = typeof import("js-yaml");
let yamlPromise: Promise<Yaml> | null = null;

export default function OpenapiToTypescript({ t, c }: ToolProps) {
  const [style, setStyle] = useState<"interface" | "type">("interface");
  const [enums, setEnums] = useState<"union" | "enum">("union");
  const [dates, setDates] = useState<"string" | "Date">("string");
  const [operations, setOperations] = useState(true);
  const [client, setClient] = useState(false);
  const [readonly, setReadonly] = useState(false);
  return (
    <CodeIO
      t={t}
      c={c}
      sample={OPENAPI_SAMPLE}
      accept=".json,.yaml,.yml,application/json,application/yaml,text/yaml,text/plain"
      inputLabel={t.inputLabel}
      outputLabel="TypeScript"
      outName={(b) => `${b ?? "api"}.ts`}
      deps={[style, enums, dates, operations, client, readonly]}
      transform={async (s) => {
        if (!s.trim()) return "";
        let spec: unknown;
        const trimmed = s.trim();
        try {
          if (trimmed.startsWith("{")) spec = JSON.parse(trimmed);
          else {
            yamlPromise ??= import("js-yaml");
            spec = (await yamlPromise).load(s);
          }
        } catch (e) {
          throw new Error(t.invalidSpec.replace("{detail}", e instanceof Error ? e.message : String(e)));
        }
        try {
          return openApiToTs(spec, { style, enums, dates, operations, client, readonly });
        } catch (e) {
          if (e instanceof OpenApiError) throw new Error(t.notOpenApi);
          throw e;
        }
      }}
      controls={
        <>
          <Segmented label={t.style} showLabel value={style} onChange={setStyle} options={[{ value: "interface", label: "interface" }, { value: "type", label: "type" }]} />
          <Segmented label={t.enums} showLabel value={enums} onChange={setEnums} options={[{ value: "union", label: t.enumUnion }, { value: "enum", label: "enum" }]} />
          <Segmented label={t.dates} showLabel value={dates} onChange={setDates} options={[{ value: "string", label: "string" }, { value: "Date", label: "Date" }]} />
          <Check label={t.operations} v={operations} set={setOperations} />
          <Check label={t.client} v={client} set={setClient} />
          <Check label={t.readonly} v={readonly} set={setReadonly} />
        </>
      }
    />
  );
}
