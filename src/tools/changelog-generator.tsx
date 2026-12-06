"use client";
import { DatePicker } from "@/components/ui/DatePicker";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { Check, CopyButton, DownloadButton, Field, MoreOptions, Panel, fmt, type ToolProps } from "./kit";
import { PROSE } from "./_text/md";
import { useMarkdown } from "./_text/useMarkdown";
import { Chips, LabeledSeg, SplitLayout, SummaryLine } from "./_devdocs/ui";

type Format = "conventional" | "keepachangelog";
type Commit = { hash: string; type: string; scope: string; breaking: boolean; subject: string; conventional: boolean };

const SAMPLE = `a1b2c3d feat(auth): add password reset by email
9f8e7d6 fix(api): return 404 instead of 500 for unknown users (#142)
4c5d6e7 feat!: drop support for Node 16
3b4c5d6 perf(search): cache tokenized queries
2a3b4c5 docs: explain rate limits in the README
1a2b3c4 chore(deps): bump vitest to 2.1.0
0f1e2d3 fix: handle empty CSV uploads
e5f6a7b Merge pull request #140 from acme/feature/export
d4e5f6a feat(export): download reports as CSV
c3d4e5f refactor(db): move queries into repositories
b2c3d4e fix(security): escape HTML in user display names
a0b1c2d ci: run tests on Node 22`;

const RE = /^(\w+)(?:\(([^)]*)\))?(!)?:\s*(.+)$/;

function parse(text: string): { commits: Commit[]; skipped: number } {
  const commits: Commit[] = [];
  let skipped = 0;
  for (let line of text.split(/\r?\n/)) {
    line = line.trim().replace(/^[-*]\s+/, "");
    if (!line) continue;
    let hash = "";
    const h = /^([0-9a-f]{7,40})\s+(.*)$/i.exec(line);
    if (h) {
      hash = h[1];
      line = h[2];
    }
    line = line.replace(/^\(([^)]*)\)\s+/, ""); // decorations from git log --decorate
    if (/^Merge (pull request|branch|remote-tracking)/i.test(line)) {
      skipped++;
      continue;
    }
    const m = RE.exec(line);
    if (m) commits.push({ hash, type: m[1].toLowerCase(), scope: m[2] ?? "", breaking: Boolean(m[3]) || /BREAKING[ -]CHANGE/.test(line), subject: m[4].trim(), conventional: true });
    else commits.push({ hash, type: "other", scope: "", breaking: /BREAKING[ -]CHANGE/.test(line), subject: line, conventional: false });
  }
  return { commits, skipped };
}

const INTERNAL = new Set(["chore", "ci", "test", "build", "style"]);

function groupOf(c: Commit, f: Format): string {
  if (f === "conventional") {
    if (c.breaking) return "Breaking changes";
    return (
      { feat: "Features", fix: "Bug fixes", perf: "Performance", revert: "Reverts", docs: "Documentation", refactor: "Refactoring" } as Record<string, string>
    )[c.type] ?? "Other";
  }
  const s = c.subject.toLowerCase();
  if (c.type === "security" || c.scope === "security" || /\b(security|vulnerab|cve-|xss|csrf)/.test(s)) return "Security";
  if (/^(remove|drop|delete)\b/.test(s)) return "Removed";
  if (/^deprecate/.test(s)) return "Deprecated";
  if (c.breaking) return "Changed";
  if (c.type === "feat") return "Added";
  if (c.type === "fix") return "Fixed";
  if (["refactor", "perf", "revert"].includes(c.type)) return "Changed";
  return c.type === "docs" ? "Documentation" : "Other";
}

const ORDER: Record<Format, string[]> = {
  conventional: ["Breaking changes", "Features", "Bug fixes", "Performance", "Reverts", "Documentation", "Refactoring", "Other"],
  keepachangelog: ["Added", "Changed", "Deprecated", "Removed", "Fixed", "Security", "Documentation", "Other"],
};

export default function ChangelogGenerator({ t, c }: ToolProps) {
  const [input, setInput] = useState(SAMPLE);
  const [version, setVersion] = useState("1.4.0");
  const [prev, setPrev] = useState("1.3.2");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [repo, setRepo] = useState("https://github.com/acme/project");
  const [format, setFormat] = useState<Format>("conventional");
  const [hashes, setHashes] = useState(true);
  const [scopes, setScopes] = useState(true);
  const [internal, setInternal] = useState(false);
  const [nonConv, setNonConv] = useState(true);
  const [view, setView] = useState<"markdown" | "preview">("preview");

  const { commits, skipped } = useMemo(() => parse(input), [input]);
  const base = repo.trim().replace(/\/+$/, "").replace(/\.git$/, "");

  const { md, counts, used } = useMemo(() => {
    const groups = new Map<string, string[]>();
    let used = 0;
    for (const cm of commits) {
      if (!cm.conventional && !nonConv) continue;
      if (INTERNAL.has(cm.type) && !cm.breaking && !internal) continue;
      const g = groupOf(cm, format);
      let subj = cm.subject;
      if (base) subj = subj.replace(/\(#(\d+)\)/g, `([#$1](${base}/pull/$1))`);
      const scope = scopes && cm.scope ? `**${cm.scope}:** ` : "";
      const h = hashes && cm.hash ? ` (${base ? `[${cm.hash.slice(0, 7)}](${base}/commit/${cm.hash})` : cm.hash.slice(0, 7)})` : "";
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g)!.push(`- ${scope}${subj}${h}`);
      used++;
    }
    const v = version.trim() || "Unreleased";
    const compare = base && prev.trim() && version.trim() ? `${base}/compare/v${prev.trim().replace(/^v/, "")}...v${v.replace(/^v/, "")}` : "";
    const head =
      format === "keepachangelog"
        ? `## [${v}]${date ? ` - ${date}` : ""}`
        : `## ${compare ? `[${v}](${compare})` : v}${date ? ` (${date})` : ""}`;
    const out = [head, ""];
    for (const g of ORDER[format]) {
      const items = groups.get(g);
      if (!items?.length) continue;
      out.push(`### ${g}`, "", ...items, "");
    }
    if (format === "keepachangelog" && compare) out.push(`[${v}]: ${compare}`, "");
    const counts = Object.fromEntries([...groups].map(([k, l]) => [k, l.length]));
    return { md: out.join("\n").trimEnd() + "\n", counts, used };
  }, [commits, format, hashes, scopes, internal, nonConv, version, prev, date, base]);

  const { html } = useMarkdown(md, { newTab: true });
  const feats = (counts["Features"] ?? 0) + (counts["Added"] ?? 0);
  const fixes = (counts["Bug fixes"] ?? 0) + (counts["Fixed"] ?? 0);
  const breaking = commits.filter((x) => x.breaking).length;

  return (
    <SplitLayout
      form={
        <>
          <div className="min-w-0">
            <div className="mb-2 flex min-h-8 flex-wrap items-center justify-between gap-2">
              <label className="text-sm font-medium text-text-primary" htmlFor="cl-in">
                {t.commits}
              </label>
              <div className="flex gap-1.5">
                <Button type="button" size="sm" variant="ghost" onClick={() => setInput(SAMPLE)}>
                  {t.example}
                </Button>
                <Button type="button" size="sm" variant="ghost" disabled={!input} onClick={() => setInput("")}>
                  {c.clear}
                </Button>
              </div>
            </div>
            <textarea id="cl-in" rows={10} className="code-field" dir="ltr" spellCheck={false} value={input} onChange={(e) => setInput(e.target.value)} placeholder="a1b2c3d feat(api): add pagination" />
            <p className="mt-1 text-xs text-text-tertiary" dir="auto">
              {t.hint} <code dir="ltr" className="rounded-sm bg-surface-section px-1 font-mono">git log v1.3.2..HEAD --oneline</code>
            </p>
          </div>
          <Panel className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <Field label={t.version} htmlFor="cl-v">
                <input id="cl-v" className="field font-mono text-[13px]" dir="ltr" value={version} onChange={(e) => setVersion(e.target.value)} placeholder="1.0.0" />
              </Field>
              <Field label={t.date} htmlFor="cl-d">
                <DatePicker id="cl-d" value={date} onChange={setDate} />
              </Field>
            </div>
            <Chips label={t.format} value={format} onChange={setFormat} options={[{ value: "conventional", label: t.fmtConventional }, { value: "keepachangelog", label: "Keep a Changelog" }]} />
            <MoreOptions c={c} className="border-t border-border pt-3">
              <div className="grid w-full gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
                <Field label={t.repo} htmlFor="cl-r" hint={t.repoHint}>
                  <input id="cl-r" className="field font-mono text-[13px]" dir="ltr" value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="https://github.com/owner/repo" spellCheck={false} />
                </Field>
                <Field label={t.prev} htmlFor="cl-p">
                  <input id="cl-p" className="field font-mono text-[13px]" dir="ltr" value={prev} onChange={(e) => setPrev(e.target.value)} placeholder="0.9.0" />
                </Field>
              </div>
              <div className="flex flex-wrap gap-x-5">
                <Check label={t.hashes} v={hashes} set={setHashes} />
                <Check label={t.scopes} v={scopes} set={setScopes} />
                <Check label={t.internal} v={internal} set={setInternal} />
                <Check label={t.nonConv} v={nonConv} set={setNonConv} />
              </div>
            </MoreOptions>
          </Panel>
        </>
      }
      result={
        <>
          <SummaryLine
            items={[
              { value: `${used}/${commits.length}`, label: t.sIncluded },
              { value: feats, label: t.sFeatures },
              { value: fixes, label: t.sFixes },
              { value: breaking, label: t.sBreaking, tone: breaking ? "warning" : undefined },
            ]}
          />
          {skipped > 0 && <p className="text-xs text-text-tertiary">{fmt(t.skipped, { n: skipped })}</p>}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <LabeledSeg label={t.view} value={view} onChange={setView} options={[{ value: "markdown", label: "Markdown" }, { value: "preview", label: t.preview }]} />
              <div className="flex flex-wrap gap-1.5">
                <DownloadButton data={md} filename="CHANGELOG.md" type="text/markdown;charset=utf-8" c={c} />
                <CopyButton text={md} c={c} variant="primary" />
              </div>
            </div>
            {view === "preview" ? (
              <div className={cn(PROSE, "max-h-[70vh] overflow-auto rounded-xl border border-border bg-surface-card p-5")} dir="ltr" dangerouslySetInnerHTML={{ __html: html }} />
            ) : (
              <textarea readOnly value={md} aria-label="CHANGELOG.md" dir="ltr" spellCheck={false} className="code-field max-h-[70vh] bg-surface-section" />
            )}
            <p className="text-xs text-text-tertiary">{t.englishNote}</p>
          </div>
        </>
      }
    />
  );
}
