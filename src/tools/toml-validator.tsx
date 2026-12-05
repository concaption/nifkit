"use client";
import { useMemo, useState } from "react";
import { Check, Controls, Output, Stat, Stats, type ToolProps } from "./kit";
import { CodeInput, IssuesPanel, useDeferred, type Issue } from "./_dev-validate/ui";
import { isObj, useAsync } from "./_dev-validate/yaml";

const SAMPLE = `title = "Example config"

[owner]
name = "Sam"
dob = 1979-05-27T07:32:00-08:00

[database]
enabled = true
ports = [ 8000, 8001, "8002" ]
temp_targets = { cpu = 79.5, case = 72.0 }

[[servers]]
name = "alpha"
ip = "10.0.0.1"

[[servers]]
name = "beta"
ip = "10.0.0.2"
`;

type Stats = { tables: number; keys: number; arrays: number };
function typeOf(v: unknown) {
  if (v instanceof Date) return "datetime";
  if (Array.isArray(v)) return "array";
  if (isObj(v)) return "table";
  return typeof v === "bigint" ? "integer" : typeof v === "number" ? (Number.isInteger(v) ? "integer" : "float") : typeof v;
}

export default function TomlValidator({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [mixed, setMixed] = useState(true);
  const d = useDeferred(text);
  const res = useAsync(async () => {
    if (!d.trim()) return null;
    const { parse, TomlError } = await import("smol-toml");
    try {
      const value = parse(d) as Record<string, unknown>;
      return { value, issues: [] as Issue[] };
    } catch (e) {
      if (e instanceof TomlError) {
        const msg = e.message.split("\n")[0].replace(/^Invalid TOML document:\s*/, "");
        return { value: null, issues: [{ severity: "error", message: msg, line: e.line, col: e.column } as Issue] };
      }
      throw e;
    }
  }, [d]);
  const lines = useMemo(() => d.split("\n"), [d]);
  const out = useMemo(() => {
    const r = res.value;
    if (!r) return null;
    const issues = [...r.issues];
    const st: Stats = { tables: 0, keys: 0, arrays: 0 };
    const findLine = (key: string) => {
      const re = new RegExp(`^\\s*["']?${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']?\\s*=`);
      const i = lines.findIndex((l) => re.test(l));
      return i >= 0 ? i + 1 : undefined;
    };
    const walk = (o: Record<string, unknown>, path: string) => {
      for (const [k, v] of Object.entries(o)) {
        const p = path ? `${path}.${k}` : k;
        if (isObj(v)) {
          st.tables++;
          walk(v, p);
        } else {
          st.keys++;
          if (Array.isArray(v)) {
            st.arrays++;
            const types = new Set(v.map(typeOf));
            if (mixed && types.size > 1) issues.push({ severity: "warning", code: "mixedArray", vars: { types: [...types].join(", ") }, path: p, line: findLine(k) });
            v.forEach((x, i) => isObj(x) && walk(x, `${p}[${i}]`));
          }
        }
      }
    };
    if (r.value) walk(r.value, "");
    return { issues, st };
  }, [res.value, lines, mixed]);
  const json = useMemo(
    () => (res.value?.value ? JSON.stringify(res.value.value, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2) : ""),
    [res.value],
  );
  return (
    <div className="space-y-4">
      <Controls>
        <Check label={t.mixed} v={mixed} set={setMixed} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <CodeInput id="toml-validator-in" value={text} onChange={setText} label={c.input} accept=".toml,text/plain" sample={SAMPLE} t={t} c={c} placeholder={t.placeholder} className="min-h-96" />
        <IssuesPanel
          issues={out?.issues ?? null}
          t={t}
          c={c}
          targetId="toml-validator-in"
          reportName="toml-report.txt"
          extra={
            out && res.value?.value ? (
              <Stats className="sm:grid-cols-3 lg:grid-cols-3">
                <Stat label={t.tables} value={out.st.tables} />
                <Stat label={t.keys} value={out.st.keys} />
                <Stat label={t.arrays} value={out.st.arrays} />
              </Stats>
            ) : null
          }
        />
      </div>
      {json && <Output value={json} c={c} label={t.parsed} filename="parsed.json" rows={10} />}
    </div>
  );
}
