"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Check, CopyButton, ErrorText, MoreOptions, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { LookupBar } from "./_network/ui";
import { cleanDomain, validDomain } from "./_network/doh";
import { parseIp } from "./_network/ip";
import { eventDate, findEntity, rdapFetch, vcardField, type Rdap } from "./_network/rdap";

type Res = { query: string; kind: "domain" | "ip" | "autnum"; data: Rdap; registrar: Rdap | null; source: string };

function fmtDate(s: string) {
  if (!s) return "";
  const d = new Date(s);
  return isNaN(d.getTime()) ? s : d.toISOString().slice(0, 10);
}
function ageText(s: string, t: Record<string, string>) {
  const d = new Date(s);
  if (isNaN(d.getTime())) return "";
  const days = Math.floor((Date.now() - d.getTime()) / 864e5);
  return days >= 365 ? fmt(t.years, { n: (days / 365.25).toFixed(1) }) : fmt(t.days, { n: days });
}

const STATUS_KEYS: Record<string, string> = {
  "client transfer prohibited": "s_ctp",
  "server transfer prohibited": "s_stp",
  "client delete prohibited": "s_cdp",
  "server delete prohibited": "s_sdp",
  "client update prohibited": "s_cup",
  "server update prohibited": "s_sup",
  "client hold": "s_ch",
  "server hold": "s_sh",
  "client renew prohibited": "s_crp",
  "server renew prohibited": "s_srp",
  active: "s_active",
  "pending delete": "s_pd",
  "redemption period": "s_rp",
  "auto renew period": "s_arp",
  "pending transfer": "s_pt",
  inactive: "s_inactive",
  "add period": "s_ap",
  "transfer period": "s_tp",
};

export default function WhoisLookup({ t, c }: ToolProps) {
  const [q, setQ] = useState("");
  const [followRegistrar, setFollowRegistrar] = useState(true);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Res | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    const raw = q.trim();
    const ip = parseIp(raw.replace(/\/\d+$/, ""));
    const asn = /^(as)?(\d{1,10})$/i.exec(raw);
    let kind: Res["kind"] = "domain";
    let query = "";
    if (ip) {
      kind = "ip";
      query = raw;
    } else if (asn) {
      kind = "autnum";
      query = asn[2];
    } else {
      query = cleanDomain(raw);
      if (!validDomain(query) || !query.includes(".")) return setErr(t.invalidQuery);
    }
    setErr(null);
    setBusy(true);
    try {
      const { data, url } = await rdapFetch(`https://rdap.org/${kind}/${encodeURIComponent(query)}`);
      let registrar: Rdap | null = null;
      if (kind === "domain" && followRegistrar) {
        const rel = data.links?.find((l) => l.rel === "related" && /rdap/.test(l.type ?? l.href) && !l.href.startsWith(new URL(url).origin));
        if (rel) registrar = await rdapFetch(rel.href).then((r) => r.data).catch(() => null);
      }
      setRes({ query, kind, data, registrar, source: new URL(url).host });
    } catch (e) {
      const code = (e as { code?: number }).code;
      setRes(null);
      setErr(code === 404 ? fmt(t.notFound, { q: query }) : fmt(t.rdapFailed, { m: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  };
  const d = res?.data;
  const r = res?.registrar;
  const regEntity = findEntity(d?.entities, "registrar") ?? findEntity(r?.entities, "registrar");
  const abuse = findEntity(r?.entities, "abuse") ?? findEntity(d?.entities, "abuse");
  const registrant = findEntity(r?.entities, "registrant") ?? findEntity(d?.entities, "registrant");
  const created = d ? eventDate(d, "registration") : "";
  const expires = d ? eventDate(d, "expiration") || (r ? eventDate(r, "expiration") : "") : "";
  const changed = d ? eventDate(d, "last changed") : "";
  const ianaId = regEntity?.publicIds?.find((p) => /iana/i.test(p.type))?.identifier ?? "";
  const daysLeft = expires ? Math.floor((new Date(expires).getTime() - Date.now()) / 864e5) : null;
  const json = res ? JSON.stringify(r ? { registry: d, registrar: r } : d, null, 2) : "";
  return (
    <div className="space-y-4">
      <LookupBar t={t} value={q} onChange={setQ} onSubmit={run} busy={busy} label={t.query} placeholder="example.com" service={t.viaRdap}>
        <Check label={t.follow} v={followRegistrar} set={setFollowRegistrar} />
      </LookupBar>
      <ErrorText msg={err} />
      {res && d && (
        <div className="space-y-4" aria-live="polite">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <code dir="ltr" className="font-mono font-semibold text-text-primary">
              {d.unicodeName || d.ldhName || d.handle || res.query}
            </code>
            <span className="text-text-tertiary">{fmt(t.source, { s: res.source })}</span>
          </div>
          {res.kind === "domain" && (
            <>
              <Stats>
                <Stat label={t.registrar} value={vcardField(regEntity, "fn") || "-"} />
                <Stat label={t.created} value={fmtDate(created) || "-"} hint={created ? ageText(created, t) : undefined} />
                <Stat label={t.expires} value={fmtDate(expires) || "-"} hint={daysLeft != null ? fmt(daysLeft < 0 ? t.expiredAgo : t.inDays, { n: Math.abs(daysLeft) }) : undefined} />
                <Stat label="DNSSEC" value={d.secureDNS?.delegationSigned ? t.signed : t.unsigned} />
              </Stats>
              {daysLeft != null && daysLeft < 30 && <Panel className="text-sm text-semantic-warning">{daysLeft < 0 ? t.expired : fmt(t.expiringSoon, { n: daysLeft })}</Panel>}
              <Panel className="space-y-3">
                <h3 className="text-sm font-semibold text-text-primary">{t.details}</h3>
                <dl className="divide-y divide-border text-sm">
                  {(
                    [
                      [t.domainName, d.ldhName ?? ""],
                      [t.unicode, d.unicodeName && d.unicodeName !== d.ldhName ? d.unicodeName : ""],
                      [t.registrar, vcardField(regEntity, "fn")],
                      [t.ianaId, ianaId],
                      [t.registrarUrl, vcardField(regEntity, "url")],
                      [t.abuseEmail, vcardField(abuse, "email")],
                      [t.abusePhone, vcardField(abuse, "tel")],
                      [t.registrant, vcardField(registrant, "org") || vcardField(registrant, "fn")],
                      [t.registrantCountry, (registrant?.vcardArray?.[1]?.find((x) => x[0] === "adr")?.[1] as { cc?: string } | undefined)?.cc ?? ""],
                      [t.created, created],
                      [t.updated, changed],
                      [t.expires, expires],
                      [t.nameservers, (d.nameservers ?? []).map((n) => n.ldhName.toLowerCase()).join("\n")],
                    ] as [string, string][]
                  )
                    .filter(([, v]) => v)
                    .map(([k, v]) => (
                      <div key={k} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-1.5">
                        <dt className="text-text-secondary">{k}</dt>
                        <dd className="whitespace-pre-line font-mono text-[13px] text-text-primary [overflow-wrap:anywhere]" dir="ltr">
                          {v}
                        </dd>
                      </div>
                    ))}
                </dl>
              </Panel>
              {!!d.status?.length && (
                <Panel className="space-y-2">
                  <h3 className="text-sm font-semibold text-text-primary">{t.status}</h3>
                  <ul className="space-y-1.5">
                    {d.status.map((s) => (
                      <li key={s} className="flex flex-wrap items-baseline gap-2 text-sm">
                        <Badge dir="ltr">{s}</Badge>
                        <span className="text-text-secondary">{t[STATUS_KEYS[s.toLowerCase()] ?? ""] ?? ""}</span>
                      </li>
                    ))}
                  </ul>
                </Panel>
              )}
              {!registrant && <p className="text-xs text-text-tertiary">{t.redacted}</p>}
            </>
          )}
          {res.kind !== "domain" && (
            <Panel>
              <dl className="divide-y divide-border text-sm">
                {(
                  [
                    [t.handle, d.handle ?? ""],
                    [t.netName, d.name ?? ""],
                    [t.range, d.startAddress ? `${d.startAddress} - ${d.endAddress}` : ""],
                    [t.netType, d.type ?? ""],
                    [t.country, d.country ?? ""],
                    [t.org, vcardField(findEntity(d.entities, "registrant"), "fn")],
                    [t.abuseEmail, vcardField(findEntity(d.entities, "abuse"), "email")],
                    [t.created, eventDate(d, "registration")],
                    [t.updated, eventDate(d, "last changed")],
                  ] as [string, string][]
                )
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <div key={k} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-1.5">
                      <dt className="text-text-secondary">{k}</dt>
                      <dd className="font-mono text-[13px] text-text-primary [overflow-wrap:anywhere]" dir="ltr">
                        {v}
                      </dd>
                    </div>
                  ))}
              </dl>
            </Panel>
          )}
          <Panel>
            <MoreOptions c={c}>
              <div className="space-y-2">
                <div className="flex justify-end">
                  <CopyButton text={json} c={c} />
                </div>
                <pre dir="ltr" className="max-h-96 overflow-auto rounded-lg bg-surface-section p-3 font-mono text-xs text-text-primary">
                  {json}
                </pre>
              </div>
            </MoreOptions>
          </Panel>
        </div>
      )}
    </div>
  );
}
