"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Check, Controls, CopyButton, DownloadButton, ErrorText, Field, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DataTable, H, Mono } from "./_eng-computer/ui";
import { BoolError, bits, compile, parseBool, subExprs, type BNode } from "./_eng-computer/boolean";

const MAX_VARS = 12;
const SHOW_ROWS = 512;

type Col = { title: string; f: (r: number) => 0 | 1; main: boolean };

export default function TruthTableGenerator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"table" | "compare">("table");
  const [e1, setE1] = useState("(A + B)'C");
  const [e2, setE2] = useState("A'B'C");
  const [multi, setMulti] = useState(false);
  const [steps, setSteps] = useState(true);
  const [style, setStyle] = useState<"01" | "TF">("01");
  const [desc, setDesc] = useState(false);

  const res = useMemo(() => {
    const srcs = mode === "compare" ? [e1, e2] : [e1];
    try {
      const names = new Set<string>();
      for (const s of srcs) for (const v of parseBool(s, { multiLetter: multi }).vars) names.add(v);
      const vars = [...names].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
      if (vars.length > MAX_VARS) return { err: fmt(t.errTooMany, { max: MAX_VARS }) };
      const n = vars.length;
      const parsed = srcs.map((s) => parseBool(s, { multiLetter: multi, vars }));
      const cols: Col[] = [];
      parsed.forEach((p, k) => {
        const subs: { node: BNode; text: string }[] = steps ? subExprs(p.ast, vars) : [];
        for (const s of subs.slice(0, -1)) if (!cols.some((x) => x.title === s.text)) cols.push({ title: s.text, f: compile(s.node, n), main: false });
        cols.push({ title: mode === "compare" ? (k ? "G" : "F") : "F", f: compile(p.ast, n), main: true });
      });
      return { vars, n, cols };
    } catch (e) {
      return { err: e instanceof BoolError ? t["err_" + e.code] ?? t.errSyntax : t.errSyntax };
    }
  }, [mode, e1, e2, multi, steps, t]);

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.mode} showLabel value={mode} options={[{ value: "table", label: t.modeTable }, { value: "compare", label: t.modeCompare }]} onChange={setMode} />
        <Segmented label={t.values} showLabel value={style} options={[{ value: "01", label: "0 / 1" }, { value: "TF", label: "F / T" }]} onChange={setStyle} />
        <Check label={t.steps} v={steps} set={setSteps} />
        <Check label={t.desc} v={desc} set={setDesc} />
        <Check label={t.multiLetter} v={multi} set={setMulti} />
      </Controls>
      <Panel className="space-y-4">
        <div className={mode === "compare" ? "grid gap-4 lg:grid-cols-2" : ""}>
          <Field label={mode === "compare" ? "F" : t.expression} hint={mode === "table" ? t.syntaxHint : undefined}>
            <Input value={e1} dir="ltr" className="font-mono" spellCheck={false} aria-label={t.expression} onChange={(e) => setE1(e.target.value)} />
          </Field>
          {mode === "compare" && (
            <Field label="G">
              <Input value={e2} dir="ltr" className="font-mono" spellCheck={false} aria-label="G" onChange={(e) => setE2(e.target.value)} />
            </Field>
          )}
        </div>
        {mode === "compare" && <p className="text-xs text-text-tertiary">{t.syntaxHint}</p>}
        {"err" in res && <ErrorText msg={res.err} />}
      </Panel>
      {!("err" in res) && res.cols && <Table t={t} c={c} vars={res.vars} n={res.n} cols={res.cols} style={style} desc={desc} compare={mode === "compare"} />}
    </div>
  );
}

function Table({ t, c, vars, n, cols, style, desc, compare }: { t: Record<string, string>; c: Record<string, string>; vars: string[]; n: number; cols: Col[]; style: "01" | "TF"; desc: boolean; compare: boolean }) {
  const size = 1 << n;
  const order = Array.from({ length: size }, (_, i) => (desc ? size - 1 - i : i));
  const v = (b: number) => (style === "TF" ? (b ? "T" : "F") : String(b));
  const mains = cols.filter((x) => x.main);
  const F = mains[0].f, G = mains[1]?.f;
  const diff = G ? order.filter((r) => F(r) !== G(r)) : [];
  const ones = order.filter((r) => F(r)).sort((a, b) => a - b);
  const head = [...vars, ...cols.map((x) => x.title)];
  const rowsData = order.map((r) => [...bits(r, n).split("").map((b) => v(+b)), ...cols.map((x) => v(x.f(r)))]);
  const csv = [head.join(","), ...rowsData.map((r) => r.map((x) => (/[,"]/.test(x) ? `"${x}"` : x)).join(","))].join("\n");
  const md = [`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...rowsData.map((r) => `| ${r.join(" | ")} |`)].join("\n");
  const shown = rowsData.slice(0, SHOW_ROWS);

  return (
    <>
      <Panel>
        <Stats>
          <Stat label={t.rows} value={size} />
          <Stat label={t.trueRows} value={ones.length} />
          {compare ? (
            <Stat label={t.result} live value={diff.length ? <span className="text-semantic-error">{t.notEquivalent}</span> : <span className="text-semantic-success">{t.equivalent}</span>} />
          ) : (
            <Stat label={t.classification} value={ones.length === 0 ? t.contradiction : ones.length === size ? t.tautology : t.contingent} />
          )}
          {compare && <Stat label={t.diffRows} value={diff.length} />}
        </Stats>
        {!compare && n > 0 && (
          <div className="mt-4 space-y-1">
            <div><Mono>F = Σm({ones.join(", ")})</Mono></div>
            <div><Mono>F = ΠM({order.filter((r) => !F(r)).sort((a, b) => a - b).join(", ")})</Mono></div>
          </div>
        )}
        {compare && diff.length > 0 && (
          <p className="mt-4 text-sm text-text-secondary" dir="auto">
            {t.differAt} <Mono>{diff.slice(0, 32).map((r) => vars.map((x, i) => `${x}=${(r >> (n - 1 - i)) & 1}`).join(" ")).join(";  ")}</Mono>
          </p>
        )}
      </Panel>
      <Panel>
        <H
          end={
            <>
              <CopyButton text={md} c={c} />
              <DownloadButton data={csv} filename="truth-table.csv" type="text/csv" c={c} label="CSV" />
            </>
          }
        >
          {t.truthTable}
        </H>
        <DataTable
          className="max-h-[32rem]"
          head={head.map((h, i) => (i >= n && cols[i - n].main ? <span key={i} className="font-semibold text-text-primary">{h}</span> : h))}
          rows={shown.map((r) => r.map((x, i) => (i >= n && cols[i - n].main ? <b key={i}>{x}</b> : x)))}
          highlight={(i) => (compare && diff.includes(order[i]) ? "bg-semantic-error-muted" : undefined)}
        />
        {size > SHOW_ROWS && <p className="mt-2 text-xs text-text-tertiary">{fmt(t.limited, { n: SHOW_ROWS, total: size })}</p>}
        <p className="mt-2 text-xs text-text-tertiary">{t.copyNote}</p>
        {compare && diff.length > 0 && <Badge variant="error" className="mt-2">{fmt(t.diffBadge, { n: diff.length })}</Badge>}
      </Panel>
    </>
  );
}
