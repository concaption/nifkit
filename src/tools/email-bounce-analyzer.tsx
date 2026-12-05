"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, DownloadButton, FileDrop, Panel, PaneHeader, Stat, Stats, fmt, type ToolProps } from "./kit";
import { toCsv } from "./csv";
import { analyzeBounce, type Parsed } from "./_outreach/bounce";
import type { Kind } from "./_outreach/smtp-data";
import { LevelBadge, Table, type Level } from "./_outreach/ui";

const SAMPLE = `Delivery has failed to these recipients or groups:

jane.doe@example.org
The email address you entered couldn't be found.

Reporting-MTA: dns; mail-wr1-f41.google.com
Final-Recipient: rfc822; jane.doe@example.org
Action: failed
Status: 5.1.1
Remote-MTA: dns; gmail-smtp-in.l.google.com
Diagnostic-Code: smtp; 550-5.1.1 The email account that you tried to reach does not exist. Please try double-checking the recipient's email address for typos or unnecessary spaces. https://support.google.com/mail/?p=NoSuchUser`;

const BATCH_SAMPLE = `a@example.org,550 5.1.1 The email account that you tried to reach does not exist
b@example.com,452 4.2.2 The recipient's inbox is out of storage space
c@example.net,550 5.7.26 Unauthenticated email from example.co is not accepted due to domain's DMARC policy
d@example.io,421 4.7.28 Our system has detected an unusual rate of unsolicited mail
e@example.de,554 5.7.1 Service unavailable; Client host [203.0.113.7] blocked using zen.spamhaus.org`;

const LEVEL: Record<Kind | "unknown", Level> = { ok: "ok", int: "info", soft: "warn", hard: "bad", block: "bad", unknown: "none" };

export default function EmailBounceAnalyzer({ t, c }: ToolProps) {
  const [text, setText] = useState("");
  const [batch, setBatch] = useState(false);
  const [file, setFile] = useState<string | null>(null);
  const deferred = useDeferredValue(text);

  const kindLabel = (k: Parsed["kind"]) => t[`k_${k}`];
  const enhText = (e: string | null) => (e ? t[`e_${e.split(".").slice(1).join("_")}`] : undefined);

  const single = useMemo(() => (!batch && deferred.trim() ? analyzeBounce(deferred) : null), [deferred, batch]);
  const rows = useMemo(() => {
    if (!batch || !deferred.trim()) return [];
    return deferred
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 20000)
      .map((line) => ({ line, r: analyzeBounce(line) }));
  }, [deferred, batch]);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const { r } of rows) m.set(r.category?.id ?? "other", (m.get(r.category?.id ?? "other") ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);
  const csv = rows.length
    ? toCsv([[t.recipient, t.code, t.enhanced, t.type, t.category, t.fix, t.original], ...rows.map(({ line, r }) => [r.recipient ?? "", r.basic ?? "", r.enhanced ?? "", kindLabel(r.kind), t[`c_${r.category?.id ?? "other"}`], t[`f_${r.category?.id ?? "other"}`], line])])
    : "";

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1fr_16rem]">
        <div className="min-w-0">
          <PaneHeader label={batch ? t.inputBatch : t.input} htmlFor="bounce-in">
            <Button type="button" size="sm" variant="ghost" onClick={() => setText(batch ? BATCH_SAMPLE : SAMPLE)}>
              {t.example}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={!text} onClick={() => (setText(""), setFile(null))}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="bounce-in" className="code-field min-h-56" dir="auto" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} placeholder={batch ? t.batchPlaceholder : t.placeholder} />
        </div>
        <div className="space-y-3">
          <FileDrop
            compact
            accept=".eml,.txt,.csv,.log,message/rfc822,text/plain"
            c={c}
            onFiles={async ([f]) => {
              setFile(f.name);
              setText(await f.text());
            }}
          />
          {file && <p className="truncate text-xs text-text-tertiary" dir="auto">{file}</p>}
          <Check v={batch} set={setBatch} label={t.batch} />
          <p className="text-xs text-text-tertiary">{t.batchHint}</p>
        </div>
      </div>

      {single && (
        <>
          <Stats>
            <Stat label={t.type} value={<LevelBadge level={LEVEL[single.kind]}>{kindLabel(single.kind)}</LevelBadge>} live />
            <Stat label={t.code} value={<span dir="ltr">{single.basic ?? "-"}</span>} />
            <Stat label={t.enhanced} value={<span dir="ltr">{single.enhanced ?? "-"}</span>} />
            <Stat label={t.category} value={t[`c_${single.category?.id ?? "other"}`]} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel className="space-y-3">
              <h3 className="text-sm font-semibold text-text-primary">{t.reason}</h3>
              <p className="text-sm text-text-primary">{t[`w_${single.category?.id ?? "other"}`]}</p>
              {enhText(single.enhanced) && (
                <p className="text-sm text-text-secondary">
                  <span dir="ltr" className="font-mono">{single.enhanced}</span>: {enhText(single.enhanced)}
                </p>
              )}
              {single.basic && t[`b_${single.basic}`] && (
                <p className="text-sm text-text-secondary">
                  <span dir="ltr" className="font-mono">{single.basic}</span>: {t[`b_${single.basic}`]}
                </p>
              )}
              <h3 className="pt-1 text-sm font-semibold text-text-primary">{t.fix}</h3>
              <p className="text-sm text-text-primary">{t[`f_${single.category?.id ?? "other"}`]}</p>
              <p className="text-xs text-text-tertiary">{single.kind === "hard" ? t.hardNote : single.kind === "soft" ? t.softNote : single.kind === "block" ? t.blockNote : ""}</p>
            </Panel>
            <Panel className="space-y-2">
              <h3 className="text-sm font-semibold text-text-primary">{t.details}</h3>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                {(
                  [
                    [t.recipient, single.recipient],
                    [t.provider, single.provider],
                    [t.action, single.action],
                    [t.remote, single.remoteMta],
                    [t.reporting, single.reportingMta],
                    [t.diagnostic, single.diagnostic],
                  ] as [string, string | null][]
                )
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-text-tertiary">{k}</dt>
                      <dd dir="auto" className="min-w-0 text-text-primary [overflow-wrap:anywhere]">{v}</dd>
                    </div>
                  ))}
              </dl>
              {!single.basic && !single.enhanced && <p className="text-sm text-text-tertiary">{t.noCode}</p>}
            </Panel>
          </div>
        </>
      )}

      {batch && rows.length > 0 && (
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-text-primary">{fmt(t.batchCount, { n: rows.length })}</h3>
            <DownloadButton data={csv} filename={`${file ? file.replace(/\.[^.]+$/, "") : "bounces"}-analyzed.csv`} type="text/csv" c={c} label="CSV" />
          </div>
          <div className="flex flex-wrap gap-2">
            {counts.map(([id, n]) => (
              <span key={id} className="rounded-lg border border-border bg-surface-section px-2 py-1 text-xs text-text-secondary">
                {t[`c_${id}`]}: <span className="font-semibold text-text-primary">{n}</span>
              </span>
            ))}
          </div>
          <Table
            className="max-h-[32rem]"
            head={[t.recipient, t.code, t.type, t.category, t.fix]}
            rows={rows.slice(0, 500).map(({ r }) => [
              <span key="r" dir="ltr">{r.recipient ?? "-"}</span>,
              <span key="c" dir="ltr" className="whitespace-nowrap font-mono text-xs">{[r.basic, r.enhanced].filter(Boolean).join(" ") || "-"}</span>,
              <LevelBadge key="k" level={LEVEL[r.kind]}>{kindLabel(r.kind)}</LevelBadge>,
              t[`c_${r.category?.id ?? "other"}`],
              <span key="f" className="block max-w-sm whitespace-normal text-xs text-text-secondary">{t[`f_${r.category?.id ?? "other"}`]}</span>,
            ])}
          />
          {rows.length > 500 && <p className="text-xs text-text-tertiary">{t.first500}</p>}
        </Panel>
      )}
    </div>
  );
}
