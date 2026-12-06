"use client";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { FolderOpen } from "@/components/icons";
import { Output, PaneHeader, Stat, Stats, fmt, type ToolProps, ErrorText, useRecordFiles } from "./kit";

type Part = { kind: "text"; text: string } | { kind: "conflict"; ours: string; theirs: string; base?: string; oursLabel: string; theirsLabel: string; line: number };
type Choice = "ours" | "theirs" | "both" | "bothRev" | "base" | "none" | "custom";

function parse(src: string): { parts: Part[]; err?: number } {
  const lines = src.split(/(?<=\n)/);
  const parts: Part[] = [];
  let text = "";
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (/^<{7}(?: |$|\r?\n)/.test(l)) {
      const start = i + 1;
      const oursLabel = l.slice(7).trim();
      let ours = "",
        theirs = "",
        base: string | undefined;
      let theirsLabel = "";
      let stage: "ours" | "base" | "theirs" = "ours";
      i++;
      let closed = false;
      while (i < lines.length) {
        const m = lines[i];
        if (/^\|{7}(?: |$|\r?\n)/.test(m) && stage === "ours") {
          stage = "base";
          base = "";
        } else if (/^={7}\s*$/.test(m) && stage !== "theirs") stage = "theirs";
        else if (/^>{7}(?: |$|\r?\n)/.test(m) && stage === "theirs") {
          theirsLabel = m.slice(7).trim();
          closed = true;
          i++;
          break;
        } else if (stage === "ours") ours += m;
        else if (stage === "base") base += m;
        else theirs += m;
        i++;
      }
      if (!closed) return { parts, err: start };
      if (text) parts.push({ kind: "text", text });
      text = "";
      parts.push({ kind: "conflict", ours, theirs, base, oursLabel, theirsLabel, line: start });
      continue;
    }
    text += l;
    i++;
  }
  if (text) parts.push({ kind: "text", text });
  return { parts };
}

const SAMPLE = `import { api } from "./api";
<<<<<<< HEAD
const TIMEOUT = 5000;
const RETRIES = 3;
=======
const TIMEOUT = 10000;
>>>>>>> feature/slow-network

export async function load(id) {
<<<<<<< HEAD
  return api.get(\`/items/\${id}\`, { timeout: TIMEOUT, retries: RETRIES });
||||||| base
  return api.get(\`/items/\${id}\`);
=======
  return api.get(\`/items/\${id}\`, { timeout: TIMEOUT, cache: true });
>>>>>>> feature/slow-network
}
`;

export default function MergeConflictResolver({ t, c }: ToolProps) {
  const [src, setSrc] = useState(SAMPLE);
  const record = useRecordFiles({ restore: (fs) => void fs[0].text().then(setSrc) });
  const { parts, err } = useMemo(() => parse(src), [src]);
  const conflicts = parts.filter((p): p is Extract<Part, { kind: "conflict" }> => p.kind === "conflict");
  const [choice, setChoice] = useState<Choice[]>([]);
  const [custom, setCustom] = useState<string[]>([]);
  useEffect(() => {
    setChoice(conflicts.map(() => "none"));
    setCustom(conflicts.map((x) => x.ours));
    // reset when the conflict set changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);
  const pick = (i: number, ch: Choice) => setChoice((x) => x.map((v, j) => (j === i ? ch : v)));
  let ci = 0;
  const resolved = parts
    .map((p) => {
      if (p.kind === "text") return p.text;
      const i = ci++;
      const ch = choice[i] ?? "none";
      if (ch === "ours") return p.ours;
      if (ch === "theirs") return p.theirs;
      if (ch === "both") return p.ours + p.theirs;
      if (ch === "bothRev") return p.theirs + p.ours;
      if (ch === "base") return p.base ?? "";
      if (ch === "custom") return custom[i] ?? "";
      return `<<<<<<< ${p.oursLabel}\n${p.ours}${p.base !== undefined ? `||||||| base\n${p.base}` : ""}=======\n${p.theirs}>>>>>>> ${p.theirsLabel}\n`;
    })
    .join("");
  const open = choice.filter((x) => x === "none").length;
  const opts: [Choice, string][] = [
    ["ours", t.ours],
    ["theirs", t.theirs],
    ["both", t.both],
    ["bothRev", t.bothRev],
    ["custom", t.edit],
  ];
  return (
    <div className="space-y-4">
      <div className="min-w-0">
        <PaneHeader label={t.inputLabel} htmlFor="mc-in">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-text-secondary hover:bg-surface-section hover:text-text-primary">
            <FolderOpen size={15} aria-hidden="true" />
            {t.open}
            <input
              type="file"
              hidden
              onChange={async (e) => {
                const f = record(e.target.files)[0];
                e.target.value = "";
                if (f) setSrc(await f.text());
              }}
            />
          </label>
          <Button size="sm" variant="ghost" disabled={!src} onClick={() => setSrc("")}>
            {c.clear}
          </Button>
        </PaneHeader>
        <textarea id="mc-in" className="code-field" dir="ltr" spellCheck={false} value={src} onChange={(e) => setSrc(e.target.value)} placeholder={t.placeholder} />
      </div>
      {err !== undefined && <ErrorText msg={fmt(t.unclosed, { n: err })} className="mt-0" />}
      <Stats className="lg:grid-cols-3">
        <Stat label={t.conflicts} value={conflicts.length} />
        <Stat label={t.resolvedN} value={conflicts.length - open} />
        <Stat label={t.left} value={open} live />
      </Stats>
      {conflicts.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setChoice(conflicts.map(() => "ours"))}>{t.allOurs}</Button>
          <Button size="sm" variant="secondary" onClick={() => setChoice(conflicts.map(() => "theirs"))}>{t.allTheirs}</Button>
          <Button size="sm" variant="secondary" onClick={() => setChoice(conflicts.map(() => "both"))}>{t.allBoth}</Button>
          <Button size="sm" variant="ghost" onClick={() => setChoice(conflicts.map(() => "none"))}>{t.reset}</Button>
        </div>
      )}
      {conflicts.map((p, i) => {
        const ch = choice[i] ?? "none";
        return (
          <div key={i} className="panel space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-text-primary">{fmt(t.conflictN, { n: i + 1, line: p.line })}</span>
              <Badge variant={ch === "none" ? "warning" : "success"}>{ch === "none" ? t.unresolved : t.resolved}</Badge>
              <div className="ms-auto flex flex-wrap gap-1.5">
                {opts.map(([v, l]) => (
                  <Button key={v} size="sm" variant={ch === v ? "primary" : "secondary"} onClick={() => pick(i, v)}>{l}</Button>
                ))}
                {p.base !== undefined && (
                  <Button size="sm" variant={ch === "base" ? "primary" : "secondary"} onClick={() => pick(i, "base")}>{t.base}</Button>
                )}
              </div>
            </div>
            <div className={p.base !== undefined ? "grid gap-3 lg:grid-cols-3" : "grid gap-3 lg:grid-cols-2"}>
              <div className="min-w-0">
                <p className="mb-1 text-xs font-medium text-text-secondary" dir="auto">{t.ours} <span className="font-mono" dir="ltr">{p.oursLabel}</span></p>
                <pre className="overflow-auto rounded-xl border border-border bg-semantic-success/10 p-3 font-mono text-[13px] leading-5" dir="ltr">{p.ours || " "}</pre>
              </div>
              {p.base !== undefined && (
                <div className="min-w-0">
                  <p className="mb-1 text-xs font-medium text-text-secondary">{t.base}</p>
                  <pre className="subpanel overflow-auto font-mono text-[13px] leading-5" dir="ltr">{p.base || " "}</pre>
                </div>
              )}
              <div className="min-w-0">
                <p className="mb-1 text-xs font-medium text-text-secondary" dir="auto">{t.theirs} <span className="font-mono" dir="ltr">{p.theirsLabel}</span></p>
                <pre className="overflow-auto rounded-xl border border-border bg-brand-primary-light/40 p-3 font-mono text-[13px] leading-5" dir="ltr">{p.theirs || " "}</pre>
              </div>
            </div>
            {ch === "custom" && (
              <textarea aria-label={t.edit} className="code-field min-h-24" dir="ltr" spellCheck={false} value={custom[i] ?? ""} onChange={(e) => setCustom((x) => x.map((v, j) => (j === i ? e.target.value : v)))} />
            )}
          </div>
        );
      })}
      {src && conflicts.length === 0 && err === undefined && <p className="panel text-sm text-text-secondary">{t.noConflicts}</p>}
      <Output value={resolved} c={c} label={open ? fmt(t.outputOpen, { n: open }) : t.output} filename="resolved.txt" rows={12} />
    </div>
  );
}
