"use client";
import { useMemo, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ArrowLeftRight } from "@/components/icons";
import { Check, DownloadButton, PaneHeader, Segmented, type ToolProps } from "./kit";
import { diffSeq, wordDiff } from "./_developer/diff";

type Row = { k: "eq" | "add" | "del" | "chg"; l?: string; r?: string; ln?: number; rn?: number };

function buildRows(a: string[], b: string[], norm: (s: string) => string): Row[] {
  const ops = diffSeq(
    a.map((s, i) => ({ s, i })),
    b.map((s, i) => ({ s, i })),
    (x, y) => norm(x.s) === norm(y.s),
  );
  const rows: Row[] = [];
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i];
    if (o.k === "eq") {
      rows.push({ k: "eq", l: o.a!.s, r: o.b!.s, ln: o.a!.i + 1, rn: o.b!.i + 1 });
      continue;
    }
    // pair a run of deletions with the following run of additions as changed lines
    const dels: typeof ops = [];
    const adds: typeof ops = [];
    while (i < ops.length && ops[i].k === "del") dels.push(ops[i++]);
    while (i < ops.length && ops[i].k === "add") adds.push(ops[i++]);
    i--;
    const n = Math.max(dels.length, adds.length);
    for (let j = 0; j < n; j++) {
      const d = dels[j]?.a,
        ad = adds[j]?.b;
      rows.push({ k: d && ad ? "chg" : d ? "del" : "add", l: d?.s, r: ad?.s, ln: d ? d.i + 1 : undefined, rn: ad ? ad.i + 1 : undefined });
    }
  }
  return rows;
}

function unified(rows: Row[], aName: string, bName: string) {
  const out = [`--- ${aName}`, `+++ ${bName}`];
  for (const r of rows) {
    if (r.k === "eq") out.push(" " + r.l);
    if (r.k === "del" || r.k === "chg") out.push("-" + r.l);
    if (r.k === "add" || r.k === "chg") out.push("+" + r.r);
  }
  return out.join("\n") + "\n";
}

export default function DiffChecker({ t, c }: ToolProps) {
  const [a, setA] = useState("apple\nbanana\ncherry pie with cream\ndate");
  const [b, setB] = useState("apple\nblueberry\ncherry tart with cream\ndate\nelderberry");
  const [view, setView] = useState<"split" | "unified">("split");
  const [ignoreWs, setIgnoreWs] = useState(false);
  const [ignoreCase, setIgnoreCase] = useState(false);
  const [onlyChanges, setOnlyChanges] = useState(false);

  const rows = useMemo(() => {
    const norm = (s: string) => {
      let x = ignoreWs ? s.replace(/\s+/g, " ").trim() : s;
      if (ignoreCase) x = x.toLowerCase();
      return x;
    };
    return buildRows(a.split(/\r?\n/), b.split(/\r?\n/), norm);
  }, [a, b, ignoreWs, ignoreCase]);

  const added = rows.filter((r) => r.k === "add" || r.k === "chg").length;
  const removed = rows.filter((r) => r.k === "del" || r.k === "chg").length;
  const same = rows.every((r) => r.k === "eq");
  const shown = onlyChanges ? rows.filter((r, i) => r.k !== "eq" || rows.slice(Math.max(0, i - 2), i + 3).some((x) => x.k !== "eq")) : rows;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.original} htmlFor="diff-a" />
          <textarea id="diff-a" className="code-field min-h-56" value={a} onChange={(e) => setA(e.target.value)} spellCheck={false} dir="auto" />
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.changed} htmlFor="diff-b">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="gap-1.5"
              onClick={() => {
                setA(b);
                setB(a);
              }}
            >
              <ArrowLeftRight size={15} aria-hidden="true" />
              {t.swap}
            </Button>
          </PaneHeader>
          <textarea id="diff-b" className="code-field min-h-56" value={b} onChange={(e) => setB(e.target.value)} spellCheck={false} dir="auto" />
        </div>
      </div>
      <div className="panel flex flex-wrap items-center gap-x-4 gap-y-2">
        <Segmented value={view} onChange={setView} label={t.view} options={[{ value: "split", label: t.split }, { value: "unified", label: t.unified }]} />
        <Check label={t.ignoreWs} v={ignoreWs} set={setIgnoreWs} />
        <Check label={t.ignoreCase} v={ignoreCase} set={setIgnoreCase} />
        <Check label={t.onlyChanges} v={onlyChanges} set={setOnlyChanges} />
        <div className="ms-auto flex items-center gap-2">
          <Badge variant="success">+{added}</Badge>
          <Badge variant="error">-{removed}</Badge>
          <DownloadButton data={unified(rows, "original", "changed")} filename="changes.diff" c={c} label={t.patch} />
        </div>
      </div>
      {same ? (
        <p className="panel text-sm text-semantic-success">{t.identical}</p>
      ) : (
        <div className="overflow-auto rounded-2xl border border-border bg-surface-card font-mono text-[13px] leading-6 shadow-card" dir="ltr">
          {view === "split" ? (
            <table className="w-full table-fixed border-collapse">
              <tbody>
                {shown.map((r, i) => {
                  const wd = r.k === "chg" ? wordDiff(r.l!, r.r!) : null;
                  return (
                    <tr key={i} className="align-top">
                      <Num n={r.ln} />
                      <td className={`w-1/2 whitespace-pre-wrap break-all px-2 ${r.k === "del" || r.k === "chg" ? "bg-semantic-error/10" : ""}`}>
                        {wd ? wd.left.map((s, j) => <Seg key={j} s={s.s} on={s.ch} tone="del" />) : r.l}
                      </td>
                      <Num n={r.rn} />
                      <td className={`w-1/2 whitespace-pre-wrap break-all px-2 ${r.k === "add" || r.k === "chg" ? "bg-semantic-success/10" : ""}`}>
                        {wd ? wd.right.map((s, j) => <Seg key={j} s={s.s} on={s.ch} tone="add" />) : r.r}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div>
              {shown.flatMap((r, i) => {
                const lines: ReactNode[] = [];
                if (r.k === "eq") lines.push(<Line key={`${i}e`} sign=" " text={r.l!} />);
                if (r.k === "del" || r.k === "chg") lines.push(<Line key={`${i}d`} sign="-" text={r.l!} tone="del" />);
                if (r.k === "add" || r.k === "chg") lines.push(<Line key={`${i}a`} sign="+" text={r.r!} tone="add" />);
                return lines;
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Num({ n }: { n?: number }) {
  return <td className="w-10 select-none border-e border-border px-1.5 text-end text-text-muted">{n ?? ""}</td>;
}
function Seg({ s, on, tone }: { s: string; on: boolean; tone: "add" | "del" }) {
  if (!on) return <>{s}</>;
  return <span className={tone === "add" ? "rounded-sm bg-semantic-success/30" : "rounded-sm bg-semantic-error/30"}>{s}</span>;
}
function Line({ sign, text, tone }: { sign: string; text: string; tone?: "add" | "del" }) {
  return (
    <div className={`whitespace-pre-wrap break-all px-3 ${tone === "add" ? "bg-semantic-success/10" : tone === "del" ? "bg-semantic-error/10" : ""}`}>
      <span className="inline-block w-4 select-none text-text-muted">{sign}</span>
      {text || " "}
    </div>
  );
}
