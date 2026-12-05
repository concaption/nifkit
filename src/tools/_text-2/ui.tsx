"use client";
// Small shared pieces for the text-2 pack.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { FolderOpen } from "@/components/icons";
import { Controls, CopyButton, DownloadButton, ErrorText, PaneHeader, fmt, type Common } from "../kit";

export type Change = { k: "add" | "del" | "chg"; path: string; a?: string; b?: string; note?: string };

/** Table of structural changes. Strings: ctPath, ctOld, ctNew, dvAdded, dvRemoved, dvChanged, dvNoDiff, ctMore ({n}). */
export function ChangeTable({ changes, t, c, max = 2000, pathLabel }: { changes: Change[]; t: Record<string, string>; c: Common; max?: number; pathLabel?: string }) {
  if (!changes.length)
    return (
      <p className="panel text-sm text-semantic-success" role="status">
        {t.dvNoDiff}
      </p>
    );
  const report = changes.map((x) => `${x.k === "add" ? "+" : x.k === "del" ? "-" : "~"} ${x.path}${x.k === "chg" ? `: ${x.a ?? ""} -> ${x.b ?? ""}` : x.k === "add" ? ` = ${x.b ?? ""}` : ` = ${x.a ?? ""}`}${x.note ? ` (${x.note})` : ""}`).join("\n");
  const label = { add: t.dvAdded, del: t.dvRemoved, chg: t.dvChanged };
  const variant = { add: "success", del: "error", chg: "warning" } as const;
  return (
    <div className="space-y-2">
      <div className="flex justify-end gap-2">
        <DownloadButton data={report} filename="changes.txt" c={c} />
        <CopyButton text={report} c={c} />
      </div>
      <div className="overflow-auto rounded-2xl border border-border bg-surface-card">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-surface-section text-start text-xs text-text-secondary">
            <tr>
              <th className="px-3 py-2 text-start font-medium" scope="col"></th>
              <th className="px-3 py-2 text-start font-medium" scope="col">{pathLabel ?? t.ctPath}</th>
              <th className="px-3 py-2 text-start font-medium" scope="col">{t.ctOld}</th>
              <th className="px-3 py-2 text-start font-medium" scope="col">{t.ctNew}</th>
            </tr>
          </thead>
          <tbody>
            {changes.slice(0, max).map((x, i) => (
              <tr key={i} className="border-t border-border align-top">
                <td className="px-3 py-2">
                  <Badge variant={variant[x.k]}>{label[x.k]}</Badge>
                </td>
                <td className="px-3 py-2 font-mono text-[12.5px] break-all" dir="ltr">
                  {x.path}
                  {x.note && <span className="block font-sans text-xs text-text-tertiary">{x.note}</span>}
                </td>
                <td className="px-3 py-2 font-mono text-[12.5px] whitespace-pre-wrap break-all text-text-secondary" dir="ltr">
                  {x.a ?? ""}
                </td>
                <td className="px-3 py-2 font-mono text-[12.5px] whitespace-pre-wrap break-all" dir="ltr">
                  {x.b ?? ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {changes.length > max && <p className="text-xs text-text-tertiary">{fmt(t.ctMore, { n: (changes.length - max).toLocaleString() })}</p>}
    </div>
  );
}

/**
 * Two-pane text tool with an info line under the output and an "open file" button. transform returns the output
 * and an optional info string; it may throw.
 */
export function Xform({
  c,
  transform,
  initial = "",
  controls,
  outName = "output.txt",
  placeholder,
  openLabel,
  inputLabel,
  outputLabel,
  accept,
}: {
  c: Common;
  transform: (s: string) => { out: string; info?: ReactNode };
  initial?: string;
  controls?: ReactNode;
  outName?: string;
  placeholder?: string;
  openLabel: string;
  inputLabel?: string;
  outputLabel?: string;
  accept?: string;
}) {
  const [input, setInput] = useState(initial);
  const [deferred, setDeferred] = useState(initial);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.length < 200_000) return setDeferred(input);
    const id = setTimeout(() => setDeferred(input), 250);
    return () => clearTimeout(id);
  }, [input]);
  let res: { out: string; info?: ReactNode } = { out: "" };
  let error: string | null = null;
  try {
    if (deferred) res = transform(deferred);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  return (
    <div className="space-y-4">
      {controls && <Controls>{controls}</Controls>}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={inputLabel ?? c.input} htmlFor="xf-in">
            <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => file.current?.click()}>
              <FolderOpen size={15} aria-hidden="true" />
              {openLabel}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={!input} onClick={() => setInput("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="xf-in" className="code-field" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} dir="auto" placeholder={placeholder} />
          <input
            ref={file}
            type="file"
            hidden
            accept={accept ?? ".txt,.csv,.tsv,.log,.md,.json,.sql,text/*"}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) setInput(await f.text());
            }}
          />
        </div>
        <div className="min-w-0">
          <PaneHeader label={outputLabel ?? c.output}>
            <DownloadButton data={res.out} filename={outName} c={c} />
            <CopyButton text={res.out} c={c} />
          </PaneHeader>
          <textarea className="code-field bg-surface-section" value={res.out} readOnly spellCheck={false} dir="auto" aria-label={outputLabel ?? c.output} />
          {res.info && !error && (
            <p className="mt-2 text-xs text-text-tertiary" aria-live="polite">
              {res.info}
            </p>
          )}
          <ErrorText msg={error} />
        </div>
      </div>
    </div>
  );
}

/** Split a pasted list into items by lines. */
export function lines(s: string) {
  return s.split(/\r\n|\r|\n/);
}
