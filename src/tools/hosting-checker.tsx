"use client";
import { useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { CopyButton, ErrorText, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { LookupBar } from "./_network/ui";
import { cleanDomain, resolve, validDomain } from "./_network/doh";
import { classify, parseIp } from "./_network/ip";
import { cymru, type AsnInfo } from "./_network-2/lookup";
import { ASN, CNAME, NS, matchSuffix, type Kind } from "./_network-2/providers";

type IpRow = { ip: string; v: 4 | 6; info: AsnInfo | null; error?: string };
type Report = { host: string; cnames: string[]; ips: IpRow[]; ns: string[]; nsZone: string; platform: string | null; dns: string | null };

const MAX_IPS = 8;

function providerOf(info: AsnInfo | null): [string, Kind] | null {
  for (const a of info?.asns ?? []) if (ASN[a]) return ASN[a];
  return null;
}

export default function HostingChecker({ t, c }: ToolProps) {
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState(false);
  const [rep, setRep] = useState<Report | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const ctl = useRef<AbortController | null>(null);

  const run = async () => {
    const host = cleanDomain(domain);
    if (!validDomain(host)) return setErr(t.invalidDomain);
    ctl.current?.abort();
    const ac = new AbortController();
    ctl.current = ac;
    setErr(null);
    setBusy(true);
    try {
      const [a, aaaa] = await Promise.all([resolve(host, "A", { signal: ac.signal }), resolve(host, "AAAA", { signal: ac.signal })]);
      if (a.status === 3) throw new Error(t.nxdomain);
      const cnames = [...a.answers, ...aaaa.answers].filter((x) => x.type === 5).map((x) => x.data.replace(/\.$/, ""));
      const ipList = [...new Set([...a.answers.filter((x) => x.type === 1), ...aaaa.answers.filter((x) => x.type === 28)].map((x) => x.data))].slice(0, MAX_IPS);
      // Name servers: walk up from the host to the zone apex.
      let ns: string[] = [];
      let nsZone = host;
      const labels = host.split(".");
      for (let i = 0; i < labels.length - 1 && !ns.length; i++) {
        nsZone = labels.slice(i).join(".");
        const r = await resolve(nsZone, "NS", { signal: ac.signal });
        ns = r.answers.filter((x) => x.type === 2).map((x) => x.data.replace(/\.$/, ""));
      }
      const ips: IpRow[] = await Promise.all(
        ipList.map(async (ip): Promise<IpRow> => {
          const p = parseIp(ip)!;
          if (classify(p) !== "public") return { ip, v: p.v, info: null, error: t.privateIp };
          try {
            return { ip, v: p.v, info: await cymru(p, ac.signal) };
          } catch (e) {
            if ((e as Error).name === "AbortError") throw e;
            return { ip, v: p.v, info: null, error: (e as Error).message };
          }
        }),
      );
      if (ac.signal.aborted) return;
      const platform = cnames.map((n) => matchSuffix(CNAME, n)).find(Boolean) ?? null;
      const dns = ns.map((n) => matchSuffix(NS, n)).find(Boolean) ?? null;
      setRep({ host, cnames, ips, ns, nsZone, platform, dns });
    } catch (e) {
      if (ac.signal.aborted) return;
      setRep(null);
      setErr(fmt(t.failed, { m: (e as Error).message }));
    } finally {
      if (!ac.signal.aborted) setBusy(false);
    }
  };

  const main = rep?.ips.find((r) => r.info);
  const prov = providerOf(main?.info ?? null);
  const hostName = rep?.platform ?? prov?.[0] ?? main?.info?.name ?? null;
  const behindCdn = prov?.[1] === "cdn";
  const summary = rep
    ? [
        `${t.domain}: ${rep.host}`,
        hostName && `${t.hostedBy}: ${hostName}`,
        ...rep.ips.map((r) => `${r.ip}  ${r.info ? `AS${r.info.asns.join(" AS")} ${r.info.name ?? ""} ${r.info.prefix} ${r.info.cc}` : r.error ?? ""}`.trim()),
        rep.cnames.length ? `CNAME: ${rep.cnames.join(" -> ")}` : "",
        rep.ns.length ? `NS: ${rep.ns.join(", ")}` : "",
      ]
        .filter(Boolean)
        .join("\n")
    : "";

  return (
    <div className="space-y-4">
      <LookupBar t={t} value={domain} onChange={setDomain} onSubmit={run} busy={busy} label={t.domainLabel} placeholder="example.com" service={t.via} />
      <ErrorText msg={err} />

      {rep && (
        <div className="space-y-4" aria-live="polite">
          <Panel className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-text-secondary">{fmt(t.hostedHeading, { host: rep.host })}</span>
              <span className="ms-auto">
                <CopyButton text={summary} c={c} label={t.copyReport} />
              </span>
            </div>
            <div className="text-xl font-semibold text-text-primary">{hostName ?? (rep.ips.length ? t.unknownHost : t.noAddress)}</div>
            <div className="flex flex-wrap gap-1.5">
              {prov && <Badge variant="brand">{t["kind_" + prov[1]]}</Badge>}
              {rep.platform && prov && rep.platform !== prov[0] && <Badge>{fmt(t.servedVia, { p: prov[0] })}</Badge>}
              {main?.info?.cc && <Badge>{fmt(t.country, { cc: main.info.cc })}</Badge>}
            </div>
            {behindCdn && <p className="text-sm text-text-secondary">{t.cdnNote}</p>}
          </Panel>

          {rep.ips.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-border bg-surface-card shadow-xs">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-text-tertiary">
                    <th className="px-3 py-2 text-start font-medium">{t.ip}</th>
                    <th className="px-3 py-2 text-start font-medium">{t.network}</th>
                    <th className="px-3 py-2 text-start font-medium">{t.prefix}</th>
                    <th className="px-3 py-2 text-start font-medium">{t.registry}</th>
                  </tr>
                </thead>
                <tbody>
                  {rep.ips.map((r) => (
                    <tr key={r.ip} className="border-b border-border last:border-0 align-top">
                      <td className="px-3 py-2 font-mono text-[13px] text-text-primary" dir="ltr">
                        {r.ip}
                      </td>
                      <td className="px-3 py-2 text-text-primary">
                        {r.info ? (
                          <>
                            <div>{r.info.name ?? "-"}</div>
                            <div className="font-mono text-xs text-text-tertiary" dir="ltr">
                              AS{r.info.asns.join(" AS")}
                            </div>
                          </>
                        ) : (
                          <span className="text-text-tertiary">{r.error ?? t.noAsn}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono text-[13px] text-text-secondary" dir="ltr">
                        {r.info?.prefix ?? "-"}
                      </td>
                      <td className="px-3 py-2 text-text-secondary">{r.info ? `${r.info.registry.toUpperCase()} · ${r.info.cc}` : "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <Stats>
            <Stat label={t.dnsProvider} value={rep.dns ?? (rep.ns.length ? t.unknownDns : "-")} hint={rep.ns.length ? <span dir="ltr">{rep.ns.slice(0, 4).join(", ")}</span> : undefined} />
            <Stat label="CNAME" value={rep.cnames.length ? <span className="break-all" dir="ltr">{rep.cnames.join(" → ")}</span> : t.noCname} hint={rep.platform ? fmt(t.platformHint, { p: rep.platform }) : undefined} />
            <Stat label={t.addresses} value={fmt(t.addrCount, { v4: rep.ips.filter((r) => r.v === 4).length, v6: rep.ips.filter((r) => r.v === 6).length })} />
          </Stats>
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
