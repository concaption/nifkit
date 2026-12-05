"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Check, CopyButton, MoreOptions, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DEFAULT_TYPES, lint, splitBatch, type Issue, type LintOpts, type LintResult } from "./_utilities-3/commitlint";
import { CodeArea } from "./_utilities-3/ui";

const SINGLE = `feat(Auth): Added refresh tokens.
Tokens now renew five minutes before they expire, so users stay signed in.

Closes #142`;
const BATCH = `a1b2c3d feat(api): add cursor pagination
e4f5a6b Fix crash when cart is empty
9c8d7e6 docs: update install steps
1f2e3d4 refactor!: rename config keys
5a6b7c8 chore(deps): bump vite to 5.4
Merge branch 'main' into feature/search`;

const BUMP_BADGE = { major: "error", minor: "brand", patch: "info", none: "default" } as const;

function IssueList({ issues, t }: { issues: Issue[]; t: Record<string, string> }) {
  if (!issues.length) return null;
  return (
    <ul className="space-y-1.5">
      {issues.map((i, k) => (
        <li key={k} className="flex items-start gap-2 text-sm">
          <Badge variant={i.level === "error" ? "error" : "warning"}>{i.level === "error" ? t.error : t.warning}</Badge>
          <span className="min-w-0 flex-1 text-text-secondary">{fmt(t[`r_${i.rule}`], { ...i.vars, kind: i.vars?.kind ? t[`case_${i.vars.kind}`] : "" })}</span>
        </li>
      ))}
    </ul>
  );
}

function Verdict({ r, t }: { r: LintResult; t: Record<string, string> }) {
  if (r.ignored) return <Badge variant="default">{t[`ig_${r.ignored}`]}</Badge>;
  const errors = r.issues.filter((i) => i.level === "error").length;
  return errors ? <Badge variant="error">{fmt(t.errors, { n: errors })}</Badge> : <Badge variant="success">{t.valid}</Badge>;
}

export default function ConventionalCommitLinter({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"single" | "batch">("single");
  const [single, setSingle] = useState(SINGLE);
  const [batch, setBatch] = useState(BATCH);
  const [typesText, setTypesText] = useState(DEFAULT_TYPES.join(", "));
  const [scopesText, setScopesText] = useState("");
  const [headerMax, setHeaderMax] = useState<number | null>(100);
  const [bodyMax, setBodyMax] = useState<number | null>(100);
  const [requireScope, setRequireScope] = useState(false);

  const opts: LintOpts = useMemo(
    () => ({
      types: typesText.split(/[\s,]+/).map((x) => x.trim().toLowerCase()).filter(Boolean),
      scopes: scopesText.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean),
      headerMax: headerMax ?? 100,
      bodyMax: bodyMax ?? 100,
      requireScope,
    }),
    [typesText, scopesText, headerMax, bodyMax, requireScope],
  );

  const one = useMemo(() => (single.trim() ? lint(single, opts) : null), [single, opts]);
  const many = useMemo(() => splitBatch(batch).map((h) => lint(h, opts)), [batch, opts]);
  const summary = useMemo(() => {
    const checked = many.filter((r) => !r.ignored);
    const bad = checked.filter((r) => r.issues.some((i) => i.level === "error")).length;
    const order = ["none", "patch", "minor", "major"] as const;
    const bump = checked.reduce<(typeof order)[number]>((acc, r) => (order.indexOf(r.bump) > order.indexOf(acc) ? r.bump : acc), "none");
    return { total: many.length, checked: checked.length, bad, bump };
  }, [many]);

  const fixedMessage = one?.suggestion ? [one.suggestion, ...single.replace(/\r\n/g, "\n").split("\n").slice(1)].join("\n") : "";

  return (
    <div className="space-y-4">
      <Segmented
        label={t.mode}
        value={mode}
        onChange={setMode}
        options={[
          { value: "single", label: t.m_single },
          { value: "batch", label: t.m_batch },
        ]}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          {mode === "single" ? (
            <CodeArea
              id="cc-single"
              label={t.message}
              value={single}
              onChange={setSingle}
              rows={9}
              placeholder="feat(scope): describe the change"
              actions={
                <Button size="sm" variant="ghost" onClick={() => setSingle("")}>
                  {c.clear}
                </Button>
              }
            />
          ) : (
            <CodeArea
              id="cc-batch"
              label={t.headers}
              value={batch}
              onChange={setBatch}
              rows={9}
              placeholder="git log --oneline -n 50"
              actions={
                <Button size="sm" variant="ghost" onClick={() => setBatch("")}>
                  {c.clear}
                </Button>
              }
            />
          )}
          <p className="text-xs text-text-tertiary">{mode === "single" ? t.singleHint : t.batchHint}</p>
          <MoreOptions c={c}>
            <div className="space-y-3">
              <p className="text-sm font-medium text-text-primary">{t.rules}</p>
              <Input label={t.types} dir="ltr" value={typesText} onChange={(e) => setTypesText(e.target.value)} />
              <Input label={t.scopes} dir="ltr" value={scopesText} placeholder="api, auth, ui" onChange={(e) => setScopesText(e.target.value)} />
              <div className="grid gap-3 sm:grid-cols-2">
                <NumberField label={t.headerMax} value={headerMax} onChange={setHeaderMax} min={20} max={200} />
                <NumberField label={t.bodyMax} value={bodyMax} onChange={setBodyMax} min={40} max={500} />
              </div>
              <Check label={t.requireScope} v={requireScope} set={setRequireScope} />
              <Button size="sm" variant="ghost" onClick={() => setTypesText(DEFAULT_TYPES.join(", "))}>
                {t.resetTypes}
              </Button>
            </div>
          </MoreOptions>
        </div>

        <div className="space-y-3" aria-live="polite">
          {mode === "single" && one && (
            <div className="panel space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Verdict r={one} t={t} />
                {!one.ignored && one.parsed && <Badge variant={BUMP_BADGE[one.bump]}>{t[`bump_${one.bump}`]}</Badge>}
                <span className="text-xs text-text-tertiary">{fmt(t.headerLength, { len: one.header.length, max: opts.headerMax })}</span>
              </div>
              {one.parsed && (
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
                  <dt className="text-text-tertiary">{t.type}</dt>
                  <dd dir="ltr" className="text-start font-mono text-text-primary">{one.parsed.type}</dd>
                  <dt className="text-text-tertiary">{t.scope}</dt>
                  <dd dir="ltr" className="text-start font-mono text-text-primary">{one.parsed.scope || "-"}</dd>
                  <dt className="text-text-tertiary">{t.subject}</dt>
                  <dd dir="ltr" className="text-start font-mono text-text-primary break-words">{one.parsed.subject}</dd>
                  <dt className="text-text-tertiary">{t.breaking}</dt>
                  <dd className="text-text-primary">{one.parsed.breaking ? t.yes : t.no}</dd>
                  {one.parsed.footers.length > 0 && (
                    <>
                      <dt className="text-text-tertiary">{t.footers}</dt>
                      <dd dir="ltr" className="text-start font-mono text-text-primary break-words">{one.parsed.footers.map((f) => f.token).join(", ")}</dd>
                    </>
                  )}
                </dl>
              )}
              <IssueList issues={one.issues} t={t} />
              {one.ignored && <p className="text-sm text-text-secondary">{t.ignoredNote}</p>}
              {one.suggestion && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-text-primary">{t.suggestion}</span>
                    <div className="flex gap-2">
                      <CopyButton c={c} text={fixedMessage} />
                      <Button size="sm" variant="secondary" onClick={() => setSingle(fixedMessage)}>
                        {t.apply}
                      </Button>
                    </div>
                  </div>
                  <pre dir="ltr" className="overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-surface-section px-3 py-2 text-start font-mono text-[13px] text-text-primary">
                    {one.suggestion}
                  </pre>
                  <p className="text-xs text-text-tertiary">{t.suggestionNote}</p>
                </div>
              )}
            </div>
          )}

          {mode === "batch" && (
            <>
              <Stats>
                <Stat label={t.statTotal} value={String(summary.total)} />
                <Stat label={t.statFailing} value={String(summary.bad)} hint={fmt(t.statChecked, { n: summary.checked })} />
                <Stat label={t.statBump} value={t[`bump_${summary.bump}`]} />
              </Stats>
              <ol className="space-y-2">
                {many.map((r, i) => (
                  <li key={i} className="panel space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Verdict r={r} t={t} />
                      {!r.ignored && r.parsed && r.bump !== "none" && <Badge variant={BUMP_BADGE[r.bump]}>{t[`bump_${r.bump}`]}</Badge>}
                    </div>
                    <p dir="ltr" className="break-words text-start font-mono text-[13px] text-text-primary">{r.header}</p>
                    <IssueList issues={r.issues} t={t} />
                    {r.suggestion && (
                      <div className="flex items-start gap-2">
                        <p dir="ltr" className="min-w-0 flex-1 break-words rounded-lg bg-surface-section px-2.5 py-1.5 text-start font-mono text-[13px] text-text-primary">{r.suggestion}</p>
                        <CopyButton c={c} text={r.suggestion} />
                      </div>
                    )}
                  </li>
                ))}
              </ol>
              {!many.length && <p className="text-sm text-text-tertiary">{t.empty}</p>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
