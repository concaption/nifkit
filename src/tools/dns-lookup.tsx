"use client";
import { useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { CopyButton, ErrorText, Panel, fmt, type ToolProps } from "./kit";
import { LookupBar, answeredBy } from "./_network/ui";
import { RCODES, cleanDomain, resolve, typeName, txtValue, validDomain, type Answer, type DohResult } from "./_network/doh";
import { parseIp, reverseName } from "./_network/ip";

const ALL = ["A", "AAAA", "CNAME", "MX", "NS", "TXT", "SOA", "CAA"];
const TYPE_OPTS = ["ALL", "A", "AAAA", "CNAME", "MX", "NS", "TXT", "SOA", "CAA", "SRV", "PTR", "HTTPS", "DS", "DNSKEY", "TLSA", "NAPTR"];

type Row = { type: string; res: DohResult | null; error?: string };

function pretty(a: Answer, t: Record<string, string>) {
  const tn = typeName(a.type);
  if (tn === "TXT") return txtValue(a.data);
  if (tn === "SOA") {
    const [mname, rname, serial, refresh, retry, expire, min] = a.data.split(/\s+/);
    return `${mname}  ${rname}\n${fmt(t.soaLine, { serial, refresh, retry, expire, min })}`;
  }
  return a.data;
}

export default function DnsLookup({ t, c }: ToolProps) {
  const [domain, setDomain] = useState("");
  const [type, setType] = useState("ALL");
  const [provider, setProvider] = useState<"auto" | "Cloudflare" | "Google">("auto");
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [asked, setAsked] = useState("");
  const ctl = useRef<AbortController | null>(null);

  const run = async () => {
    let name = cleanDomain(domain);
    let types = type === "ALL" ? ALL : [type];
    const ip = parseIp(domain.trim());
    if (ip) {
      name = reverseName(ip);
      types = ["PTR"];
    } else if (type === "PTR" && !/\.arpa$/.test(name)) {
      setErr(t.ptrHint);
      return;
    }
    if (!validDomain(name)) {
      setErr(t.invalidDomain);
      return;
    }
    ctl.current?.abort();
    const ac = new AbortController();
    ctl.current = ac;
    setErr(null);
    setBusy(true);
    setAsked(name);
    const out = await Promise.all(
      types.map(async (ty): Promise<Row> => {
        try {
          return { type: ty, res: await resolve(name, ty, { provider, signal: ac.signal }) };
        } catch (e) {
          return { type: ty, res: null, error: (e as Error).message };
        }
      }),
    );
    if (ac.signal.aborted) return;
    setRows(out);
    setBusy(false);
  };

  const first = rows?.find((r) => r.res)?.res;
  const allFailed = rows && rows.every((r) => !r.res);
  const text = (rows ?? [])
    .flatMap((r) => (r.res?.answers ?? []).map((a) => `${a.name}\t${a.TTL}\t${typeName(a.type)}\t${typeName(a.type) === "TXT" ? txtValue(a.data) : a.data}`))
    .join("\n");

  return (
    <div className="space-y-4">
      <LookupBar t={t} value={domain} onChange={setDomain} onSubmit={run} busy={busy} label={t.domainOrIp} service={provider === "Google" ? t.viaGoogle : provider === "Cloudflare" ? t.viaCloudflare : t.via}>
        <Select label={t.recordType} value={type} onChange={setType} containerClassName="w-full sm:w-40" options={TYPE_OPTS.map((x) => ({ value: x, label: x === "ALL" ? t.allTypes : x }))} />
        <Select
          label={t.resolver}
          value={provider}
          onChange={(v) => setProvider(v as typeof provider)}
          containerClassName="w-full sm:w-40"
          options={[
            { value: "auto", label: t.auto },
            { value: "Cloudflare", label: "Cloudflare" },
            { value: "Google", label: "Google" },
          ]}
        />
      </LookupBar>
      <ErrorText msg={err} />
      {allFailed && <ErrorText msg={fmt(t.failed, { m: rows![0].error ?? "" })} />}
      {rows && !allFailed && (
        <div className="space-y-3" aria-live="polite">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <code dir="ltr" className="font-mono font-semibold text-text-primary">
              {asked}
            </code>
            {first && <span className="text-text-tertiary">{answeredBy(t, first.provider, first.ms)}</span>}
            {first?.ad && <Badge variant="success">{t.dnssec}</Badge>}
            <span className="ms-auto">
              <CopyButton text={text} c={c} />
            </span>
          </div>
          {first?.status === 3 && <Panel className="text-sm text-semantic-error">{t.nxdomain}</Panel>}
          {rows.map((r) => {
            const answers = r.res?.answers ?? [];
            const status = r.res?.status ?? -1;
            return (
              <Panel key={r.type} className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-mono text-sm font-semibold text-text-primary">{r.type}</h3>
                  <Badge variant={answers.length ? "success" : "default"}>{fmt(t.records, { n: answers.filter((a) => typeName(a.type) === r.type).length })}</Badge>
                  {status > 0 && status !== 3 && <Badge variant="error">{RCODES[status] ?? status}</Badge>}
                </div>
                {r.error && <p className="text-sm text-semantic-error">{fmt(t.failed, { m: r.error })}</p>}
                {!r.error && answers.length === 0 && <p className="text-sm text-text-tertiary">{t.none}</p>}
                {answers.length > 0 && (
                  <div className="overflow-auto">
                    <table className="w-full text-sm">
                      <thead className="text-xs text-text-secondary">
                        <tr>
                          <th className="py-1 pe-3 text-start font-medium">{t.name}</th>
                          <th className="py-1 pe-3 text-start font-medium">{t.type}</th>
                          <th className="py-1 pe-3 text-start font-medium">{t.ttl}</th>
                          <th className="py-1 text-start font-medium">{t.value}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {answers.map((a, i) => (
                          <tr key={i} className="align-top">
                            <td className="py-1.5 pe-3 font-mono text-[13px] text-text-secondary [overflow-wrap:anywhere]" dir="ltr">
                              {a.name.replace(/\.$/, "")}
                            </td>
                            <td className="py-1.5 pe-3 font-mono text-[13px]">{typeName(a.type)}</td>
                            <td className="py-1.5 pe-3 font-mono text-[13px] text-text-secondary">{a.TTL}</td>
                            <td className="whitespace-pre-wrap py-1.5 font-mono text-[13px] text-text-primary [overflow-wrap:anywhere]" dir="ltr">
                              {pretty(a, t)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}
