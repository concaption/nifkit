"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Check, Controls, CopyButton, DownloadButton, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { ColPick, CsvDownload, LeadSource, Preview, ProgressBar, useCol, useJob, useLeads } from "./_outreach-2/LeadSource";
import { canonical, fixDomain, isDisposable, isFree, isRole, loadDisposable, tidy, validSyntax } from "./_outreach-2/email";
import { SAMPLE_LEADS } from "./_outreach-2/samples";
import { findCol, mapChunked, outName, type Table } from "./_outreach-2/table";

type Flag = "invalid" | "empty" | "duplicate" | "typo" | "role" | "free" | "disposable";
type Res = { email: string; original: string; flags: Flag[]; removed: Flag | null };

const ALL_FLAGS: Flag[] = ["invalid", "empty", "duplicate", "typo", "role", "free", "disposable"];

export default function EmailListCleaner({ t, c }: ToolProps) {
  const leads = useLeads(SAMPLE_LEADS, "email");
  const [col, setCol] = useCol(leads, (h, r) => findCol(h, "email", r));
  const [fixTypos, setFixTypos] = useState(true);
  const [dropInvalid, setDropInvalid] = useState(true);
  const [dropDupes, setDropDupes] = useState(true);
  const [gmailDots, setGmailDots] = useState(true);
  const [dropRole, setDropRole] = useState(false);
  const [dropDisposable, setDropDisposable] = useState(true);
  const [dropFree, setDropFree] = useState(false);
  const [flagCol, setFlagCol] = useState(true);
  const [view, setView] = useState<"clean" | "removed" | "all">("clean");

  const { table } = leads;
  const job = useJob<Res[]>(
    async (progress, alive) => {
      if (col < 0 || !table.rows.length) return [];
      const disp = await loadDisposable();
      const seen = new Set<string>();
      return mapChunked(table.rows, (r) => {
        if (!alive()) return { email: "", original: "", flags: [], removed: null };
        const original = r[col] ?? "";
        let email = tidy(original);
        const flags: Flag[] = [];
        if (!email) flags.push("empty");
        else {
          const at = email.lastIndexOf("@");
          if (at > 0 && fixTypos) {
            const fixed = fixDomain(email.slice(at + 1));
            if (fixed) {
              email = `${email.slice(0, at)}@${fixed}`;
              flags.push("typo");
            }
          }
          if (!validSyntax(email)) flags.push("invalid");
          else {
            const local = email.slice(0, email.lastIndexOf("@"));
            const domain = email.slice(email.lastIndexOf("@") + 1);
            const key = gmailDots ? canonical(email) : email;
            if (seen.has(key)) flags.push("duplicate");
            else seen.add(key);
            if (isRole(local)) flags.push("role");
            if (isFree(domain)) flags.push("free");
            if (isDisposable(domain, disp)) flags.push("disposable");
          }
        }
        const drop: Record<Flag, boolean> = { empty: dropInvalid, invalid: dropInvalid, duplicate: dropDupes, role: dropRole, free: dropFree, disposable: dropDisposable, typo: false };
        const removed = flags.find((f) => drop[f]) ?? null;
        return { email, original, flags, removed };
      }, progress);
    },
    [leads.version, col, fixTypos, dropInvalid, dropDupes, gmailDots, dropRole, dropDisposable, dropFree],
    [],
  );
  const res = job.value.length === table.rows.length ? job.value : [];

  const out = useMemo(() => {
    const counts: Record<Flag, number> = { invalid: 0, empty: 0, duplicate: 0, typo: 0, role: 0, free: 0, disposable: 0 };
    const label = (f: Flag) => t[`f_${f}`];
    const clean: Table = { headers: flagCol ? [...table.headers, "email_flags"] : table.headers, rows: [] };
    const removed: Table = { headers: [...table.headers, "removed_reason", "email_flags"], rows: [] };
    const all: Table = { headers: [...table.headers, "status", "email_flags"], rows: [] };
    const emails: string[] = [];
    res.forEach((x, i) => {
      for (const f of x.flags) counts[f]++;
      const row = [...table.rows[i]];
      if (col >= 0 && x.email && !x.flags.includes("invalid")) row[col] = x.email;
      const flagText = x.flags.map(label).join("; ");
      if (x.removed) removed.rows.push([...row, label(x.removed), flagText]);
      else {
        clean.rows.push(flagCol ? [...row, flagText] : row);
        emails.push(x.email);
      }
      all.rows.push([...row, x.removed ? t.removed : t.kept, flagText]);
    });
    return { counts, clean, removed, all, emails };
  }, [res, table, col, flagCol, t]);

  const shown = view === "clean" ? out.clean : view === "removed" ? out.removed : out.all;
  const statusIdx = shown.headers.length - 2;

  return (
    <div className="space-y-4">
      <Panel>
        <LeadSource leads={leads} t={t} c={c} sample={SAMPLE_LEADS} />
      </Panel>
      <Controls>
        {table.headers.length > 1 && <ColPick label={t.emailCol} headers={table.headers} value={col} onChange={setCol} />}
        <Check label={t.fixTypos} v={fixTypos} set={setFixTypos} />
        <Check label={t.dropInvalid} v={dropInvalid} set={setDropInvalid} />
        <Check label={t.dropDupes} v={dropDupes} set={setDropDupes} />
        <Check label={t.gmailDots} v={gmailDots} set={setGmailDots} disabled={!dropDupes} />
        <Check label={t.dropDisposable} v={dropDisposable} set={setDropDisposable} />
        <Check label={t.dropRole} v={dropRole} set={setDropRole} />
        <Check label={t.dropFree} v={dropFree} set={setDropFree} />
        <Check label={t.flagCol} v={flagCol} set={setFlagCol} />
      </Controls>
      {job.busy && table.rows.length > 5000 && <ProgressBar value={job.progress} label={fmt(t.working, { pct: Math.round(job.progress * 100) })} />}
      <Stats>
        <Stat label={t.total} value={table.rows.length.toLocaleString()} />
        <Stat label={t.kept} value={out.clean.rows.length.toLocaleString()} />
        <Stat label={t.removed} value={out.removed.rows.length.toLocaleString()} />
        {ALL_FLAGS.map((f) => (
          <Stat key={f} label={t[`f_${f}`]} value={out.counts[f].toLocaleString()} />
        ))}
      </Stats>
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented
              label={t.show}
              value={view}
              onChange={setView}
              options={[
                { value: "clean", label: fmt(t.viewClean, { n: out.clean.rows.length.toLocaleString() }) },
                { value: "removed", label: fmt(t.viewRemoved, { n: out.removed.rows.length.toLocaleString() }) },
                { value: "all", label: t.viewAll },
              ]}
            />
          <div className="flex flex-wrap items-center gap-1.5">
          {view === "clean" && <CopyButton text={out.emails.join("\n")} c={c} />}
          {view === "clean" && <DownloadButton data={out.emails.length ? out.emails.join("\n") : null} filename={outName(leads.fileName, "-emails", "txt")} c={c} label={t.downloadTxt} />}
          <CsvDownload table={shown} delim={leads.delim} filename={outName(leads.fileName, view === "clean" ? "-clean" : view === "removed" ? "-removed" : "-checked")} c={c} variant="primary" />
          </div>
        </div>
        <Preview
          headers={shown.headers}
          rows={shown.rows}
          t={t}
          tone={view === "all" ? (r) => (r[statusIdx] === t.removed ? "bad" : r[statusIdx + 1] ? "warn" : undefined) : view === "clean" && flagCol ? (r) => (r[r.length - 1] ? "warn" : undefined) : undefined}
        />
        <div className="flex flex-wrap gap-1.5 text-xs text-text-tertiary">
          <Badge variant="warning">{t.legendFlag}</Badge>
          {view === "all" && <Badge variant="error">{t.legendRemoved}</Badge>}
          <span>{t.note}</span>
        </div>
      </Panel>
    </div>
  );
}
