"use client";
// The request body: none, JSON, raw text/XML/HTML/JS, urlencoded, multipart form, binary file or GraphQL.
import { useMemo, useRef } from "react";
import { Upload, Wand2, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { formatBytes } from "../kit";
import { CodeArea } from "./CodeArea";
import type { VarLookup } from "./cmx";
import { KvTable } from "./KvTable";
import { noBodyMethod } from "./prepare";
import type { Body, BodyMode, RawLang } from "./types";
import { prettyMarkup } from "./format";

function jsonError(s: string, vars: boolean): string | null {
  if (!s.trim()) return null;
  // Variables inside strings are fine; bare {{n}} placeholders are replaced by 0 just for the check.
  const probe = vars ? s.replace(/"(?:[^"\\]|\\.)*"|\{\{[^{}]+\}\}/g, (m) => (m.startsWith('"') ? m : "0")) : s;
  try {
    JSON.parse(probe);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

export function BodyEditor({ body, method, onChange, t, vars, varsKey }: { body: Body; method: string; onChange: (b: Body) => void; t: Record<string, string>; vars: VarLookup; varsKey: string }) {
  const set = (p: Partial<Body>) => onChange({ ...body, ...p });
  const file = useRef<HTMLInputElement>(null);
  const labels = { unresolved: t.varUnresolved, secret: t.secretValue };
  const jsonErr = useMemo(() => (body.mode === "json" ? jsonError(body.json, true) : null), [body.mode, body.json]);
  const gqlErr = useMemo(() => (body.mode === "graphql" ? jsonError(body.gqlVars, true) : null), [body.mode, body.gqlVars]);

  const modes: { id: BodyMode; label: string }[] = [
    { id: "none", label: t.bodyNone },
    { id: "json", label: "JSON" },
    { id: "raw", label: t.bodyRaw },
    { id: "urlencoded", label: "x-www-form-urlencoded" },
    { id: "formdata", label: "form-data" },
    { id: "binary", label: t.bodyBinary },
    { id: "graphql", label: "GraphQL" },
  ];

  const format = () => {
    if (body.mode === "json") {
      try {
        set({ json: JSON.stringify(JSON.parse(body.json), null, 2) });
      } catch {}
    } else if (body.mode === "raw" && (body.rawLang === "xml" || body.rawLang === "html")) set({ raw: prettyMarkup(body.raw, body.rawLang === "html") });
    else if (body.mode === "graphql") {
      try {
        set({ gqlVars: JSON.stringify(JSON.parse(body.gqlVars), null, 2) });
      } catch {}
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div role="radiogroup" aria-label={t.bodyType} className="flex flex-wrap items-center gap-1">
        {modes.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={body.mode === m.id}
            onClick={() => set({ mode: m.id })}
            className={cn("rounded-lg px-2.5 py-1 text-xs font-medium transition-colors", body.mode === m.id ? "bg-brand-primary-light text-text-primary" : "text-text-secondary hover:bg-surface-section hover:text-text-primary")}
          >
            {m.label}
          </button>
        ))}
        {(body.mode === "json" || body.mode === "graphql" || (body.mode === "raw" && (body.rawLang === "xml" || body.rawLang === "html"))) && (
          <Button size="sm" variant="ghost" className="ms-auto gap-1.5" onClick={format}>
            <Wand2 size={14} aria-hidden="true" />
            {t.format}
          </Button>
        )}
      </div>
      {body.mode !== "none" && noBodyMethod(method) && <p className="text-xs text-semantic-warning">{t.bodyGetWarn}</p>}
      {body.mode === "none" && <p className="text-sm text-text-tertiary">{t.bodyNoneHint}</p>}
      {body.mode === "json" && (
        <>
          <CodeArea className="min-h-48 flex-1" lang="json" value={body.json} onChange={(v) => set({ json: v })} label={t.bodyJson} vars={vars} varsKey={varsKey} labels={labels} />
          <p className={cn("text-xs", jsonErr ? "text-semantic-error" : "text-text-tertiary")}>{jsonErr ? `${t.invalidJson}: ${jsonErr}` : body.json.trim() ? t.validJson : t.jsonHint}</p>
        </>
      )}
      {body.mode === "raw" && (
        <>
          <div className="w-44">
            <Select
              size="sm"
              label={t.rawType}
              value={body.rawLang}
              onChange={(v) => set({ rawLang: v as RawLang })}
              options={[
                { value: "text", label: t.rawText },
                { value: "xml", label: "XML" },
                { value: "html", label: "HTML" },
                { value: "javascript", label: "JavaScript" },
              ]}
            />
          </div>
          <CodeArea className="min-h-48 flex-1" lang={body.rawLang === "text" ? "plain" : body.rawLang} value={body.raw} onChange={(v) => set({ raw: v })} label={t.bodyRaw} vars={vars} varsKey={varsKey} labels={labels} />
        </>
      )}
      {body.mode === "urlencoded" && <KvTable label={t.fields} rows={body.urlencoded} onChange={(r) => set({ urlencoded: r })} t={t} />}
      {body.mode === "formdata" && (
        <>
          <KvTable label={t.fields} mode="form" rows={body.formdata} onChange={(r) => set({ formdata: r })} t={t} />
          <p className="text-xs text-text-tertiary">{t.formdataHint}</p>
        </>
      )}
      {body.mode === "binary" && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-border p-4">
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => file.current?.click()}>
            <Upload size={14} aria-hidden="true" />
            {t.chooseFile}
          </Button>
          {body.binary ? (
            <span className="flex items-center gap-1 text-sm text-text-secondary" dir="auto">
              {body.binaryName} ({formatBytes(body.binary.size)})
              <button type="button" aria-label={t.removeFile} onClick={() => set({ binary: null, binaryName: "" })} className="rounded p-0.5 hover:bg-surface-section">
                <X size={14} aria-hidden="true" />
              </button>
            </span>
          ) : (
            <span className="text-sm text-text-tertiary">{body.binaryName ? `${t.fileMissing}: ${body.binaryName}` : t.noFile}</span>
          )}
          <input
            ref={file}
            type="file"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) set({ binary: f, binaryName: f.name });
              e.target.value = "";
            }}
          />
        </div>
      )}
      {body.mode === "graphql" && (
        <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[3fr_2fr]">
          <div className="flex min-h-0 flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">{t.gqlQuery}</span>
            <CodeArea className="min-h-48 flex-1" lang="plain" value={body.gqlQuery} onChange={(v) => set({ gqlQuery: v })} label={t.gqlQuery} vars={vars} varsKey={varsKey} labels={labels} />
          </div>
          <div className="flex min-h-0 flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">{t.gqlVars}</span>
            <CodeArea className="min-h-32 flex-1" lang="json" value={body.gqlVars} onChange={(v) => set({ gqlVars: v })} label={t.gqlVars} vars={vars} varsKey={varsKey} labels={labels} />
            {gqlErr && <p className="text-xs text-semantic-error">{`${t.invalidJson}: ${gqlErr}`}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
