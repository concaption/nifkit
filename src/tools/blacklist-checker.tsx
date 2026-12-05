"use client";
import { useState } from "react";
import { BlacklistAlert } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Check, Controls, CopyButton, ErrorText, Field, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { isIPv4, isIPv6, normalizeDomain, pool, records, txt } from "./_outreach/doh";
import { LevelBadge, NetNote, Table, type Level } from "./_outreach/ui";

type List = { zone: string; name: string; major?: boolean; wide?: boolean };

// Checked 2026-12-05: each zone answers its 127.0.0.2 test entry through Cloudflare and Google DoH.
const IP_LISTS: List[] = [
  { zone: "bl.spamcop.net", name: "SpamCop", major: true },
  { zone: "b.barracudacentral.org", name: "Barracuda", major: true },
  { zone: "psbl.surriel.com", name: "PSBL", major: true },
  { zone: "bl.mailspike.net", name: "Mailspike", major: true },
  { zone: "z.mailspike.net", name: "Mailspike Z (zero reputation)" },
  { zone: "dnsbl-1.uceprotect.net", name: "UCEPROTECT Level 1" },
  { zone: "dnsbl-2.uceprotect.net", name: "UCEPROTECT Level 2", wide: true },
  { zone: "dnsbl-3.uceprotect.net", name: "UCEPROTECT Level 3", wide: true },
  { zone: "all.s5h.net", name: "S5H" },
  { zone: "dnsbl.dronebl.org", name: "DroneBL" },
  { zone: "spam.dnsbl.anonmails.de", name: "Anonmails" },
  { zone: "truncate.gbudb.net", name: "GBUdb Truncate" },
  { zone: "bl.blocklist.de", name: "blocklist.de" },
  { zone: "dnsbl.spfbl.net", name: "SPFBL" },
  { zone: "bl.nordspam.com", name: "NordSpam" },
  { zone: "rbl.interserver.net", name: "InterServer" },
  { zone: "bl.spameatingmonkey.net", name: "Spam Eating Monkey" },
  { zone: "backscatter.spameatingmonkey.net", name: "SEM Backscatter" },
  { zone: "bl.0spam.org", name: "0spam" },
  { zone: "rbl.0spam.org", name: "0spam RBL" },
  { zone: "dnsbl.justspam.org", name: "JustSpam" },
  { zone: "bl.suomispam.net", name: "Suomispam" },
  { zone: "dnsbl.kempt.net", name: "Kempt" },
];
const DOMAIN_LISTS: List[] = [
  { zone: "multi.uribl.com", name: "URIBL", major: true },
  { zone: "dbl.nordspam.com", name: "NordSpam DBL" },
  { zone: "uribl.spameatingmonkey.net", name: "SEM URIBL" },
  { zone: "urired.spameatingmonkey.net", name: "SEM URIRED" },
];
// Lists that refuse or falsify answers for public resolvers, so a browser cannot check them honestly.
const SKIPPED = [
  { name: "Spamhaus ZEN / DBL", key: "skipSpamhaus", url: "https://check.spamhaus.org/" },
  { name: "Spamhaus CBL (abuseat)", key: "skipCbl", url: "https://check.spamhaus.org/" },
  { name: "SURBL", key: "skipSurbl", url: "https://surbl.org/surbl-analysis" },
  { name: "NiX Spam (manitu)", key: "skipManitu", url: "https://www.dnsbl.manitu.net/" },
  { name: "Abusix Mail Intelligence", key: "skipAbusix", url: "https://lookup.abusix.com/" },
  { name: "SpamRATS", key: "skipRats", url: "https://www.spamrats.com/lookup.php" },
  { name: "SORBS", key: "skipSorbs", url: "" },
];

type Result = { target: string; list: List; state: "listed" | "clean" | "error" | "refused"; codes: string[]; reason: string };

const reverse = (ip: string) => ip.split(".").reverse().join(".");

async function query(target: string, isIp: boolean, list: List): Promise<Result> {
  const name = `${isIp ? reverse(target) : target}.${list.zone}`;
  try {
    const r = await records(name, "A");
    if (r.status === 3 || (r.status === 0 && !r.values.length)) return { target, list, state: "clean", codes: [], reason: "" };
    if (r.status !== 0) return { target, list, state: "error", codes: [], reason: "" };
    const codes = r.values.filter((v) => v.startsWith("127."));
    if (!codes.length) return { target, list, state: "error", codes: r.values, reason: "" };
    if (codes.every((v) => v.startsWith("127.255.255.")) || (list.zone === "multi.uribl.com" && codes.includes("127.0.0.1"))) return { target, list, state: "refused", codes, reason: "" };
    let reason = "";
    try {
      reason = (await txt(name)).values.join(" ");
    } catch {
      /* optional */
    }
    return { target, list, state: "listed", codes, reason };
  } catch {
    return { target, list, state: "error", codes: [], reason: "" };
  }
}

export default function BlacklistChecker({ t, c }: ToolProps) {
  const [input, setInput] = useState("");
  const [related, setRelated] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [results, setResults] = useState<Result[] | null>(null);
  const [targets, setTargets] = useState<{ v: string; label: string }[]>([]);

  async function check() {
    const raw = input.trim();
    setErr(null);
    if (isIPv6(raw)) return setErr(t.ipv6);
    const ip = isIPv4(raw) ? raw : null;
    const domain = ip ? null : normalizeDomain(raw);
    if (!ip && !domain) return setErr(t.badInput);
    setBusy(true);
    setResults(null);
    setDone(0);
    try {
      const tg: { v: string; label: string; isIp: boolean }[] = [];
      if (ip) tg.push({ v: ip, label: t.ipLabel, isIp: true });
      if (domain) {
        tg.push({ v: domain, label: t.domainLabel, isIp: false });
        if (related) {
          const a = await records(domain, "A");
          for (const v of a.values.filter(isIPv4).slice(0, 2)) tg.push({ v, label: t.websiteIp, isIp: true });
          const mx = await records(domain, "MX");
          const hosts = mx.values.map((m) => m.split(/\s+/)[1]).filter((h) => h && h !== ".").slice(0, 3);
          for (const h of hosts) {
            const r = await records(h, "A");
            for (const v of r.values.filter(isIPv4).slice(0, 1)) if (!tg.some((x) => x.v === v)) tg.push({ v, label: fmt(t.mxIp, { h }), isIp: true });
          }
        }
      }
      const jobs = tg.flatMap((x) => (x.isIp ? IP_LISTS : DOMAIN_LISTS).map((l) => ({ x, l })));
      setTargets(tg.map(({ v, label }) => ({ v, label })));
      setTotal(jobs.length);
      const res = await pool(jobs, 10, ({ x, l }) => query(x.v, x.isIp, l), setDone);
      setResults(res);
    } catch {
      setErr(t.netError);
    } finally {
      setBusy(false);
    }
  }

  const listed = results?.filter((r) => r.state === "listed") ?? [];
  const errors = results?.filter((r) => r.state === "error" || r.state === "refused") ?? [];
  const summary = results ? [fmt(t.summaryLine, { n: listed.length, total: results.length }), ...listed.map((r) => `${r.target} - ${r.list.name} (${r.codes.join(", ")}) ${r.reason}`)].join("\n") : "";
  const stateLevel = (r: Result): Level => (r.state === "listed" ? (r.list.wide ? "warn" : "bad") : r.state === "clean" ? "ok" : "none");
  const stateText = (r: Result) => (r.state === "listed" ? t.listed : r.state === "clean" ? t.clean : r.state === "refused" ? t.refused : t.error);

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.input} className="w-full sm:w-72">
          <Input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !busy && check()} dir="ltr" placeholder="example.com / 203.0.113.7" aria-label={t.input} />
        </Field>
        <Check v={related} set={setRelated} label={t.related} />
        <Button type="button" onClick={check} isLoading={busy} disabled={!input.trim()} className="gap-1.5">
          <BlacklistAlert size={16} aria-hidden="true" />
          {t.check}
        </Button>
      </Controls>
      <NetNote>{t.net}</NetNote>
      <ErrorText msg={err} />
      {busy && total > 0 && <p className="text-sm text-text-tertiary" aria-live="polite">{fmt(t.progress, { n: done, total })}</p>}

      {results && !busy && (
        <>
          <Stats>
            <Stat label={t.listedOn} value={listed.length} live />
            <Stat label={t.checked} value={results.length - errors.length} />
            <Stat label={t.couldNot} value={errors.length} />
            <Stat label={t.targets} value={targets.length} />
          </Stats>
          <Panel className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-text-primary">{listed.length ? fmt(t.someListed, { n: listed.length }) : t.allClean}</p>
            <CopyButton text={summary} c={c} />
          </Panel>
          {targets.map((tg) => {
            const rows = results.filter((r) => r.target === tg.v).sort((a, b) => Number(b.state === "listed") - Number(a.state === "listed"));
            return (
              <Panel key={tg.v} className="space-y-3">
                <h3 className="text-sm font-semibold text-text-primary">
                  <span dir="ltr" className="font-mono">{tg.v}</span> <span className="font-normal text-text-tertiary">({tg.label})</span>
                </h3>
                <Table
                  head={[t.list, t.status, t.detail]}
                  rows={rows.map((r) => [
                    <span key="n" className="whitespace-nowrap">
                      {r.list.name} {r.list.major && <span className="text-xs text-text-tertiary">({t.major})</span>}
                    </span>,
                    <LevelBadge key="s" level={stateLevel(r)}>{stateText(r)}</LevelBadge>,
                    <span key="d" dir="ltr" className="block max-w-md whitespace-normal text-xs text-text-secondary [overflow-wrap:anywhere]">
                      {r.state === "listed" ? `${r.codes.join(", ")} ${r.reason}${r.list.wide ? ` - ${t.wideNote}` : ""}` : r.state === "refused" ? t.refusedNote : ""}
                    </span>,
                  ])}
                />
              </Panel>
            );
          })}
        </>
      )}

      <Panel className="space-y-2">
        <h3 className="text-sm font-semibold text-text-primary">{t.skippedTitle}</h3>
        <p className="text-xs text-text-tertiary">{t.skippedNote}</p>
        <ul className="space-y-1.5 text-sm">
          {SKIPPED.map((s) => (
            <li key={s.name}>
              <span className="font-medium text-text-primary">{s.name}</span>: <span className="text-text-secondary">{t[s.key]}</span>{" "}
              {s.url && (
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-brand-primary underline-offset-2 hover:underline">
                  {t.checkThere}
                </a>
              )}
            </li>
          ))}
        </ul>
      </Panel>
      <p className="text-xs text-text-tertiary">{t.sharedNote}</p>
    </div>
  );
}
