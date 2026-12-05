"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Shuffle } from "@/components/icons";
import { Controls, CopyButton, ErrorText, Output, Panel, PaneHeader, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { countSpin, groupCount, parseSpin, rng, spinAll, spinOnce, SpinError, writeSpin, type SpinNode } from "./_outreach-2/text";

const SAMPLE = `{Hi|Hey|Hello} {{first_name|there}},

{Noticed|Saw} {{company}} is {hiring|growing} {fast|quickly} - {congrats|nice work}.

{Would it be worth|Is it worth|Open to} a {quick|short} {chat|call} {next week|this week}?`;

const SEPS: Record<string, string> = { blank: "\n\n", line: "\n", dash: "\n\n---\n\n" };

export default function SpintaxGenerator({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const deferred = useDeferredValue(text);
  const [count, setCount] = useState<number | null>(10);
  const [mode, setMode] = useState<"random" | "all">("random");
  const [sep, setSep] = useState<"blank" | "line" | "dash">("dash");
  const [seed, setSeed] = useState(1);
  const [syntax, setSyntax] = useState<"brace" | "instantly">("brace");
  const [alts, setAlts] = useState("quick question\nidea for {{company}}\n{{first_name}}, a thought");

  const parsed = useMemo(() => {
    try {
      const nodes = parseSpin(deferred);
      return { nodes, error: null as string | null };
    } catch (e) {
      if (e instanceof SpinError) {
        const pos = e.pos;
        const line = deferred.slice(0, pos).split("\n").length;
        const ctx = deferred.slice(Math.max(0, pos - 15), pos + 15).replace(/\n/g, " ");
        return { nodes: null, error: fmt(e.message === "unclosed" ? t.errUnclosed : t.errUnexpected, { line, ctx }) };
      }
      return { nodes: null, error: String(e) };
    }
  }, [deferred, t]);

  const nodes = parsed.nodes as SpinNode[] | null;
  const total = nodes ? countSpin(nodes) : 0;
  const groups = nodes ? groupCount(nodes) : 0;

  const outputs = useMemo(() => {
    if (!nodes) return [];
    const n = Math.max(1, Math.min(1000, count ?? 1));
    if (mode === "all") return spinAll(nodes, 1000);
    const r = rng(seed * 7919);
    const seen = new Set<string>();
    const out: string[] = [];
    let tries = 0;
    while (out.length < n && tries < n * 20) {
      tries++;
      const s = spinOnce(nodes, r);
      if (seen.has(s) && seen.size < total) continue;
      seen.add(s);
      out.push(s);
    }
    return out;
  }, [nodes, count, mode, seed, total]);

  const lengths = outputs.map((o) => [...o].length);
  const converted = nodes ? writeSpin(nodes, syntax) : "";
  const built = useMemo(() => {
    const opts = alts.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    if (!opts.length) return "";
    return syntax === "instantly" ? `{{RANDOM | ${opts.join(" | ")}}}` : `{${opts.join("|")}}`;
  }, [alts, syntax]);

  return (
    <div className="space-y-4">
      <div className="min-w-0">
        <PaneHeader label={t.input} htmlFor="o2-spin">
          <Button size="sm" variant="ghost" disabled={!text} onClick={() => setText("")}>
            {c.clear}
          </Button>
        </PaneHeader>
        <textarea id="o2-spin" className="code-field min-h-56" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} placeholder={t.placeholder} dir="auto" />
        <p className="mt-1 text-xs text-text-tertiary">{t.syntaxHelp}</p>
        <ErrorText msg={parsed.error} />
      </div>
      <Stats>
        <Stat label={t.variants} value={total >= 1e18 ? t.huge : total.toLocaleString()} />
        <Stat label={t.groups} value={groups} />
        <Stat label={t.shortest} value={lengths.length ? Math.min(...lengths) : 0} hint={t.chars} />
        <Stat label={t.longest} value={lengths.length ? Math.max(...lengths) : 0} hint={t.chars} />
      </Stats>
      <Controls>
        <Segmented
          label={t.mode}
          showLabel
          value={mode}
          onChange={setMode}
          options={[
            { value: "random", label: t.random },
            { value: "all", label: t.all },
          ]}
        />
        {mode === "random" && <NumberField label={t.count} value={count} onChange={setCount} min={1} max={1000} className="w-32" />}
        <Segmented
          label={t.separator}
          showLabel
          value={sep}
          onChange={setSep}
          options={[
            { value: "dash", label: "---" },
            { value: "blank", label: t.blankLine },
            { value: "line", label: t.newLine },
          ]}
        />
        {mode === "random" && (
          <Button variant="secondary" className="gap-1.5" onClick={() => setSeed((s) => s + 1)} disabled={!nodes}>
            <Shuffle size={15} aria-hidden="true" />
            {t.reroll}
          </Button>
        )}
      </Controls>
      {mode === "all" && total > 1000 && <p className="text-xs text-text-tertiary">{t.capped}</p>}
      <Output value={outputs.join(SEPS[sep])} c={c} label={fmt(t.outputs, { n: outputs.length })} filename="spintax-variations.txt" rows={14} mono={false} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <Segmented
            label={t.outSyntax}
            showLabel
            value={syntax}
            onChange={setSyntax}
            options={[
              { value: "brace", label: "{a|b}" },
              { value: "instantly", label: "{{RANDOM | a | b}}" },
            ]}
          />
          <Output value={converted} c={c} label={t.converted} rows={6} />
        </Panel>
        <Panel className="space-y-3">
          <div>
            <label className="label" htmlFor="o2-alts">
              {t.builder}
            </label>
            <textarea id="o2-alts" className="code-field min-h-28" rows={4} value={alts} onChange={(e) => setAlts(e.target.value)} spellCheck={false} dir="auto" />
            <p className="mt-1 text-xs text-text-tertiary">{t.builderHint}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded-lg bg-surface-section px-2 py-1.5 font-mono text-[13px] text-text-primary" dir="auto">
              {built}
            </code>
            <CopyButton text={built} c={c} />
            <Button size="sm" variant="ghost" disabled={!built} onClick={() => setText((s) => (s ? `${s}${/\s$/.test(s) ? "" : " "}${built}` : built))}>
              {t.insert}
            </Button>
          </div>
        </Panel>
      </div>
    </div>
  );
}
