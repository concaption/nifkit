"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { FolderOpen, Play } from "@/components/icons";
import { Check, ErrorText, Field, Output, PaneHeader, Panel, fmt, type ToolProps, useRecordFiles } from "./kit";
import { loadJq } from "./_explain/jq";

const SAMPLE = `{
  "store": "Northwind",
  "orders": [
    { "id": 1001, "customer": "Ada", "total": 42.5, "status": "paid", "items": ["pen", "ink"] },
    { "id": 1002, "customer": "Alan", "total": 13.0, "status": "pending", "items": ["paper"] },
    { "id": 1003, "customer": "Grace", "total": 99.9, "status": "paid", "items": ["laptop stand", "cable", "pen"] }
  ]
}`;

const EXAMPLES: [string, string][] = [
  ["identity", "."],
  ["field", ".store"],
  ["each", ".orders[] | .customer"],
  ["select", '.orders[] | select(.status == "paid") | {id, total}'],
  ["map", "[.orders[].total] | add"],
  ["sort", ".orders | sort_by(-.total) | map(.customer)"],
  ["group", ".orders | group_by(.status) | map({status: .[0].status, count: length})"],
  ["keys", ".orders[0] | keys"],
  ["string", '.orders[] | "\\(.customer): \\(.items | join(", "))"'],
  ["csv", ".orders[] | [.id, .customer, .total] | @csv"],
  ["paths", '[paths(type == "number")]'],
  ["reduce", "reduce .orders[] as $o (0; . + ($o.items | length))"],
];

export default function JqPlayground({ t, c }: ToolProps) {
  const [json, setJson] = useState(SAMPLE);
  const [filter, setFilter] = useState(EXAMPLES[3][1]);
  const [compact, setCompact] = useState(false);
  const [raw, setRaw] = useState(false);
  const [slurp, setSlurp] = useState(false);
  const [sortKeys, setSortKeys] = useState(false);
  const [nullIn, setNullIn] = useState(false);
  const [auto, setAuto] = useState(true);
  const [state, setState] = useState<"idle" | "loading" | "ready">("idle");
  const [out, setOut] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [ms, setMs] = useState<number | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const record = useRecordFiles({ accept: ".json,.jsonl,.ndjson,.geojson,application/json", restore: (fs) => void fs[0].text().then(setJson) });

  async function run() {
    setErr(null);
    try {
      if (state !== "ready") setState("loading");
      const jq = await loadJq();
      setState("ready");
      const flags = [compact && "-c", raw && "-r", slurp && "-s", sortKeys && "-S", nullIn && "-n"].filter(Boolean) as string[];
      const t0 = performance.now();
      const res = jq.raw(nullIn ? "null" : json, filter || ".", flags);
      setMs(Math.round(performance.now() - t0));
      setOut(res.replace(/\n$/, ""));
    } catch (e) {
      if (state !== "ready") setState((s) => (s === "loading" ? "idle" : s));
      const er = e as { stderr?: string; message?: string };
      setErr((er.stderr || er.message || String(e)).replace(/^Non-zero exit code: \d+\n?/, "").replace(/undefined$/, "").trim());
      setOut("");
    }
  }
  // live re-run once jq is loaded
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    if (state !== "ready" || !auto) return;
    const id = setTimeout(() => runRef.current(), 250);
    return () => clearTimeout(id);
  }, [json, filter, compact, raw, slurp, sortKeys, nullIn, auto, state]);

  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t.filter} htmlFor="jq-f" className="min-w-0 flex-1 basis-72">
            <input
              id="jq-f"
              className="field font-mono"
              dir="ltr"
              spellCheck={false}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && run()}
              placeholder=".items[] | select(.price > 10)"
            />
          </Field>
          <Select
            label={t.examples}
            value=""
            placeholder={t.pick}
            onChange={(v) => {
              const ex = EXAMPLES.find((x) => x[0] === v);
              if (ex) setFilter(ex[1]);
            }}
            options={EXAMPLES.map(([id, f]) => ({ value: id, label: t["ex_" + id], description: f }))}
          />
          <Button variant="primary" className="gap-1.5" isLoading={state === "loading"} onClick={run}>
            <Play size={15} aria-hidden="true" />
            {t.run}
          </Button>
        </div>
        <div className="flex flex-wrap gap-x-4">
          <Check label={<>{t.compact} <code className="font-mono text-text-tertiary">-c</code></>} v={compact} set={setCompact} />
          <Check label={<>{t.raw} <code className="font-mono text-text-tertiary">-r</code></>} v={raw} set={setRaw} />
          <Check label={<>{t.slurp} <code className="font-mono text-text-tertiary">-s</code></>} v={slurp} set={setSlurp} />
          <Check label={<>{t.sortKeys} <code className="font-mono text-text-tertiary">-S</code></>} v={sortKeys} set={setSortKeys} />
          <Check label={<>{t.nullInput} <code className="font-mono text-text-tertiary">-n</code></>} v={nullIn} set={setNullIn} />
          <Check label={t.live} v={auto} set={setAuto} />
        </div>
        {state !== "ready" && <p className="text-xs text-text-tertiary">{state === "loading" ? t.loading : t.firstRun}</p>}
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.input} htmlFor="jq-in">
            <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => file.current?.click()}>
              <FolderOpen size={15} aria-hidden="true" />
              {t.open}
            </Button>
            <Button size="sm" variant="ghost" disabled={!json} onClick={() => setJson("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="jq-in" className="code-field min-h-72" dir="ltr" spellCheck={false} value={json} onChange={(e) => setJson(e.target.value)} placeholder='{"a": 1}' />
          <input
            ref={file}
            type="file"
            hidden
            accept=".json,.jsonl,.ndjson,.geojson,application/json"
            onChange={async (e) => {
              const f = record(e.target.files)[0];
              e.target.value = "";
              if (f) setJson(await f.text());
            }}
          />
        </div>
        <div className="min-w-0">
          <Output value={out} c={c} label={ms !== null && !err ? fmt(t.outputIn, { ms }) : c.output} filename="jq-output.json" rows={14} />
          <ErrorText msg={err} />
        </div>
      </div>
    </div>
  );
}
