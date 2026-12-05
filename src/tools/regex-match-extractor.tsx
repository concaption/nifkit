"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, Field, Output, PaneHeader, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Chip, RegexBar, Table, groupNames, makeRegex } from "./_developer-2/ui";

const PRESETS: [string, string][] = [
  ["email", "[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+"],
  ["url", "https?://[^\\s<>\"')]+"],
  ["number", "-?\\d+(?:[.,]\\d+)?"],
  ["hashtag", "#[\\p{L}\\p{N}_]+"],
  ["ipv4", "\\b(?:\\d{1,3}\\.){3}\\d{1,3}\\b"],
  ["date", "\\b\\d{4}-\\d{2}-\\d{2}\\b"],
];

const SAMPLE = `Order 1042 shipped to anna@example.com on 2026-11-30.
Order 1043 shipped to bob.smith+shop@test.org on 2026-12-01.
Questions? Visit https://example.com/help or mail support@example.com`;

export default function RegexMatchExtractor({ t, c }: ToolProps) {
  const [pattern, setPattern] = useState("Order (?<id>\\d+) shipped to (?<email>\\S+) on (?<date>[\\d-]+)");
  const [flags, setFlags] = useState("gu");
  const [text, setText] = useState(SAMPLE);
  const [what, setWhat] = useState("0");
  const [unique, setUnique] = useState(false);
  const [sort, setSort] = useState(false);
  const [lower, setLower] = useState(false);
  const [sep, setSep] = useState<"nl" | "comma" | "tab" | "json">("nl");

  const res = useMemo(() => {
    if (!pattern) return { err: null as string | null, matches: [] as RegExpMatchArray[], names: [] as (string | null)[], groups: 0 };
    const re = makeRegex(pattern, flags.includes("g") ? flags : flags + "g");
    if (typeof re === "string") return { err: re, matches: [], names: [], groups: 0 };
    const matches: RegExpMatchArray[] = [];
    for (const m of text.matchAll(re)) {
      matches.push(m);
      if (matches.length >= 100_000) break;
    }
    const probe = new RegExp(re.source + "|", re.flags.replace("g", "")).exec("")!;
    return { err: null, matches, names: groupNames(pattern), groups: probe.length - 1 };
  }, [pattern, flags, text]);

  const options = [
    { value: "0", label: t.fullMatch },
    ...Array.from({ length: res.groups }, (_, i) => ({ value: String(i + 1), label: fmt(t.group, { n: i + 1 }) + (res.names[i] ? ` (${res.names[i]})` : "") })),
    ...(res.groups > 1 ? [{ value: "all", label: t.allGroups }] : []),
  ];
  const pick = options.some((o) => o.value === what) ? what : "0";

  let rows: string[][] = res.matches.map((m) => (pick === "all" ? m.slice(1).map((x) => x ?? "") : [m[Number(pick)] ?? ""]));
  if (lower) rows = rows.map((r) => r.map((x) => x.toLowerCase()));
  if (unique) {
    const seen = new Set<string>();
    rows = rows.filter((r) => {
      const k = JSON.stringify(r);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }
  if (sort) rows = [...rows].sort((a, b) => a.join("\t").localeCompare(b.join("\t"), undefined, { numeric: true }));
  const cell = (x: string, d: string) => (d === "," && /[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x);
  const out =
    sep === "json"
      ? JSON.stringify(pick === "all" ? rows : rows.map((r) => r[0]), null, 2)
      : sep === "comma"
        ? rows.map((r) => r.map((x) => cell(x, ",")).join(",")).join(pick === "all" ? "\n" : ",")
        : sep === "tab"
          ? rows.map((r) => r.join("\t")).join(pick === "all" ? "\n" : "\t")
          : rows.map((r) => r.join("\t")).join("\n");

  return (
    <div className="space-y-4">
      <Controls>
        <RegexBar pattern={pattern} setPattern={setPattern} flags={flags} setFlags={setFlags} t={t} />
        <div className="flex basis-full flex-wrap items-center gap-2">
          <span className="text-xs text-text-tertiary">{t.presets}</span>
          {PRESETS.map(([k, p]) => (
            <Chip
              key={k}
              on={pattern === p}
              onClick={() => {
                setPattern(p);
                if (!flags.includes("u")) setFlags(flags + "u");
              }}
            >
              {t[k]}
            </Chip>
          ))}
        </div>
      </Controls>
      <ErrorText msg={res.err} />
      <Controls>
        <div className="w-56">
          <Select label={t.extract} options={options} value={pick} onChange={setWhat} />
        </div>
        <Field label={t.separator}>
          <Segmented label={t.separator} value={sep} onChange={setSep} options={[{ value: "nl", label: t.newline }, { value: "comma", label: t.comma }, { value: "tab", label: t.tab }, { value: "json", label: "JSON" }]} />
        </Field>
        <div className="flex basis-full flex-wrap gap-x-5">
          <Check label={t.unique} v={unique} set={setUnique} />
          <Check label={t.sort} v={sort} set={setSort} />
          <Check label={t.lowercase} v={lower} set={setLower} />
        </div>
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.text} htmlFor="rx-text">
            <Button type="button" size="sm" variant="ghost" disabled={!text} onClick={() => setText("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="rx-text" className="code-field min-h-72" dir="auto" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        </div>
        <div className="min-w-0" aria-live="polite">
          <Output value={out} c={c} label={t.results} rows={12} filename={sep === "json" ? "matches.json" : sep === "comma" ? "matches.csv" : "matches.txt"} />
        </div>
      </div>
      <Stats>
        <Stat label={t.matches} value={res.matches.length} />
        <Stat label={t.results} value={rows.length} />
        <Stat label={t.groups} value={res.groups} />
      </Stats>
      {res.groups > 0 && res.matches.length > 0 && (
        <Table
          className="max-h-96"
          mono
          head={["#", t.fullMatch, ...Array.from({ length: res.groups }, (_, i) => res.names[i] ?? `$${i + 1}`)]}
          rows={res.matches.slice(0, 200).map((m, i) => [i + 1, m[0], ...m.slice(1).map((g) => g ?? "")])}
        />
      )}
    </div>
  );
}
