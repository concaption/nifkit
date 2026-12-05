"use client";
import { useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Controls, ErrorText, Field, Output, PaneHeader, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { Chip, RegexBar, makeRegex } from "./_developer-2/ui";
import { Button } from "@/components/ui/Button";

const PRESETS: [string, string][] = [
  ["commaSemi", "\\s*[,;]\\s*"],
  ["whitespace", "\\s+"],
  ["sentences", "(?<=[.!?])\\s+"],
  ["blankLines", "\\n\\s*\\n"],
  ["camel", "(?<=[a-z])(?=[A-Z])"],
];

export default function RegexSplitter({ t, c }: ToolProps) {
  const [pattern, setPattern] = useState("\\s*[,;]\\s*");
  const [flags, setFlags] = useState("");
  const [text, setText] = useState("apples, oranges;pears ,  plums,, cherries");
  const [trim, setTrim] = useState(true);
  const [dropEmpty, setDropEmpty] = useState(true);
  const [keepSep, setKeepSep] = useState(false);
  const [limit, setLimit] = useState<number | null>(null);
  const [fmtOut, setFmtOut] = useState<"lines" | "json" | "csv">("lines");

  const res = useMemo(() => {
    if (!pattern) return { parts: [] as string[], err: null as string | null };
    const re = makeRegex(pattern, flags.replace(/[gy]/g, ""));
    if (typeof re === "string") return { parts: [], err: re };
    let parts = text.split(re).map((x) => x ?? "");
    // Capture groups add the separators into the result; drop them unless asked.
    const groups = new RegExp(re.source + "|", re.flags).exec("")!.length - 1;
    if (!keepSep && groups) parts = parts.filter((_, i) => i % (groups + 1) === 0);
    if (trim) parts = parts.map((p) => p.trim());
    if (dropEmpty) parts = parts.filter((p) => p !== "");
    if (limit) parts = parts.slice(0, limit);
    return { parts, err: null };
  }, [pattern, flags, text, trim, dropEmpty, keepSep, limit]);

  const out = fmtOut === "json" ? JSON.stringify(res.parts, null, 2) : fmtOut === "csv" ? res.parts.map((p) => (/[",\n]/.test(p) ? `"${p.replace(/"/g, '""')}"` : p)).join(",") : res.parts.join("\n");

  return (
    <div className="space-y-4">
      <Controls>
        <RegexBar pattern={pattern} setPattern={setPattern} flags={flags} setFlags={setFlags} t={t} />
        <div className="w-36">
          <NumberField label={t.limit} value={limit} onChange={setLimit} min={1} allowEmpty placeholder={t.noLimit} />
        </div>
        <div className="flex basis-full flex-wrap items-center gap-2">
          <span className="text-xs text-text-tertiary">{t.presets}</span>
          {PRESETS.map(([k, p]) => (
            <Chip key={k} on={pattern === p} onClick={() => setPattern(p)}>
              {t[k]}
            </Chip>
          ))}
        </div>
        <div className="flex basis-full flex-wrap gap-x-5">
          <Check label={t.trim} v={trim} set={setTrim} />
          <Check label={t.dropEmpty} v={dropEmpty} set={setDropEmpty} />
          <Check label={t.keepSep} v={keepSep} set={setKeepSep} />
        </div>
      </Controls>
      <ErrorText msg={res.err} />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.text} htmlFor="rs-text">
            <Button type="button" size="sm" variant="ghost" disabled={!text} onClick={() => setText("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="rs-text" className="code-field min-h-72" dir="auto" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        </div>
        <div className="min-w-0 space-y-3">
          <Field label={t.format}>
            <Segmented label={t.format} value={fmtOut} onChange={setFmtOut} options={[{ value: "lines", label: t.lines }, { value: "json", label: "JSON" }, { value: "csv", label: "CSV" }]} />
          </Field>
          <Output value={out} c={c} label={t.parts} rows={11} filename={fmtOut === "json" ? "parts.json" : fmtOut === "csv" ? "parts.csv" : "parts.txt"} />
        </div>
      </div>
      <Stats>
        <Stat label={t.count} value={res.parts.length} />
        <Stat label={t.longest} value={res.parts.reduce((m, p) => Math.max(m, [...p].length), 0)} />
      </Stats>
    </div>
  );
}
