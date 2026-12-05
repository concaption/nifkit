"use client";
// Layout pieces shared by pack developer-2 (on top of ../kit).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Plus, Trash2, Upload } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Tabs } from "@/components/ui/Tabs";
import { cn } from "@/lib/utils";
import { Controls, CopyButton, DownloadButton, ErrorText, Field, PaneHeader, Segmented, type Common } from "../kit";
import { METHODS, emptyKV, jsonBody, type AuthType, type BodyType, type KV, type Req } from "./request";

/** Debounce big inputs so typing stays smooth. */
export function useDeferred<T>(value: T, big: boolean) {
  const [v, setV] = useState(value);
  useEffect(() => {
    if (!big) return setV(value);
    const id = setTimeout(() => setV(value), 250);
    return () => clearTimeout(id);
  }, [value, big]);
  return v;
}

/** Input pane + output pane, controlled from outside. */
export function TwoPane({
  c,
  input,
  setInput,
  output,
  inputLabel,
  outputLabel,
  placeholder,
  outName = "output.txt",
  error,
  controls,
  below,
  ltr,
  minH = "min-h-72",
  example,
  file,
}: {
  c: Common;
  input: string;
  setInput: (s: string) => void;
  output: string;
  inputLabel?: string;
  outputLabel?: string;
  placeholder?: string;
  outName?: string;
  error?: string | null;
  controls?: ReactNode;
  below?: ReactNode;
  ltr?: "in" | "out" | "both";
  minH?: string;
  /** Shown instead of Clear when the input is empty: refills a sample. */
  example?: { label: string; value: string };
  /** Adds an "Open file" button to the input header and accepts files dropped on the input. */
  file?: { label: string; accept: string; onFile: (f: File) => void };
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const dirIn = ltr === "in" || ltr === "both" ? "ltr" : "auto";
  const dirOut = ltr === "out" || ltr === "both" ? "ltr" : "auto";
  return (
    <div className="space-y-4">
      {controls && <Controls>{controls}</Controls>}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={inputLabel ?? c.input}>
            {file && (
              <>
                <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => fileRef.current?.click()}>
                  <Upload size={14} aria-hidden="true" />
                  {file.label}
                </Button>
                <input
                  ref={fileRef}
                  type="file"
                  hidden
                  accept={file.accept}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) file.onFile(f);
                    e.target.value = "";
                  }}
                />
              </>
            )}
            {!input && example ? (
              <Button type="button" size="sm" variant="secondary" onClick={() => setInput(example.value)}>
                {example.label}
              </Button>
            ) : (
              <Button type="button" size="sm" variant="ghost" disabled={!input} onClick={() => setInput("")}>
                {c.clear}
              </Button>
            )}
          </PaneHeader>
          <textarea
            className={cn("code-field", minH, over && "border-brand-primary bg-brand-primary-light/40")}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            spellCheck={false}
            dir={dirIn}
            placeholder={placeholder}
            aria-label={inputLabel ?? c.input}
            onDragOver={file ? (e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } } : undefined}
            onDragLeave={file ? () => setOver(false) : undefined}
            onDrop={
              file
                ? (e) => {
                    const f = e.dataTransfer.files?.[0];
                    setOver(false);
                    if (f) {
                      e.preventDefault();
                      file.onFile(f);
                    }
                  }
                : undefined
            }
          />
        </div>
        <div className="min-w-0">
          <PaneHeader label={outputLabel ?? c.output}>
            <DownloadButton data={output} filename={outName} c={c} />
            <CopyButton text={output} c={c} />
          </PaneHeader>
          <textarea className={cn("code-field bg-surface-section", minH)} value={output} readOnly spellCheck={false} dir={dirOut} aria-label={outputLabel ?? c.output} />
          <ErrorText msg={error} />
        </div>
      </div>
      {below}
    </div>
  );
}

/** Editable key/value rows with an on/off box per row. */
export function KVEditor({ rows, set, t, keyPlaceholder, valuePlaceholder }: { rows: KV[]; set: (r: KV[]) => void; t: Record<string, string>; keyPlaceholder?: string; valuePlaceholder?: string }) {
  const upd = (i: number, p: Partial<KV>) => set(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-2">
          <Checkbox checked={r.on} onChange={(on) => upd(i, { on })} aria-label={t.enabled} />
          <input className="field min-w-0 flex-1 font-mono text-[13px]" dir="ltr" value={r.key} placeholder={keyPlaceholder ?? t.key} aria-label={t.key} onChange={(e) => upd(i, { key: e.target.value })} spellCheck={false} />
          <input className="field min-w-0 flex-[1.4] font-mono text-[13px]" dir="ltr" value={r.value} placeholder={valuePlaceholder ?? t.value} aria-label={t.value} onChange={(e) => upd(i, { value: e.target.value })} spellCheck={false} />
          <IconButton label={t.removeRow} variant="danger" onClick={() => set(rows.length > 1 ? rows.filter((_, j) => j !== i) : [emptyKV()])}>
            <Trash2 size={15} aria-hidden="true" />
          </IconButton>
        </div>
      ))}
      <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => set([...rows, emptyKV()])}>
        <Plus size={15} aria-hidden="true" />
        {t.addRow}
      </Button>
    </div>
  );
}

/** Method + URL + tabs for params, headers, body and auth. */
export function RequestForm({ req, set, t, extra, onSubmit }: { req: Req; set: (r: Req) => void; t: Record<string, string>; extra?: ReactNode; onSubmit?: () => void }) {
  // Open the tab that already has content: the body for POST-like requests, else the query rows.
  const [tab, setTab] = useState<string>(() => (req.bodyType !== "none" && !["GET", "HEAD"].includes(req.method) ? "body" : "params"));
  const p = (x: Partial<Req>) => set({ ...req, ...x });
  const count = (l: KV[]) => l.filter((x) => x.on && x.key.trim()).length || undefined;
  const bodyless = ["GET", "HEAD"].includes(req.method);
  const badJson = req.bodyType === "json" && req.body.trim() !== "" && jsonBody(req) === undefined;
  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-32">
          <Select label={t.method} options={METHODS.map((m) => ({ value: m, label: m }))} value={req.method} onChange={(method) => p({ method })} />
        </div>
        <Field label={t.url} className="min-w-[14rem] flex-1">
          <input className="field font-mono text-[13px]" dir="ltr" value={req.url} onChange={(e) => p({ url: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter" && onSubmit) { e.preventDefault(); onSubmit(); } }} placeholder="https://api.example.com/path" spellCheck={false} />
        </Field>
        {extra}
      </Controls>
      <div className="panel space-y-4">
        <Tabs
          activeTab={tab}
          onChange={setTab}
          tabs={[
            { id: "params", label: t.params, count: count(req.query) },
            { id: "headers", label: t.headers, count: count(req.headers) },
            { id: "body", label: t.body },
            { id: "auth", label: t.auth },
          ]}
        />
        {tab === "params" && <KVEditor rows={req.query.length ? req.query : [emptyKV()]} set={(query) => p({ query })} t={t} />}
        {tab === "headers" && <KVEditor rows={req.headers.length ? req.headers : [emptyKV()]} set={(headers) => p({ headers })} t={t} keyPlaceholder="Content-Type" />}
        {tab === "body" && (
          <div className="space-y-3">
            <Segmented<BodyType>
              label={t.body}
              value={req.bodyType}
              onChange={(bodyType) => p({ bodyType })}
              options={[
                { value: "none", label: t.bodyNone },
                { value: "json", label: "JSON" },
                { value: "text", label: t.bodyText },
                { value: "form", label: t.bodyForm },
                { value: "multipart", label: t.bodyMultipart },
              ]}
            />
            {bodyless && req.bodyType !== "none" && <p className="text-xs text-semantic-warning">{t.noBodyForMethod}</p>}
            {(req.bodyType === "json" || req.bodyType === "text") && (
              <>
                <textarea className="code-field min-h-40" dir="ltr" value={req.body} onChange={(e) => p({ body: e.target.value })} spellCheck={false} aria-label={t.body} />
                {badJson && <p className="text-xs text-semantic-warning">{t.invalidJson}</p>}
              </>
            )}
            {(req.bodyType === "form" || req.bodyType === "multipart") && <KVEditor rows={req.form.length ? req.form : [emptyKV()]} set={(form) => p({ form })} t={t} />}
          </div>
        )}
        {tab === "auth" && (
          <div className="space-y-3">
            <Segmented<AuthType>
              label={t.auth}
              value={req.auth}
              onChange={(auth) => p({ auth })}
              options={[
                { value: "none", label: t.authNone },
                { value: "bearer", label: t.authBearer },
                { value: "basic", label: t.authBasic },
              ]}
            />
            {req.auth === "bearer" && (
              <Field label={t.token}>
                <input className="field font-mono text-[13px]" dir="ltr" value={req.token} onChange={(e) => p({ token: e.target.value })} spellCheck={false} />
              </Field>
            )}
            {req.auth === "basic" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t.username}>
                  <input className="field" dir="ltr" value={req.user} onChange={(e) => p({ user: e.target.value })} spellCheck={false} autoComplete="off" />
                </Field>
                <Field label={t.password}>
                  <input className="field" dir="ltr" type="password" value={req.pass} onChange={(e) => p({ pass: e.target.value })} autoComplete="new-password" />
                </Field>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** Generated code with copy/download. */
export function CodeOut({ code, c, label, filename }: { code: string; c: Common; label?: string; filename: string }) {
  return (
    <div className="min-w-0">
      <PaneHeader label={label ?? c.output}>
        <DownloadButton data={code} filename={filename} c={c} />
        <CopyButton text={code} c={c} />
      </PaneHeader>
      <pre dir="ltr" className="max-h-[32rem] overflow-auto whitespace-pre rounded-xl border border-border bg-surface-section p-4 font-mono text-[13px] leading-5 text-text-primary">
        {code}
      </pre>
    </div>
  );
}

/** Simple scrollable table on the card surface. */
export function Table({ head, rows, className, mono }: { head: ReactNode[]; rows: ReactNode[][]; className?: string; mono?: boolean }) {
  return (
    <div className={cn("overflow-auto rounded-xl border border-border bg-surface-card", className)}>
      <table className="w-full border-collapse text-[13px]">
        <thead className="sticky top-0 bg-surface-section text-text-secondary">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="whitespace-nowrap px-3 py-2 text-start font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={cn(mono && "font-mono")}>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-border align-top">
              {r.map((cell, j) => (
                <td key={j} className="px-3 py-1.5 text-text-primary">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** /pattern/flags input. */
export function RegexBar({ pattern, setPattern, flags, setFlags, t }: { pattern: string; setPattern: (s: string) => void; flags: string; setFlags: (s: string) => void; t: Record<string, string> }) {
  return (
    <div className="min-w-[14rem] flex-1">
      <span className="label">{t.pattern}</span>
      <div dir="ltr" className="flex items-center rounded-xl border border-border bg-surface-card font-mono shadow-xs transition-[border-color,box-shadow] focus-within:border-brand-primary focus-within:shadow-focus hover:border-border-hover">
        <span className="ps-3 text-text-tertiary">/</span>
        <input className="min-w-0 flex-1 bg-transparent px-1 py-2.5 text-[13px] text-text-primary outline-none" value={pattern} onChange={(e) => setPattern(e.target.value)} aria-label={t.pattern} spellCheck={false} />
        <span className="text-text-tertiary">/</span>
        <input className="w-16 bg-transparent px-1 py-2.5 pe-3 text-[13px] text-text-primary outline-none" value={flags} onChange={(e) => setFlags(e.target.value.replace(/[^dgimsuyv]/g, "").replace(/(.)(?=.*\1)/g, ""))} aria-label={t.flags} />
      </div>
    </div>
  );
}

/** Build a RegExp or return the error message. */
export function makeRegex(pattern: string, flags: string): RegExp | string {
  try {
    return new RegExp(pattern, flags);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** Search box + list filter chips used by the reference tools. */
export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-9 items-center rounded-lg border px-3 text-[13px] transition-colors focus-visible:shadow-focus focus-visible:outline-none",
        on ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
      )}
    >
      {children}
    </button>
  );
}

/** Name (or null) of each capture group, in order, read from the pattern source. */
export function groupNames(src: string): (string | null)[] {
  const out: (string | null)[] = [];
  let inClass = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === "\\") {
      i++;
      continue;
    }
    if (inClass) {
      if (ch === "]") inClass = false;
      continue;
    }
    if (ch === "[") inClass = true;
    else if (ch === "(") {
      if (src[i + 1] !== "?") out.push(null);
      else if (src[i + 2] === "<" && src[i + 3] !== "=" && src[i + 3] !== "!") {
        const end = src.indexOf(">", i);
        out.push(src.slice(i + 3, end));
      }
    }
  }
  return out;
}

/** Request form on the left, generated code pinned on the right (stacked on phones). */
export function GenLayout({ form, code }: { form: ReactNode; code: ReactNode }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <div className="min-w-0 space-y-4">{form}</div>
      <div className="min-w-0 lg:sticky lg:top-20">{code}</div>
    </div>
  );
}
