"use client";
import { useCallback, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, MoreOptions, fmt, type ToolProps } from "./kit";
import { indentOptions, jsonIndent } from "./_data-2/convert";
import { TextIO } from "./_data-2/ui";
import { parseIni } from "./_data-3/config";

const SAMPLE = `; Global settings
app_name = Nifkit
version = 2.1

[server]
host = 0.0.0.0
port = 8080
ssl = true

[database]
driver = postgres
path = "/var/lib/data ; not a comment"
replicas[] = db1.local
replicas[] = db2.local

[database.pool]
min = 2
max = 10   # inline comment

[features]
beta-search = off
skip-analytics`;

export default function IniToJson({ t, c }: ToolProps) {
  const [indent, setIndent] = useState("2");
  const [types, setTypes] = useState(true);
  const [nested, setNested] = useState(true);
  const [dupes, setDupes] = useState<"last" | "array">("last");
  const transform = useCallback(
    (s: string) => {
      const p = parseIni(s, { types, nested, dupes });
      return { text: JSON.stringify(p.value, null, jsonIndent(indent)), notes: p.issues.map((i) => fmt(t.badLine, { line: i.line, text: i.msg })) };
    },
    [indent, types, nested, dupes, t],
  );
  return (
    <TextIO
      t={t}
      c={c}
      initial={SAMPLE}
      accept=".ini,.cfg,.conf,.cnf,.inf,.desktop,.gitconfig,.editorconfig,.txt,text/plain"
      inputLabel="INI"
      outputLabel="JSON"
      outName={(b) => `${b ?? "config"}.json`}
      transform={transform}
      controls={
        <>
          <Select label={t.indent} size="sm" containerClassName="w-36" value={indent} onChange={setIndent} options={indentOptions(t)} />
          <Check label={t.types} v={types} set={setTypes} />
          <Check label={t.nested} v={nested} set={setNested} />
          <MoreOptions c={c} className="w-full">
            <Select
              label={t.dupes}
              size="sm"
              containerClassName="w-56"
              value={dupes}
              onChange={(v) => setDupes(v as typeof dupes)}
              options={[
                { value: "last", label: t.dupesLast },
                { value: "array", label: t.dupesArray },
              ]}
            />
          </MoreOptions>
        </>
      }
    />
  );
}
