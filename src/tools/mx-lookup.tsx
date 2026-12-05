"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Check, CopyButton, ErrorText, Panel, fmt, type ToolProps } from "./kit";
import { LookupBar, answeredBy } from "./_network/ui";
import { cleanDomain, resolve, validDomain, type DohResult } from "./_network/doh";
import { mailProvider } from "./_network/mail";
import { parseIp } from "./_network/ip";

type Mx = { pref: number; host: string; ttl: number; ips: string[]; provider: string };
type Res = { domain: string; mx: Mx[]; meta: DohResult; nullMx: boolean; fallback: string[] };

export default function MxLookup({ t, c }: ToolProps) {
  const [domain, setDomain] = useState("");
  const [resolveHosts, setResolveHosts] = useState(true);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Res | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    const d = cleanDomain(domain);
    if (!validDomain(d)) return setErr(t.invalidDomain);
    setErr(null);
    setBusy(true);
    try {
      const r = await resolve(d, "MX");
      if (r.status === 3) {
        setRes(null);
        setErr(t.nxdomain);
        return;
      }
      const mx: Mx[] = r.answers
        .filter((a) => a.type === 15)
        .map((a) => {
          const [p, h] = a.data.split(/\s+/);
          const host = (h ?? "").replace(/\.$/, "");
          return { pref: Number(p), host, ttl: a.TTL, ips: [], provider: mailProvider(host) };
        })
        .sort((a, b) => a.pref - b.pref || a.host.localeCompare(b.host));
      const nullMx = mx.length === 1 && (mx[0].host === "" || mx[0].host === ".");
      if (resolveHosts && !nullMx)
        await Promise.all(
          mx.map(async (m) => {
            const [a, aaaa] = await Promise.all([resolve(m.host, "A").catch(() => null), resolve(m.host, "AAAA").catch(() => null)]);
            m.ips = [...(a?.answers ?? []), ...(aaaa?.answers ?? [])].filter((x) => x.type === 1 || x.type === 28).map((x) => x.data);
          }),
        );
      let fallback: string[] = [];
      if (!mx.length) {
        const a = await resolve(d, "A").catch(() => null);
        fallback = (a?.answers ?? []).filter((x) => x.type === 1).map((x) => x.data);
      }
      setRes({ domain: d, mx, meta: r, nullMx, fallback });
    } catch (e) {
      setErr(fmt(t.failed, { m: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  };
  const providers = [...new Set(res?.mx.map((m) => m.provider).filter(Boolean))];
  const text = res?.mx.map((m) => `${m.pref}\t${m.host}${m.ips.length ? "\t" + m.ips.join(", ") : ""}`).join("\n") ?? "";
  return (
    <div className="space-y-4">
      <LookupBar t={t} value={domain} onChange={setDomain} onSubmit={run} busy={busy} label={t.domain} service={t.via}>
        <Check label={t.resolveHosts} v={resolveHosts} set={setResolveHosts} />
      </LookupBar>
      <ErrorText msg={err} />
      {res && (
        <div className="space-y-3" aria-live="polite">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <code dir="ltr" className="font-mono font-semibold text-text-primary">
              {res.domain}
            </code>
            <span className="text-text-tertiary">{answeredBy(t, res.meta.provider, res.meta.ms)}</span>
            {providers.map((p) => (
              <Badge key={p} variant="brand">
                {p}
              </Badge>
            ))}
            <span className="ms-auto">
              <CopyButton text={text} c={c} />
            </span>
          </div>
          {res.nullMx && <Panel className="text-sm text-text-secondary">{t.nullMx}</Panel>}
          {!res.mx.length && (
            <Panel className="text-sm text-semantic-warning">{res.fallback.length ? fmt(t.noMxFallback, { ips: res.fallback.join(", ") }) : t.noMx}</Panel>
          )}
          {res.mx.length > 0 && !res.nullMx && (
            <div className="overflow-auto rounded-xl border border-border bg-surface-card">
              <table className="w-full text-sm">
                <thead className="bg-surface-section text-xs text-text-secondary">
                  <tr>
                    <th className="px-3 py-2 text-start font-medium">{t.priority}</th>
                    <th className="px-3 py-2 text-start font-medium">{t.server}</th>
                    {resolveHosts && <th className="px-3 py-2 text-start font-medium">{t.addresses}</th>}
                    <th className="px-3 py-2 text-start font-medium">{t.ttl}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {res.mx.map((m, i) => (
                    <tr key={i} className="align-top">
                      <td className="px-3 py-2 font-mono text-[13px]">{m.pref}</td>
                      <td className="px-3 py-2">
                        <code dir="ltr" className="font-mono text-[13px] text-text-primary [overflow-wrap:anywhere]">
                          {m.host}
                        </code>
                        {parseIp(m.host) && <p className="text-xs text-semantic-error">{t.mxIsIp}</p>}
                        {resolveHosts && !m.ips.length && !parseIp(m.host) && <p className="text-xs text-semantic-error">{t.noAddress}</p>}
                      </td>
                      {resolveHosts && (
                        <td className="px-3 py-2 font-mono text-[13px] text-text-secondary [overflow-wrap:anywhere]" dir="ltr">
                          {m.ips.join(", ")}
                        </td>
                      )}
                      <td className="px-3 py-2 font-mono text-[13px] text-text-secondary">{m.ttl}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {res.mx.length > 0 && !res.nullMx && <p className="text-xs text-text-tertiary">{t.priorityHint}</p>}
        </div>
      )}
    </div>
  );
}
