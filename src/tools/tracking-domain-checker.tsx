"use client";
import { useState } from "react";
import { Search } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, Field, Panel, fmt, type ToolProps } from "./kit";
import { normalizeDomain, orgDomain, records, RR, type DnsAnswer } from "./_outreach/doh";
import { TRACKING_TARGETS } from "./_outreach/providers";
import { CheckList, NetNote, type Level } from "./_outreach/ui";

const CF = ["173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22", "141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20", "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13", "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22"];
const ipNum = (ip: string) => ip.split(".").reduce((a, b) => a * 256 + Number(b), 0);
const inCidr = (ip: string, cidr: string) => {
  const [base, bits] = cidr.split("/");
  const size = 2 ** (32 - Number(bits));
  const start = Math.floor(ipNum(base) / size) * size;
  return ipNum(ip) >= start && ipNum(ip) < start + size;
};
const isCloudflare = (ip: string) => CF.some((c) => inCidr(ip, c));

type Result = { host: string; chain: DnsAnswer[]; cname: string | null; ips: string[]; status: number; https: "ok" | "fail" | "skipped"; tool: string | null; doubled: string | null };

export default function TrackingDomainChecker({ t }: ToolProps) {
  const [input, setInput] = useState("");
  const [preset, setPreset] = useState("auto");
  const [custom, setCustom] = useState("");
  const [testHttps, setTestHttps] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<Result | null>(null);

  const expected = preset === "custom" ? normalizeDomain(custom, true) : preset === "auto" ? "" : preset;

  async function check() {
    const host = normalizeDomain(input, true);
    if (!host) return setErr(t.badDomain);
    setErr(null);
    setBusy(true);
    setRes(null);
    try {
      const a = await records(host, "A");
      const chain = a.chain.filter((x) => x.type === RR.CNAME);
      let cname = chain.length ? chain[0].data.replace(/\.$/, "").toLowerCase() : null;
      if (!cname) {
        const c = await records(host, "CNAME");
        cname = c.values[0]?.toLowerCase() ?? null;
      }
      const final = chain.length ? chain[chain.length - 1].data.replace(/\.$/, "").toLowerCase() : cname;
      const tool = TRACKING_TARGETS.find((x) => [cname, final].some((v) => v && v.includes(x.match)))?.tool ?? null;
      let doubled: string | null = null;
      if (!cname && !a.values.length) {
        const name = `${host}.${orgDomain(host)}`;
        const d = await records(name, "CNAME").catch(() => null);
        if (d?.values.length) doubled = name;
      }
      let https: Result["https"] = "skipped";
      if (testHttps) {
        try {
          const ctl = new AbortController();
          const timer = setTimeout(() => ctl.abort(), 8000);
          await fetch(`https://${host}/`, { mode: "no-cors", cache: "no-store", signal: ctl.signal, redirect: "follow", referrerPolicy: "no-referrer" });
          clearTimeout(timer);
          https = "ok";
        } catch {
          https = "fail";
        }
      }
      setRes({ host, chain, cname, ips: a.values.filter((v) => /^\d+\.\d+\.\d+\.\d+$/.test(v)), status: a.status, https, tool, doubled });
    } catch {
      setErr(t.netError);
    } finally {
      setBusy(false);
    }
  }

  const items: { level: Level; text: string }[] = [];
  if (res) {
    const apex = orgDomain(res.host) === res.host;
    if (apex) items.push({ level: "warn", text: t.apex });
    if (res.status === 3 && !res.cname) items.push({ level: "bad", text: t.nx });
    else if (res.cname) {
      items.push({ level: "ok", text: fmt(t.cnameFound, { v: res.cname }) });
      if (res.tool) items.push({ level: "info", text: fmt(t.toolDetected, { tool: res.tool }) });
      if (expected) {
        const match = res.cname === expected || res.chain.some((x) => x.data.replace(/\.$/, "").toLowerCase() === expected);
        items.push({ level: match ? "ok" : "bad", text: fmt(match ? t.match : t.noMatch, { v: expected }) });
      }
    } else if (res.ips.length) {
      if (res.ips.every(isCloudflare)) items.push({ level: "warn", text: t.proxied });
      else items.push({ level: expected ? "bad" : "warn", text: fmt(t.aRecord, { ips: res.ips.join(", ") }) });
    } else items.push({ level: "bad", text: t.noRecord });
    if (res.doubled) items.push({ level: "bad", text: fmt(t.doubled, { name: res.doubled, label: res.host.split(".")[0] }) });
    if (!res.ips.length && res.cname) items.push({ level: "warn", text: t.noIps });
    if (res.https === "ok") items.push({ level: "ok", text: t.httpsOk });
    if (res.https === "fail") items.push({ level: "warn", text: t.httpsFail });
    if (res.https === "skipped") items.push({ level: "info", text: t.httpsSkipped });
    items.push({ level: "info", text: t.ownDomain });
  }

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.host} className="w-full sm:w-72">
          <Input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !busy && check()} dir="ltr" placeholder="track.example.com" aria-label={t.host} />
        </Field>
        <div className="w-full sm:w-64">
          <Select
            label={t.expected}
            value={preset}
            onChange={setPreset}
            options={[
              { value: "auto", label: t.auto },
              ...TRACKING_TARGETS.filter((x) => x.target).map((x) => ({ value: x.target, label: `${x.tool} (${x.target})` })),
              { value: "custom", label: t.custom },
            ]}
          />
        </div>
        {preset === "custom" && (
          <Field label={t.customTarget} className="w-full sm:w-64">
            <Input value={custom} onChange={(e) => setCustom(e.target.value)} dir="ltr" placeholder="tracking.vendor.com" aria-label={t.customTarget} />
          </Field>
        )}
        <Check v={testHttps} set={setTestHttps} label={t.testHttps} />
        <Button type="button" onClick={check} isLoading={busy} disabled={!input.trim()} className="gap-1.5">
          <Search size={16} aria-hidden="true" />
          {t.check}
        </Button>
      </Controls>
      <NetNote>{t.net}</NetNote>
      <ErrorText msg={err} />
      {res && !busy && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel className="space-y-3">
            <h3 className="text-sm font-semibold text-text-primary">{t.results}</h3>
            <CheckList items={items} />
          </Panel>
          <Panel className="space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.chain}</h3>
            <ol className="space-y-1 font-mono text-xs text-text-secondary" dir="ltr">
              <li className="font-semibold text-text-primary">{res.host}</li>
              {res.chain.map((x, i) => (
                <li key={i}>CNAME {x.data.replace(/\.$/, "")}</li>
              ))}
              {res.ips.map((ip) => (
                <li key={ip}>
                  A {ip}
                  {isCloudflare(ip) ? " (Cloudflare)" : ""}
                </li>
              ))}
            </ol>
            <p className="pt-2 text-xs text-text-tertiary">{t.presetNote}</p>
          </Panel>
        </div>
      )}
    </div>
  );
}
