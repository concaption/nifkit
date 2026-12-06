"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { NumberField } from "@/components/ui/NumberField";
import { Check, CopyButton, DownloadButton, ErrorText, fmt, Output, Stat, Stats, type ToolProps } from "./kit";
import { CodeInput } from "./_dev-validate/ui";
import { classify, fmt4, fmt6, expand6, maskBig, parseIp } from "./_network/ip";

type Row =
  | { ok: true; input: string; v: 4 | 6; prefix: number; network: bigint; last: bigint; first: bigint; lastUsable: bigint; total: bigint; usable: bigint; mask: bigint; hostBitsSet: boolean; kind: string }
  | { ok: false; input: string; line: number };

const SAMPLE = "192.168.1.0/24\n10.0.0.0/8\n172.16.5.4/30\n203.0.113.7\n2001:db8::/120\nfe80::/64";

function parseCidr(s: string): Omit<Extract<Row, { ok: true }>, "input"> | null {
  const [a, p, extra] = s.split("/");
  if (extra !== undefined) return null;
  const ip = parseIp(a);
  if (!ip || ip.zone) return null;
  const bits = ip.v === 4 ? 32 : 128;
  let prefix = bits;
  if (p !== undefined) {
    if (!/^\d{1,3}$/.test(p)) {
      // dotted netmask, IPv4 only
      const m = ip.v === 4 ? parseIp(p) : null;
      if (!m || m.v !== 4) return null;
      const bin = m.n.toString(2).padStart(32, "0");
      if (!/^1*0*$/.test(bin)) return null;
      prefix = bin.indexOf("0") < 0 ? 32 : bin.indexOf("0");
    } else prefix = Number(p);
    if (prefix > bits) return null;
  }
  const mask = maskBig(prefix, bits);
  const all = (1n << BigInt(bits)) - 1n;
  const network = ip.n & mask;
  const last = network | (~mask & all);
  const total = 1n << BigInt(bits - prefix);
  // IPv4: network and broadcast are not usable for /0../30. /31 (RFC 3021) and /32 use every address.
  // IPv6 has no broadcast; the all-zero subnet-router anycast is still commonly skipped only by convention, so all count.
  const v4Excl = ip.v === 4 && prefix <= 30;
  return {
    ok: true,
    v: ip.v,
    prefix,
    network,
    last,
    first: v4Excl ? network + 1n : network,
    lastUsable: v4Excl ? last - 1n : last,
    total,
    usable: v4Excl ? total - 2n : total,
    mask,
    hostBitsSet: ip.n !== network,
    kind: classify({ v: ip.v, n: network }),
  };
}

const big = (n: bigint) => n.toLocaleString("en-US");

export default function CidrToIpRange({ t, c }: ToolProps) {
  const [text, setText] = useState("");
  const [expand, setExpand] = useState(false);
  const [usableOnly, setUsableOnly] = useState(true);
  const [full6, setFull6] = useState(false);
  const [cap, setCap] = useState<number | null>(65536);
  const f6 = full6 ? expand6 : fmt6;
  const ipStr = (v: 4 | 6, n: bigint) => (v === 4 ? fmt4(n) : f6(n));

  const rows: Row[] = useMemo(
    () =>
      text
        .split(/\r?\n/)
        .map((l, i) => [l.replace(/#.*$/, "").trim(), i + 1] as const)
        .filter(([l]) => l)
        .flatMap(([l, line]) =>
          l
            .split(/[\s,;]+/)
            .filter(Boolean)
            .map((x) => {
              const r = parseCidr(x);
              return r ? { ...r, input: x } : ({ ok: false, input: x, line } as Row);
            }),
        ),
    [text],
  );
  const good = useMemo(() => rows.filter((r): r is Extract<Row, { ok: true }> => r.ok), [rows]);
  const bad = rows.filter((r): r is Extract<Row, { ok: false }> => !r.ok);
  const total = good.reduce((s, r) => s + r.total, 0n);

  const expanded = useMemo(() => {
    if (!expand) return { text: "", shown: 0n, truncated: false };
    const limit = BigInt(Math.max(1, Math.min(1_000_000, cap ?? 65536)));
    const out: string[] = [];
    let n = 0n;
    let truncated = false;
    outer: for (const r of good) {
      const a = usableOnly ? r.first : r.network;
      const b = usableOnly ? r.lastUsable : r.last;
      for (let x = a; x <= b; x++) {
        if (n >= limit) {
          truncated = true;
          break outer;
        }
        out.push(r.v === 4 ? fmt4(x) : f6(x));
        n++;
      }
    }
    return { text: out.join("\n"), shown: n, truncated };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expand, cap, usableOnly, good, full6]);

  const csv = [
    "input,version,network,prefix,first,last,first_usable,last_usable,total,usable,netmask,wildcard,broadcast",
    ...good.map((r) => {
      const bits = r.v === 4 ? 32 : 128;
      const wild = ~r.mask & ((1n << BigInt(bits)) - 1n);
      return [r.input, `IPv${r.v}`, ipStr(r.v, r.network), r.prefix, ipStr(r.v, r.network), ipStr(r.v, r.last), ipStr(r.v, r.first), ipStr(r.v, r.lastUsable), r.total.toString(), r.usable.toString(), ipStr(r.v, r.mask), ipStr(r.v, wild), r.v === 4 && r.prefix <= 30 ? fmt4(r.last) : ""].join(",");
    }),
  ].join("\n");
  const ranges = good.map((r) => `${ipStr(r.v, r.network)}-${ipStr(r.v, r.last)}`).join("\n");

  return (
    <div className="space-y-4">
      <CodeInput id="cidr-input" value={text} onChange={setText} label={t.input} accept=".txt,.csv,.conf,.list,text/plain" sample={SAMPLE} t={t} c={c} placeholder={t.placeholder} className="min-h-40" />
      {rows.length > 0 && (
        <>
          <Stats>
            <Stat label={t.blocks} value={good.length} />
            <Stat label={t.totalAddrs} value={big(total)} />
            <Stat label={t.invalid} value={bad.length} />
          </Stats>
          {bad.length > 0 && (
            <ErrorText
              variant="panel"
              msg={
                <div className="space-y-1">
                  {bad.map((b, i) => (
                    <p key={i}>
                      {fmt(t.badLine, { line: b.line })} <code dir="ltr" className="font-mono">{b.input}</code>
                    </p>
                  ))}
                </div>
              }
            />
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Check label={t.full6} v={full6} set={setFull6} />
            <span className="ms-auto" />
            <CopyButton text={ranges} c={c} />
            <DownloadButton data={csv} filename="cidr-ranges.csv" type="text/csv" c={c} label={t.csv} disabled={!good.length} />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {good.map((r, i) => {
              const bits = r.v === 4 ? 32 : 128;
              const wild = ~r.mask & ((1n << BigInt(bits)) - 1n);
              const items: [string, string][] = [
                [t.network, `${ipStr(r.v, r.network)}/${r.prefix}`],
                [t.range, `${ipStr(r.v, r.network)} - ${ipStr(r.v, r.last)}`],
                [t.usableRange, r.usable > 0n ? `${ipStr(r.v, r.first)} - ${ipStr(r.v, r.lastUsable)}` : "-"],
                [t.total, big(r.total)],
                [t.usable, big(r.usable)],
                [t.netmask, ipStr(r.v, r.mask)],
                [t.wildcard, ipStr(r.v, wild)],
              ];
              if (r.v === 4 && r.prefix <= 30) items.push([t.broadcast, fmt4(r.last)]);
              return (
                <div key={i} className="panel min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <code dir="ltr" className="font-mono text-[15px] font-semibold text-text-primary">{r.input}</code>
                    <Badge variant="brand">IPv{r.v}</Badge>
                    <Badge>{t[`k_${r.kind}`] ?? r.kind}</Badge>
                  </div>
                  {r.hostBitsSet && <p className="text-xs text-semantic-warning-muted-foreground">{fmt(t.hostBits, { n: `${ipStr(r.v, r.network)}/${r.prefix}` })}</p>}
                  <dl className="grid gap-x-3 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
                    {items.map(([k, v]) => (
                      <div key={k} className="contents">
                        <dt className="text-text-tertiary">{k}</dt>
                        <dd dir="ltr" className="min-w-0 break-all text-start font-mono text-text-primary">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              );
            })}
          </div>
          <div className="panel space-y-3">
            <div className="flex flex-wrap items-end gap-4">
              <Check label={t.expand} v={expand} set={setExpand} />
              <Check label={t.usableOnly} v={usableOnly} set={setUsableOnly} />
              <div className="w-40">
                <NumberField label={t.cap} value={cap} onChange={setCap} min={1} max={1000000} step={1} />
              </div>
            </div>
            {expand && (
              <>
                <Output value={expanded.text} c={c} label={fmt(t.listed, { n: big(expanded.shown) })} filename="ip-addresses.txt" rows={10} />
                {expanded.truncated && <p className="text-xs text-semantic-warning-muted-foreground">{fmt(t.truncated, { n: big(expanded.shown) })}</p>}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
