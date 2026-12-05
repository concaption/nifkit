"use client";
import { useState } from "react";
import { CalendarClock } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DownloadButton, ErrorText, Panel, PaneHeader, Stat, Stats, fmt, type ToolProps } from "./kit";
import { toCsv } from "./csv";
import { normalizeDomain, pool } from "./_outreach/doh";
import { rdap, type Rdap } from "./_outreach/rdap";
import { LevelBadge, NetNote, Table, type Level } from "./_outreach/ui";

const MAX = 50;
const DAY = 86_400_000;

function readiness(days: number | null): { level: Level; key: string } {
  if (days == null) return { level: "none", key: "rUnknown" };
  if (days < 14) return { level: "bad", key: "rNew" };
  if (days < 30) return { level: "warn", key: "rYoung" };
  if (days < 90) return { level: "warn", key: "rWarming" };
  if (days < 365) return { level: "ok", key: "rReady" };
  return { level: "ok", key: "rAged" };
}

export default function DomainAgeChecker({ t, c }: ToolProps) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [rows, setRows] = useState<Rdap[] | null>(null);

  const list = [...new Set(text.split(/[\s,;]+/).map((x) => normalizeDomain(x)).filter(Boolean))];

  async function check() {
    if (!list.length) return setErr(t.empty);
    setErr(null);
    setBusy(true);
    setDone(0);
    try {
      setRows(await pool(list.slice(0, MAX), 3, (d) => rdap(d), setDone));
    } finally {
      setBusy(false);
    }
  }

  const now = Date.now();
  const age = (r: Rdap) => (r.created ? Math.floor((now - r.created.getTime()) / DAY) : null);
  const ageText = (d: number | null) => (d == null ? "-" : d >= 365 ? fmt(t.yearsDays, { y: Math.floor(d / 365), d: d % 365 }) : fmt(t.days, { n: d }));
  const df = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
  const stateText = (r: Rdap) => (r.state === "available" ? t.notRegistered : r.state === "unsupported" ? t.unsupported : r.state === "limited" ? t.limited : r.state === "error" ? t.failed : "");
  const csv = rows ? toCsv([[t.domain, t.created, t.ageDays, t.expires, t.registrar, t.readiness], ...rows.map((r) => [r.domain, r.created?.toISOString().slice(0, 10) ?? stateText(r), age(r) ?? "", r.expires?.toISOString().slice(0, 10) ?? "", r.registrar ?? "", t[readiness(age(r)).key]])]) : "";
  const ages = rows?.map(age).filter((x): x is number => x != null) ?? [];

  return (
    <div className="space-y-4">
      <div className="min-w-0">
        <PaneHeader label={fmt(t.input, { max: MAX })} htmlFor="age-in">
          <Button type="button" size="sm" variant="ghost" disabled={!text} onClick={() => setText("")}>
            {c.clear}
          </Button>
        </PaneHeader>
        <textarea id="age-in" className="code-field min-h-32" dir="ltr" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} placeholder={"example.com\ntryexample.com"} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={check} isLoading={busy} disabled={!list.length} className="gap-1.5">
          <CalendarClock size={16} aria-hidden="true" />
          {fmt(t.check, { n: Math.min(list.length, MAX) })}
        </Button>
        {list.length > MAX && <span className="text-xs text-semantic-warning">{fmt(t.tooMany, { max: MAX })}</span>}
        {busy && <span className="text-sm text-text-tertiary" aria-live="polite">{fmt(t.progress, { n: done, total: Math.min(list.length, MAX) })}</span>}
      </div>
      <NetNote>{t.net}</NetNote>
      <ErrorText msg={err} />

      {rows && !busy && (
        <>
          <Stats>
            <Stat label={t.checked} value={rows.length} />
            <Stat label={t.youngest} value={ages.length ? ageText(Math.min(...ages)) : "-"} />
            <Stat label={t.oldest} value={ages.length ? ageText(Math.max(...ages)) : "-"} />
            <Stat label={t.notReady} value={ages.filter((a) => a < 30).length} />
          </Stats>
          <Panel className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-text-primary">{t.results}</h3>
              <DownloadButton data={csv} filename="domain-ages.csv" type="text/csv" c={c} label="CSV" />
            </div>
            <Table
              head={[t.domain, t.created, t.age, t.expires, t.registrar, t.readiness]}
              rows={rows.map((r) => {
                const a = age(r);
                const rd = readiness(a);
                return [
                  <span key="d" dir="ltr" className="font-mono text-xs">{r.domain}</span>,
                  r.created ? df.format(r.created) : <span key="s" className="text-text-tertiary">{stateText(r)}</span>,
                  ageText(a),
                  r.expires ? df.format(r.expires) : "-",
                  <span key="r" className="block max-w-[12rem] truncate">{r.registrar ?? "-"}</span>,
                  r.state === "registered" ? <LevelBadge key="l" level={rd.level}>{t[`${rd.key}Short`]}</LevelBadge> : "-",
                ];
              })}
            />
          </Panel>
          <Panel className="space-y-1.5">
            <h3 className="text-sm font-semibold text-text-primary">{t.guideTitle}</h3>
            {(["rNew", "rYoung", "rWarming", "rReady", "rAged"] as const).map((k) => (
              <p key={k} className="text-sm text-text-secondary">
                <span className="font-medium text-text-primary">{t[`${k}Short`]}:</span> {t[k]}
              </p>
            ))}
          </Panel>
        </>
      )}
    </div>
  );
}
