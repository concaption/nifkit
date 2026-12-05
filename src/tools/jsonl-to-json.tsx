"use client";
import { useCallback, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Stat, Stats, fmt, type ToolProps } from "./kit";
import { indentOptions, jsonIndent } from "./_data-2/convert";
import { TextIO } from "./_data-2/ui";

const SAMPLE = `{"ts":"2026-12-05T09:14:02Z","level":"info","msg":"server started","port":8080}
{"ts":"2026-12-05T09:14:07Z","level":"warn","msg":"slow query","ms":812}
{"ts":"2026-12-05T09:15:31Z","level":"error","msg":"upstream timeout","service":"billing"}

{"ts":"2026-12-05T09:16:00Z","level":"info","msg":"recovered"}`;

type Parsed = { values: unknown[]; bad: { line: number; msg: string }[]; blank: number; total: number };

function parseLines(s: string): Parsed {
  const lines = s.replace(/^\uFEFF/, "").split(/\r?\n/);
  const values: unknown[] = [];
  const bad: Parsed["bad"] = [];
  let blank = 0;
  lines.forEach((l, i) => {
    const x = l.trim();
    if (!x) return void blank++;
    try {
      values.push(JSON.parse(x));
    } catch (e) {
      bad.push({ line: i + 1, msg: (e instanceof Error ? e.message : String(e)).replace(/^JSON\.parse:\s*/, "") });
    }
  });
  // A trailing newline is not a blank record.
  if (lines.length && lines[lines.length - 1].trim() === "") blank--;
  return { values, bad, blank: Math.max(0, blank), total: lines.length };
}

export default function JsonlToJson({ t, c }: ToolProps) {
  const [indent, setIndent] = useState("2");
  const [skip, setSkip] = useState(true);
  const [wrap, setWrap] = useState("");
  const transform = useCallback(
    (s: string) => {
      const p = parseLines(s);
      if (p.bad.length && !skip) throw new Error(fmt(t.badLine, { line: p.bad[0].line, msg: p.bad[0].msg }));
      const value = wrap.trim() ? { [wrap.trim()]: p.values } : p.values;
      return { text: JSON.stringify(value, null, jsonIndent(indent)), notes: p.bad.map((b) => fmt(t.badLine, { line: b.line, msg: b.msg })) };
    },
    [indent, skip, wrap, t],
  );
  return (
    <TextIO
      t={t}
      c={c}
      initial={SAMPLE}
      accept=".jsonl,.ndjson,.jsonlines,.ldjson,.json,.log,.txt,application/x-ndjson,text/plain"
      inputLabel="JSON Lines"
      outputLabel="JSON"
      outName={(b) => `${b ?? "data"}.json`}
      transform={transform}
      controls={
        <>
          <Select label={t.indent} size="sm" containerClassName="w-36" value={indent} onChange={setIndent} options={indentOptions(t)} />
          <Select
            label={t.wrap}
            size="sm"
            containerClassName="w-52"
            value={wrap}
            onChange={setWrap}
            options={[
              { value: "", label: t.wrapNone },
              { value: "data", label: '{ "data": [...] }' },
              { value: "items", label: '{ "items": [...] }' },
              { value: "records", label: '{ "records": [...] }' },
            ]}
          />
          <Check label={t.skipBad} v={skip} set={setSkip} />
        </>
      }
      footer={(input) => {
        const p = parseLines(input);
        return (
          <Stats>
            <Stat label={t.records} value={p.values.length} />
            <Stat label={t.invalid} value={p.bad.length} />
            <Stat label={t.blank} value={p.blank} />
          </Stats>
        );
      }}
    />
  );
}
