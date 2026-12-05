"use client";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { Check, Field, FileDrop, Segmented, baseName, fmt, type ToolProps } from "./kit";
import { TwoPane, useDeferredText } from "./_developer/ui";

type Yaml = typeof import("js-yaml");

const SAMPLE = `# Service config
name:   web-app
version: 2
replicas: 3
env: {NODE_ENV: production, PORT: "8080"}
ports:
    - 80
    - 443
database:
  host: db.internal
  pool: { min: 2, max: 10 }
features: [auth, billing,   search]
`;

export default function YamlFormatter({ t, c }: ToolProps) {
  const [yaml, setYaml] = useState<Yaml | null>(null);
  const [input, setInput] = useState(SAMPLE);
  const [fileName, setFileName] = useState("document");
  const [out, setOut] = useState<"yaml" | "json">("yaml");
  const [indent, setIndent] = useState("2");
  const [sortKeys, setSortKeys] = useState(false);
  const [quotes, setQuotes] = useState<"auto" | "single" | "double">("auto");
  const [flow, setFlow] = useState(false);
  const [noRefs, setNoRefs] = useState(true);
  const d = useDeferredText(input);

  useEffect(() => {
    import("js-yaml").then((m) => setYaml((m as unknown as { default?: Yaml }).default ?? (m as unknown as Yaml)));
  }, []);

  let output = "";
  let error: string | null = null;
  let docs = 0;
  if (yaml && d.trim()) {
    try {
      const all: unknown[] = [];
      yaml.loadAll(d, (doc) => all.push(doc));
      docs = all.length;
      const n = Number(indent);
      if (out === "json") {
        const v = all.length === 1 ? all[0] : all;
        output = JSON.stringify(v, (_k, x) => (x instanceof Date ? x.toISOString() : x), n) ?? "null";
      } else {
        output = all
          .map((doc) =>
            yaml.dump(doc, {
              indent: n,
              sortKeys,
              noRefs,
              lineWidth: -1,
              flowLevel: flow ? 1 : -1,
              forceQuotes: quotes !== "auto",
              quotingType: quotes === "double" ? '"' : "'",
            }),
          )
          .join("---\n");
      }
    } catch (e) {
      const err = e as { mark?: { line: number; column: number }; reason?: string; message?: string };
      error = err.mark ? fmt(t.errorAt, { line: err.mark.line + 1, col: err.mark.column + 1, msg: err.reason ?? "" }) : err.message ?? String(e);
    }
  }

  return (
    <div className="space-y-4">
      <TwoPane
        c={c}
        input={input}
        setInput={setInput}
        output={output}
        error={error}
        ltr="both"
        minH="min-h-80"
        placeholder="key: value"
        outName={`${fileName}.${out === "json" ? "json" : "yaml"}`}
        inputExtra={d.trim() && yaml ? error ? <Badge variant="error">{t.invalid}</Badge> : <Badge variant="success">{fmt(docs > 1 ? t.validDocs : t.valid, { n: docs })}</Badge> : null}
        controls={
          <>
            <Field label={t.outputAs}>
              <Segmented value={out} onChange={setOut} label={t.outputAs} options={[{ value: "yaml", label: "YAML" }, { value: "json", label: "JSON" }]} />
            </Field>
            <Select label={t.indent} containerClassName="w-28" value={indent} onChange={setIndent} options={["2", "4"].map((v) => ({ value: v, label: v }))} />
            {out === "yaml" && (
              <>
                <Select
                  label={t.quotes}
                  containerClassName="w-60"
                  value={quotes}
                  onChange={(v) => setQuotes(v as typeof quotes)}
                  options={[
                    { value: "auto", label: t.quotesAuto },
                    { value: "single", label: t.quotesSingle },
                    { value: "double", label: t.quotesDouble },
                  ]}
                />
                <Check label={t.sortKeys} v={sortKeys} set={setSortKeys} />
                <Check label={t.flow} v={flow} set={setFlow} />
                <Check label={t.noRefs} v={noRefs} set={setNoRefs} />
              </>
            )}
          </>
        }
      />
      <FileDrop
        c={c}
        compact
        accept=".yaml,.yml,.json,text/yaml,application/json"
        onFiles={async (f) => {
          setFileName(baseName(f[0].name));
          setInput(await f[0].text());
        }}
      />
      {out === "yaml" && <p className="text-xs text-text-tertiary">{t.commentsNote}</p>}
    </div>
  );
}
