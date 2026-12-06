"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Check, Controls, CopyButton, ErrorText, fmt, PaneHeader, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { compileGitignore, compileGlob, testGitignore, testGlob, type Rule } from "./_explain/glob";

const GLOB = `src/**/*.{ts,tsx}
!**/*.test.ts
docs/*.md`;
const GIT = `# build output
/dist
node_modules/
*.log
!important.log
.env*
!.env.example
coverage/**
docs/**/draft-*.md`;
const PATHS = `src/index.ts
src/app/page.tsx
src/lib/util.test.ts
src/styles/main.css
docs/README.md
docs/guide/draft-intro.md
dist/bundle.js
node_modules/react/index.js
logs/server.log
important.log
.env
.env.local
.env.example
coverage/lcov.info
README.md`;

export default function GlobTester({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"glob" | "gitignore">("glob");
  const [patterns, setPatterns] = useState(GLOB);
  const [paths, setPaths] = useState(PATHS);
  const [dot, setDot] = useState(false);
  const [nocase, setNocase] = useState(false);
  const [base, setBase] = useState(false);
  const [filter, setFilter] = useState<"all" | "yes" | "no">("all");
  const dp = useDeferredValue(patterns),
    dl = useDeferredValue(paths);
  const res = useMemo(() => {
    const rules: Rule[] = [];
    dp.split(/\r?\n/).forEach((l, i) => {
      const r = mode === "glob" ? compileGlob(l, i + 1, { dot, nocase, base }) : compileGitignore(l, i + 1, nocase);
      if (r) rules.push(r);
    });
    const list = dl
      .split(/\r?\n/)
      .map((x) => x.trim().replace(/\\/g, "/").replace(/^\.\//, ""))
      .filter(Boolean);
    const set = new Set(list);
    const isDir = (p: string) => p.endsWith("/") || list.some((q) => q !== p && q.startsWith(p.replace(/\/$/, "") + "/"));
    const rows = list.map((p) => {
      const clean = p.replace(/\/$/, "");
      const v = mode === "glob" ? testGlob(clean, rules) : testGitignore(clean, isDir(p), rules);
      return { path: p, ...v };
    });
    return { rules, rows, dupes: list.length - set.size };
  }, [dp, dl, mode, dot, nocase, base]);
  const yes = res.rows.filter((r) => r.match);
  const shown = filter === "all" ? res.rows : res.rows.filter((r) => (filter === "yes" ? r.match : !r.match));
  const invalid = res.rules.filter((r) => r.invalid);
  const yesLabel = mode === "glob" ? t.matched : t.ignored;
  const noLabel = mode === "glob" ? t.notMatched : t.kept;
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.mode}
          value={mode}
          onChange={(m) => {
            setMode(m);
            setPatterns(m === "glob" ? GLOB : GIT);
          }}
          options={[
            { value: "glob", label: t.glob },
            { value: "gitignore", label: ".gitignore" },
          ]}
        />
        {mode === "glob" && <Check label={t.dot} v={dot} set={setDot} />}
        {mode === "glob" && <Check label={t.base} v={base} set={setBase} />}
        <Check label={t.nocase} v={nocase} set={setNocase} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={mode === "glob" ? t.patterns : t.gitignoreRules} htmlFor="gl-p" />
          <textarea id="gl-p" className="code-field" dir="ltr" spellCheck={false} value={patterns} onChange={(e) => setPatterns(e.target.value)} />
          <p className="mt-1 text-xs text-text-tertiary">{mode === "glob" ? t.globHelp : t.gitHelp}</p>
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.paths} htmlFor="gl-l" />
          <textarea id="gl-l" className="code-field" dir="ltr" spellCheck={false} value={paths} onChange={(e) => setPaths(e.target.value)} placeholder="src/index.ts" />
          <p className="mt-1 text-xs text-text-tertiary">{t.pathsHelp}</p>
        </div>
      </div>
      {invalid.map((r) => (
        <ErrorText key={r.line} msg={fmt(t.invalid, { line: r.line, p: r.raw })} className="mt-0" />
      ))}
      <Stats className="lg:grid-cols-3">
        <Stat label={t.paths} value={res.rows.length} />
        <Stat label={yesLabel} value={yes.length} />
        <Stat label={noLabel} value={res.rows.length - yes.length} />
      </Stats>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented label={t.show} value={filter} onChange={setFilter} options={[{ value: "all", label: t.all }, { value: "yes", label: yesLabel }, { value: "no", label: noLabel }]} />
        <div className="ms-auto">
          <CopyButton text={shown.map((r) => r.path).join("\n")} c={c} />
        </div>
      </div>
      <div className="overflow-auto rounded-2xl border border-border bg-surface-card shadow-card">
        <table className="w-full min-w-[520px] text-sm">
          <thead className="bg-surface-section text-xs text-text-secondary">
            <tr>
              <th scope="col" className="px-3 py-2 text-start font-medium">{t.path}</th>
              <th scope="col" className="px-3 py-2 text-start font-medium">{t.result}</th>
              <th scope="col" className="px-3 py-2 text-start font-medium">{t.decidedBy}</th>
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, 3000).map((r, i) => (
              <tr key={i} className="border-t border-border">
                <td className="px-3 py-1.5 font-mono text-[13px] break-all" dir="ltr">{r.path}</td>
                <td className="px-3 py-1.5"><Badge variant={r.match ? "success" : "default"}>{r.match ? yesLabel : noLabel}</Badge></td>
                <td className="px-3 py-1.5 text-xs text-text-secondary">
                  {r.by ? (
                    <>
                      <code className="font-mono" dir="ltr">{r.by.raw}</code> <span className="text-text-tertiary">{fmt(t.lineN, { n: r.by.line })}</span>
                      {r.viaDir && <span className="block text-text-tertiary">{fmt(t.viaDir, { dir: r.viaDir })}</span>}
                    </>
                  ) : (
                    <span className="text-text-tertiary">{t.noRule}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
