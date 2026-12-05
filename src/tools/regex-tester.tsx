"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Spinner";
import { Check, CopyButton, ErrorText, PaneHeader, Segmented, fmt, type ToolProps } from "./kit";
import { Highlight, groupNames } from "./_developer/Highlight";
import { Table, td } from "./_developer/ui";
import { useRegex } from "./_developer/useRegex";

const FLAGS = [
  ["g", "flagG"],
  ["i", "flagI"],
  ["m", "flagM"],
  ["s", "flagS"],
  ["u", "flagU"],
  ["y", "flagY"],
] as const;

export default function RegexTester({ t, c }: ToolProps) {
  const [pat, setPat] = useState("\\b(?<user>[\\w.+-]+)@(?<domain>[\\w-]+\\.[\\w.]+)\\b");
  const [flags, setFlags] = useState("g");
  const [text, setText] = useState("Contact anna@example.com or bob.smith@test.co.uk for details.\nSupport: help@site.org");
  const [view, setView] = useState<"match" | "replace">("match");
  const [repl, setRepl] = useState("$<user> at $<domain>");
  const r = useRegex(pat, flags, text, view === "replace" ? repl : null);

  const toggle = (f: string) => setFlags((x) => (x.includes(f) ? x.replace(f, "") : x + f));
  const hasGroups = r.matches.some((m) => m.groups.length > 0);
  const names = groupNames(pat);
  const literal = `/${pat.replace(/\//g, "\\/")}/${flags}`;

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <div className="flex min-w-0 items-center rounded-xl border border-border bg-surface-card font-mono shadow-xs focus-within:border-brand-primary focus-within:shadow-focus" dir="ltr">
          <span className="ps-3 text-text-muted">/</span>
          <input className="min-w-0 flex-1 bg-transparent px-1 py-2.5 text-sm text-text-primary outline-none" value={pat} onChange={(e) => setPat(e.target.value)} aria-label={t.pattern} spellCheck={false} placeholder={t.patternPlaceholder} />
          <span className="text-text-muted">/</span>
          <input className="w-16 bg-transparent px-1 py-2.5 text-sm text-text-primary outline-none" value={flags} onChange={(e) => setFlags([...new Set(e.target.value.replace(/[^dgimsuyv]/g, ""))].join(""))} aria-label={t.flags} />
          <CopyButton text={literal} c={c} variant="ghost" className="me-1" />
        </div>
        <div className="flex flex-wrap gap-x-4">
          {FLAGS.map(([f, k]) => (
            <Check key={f} label={<span><code className="font-mono">{f}</code> <span className="text-text-secondary">{t[k]}</span></span>} v={flags.includes(f)} set={() => toggle(f)} />
          ))}
        </div>
        <ErrorText msg={r.error ? fmt(t.badPattern, { msg: r.error }) : r.timedOut ? t.timeout : null} />
      </div>

      <Segmented value={view} onChange={setView} label={t.mode} options={[{ value: "match", label: t.matchMode }, { value: "replace", label: t.replaceMode }]} />
      {view === "replace" && (
        <div className="panel">
          <Input label={t.replacement} value={repl} onChange={(e) => setRepl(e.target.value)} dir="ltr" className="font-mono" />
          <p className="mt-1 text-xs text-text-tertiary">{t.replaceHint}</p>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.testString} htmlFor="rx-text" />
          <textarea id="rx-text" className="code-field min-h-64" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} dir="auto" />
        </div>
        <div className="min-w-0">
          <PaneHeader label={view === "replace" ? t.result : fmt(t.matchCount, { n: r.total })}>
            {r.busy && <Spinner size="sm" />}
            {view === "replace" && <CopyButton text={r.replaced ?? ""} c={c} />}
          </PaneHeader>
          <div className="code-field min-h-64 overflow-auto whitespace-pre-wrap break-words bg-surface-section" dir="auto" aria-live="polite">
            {view === "replace" ? r.replaced ?? text : <Highlight text={text} matches={r.matches} />}
          </div>
        </div>
      </div>

      {r.matches.length > 0 && (
        <Table head={["#", t.match, t.position, ...(hasGroups ? [t.groups] : [])]}>
          {r.matches.slice(0, 200).map((m, i) => (
            <tr key={i}>
              <td className={`${td} text-text-tertiary`}>{i + 1}</td>
              <td className={`${td} break-all font-mono`} dir="ltr">
                {m.text || <span className="text-text-muted">{t.empty}</span>}
              </td>
              <td className={`${td} whitespace-nowrap font-mono text-text-secondary`}>
                {m.index}-{m.end}
              </td>
              {hasGroups && (
                <td className={td}>
                  <div className="flex flex-wrap gap-1">
                    {m.groups.map((g, j) => {
                      const name = names[j];
                      return (
                        <Badge key={j} variant={g === undefined ? "default" : "brand"}>
                          <span className="font-mono" dir="ltr">
                            {name ? `${name}` : `$${j + 1}`}: {g ?? "∅"}
                          </span>
                        </Badge>
                      );
                    })}
                  </div>
                </td>
              )}
            </tr>
          ))}
        </Table>
      )}
      {r.total > 200 && <p className="text-xs text-text-tertiary">{fmt(t.moreMatches, { n: r.total - 200 })}</p>}
    </div>
  );
}
