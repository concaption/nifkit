"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, DownloadButton, PaneHeader, Stat, Stats, fmt, type ToolProps } from "./kit";

type Hit = { ip: string; v: 4 | 6; port?: string; kind: string; count: number };

const V4 = /(?<![\d.])((?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3})(?:\/(\d{1,2}))?(?::(\d{1,5}))?(?![\d.]*\d)/g;
const V6 = /\[?((?:[0-9A-Fa-f]{0,4}:){2,7}(?:[0-9A-Fa-f]{0,4}|\d{1,3}(?:\.\d{1,3}){3}))(?:%[\w.]+)?\]?(?::(\d{1,5}))?/g;

function validV6(s: string) {
  if (!s.includes("::") && s.split(":").length < 8 && !/\d+\.\d+\.\d+\.\d+$/.test(s)) return false;
  if ((s.match(/::/g) ?? []).length > 1) return false;
  try {
    new URL(`http://[${s}]/`);
    return true;
  } catch {
    return false;
  }
}

function kind4(ip: string) {
  const [a, b] = ip.split(".").map(Number);
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return "private";
  if (a === 127) return "loopback";
  if (a === 169 && b === 254) return "linkLocal";
  if (a === 100 && b >= 64 && b <= 127) return "cgnat";
  if (a >= 224 && a <= 239) return "multicast";
  if (a === 0 || a >= 240 || ip === "255.255.255.255") return "reserved";
  if ((a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19 || b === 51)) || (a === 203 && b === 0)) return "reserved";
  return "public";
}
function kind6(ip: string) {
  const s = ip.toLowerCase();
  if (s === "::1") return "loopback";
  if (s === "::") return "reserved";
  if (/^fe[89ab]/.test(s)) return "linkLocal";
  if (/^f[cd]/.test(s)) return "private";
  if (/^ff/.test(s)) return "multicast";
  if (/^2001:0?db8:/.test(s)) return "reserved";
  if (/^::ffff:/.test(s)) return "mapped";
  return "public";
}

function v4num(ip: string) {
  return ip.split(".").reduce((n, x) => n * 256 + Number(x), 0);
}

const SAMPLE = `2026-12-05 10:01:22 INFO  Accepted connection from 203.0.113.45:51544
2026-12-05 10:01:23 WARN  Failed login for root from 192.168.1.20 (port 22)
2026-12-05 10:01:24 INFO  Upstream 10.0.0.12:8080 healthy, fallback 10.0.0.13
2026-12-05 10:01:25 DEBUG IPv6 client [2001:db8:85a3::8a2e:370:7334]:443 via fe80::1%eth0
2026-12-05 10:01:26 INFO  DNS 8.8.8.8, 1.1.1.1 and 2606:4700:4700::1111; loopback 127.0.0.1 and ::1
Not IPs: version 1.2.3.4.5, 999.1.1.1, 12:30:45`;

export default function ExtractIpAddresses({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const deferred = useDeferredValue(text);
  const [which, setWhich] = useState<"both" | "4" | "6">("both");
  const [unique, setUnique] = useState(true);
  const [sort, setSort] = useState(false);
  const [ports, setPorts] = useState(false);
  const [hidePrivate, setHidePrivate] = useState(false);
  const hits = useMemo(() => {
    const map = new Map<string, Hit>();
    const list: Hit[] = [];
    const add = (h: Omit<Hit, "count">) => {
      const key = h.ip + (ports && h.port ? ":" + h.port : "");
      const ex = map.get(key);
      if (ex) ex.count++;
      else {
        const n = { ...h, count: 1 };
        map.set(key, n);
        list.push(n);
      }
      if (!unique && ex) list.push({ ...h, count: 1 });
    };
    if (which !== "6") for (const m of deferred.matchAll(V4)) add({ ip: m[1], v: 4, port: m[3], kind: kind4(m[1]) });
    if (which !== "4")
      for (const m of deferred.matchAll(V6)) {
        const ip = m[1];
        if (!ip.includes(":") || !validV6(ip)) continue;
        add({ ip, v: 6, port: m[0].startsWith("[") ? m[2] : undefined, kind: kind6(ip) });
      }
    let out = list;
    if (hidePrivate) out = out.filter((h) => h.kind === "public");
    if (sort) out = [...out].sort((x, y) => (x.v !== y.v ? x.v - y.v : x.v === 4 ? v4num(x.ip) - v4num(y.ip) : x.ip.localeCompare(y.ip)));
    return out;
  }, [deferred, which, unique, sort, ports, hidePrivate]);
  const result = hits.map((h) => (ports && h.port ? (h.v === 6 ? `[${h.ip}]:${h.port}` : `${h.ip}:${h.port}`) : h.ip)).join("\n");
  const n4 = hits.filter((h) => h.v === 4).length;
  const variant = (k: string) => (k === "public" ? "brand" : k === "private" ? "info" : "default");
  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-4">
        <Select
          label={t.version}
          value={which}
          onChange={(v) => setWhich(v as typeof which)}
          options={[
            { value: "both", label: t.both },
            { value: "4", label: "IPv4" },
            { value: "6", label: "IPv6" },
          ]}
        />
        <Check label={t.unique} v={unique} set={setUnique} />
        <Check label={t.sort} v={sort} set={setSort} />
        <Check label={t.keepPorts} v={ports} set={setPorts} />
        <Check label={t.publicOnly} v={hidePrivate} set={setHidePrivate} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={c.input} htmlFor="ip-in">
            <Button size="sm" variant="ghost" disabled={!text} onClick={() => setText("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="ip-in" className="code-field" dir="ltr" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} placeholder={t.placeholder} />
        </div>
        <div className="min-w-0">
          <PaneHeader label={fmt(t.found, { n: hits.length })}>
            <DownloadButton data={result} filename="ip-addresses.txt" c={c} />
            <CopyButton text={result} c={c} />
          </PaneHeader>
          <textarea readOnly className="code-field bg-surface-section" dir="ltr" value={result} aria-label={c.output} />
        </div>
      </div>
      <Stats>
        <Stat label={t.total} value={hits.length} />
        <Stat label="IPv4" value={n4} />
        <Stat label="IPv6" value={hits.length - n4} />
        <Stat label={t.k_public} value={hits.filter((h) => h.kind === "public").length} />
      </Stats>
      {hits.length > 0 && (
        <div className="overflow-auto rounded-2xl border border-border bg-surface-card">
          <table className="w-full min-w-[480px] text-sm">
            <thead className="bg-surface-section text-xs text-text-secondary">
              <tr>
                <th scope="col" className="px-3 py-2 text-start font-medium">{t.address}</th>
                <th scope="col" className="px-3 py-2 text-start font-medium">{t.version}</th>
                <th scope="col" className="px-3 py-2 text-start font-medium">{t.type}</th>
                <th scope="col" className="px-3 py-2 text-start font-medium">{t.port}</th>
                <th scope="col" className="px-3 py-2 text-end font-medium">{t.count}</th>
              </tr>
            </thead>
            <tbody>
              {hits.slice(0, 1000).map((h, i) => (
                <tr key={i} className="border-t border-border">
                  <td className="px-3 py-1.5 font-mono text-[12.5px] break-all" dir="ltr">{h.ip}</td>
                  <td className="px-3 py-1.5">IPv{h.v}</td>
                  <td className="px-3 py-1.5"><Badge variant={variant(h.kind)}>{t["k_" + h.kind]}</Badge></td>
                  <td className="px-3 py-1.5 font-mono" dir="ltr">{h.port ?? ""}</td>
                  <td className="px-3 py-1.5 text-end tabular-nums">{h.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
