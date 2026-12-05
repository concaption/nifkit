"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Controls, CopyButton, DownloadButton, Panel, PaneHeader, Segmented, fmt, type ToolProps } from "./kit";
import { ColPick, LeadSource, Preview, ProgressBar, useCol, useLeads } from "./_outreach-2/LeadSource";
import { slugPart } from "./_outreach-2/names";
import { SAMPLE_PEOPLE } from "./_outreach-2/samples";
import { domainOf, findCol, mapChunked, outName, tableToCsvAsync, type Table } from "./_outreach-2/table";
import { toCsv } from "./csv";

type P = { f: string; m: string; l: string };
// Patterns roughly in the order they are used by companies (B2B address studies put first.last and first far ahead).
const PATTERNS: { id: string; make: (p: P) => string; middle?: boolean }[] = [
  { id: "first.last", make: (p) => `${p.f}.${p.l}` },
  { id: "first", make: (p) => p.f },
  { id: "flast", make: (p) => `${p.f[0]}${p.l}` },
  { id: "firstlast", make: (p) => `${p.f}${p.l}` },
  { id: "f.last", make: (p) => `${p.f[0]}.${p.l}` },
  { id: "firstl", make: (p) => `${p.f}${p.l[0]}` },
  { id: "first_last", make: (p) => `${p.f}_${p.l}` },
  { id: "last.first", make: (p) => `${p.l}.${p.f}` },
  { id: "first.l", make: (p) => `${p.f}.${p.l[0]}` },
  { id: "lastf", make: (p) => `${p.l}${p.f[0]}` },
  { id: "first-last", make: (p) => `${p.f}-${p.l}` },
  { id: "last", make: (p) => p.l },
  { id: "lastfirst", make: (p) => `${p.l}${p.f}` },
  { id: "fl", make: (p) => `${p.f[0]}${p.l[0]}` },
  { id: "f_last", make: (p) => `${p.f[0]}_${p.l}` },
  { id: "last_first", make: (p) => `${p.l}_${p.f}` },
  { id: "l.first", make: (p) => `${p.l[0]}.${p.f}` },
  { id: "last.f", make: (p) => `${p.l}.${p.f[0]}` },
  { id: "lfirst", make: (p) => `${p.l[0]}${p.f}` },
  { id: "first-l", make: (p) => `${p.f}-${p.l[0]}` },
  { id: "f-last", make: (p) => `${p.f[0]}-${p.l}` },
  { id: "last-first", make: (p) => `${p.l}-${p.f}` },
  { id: "fmlast", make: (p) => `${p.f[0]}${p.m[0]}${p.l}`, middle: true },
  { id: "first.m.last", make: (p) => `${p.f}.${p.m[0]}.${p.l}`, middle: true },
  { id: "firstmlast", make: (p) => `${p.f}${p.m[0]}${p.l}`, middle: true },
  { id: "f.m.last", make: (p) => `${p.f[0]}.${p.m[0]}.${p.l}`, middle: true },
  { id: "first.middle.last", make: (p) => `${p.f}.${p.m}.${p.l}`, middle: true },
];

/** Name variants: hyphenated or multi-word last names produce joined and first-part versions. */
function variants(first: string, middle: string, last: string): P[] {
  const fs = [...new Set([slugPart(first.split(/[\s-]/)[0] ?? ""), slugPart(first)])].filter(Boolean);
  const lw = last.trim().split(/[\s-]+/).filter(Boolean);
  const ls = [...new Set([slugPart(last), lw.length > 1 ? slugPart(lw[lw.length - 1]) : "", lw.length > 1 ? slugPart(lw[0]) : ""])].filter(Boolean);
  const m = slugPart(middle.split(/\s+/)[0] ?? "");
  const out: P[] = [];
  for (const l of ls) for (const f of fs) out.push({ f, m, l });
  if (!ls.length) for (const f of fs) out.push({ f, m, l: "" });
  return out;
}

function permute(first: string, middle: string, last: string, domain: string, withMiddle: boolean) {
  const d = domainOf(domain);
  if (!d) return [];
  const seen = new Set<string>();
  const out: { email: string; pattern: string }[] = [];
  const vs = variants(first, middle, last);
  // Primary variant first across all patterns, then the extras.
  vs.forEach((p, vi) => {
    for (const pat of PATTERNS) {
      if (!p.f) continue;
      if (pat.middle && (!withMiddle || !p.m)) continue;
      const needsLast = /l|last/.test(pat.id.replace("first", ""));
      if (needsLast && !p.l) continue;
      const local = pat.make(p);
      if (!local || seen.has(local)) continue;
      seen.add(local);
      out.push({ email: `${local}@${d}`, pattern: vi ? `${pat.id} *` : pat.id });
    }
  });
  return out;
}

export default function EmailPermutator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"single" | "bulk">("single");
  const [first, setFirst] = useState("Sarah");
  const [middle, setMiddle] = useState("");
  const [last, setLast] = useState("Connor");
  const [domain, setDomain] = useState("cyberdyne-labs.com");
  const [withMiddle, setWithMiddle] = useState(true);
  const single = useMemo(() => permute(first, middle, last, domain, withMiddle), [first, middle, last, domain, withMiddle]);
  const singleText = single.map((x) => x.email).join("\n");

  const leads = useLeads("", "name");
  const [fc, setFc] = useCol(leads, (h) => findCol(h, "first"));
  const [lc, setLc] = useCol(leads, (h) => findCol(h, "last"));
  const [dc, setDc] = useCol(leads, (h, r) => {
    const d = findCol(h, "domain");
    if (d >= 0) return d;
    const w = findCol(h, "website");
    return w >= 0 ? w : findCol(h, "email", r);
  });
  const [top, setTop] = useState<number | null>(8);
  const [layout, setLayout] = useState<"wide" | "long">("wide");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{ table: Table; csv: string } | null>(null);

  async function runBulk() {
    const { headers, rows } = leads.table;
    if (fc < 0 || dc < 0) return;
    setBusy(true);
    setResult(null);
    const k = Math.max(1, top ?? 8);
    const perRow = await mapChunked(rows, (r) => permute(r[fc] ?? "", "", lc >= 0 ? r[lc] ?? "" : "", r[dc] ?? "", false).slice(0, k), setProgress);
    let table: Table;
    if (layout === "wide") {
      table = { headers: [...headers, ...Array.from({ length: k }, (_, i) => `email_${i + 1}`)], rows: rows.map((r, i) => [...r, ...Array.from({ length: k }, (_, j) => perRow[i][j]?.email ?? "")]) };
    } else {
      table = { headers: [...headers, "email_guess", "pattern", "rank"], rows: rows.flatMap((r, i) => perRow[i].map((x, j) => [...r, x.email, x.pattern, String(j + 1)])) };
    }
    const csv = await tableToCsvAsync(table, ",");
    setResult({ table, csv });
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <Segmented
        label={t.mode}
        value={mode}
        onChange={setMode}
        options={[
          { value: "single", label: t.single },
          { value: "bulk", label: t.bulk },
        ]}
      />
      {mode === "single" ? (
        <>
          <Controls>
            <div className="w-full sm:w-44"><Input label={t.first} value={first} onChange={(e) => setFirst(e.target.value)} dir="auto" /></div>
            <div className="w-full sm:w-36"><Input label={t.middle} value={middle} onChange={(e) => setMiddle(e.target.value)} dir="auto" /></div>
            <div className="w-full sm:w-44"><Input label={t.last} value={last} onChange={(e) => setLast(e.target.value)} dir="auto" /></div>
            <div className="w-full sm:w-56"><Input label={t.domain} value={domain} onChange={(e) => setDomain(e.target.value)} dir="ltr" placeholder="company.com" /></div>
            <Check label={t.withMiddle} v={withMiddle} set={setWithMiddle} />
          </Controls>
          <Panel>
            <PaneHeader label={fmt(t.found, { n: single.length })}>
              <DownloadButton data={single.length ? toCsv([["rank", "email", "pattern"], ...single.map((x, i) => [i + 1, x.email, x.pattern])]) : null} filename={`emails-${domainOf(domain) || "list"}.csv`} type="text/csv;charset=utf-8" c={c} />
              <CopyButton text={singleText} c={c} />
            </PaneHeader>
            {single.length ? (
              <ol className="divide-y divide-border rounded-xl border border-border">
                {single.map((x, i) => (
                  <li key={x.email} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="w-6 shrink-0 text-end tabular-nums text-text-tertiary">{i + 1}</span>
                      <span className="truncate font-mono text-text-primary" dir="ltr">
                        {x.email}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-xs text-text-tertiary" dir="ltr">
                      {x.pattern}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-text-tertiary">{t.needInput}</p>
            )}
            <p className="mt-3 text-xs text-text-tertiary">{t.note}</p>
          </Panel>
        </>
      ) : (
        <>
          <Panel>
            <LeadSource leads={leads} t={t} c={c} sample={SAMPLE_PEOPLE} />
          </Panel>
          {leads.table.headers.length > 0 && (
            <Controls>
              <ColPick label={t.firstCol} headers={leads.table.headers} value={fc} onChange={setFc} />
              <ColPick label={t.lastCol} headers={leads.table.headers} value={lc} onChange={setLc} noneLabel={t.none} />
              <ColPick label={t.domainCol} headers={leads.table.headers} value={dc} onChange={setDc} />
              <NumberField label={t.top} value={top} onChange={setTop} min={1} max={PATTERNS.length} className="w-28" />
              <Segmented
                label={t.layout}
                showLabel
                value={layout}
                onChange={setLayout}
                options={[
                  { value: "wide", label: t.wide },
                  { value: "long", label: t.long },
                ]}
              />
              <Button onClick={runBulk} isLoading={busy} disabled={fc < 0 || dc < 0 || !leads.table.rows.length}>
                {c.generate}
              </Button>
            </Controls>
          )}
          {busy && <ProgressBar value={progress} label={fmt(t.working, { pct: Math.round(progress * 100) })} />}
          {result && (
            <Panel>
              <PaneHeader label={fmt(t.rowsOut, { n: result.table.rows.length.toLocaleString() })}>
                <DownloadButton data={result.csv} filename={outName(leads.fileName, "-emails")} type="text/csv;charset=utf-8" c={c} variant="primary" />
              </PaneHeader>
              <Preview headers={result.table.headers} rows={result.table.rows} t={t} />
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
