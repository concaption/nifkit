"use client";
import { useCallback, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, MoreOptions, Stat, Stats, fmt, type ToolProps } from "./kit";
import { coerce, indentOptions, jsonIndent, unflatten } from "./_data-2/convert";
import { TextIO } from "./_data-2/ui";
import { expandEnv, parseEnv } from "./_data-3/config";

const SAMPLE = `# App settings
NODE_ENV=production
export PORT=8080
APP_URL="https://nifkit.com"
DEBUG=false   # inline comment

# Database
DB__HOST=localhost
DB__PORT=5432
DB__URL=postgres://\${DB__HOST}:\${DB__PORT}/app
GREETING='Hello, $NAME stays literal'
PRIVATE_KEY="-----BEGIN KEY-----
abc123
-----END KEY-----"`;

export default function EnvToJson({ t, c }: ToolProps) {
  const [indent, setIndent] = useState("2");
  const [types, setTypes] = useState(false);
  const [expand, setExpand] = useState(false);
  const [nest, setNest] = useState("");
  const [sort, setSort] = useState(false);
  const transform = useCallback(
    (s: string) => {
      const p = parseEnv(s);
      let entries = expand ? expandEnv(p.entries) : p.entries;
      if (sort) entries = [...entries].sort((a, b) => a.key.localeCompare(b.key));
      const pairs: [string, unknown][] = entries.map((e) => [e.key, types ? coerce(e.value) : e.value]);
      const notes = [...p.issues.map((i) => fmt(t.badLine, { line: i.line, text: i.msg })), ...[...new Set(p.dupes)].map((k) => fmt(t.dupe, { key: k }))];
      let value: Record<string, unknown>;
      if (nest) {
        const u = unflatten(pairs, nest, false);
        value = u.value;
        notes.push(...u.conflicts.map((k) => fmt(t.conflict, { key: k })));
      } else value = Object.fromEntries(pairs);
      return { text: JSON.stringify(value, null, jsonIndent(indent)), notes };
    },
    [indent, types, expand, nest, sort, t],
  );
  return (
    <TextIO
      t={t}
      c={c}
      initial={SAMPLE}
      accept=".env,.env.local,.env.example,.env.production,.env.development,.txt,text/plain"
      inputLabel=".env"
      outputLabel="JSON"
      outName={(b) => `${b && b !== ".env" ? b : "env"}.json`}
      transform={transform}
      controls={
        <>
          <Select label={t.indent} size="sm" containerClassName="w-36" value={indent} onChange={setIndent} options={indentOptions(t)} />
          <Select
            label={t.nest}
            size="sm"
            containerClassName="w-60"
            value={nest}
            onChange={setNest}
            options={[
              { value: "", label: t.nestNone },
              { value: "__", label: t.nestDouble },
              { value: "_", label: t.nestSingle },
              { value: ".", label: t.nestDot },
            ]}
          />
          <Check label={t.types} v={types} set={setTypes} />
          <MoreOptions c={c} className="w-full">
            <Check label={t.expand} v={expand} set={setExpand} />
            <Check label={t.sortKeys} v={sort} set={setSort} />
          </MoreOptions>
        </>
      }
      footer={(input) => {
        const p = parseEnv(input);
        return (
          <Stats>
            <Stat label={t.vars} value={p.entries.length} />
            <Stat label={t.dupes} value={new Set(p.dupes).size} />
            <Stat label={t.skipped} value={p.issues.length} />
          </Stats>
        );
      }}
    />
  );
}
