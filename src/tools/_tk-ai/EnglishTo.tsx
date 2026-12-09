"use client";
// Plain English to code (regex, SQL, cron, spreadsheet formula), then checked locally.
// Shared by ai-regex-generator, ai-sql-generator, ai-cron-generator and ai-formula-generator.
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, XCircle } from "@/components/icons";
import { Select } from "@/components/ui/Select";
import { intlLocale } from "@/lib/i18n";
import { ChipGroup, CopyButton, ErrorText, Field, fmt, Panel, Segmented, useUrlState, type Common } from "../kit";
import { Highlight } from "../_developer/Highlight";
import { CronError, nextRuns, parseCron } from "../_developer/cron";
import { useRegex } from "../_developer/useRegex";
import { checkFormula, regexError, regexFinds, splitRegex } from "./check";
import { AiEngine, useAi } from "./engine";
import { parseJsonReply } from "./gemini";
import { CodeBox, RunBar, useCtrlEnter, useRunner } from "./ui";

export type EnglishKind = "regex" | "sql" | "cron" | "formula";
type T = Record<string, string>;
type Reply = { code: string; explanation: string; flags?: string; shouldMatch?: string[]; shouldNotMatch?: string[] };

const DIALECTS = ["SQLite", "PostgreSQL", "MySQL", "SQL Server", "BigQuery"] as const;
const SCHEMA = {
  type: "object",
  properties: {
    code: { type: "string", description: "Only the code, no fences" },
    explanation: { type: "string", description: "Two or three short sentences on how it works" },
    flags: { type: "string", description: "Regex flags such as gi, or empty" },
    shouldMatch: { type: "array", items: { type: "string" }, description: "Up to 4 short example strings the regex must match" },
    shouldNotMatch: { type: "array", items: { type: "string" }, description: "Up to 4 short example strings the regex must not match" },
  },
  required: ["code", "explanation"],
};

function systemFor(kind: EnglishKind, o: { dialect: string; cronFmt: string; app: string }) {
  switch (kind) {
    case "regex":
      return "You write JavaScript (ECMAScript) regular expressions. Put only the pattern in code, without slashes. Put flags in flags. Prefer simple, readable, safe patterns without catastrophic backtracking. Give short example strings that should and should not match. Reply in JSON.";
    case "sql":
      return `You write ${o.dialect} SQL queries. Use only tables and columns from the schema when one is given. Put only the SQL in code, formatted on several lines, ending with a semicolon. Reply in JSON.`;
    case "cron":
      return o.cronFmt === "6"
        ? "You write cron expressions with 6 fields: second minute hour day-of-month month day-of-week. Put only the expression in code. Reply in JSON."
        : "You write standard Unix cron expressions with 5 fields: minute hour day-of-month month day-of-week. Put only the expression in code. Reply in JSON.";
    case "formula":
      return `You write ${o.app} formulas. Put only the formula in code, starting with =. Use English function names and comma separators. Reply in JSON.`;
  }
}

export function EnglishTo({ kind, t, c, samples }: { kind: EnglishKind; t: T; c: Common; samples: string[] }) {
  const ai = useAi({ device: true });
  const run = useRunner(t);
  const [ask, setAsk] = useState(samples[0] ?? "");
  const [dialect, setDialect] = useState<string>("PostgreSQL");
  const [schema, setSchema] = useState("");
  const [cronFmt, setCronFmt] = useState<"5" | "6">("5");
  const [app, setApp] = useState<"Excel" | "Google Sheets">("Excel");
  const [reply, setReply] = useState<Reply | null>(null);
  const [code, setCode] = useState("");
  const [stream, setStream] = useState("");

  useUrlState({ q: { value: ask, set: setAsk, default: samples[0] ?? "", maxLen: 500 } });

  async function go() {
    if (!ask.trim()) return;
    setStream("");
    const lines = [`Request: ${ask.trim()}`];
    if (kind === "sql" && schema.trim()) lines.push(`Schema:\n${schema.trim()}`);
    const r = await run.go((signal) => ai.run({ system: systemFor(kind, { dialect, cronFmt, app }), prompt: lines.join("\n\n"), schema: SCHEMA, temperature: 0.2, signal, onText: setStream }));
    if (r == null) return;
    try {
      const j = parseJsonReply<Reply>(r);
      if (!j || typeof j.code !== "string") throw new SyntaxError("no code");
      j.code = j.code.replace(/^```\w*\n?|```$/g, "").trim();
      setReply(j);
      setCode(j.code);
    } catch {
      run.setErr(t.gErrJson);
    }
  }
  const ref = useCtrlEnter(go);

  return (
    <div className="space-y-4" ref={ref}>
      <AiEngine ai={ai} t={t} c={c} />
      {(kind === "sql" || kind === "cron" || kind === "formula") && (
        <div className="flex flex-wrap items-end gap-4">
          {kind === "sql" && <Select label={t.dialect} value={dialect} onChange={setDialect} options={DIALECTS.map((d) => ({ value: d, label: d }))} containerClassName="w-48" size="sm" />}
          {kind === "cron" && (
            <Segmented
              label={t.cronFmt}
              showLabel
              value={cronFmt}
              onChange={setCronFmt}
              options={[
                { value: "5", label: t.cron5 },
                { value: "6", label: t.cron6 },
              ]}
            />
          )}
          {kind === "formula" && (
            <Segmented
              label={t.app}
              showLabel
              value={app}
              onChange={setApp}
              options={[
                { value: "Excel", label: "Excel" },
                { value: "Google Sheets", label: "Google Sheets" },
              ]}
            />
          )}
        </div>
      )}
      <Field label={t.ask} htmlFor="en-ask" hint={t.askHint}>
        <textarea id="en-ask" className="field min-h-20 resize-y [field-sizing:content]" dir="auto" value={ask} onChange={(e) => setAsk(e.target.value)} placeholder={t.askPh} rows={3} />
      </Field>
      <ChipGroup size="sm" label={t.examples} showLabel options={samples.map((s, i) => ({ value: String(i), label: s.length > 48 ? s.slice(0, 46) + "..." : s }))} onPick={(v) => setAsk(samples[+v])} />
      {kind === "sql" && (
        <Field label={t.schema} htmlFor="en-schema" hint={t.schemaHint}>
          <textarea id="en-schema" className="code-field min-h-20 resize-y" dir="ltr" value={schema} onChange={(e) => setSchema(e.target.value)} placeholder={t.schemaPh} rows={4} spellCheck={false} />
        </Field>
      )}
      <RunBar ai={ai} t={t} label={reply ? t.again : t.generate} busy={run.busy} disabled={!ask.trim()} onRun={go} onStop={run.stop} />
      <ErrorText msg={run.err} />

      {run.busy && stream && <CodeBox code={stream} label={t.writing} live />}
      {!run.busy && reply && (
        <div className="space-y-4" aria-live="polite">
          <div className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="en-code" className="text-sm font-medium text-text-primary">
                {t.result}
              </label>
              <CopyButton text={kind === "regex" ? `/${code}/${reply.flags ?? ""}` : code} c={c} />
            </div>
            <textarea id="en-code" className="code-field resize-y [field-sizing:content]" dir="ltr" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} rows={kind === "sql" ? 6 : 1} />
            {reply.explanation && (
              <p className="mt-2 text-sm text-text-secondary" dir="auto">
                {reply.explanation}
              </p>
            )}
          </div>
          <Validate kind={kind} code={code} reply={reply} t={t} schema={schema} dialect={dialect} />
        </div>
      )}
    </div>
  );
}

function Ok({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-sm">
      {ok ? <CheckCircle2 size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-semantic-success" /> : <XCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-semantic-error" />}
      <span className="min-w-0 text-text-primary">{children}</span>
    </p>
  );
}

function Validate({ kind, code, reply, t, schema, dialect }: { kind: EnglishKind; code: string; reply: Reply; t: T; schema: string; dialect: string }) {
  if (kind === "regex") return <RegexCheck code={code} reply={reply} t={t} />;
  if (kind === "cron") return <CronCheck code={code} t={t} />;
  if (kind === "formula") return <FormulaCheckView code={code} t={t} />;
  return <SqlCheck code={code} t={t} schema={schema} dialect={dialect} />;
}

function RegexCheck({ code, reply, t }: { code: string; reply: Reply; t: T }) {
  const { pattern, flags } = splitRegex(code, (reply.flags ?? "").replace(/[^dgimsuvy]/g, ""));
  const err = regexError(pattern, flags);
  const [sample, setSample] = useState(() => [...(reply.shouldMatch ?? []), ...(reply.shouldNotMatch ?? [])].join("\n"));
  const fl = flags.includes("g") ? flags : flags + "g";
  const m = useRegex(err ? "" : pattern, fl.includes("m") ? fl : fl + "m", sample);
  const rows = [...(reply.shouldMatch ?? []).map((s) => ({ s, want: true })), ...(reply.shouldNotMatch ?? []).map((s) => ({ s, want: false }))];
  return (
    <Panel className="space-y-3">
      <p className="text-sm font-semibold text-text-primary">{t.checkTitle}</p>
      <Ok ok={!err}>{err ? fmt(t.regexBad, { msg: err }) : t.regexOk}</Ok>
      {!err &&
        rows.map(({ s, want }, i) => {
          const got = regexFinds(pattern, flags, s);
          return (
            <Ok key={i} ok={got === want}>
              <code dir="ltr" className="rounded bg-surface-section px-1">
                {s || " "}
              </code>{" "}
              <span className="text-text-tertiary">{want ? t.shouldMatch : t.shouldNotMatch}</span>
            </Ok>
          );
        })}
      <Field label={t.tryText} htmlFor="rx-try">
        <textarea id="rx-try" className="code-field min-h-16 resize-y [field-sizing:content]" dir="ltr" value={sample} onChange={(e) => setSample(e.target.value)} rows={3} spellCheck={false} />
      </Field>
      {!err && sample && (
        <div>
          <p className="mb-1 text-xs text-text-tertiary">{fmt(t.matchCount, { n: m.total })}</p>
          <div dir="ltr" className="code-field whitespace-pre-wrap break-words text-start">
            <Highlight text={sample} matches={m.matches} />
          </div>
        </div>
      )}
    </Panel>
  );
}

function CronCheck({ code, t }: { code: string; t: T }) {
  const res = useMemo(() => {
    try {
      const c = parseCron(code.trim());
      return { runs: nextRuns(c, Date.now(), 6, false), err: null as string | null };
    } catch (e) {
      return { runs: [] as Date[], err: e instanceof CronError || e instanceof Error ? e.message : String(e) };
    }
  }, [code]);
  const loc = typeof document !== "undefined" ? intlLocale(document.documentElement.lang) : undefined;
  return (
    <Panel className="space-y-2">
      <p className="text-sm font-semibold text-text-primary">{t.checkTitle}</p>
      <Ok ok={!res.err}>{res.err ? fmt(t.cronBad, { msg: res.err }) : t.cronOk}</Ok>
      {res.runs.length > 0 && (
        <ol className="list-decimal space-y-0.5 ps-6 text-sm text-text-secondary">
          {res.runs.map((d) => (
            <li key={d.getTime()}>{d.toLocaleString(loc, { weekday: "short", year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function FormulaCheckView({ code, t }: { code: string; t: T }) {
  const r = useMemo(() => checkFormula(code), [code]);
  return (
    <Panel className="space-y-2">
      <p className="text-sm font-semibold text-text-primary">{t.checkTitle}</p>
      <Ok ok={!r.issues.includes("paren")}>{r.issues.includes("paren") ? t.fParenBad : t.fParenOk}</Ok>
      <Ok ok={!r.issues.includes("quote")}>{r.issues.includes("quote") ? t.fQuoteBad : t.fQuoteOk}</Ok>
      {r.issues.includes("equals") && <Ok ok={false}>{t.fEquals}</Ok>}
      {r.fns.length > 0 && (
        <Ok ok={!r.unknown.length}>
          {r.unknown.length ? fmt(t.fUnknown, { list: r.unknown.join(", ") }) : fmt(t.fFns, { list: r.fns.join(", ") })}
        </Ok>
      )}
      <p className="text-xs text-text-tertiary">{t.fNote}</p>
    </Panel>
  );
}

function SqlCheck({ code, t, schema, dialect }: { code: string; t: T; schema: string; dialect: string }) {
  const [res, setRes] = useState<{ ok: boolean; msg: string } | null>(null);
  useEffect(() => {
    if (!schema.trim() || !code.trim()) return setRes(null);
    let live = true;
    (async () => {
      const { loadSqlJs } = await import("../_database/sqljs");
      const SQL = await loadSqlJs();
      const db = new SQL.Database();
      try {
        try {
          db.exec(schema);
        } catch (e) {
          if (live) setRes({ ok: false, msg: fmt(t.sqlSchemaBad, { msg: (e as Error).message }) });
          return;
        }
        const stmts = code.split(/;\s*(?:\n|$)/).filter((s) => s.trim());
        for (const s of stmts) db.prepare(s).free();
        if (live) setRes({ ok: true, msg: t.sqlOk });
      } catch (e) {
        if (live) setRes({ ok: false, msg: fmt(t.sqlBad, { msg: (e as Error).message }) });
      } finally {
        db.close();
      }
    })().catch(() => live && setRes(null));
    return () => {
      live = false;
    };
  }, [code, schema, t]);
  return (
    <Panel className="space-y-2">
      <p className="text-sm font-semibold text-text-primary">{t.checkTitle}</p>
      {res ? <Ok ok={res.ok}>{res.msg}</Ok> : <p className="text-sm text-text-tertiary">{t.sqlNoSchema}</p>}
      {res && dialect !== "SQLite" && <p className="text-xs text-text-tertiary">{fmt(t.sqlDialectNote, { d: dialect })}</p>}
    </Panel>
  );
}
