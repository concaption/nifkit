"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Controls, ErrorText, fmt, type ToolProps } from "./kit";
import { DataTable, KVList } from "./_developer-3/ui";
import { V6_MAX, bigCount, bin128, compress6, expand6, kindOf6, mask6, parseV6, reverse6, v4 } from "./_developer-3/ip";

const SHOW = 16;

function parse(s: string) {
  const m = s.trim().match(/^(.+?)(?:\/(\d{1,3}))?$/);
  if (!m) return null;
  const ip = parseV6(m[1]);
  const p = m[2] === undefined ? 64 : +m[2];
  return ip === null || p > 128 ? null : { ip, prefix: p, explicit: m[2] !== undefined };
}

export default function Ipv6Calculator({ t, c }: ToolProps) {
  const [text, setText] = useState("2001:db8:85a3::8a2e:370:7334/64");
  const [sub, setSub] = useState("");
  const p = useMemo(() => parse(text), [text]);

  if (!p)
    return (
      <div className="space-y-4">
        <Controls>
          <div className="min-w-64 flex-1">
            <Input label={t.input} value={text} onChange={(e) => setText(e.target.value)} dir="ltr" spellCheck={false} autoComplete="off" />
          </div>
        </Controls>
        {text.trim() && <ErrorText msg={t.invalid} />}
      </div>
    );

  const mask = mask6(p.prefix);
  const net = p.ip & mask;
  const last = net | (~mask & V6_MAX);
  const g = expand6(p.ip).split(":").map((x) => parseInt(x, 16));
  let embedded = "";
  const kind = kindOf6(p.ip);
  if (kind === "kindMapped" || kind === "kindNat64") embedded = v4((g[6] << 16) + g[7]);
  else if (kind === "kind6to4") embedded = v4((g[1] << 16) + g[2]);
  else if (kind === "kindTeredo") embedded = v4(~((g[6] << 16) + g[7]) >>> 0);

  const nibbleZone = Math.floor(p.prefix / 4);
  const rows = [
    { label: t.compressed, value: compress6(p.ip), highlight: true },
    { label: t.expanded, value: expand6(p.ip) },
    { label: t.network, value: `${compress6(net, false)}/${p.prefix}` },
    { label: t.networkExpanded, value: expand6(net) },
    { label: t.first, value: compress6(net, false) },
    { label: t.last, value: compress6(last, false) },
    { label: t.mask, value: compress6(mask, false) },
    { label: t.total, value: bigCount(128 - p.prefix) },
    ...(p.prefix < 64 ? [{ label: t.subnets64, value: bigCount(64 - p.prefix) }] : []),
    { label: t.type, value: t[kind] },
    ...(embedded ? [{ label: t.embedded, value: embedded }] : []),
    { label: t.reverse, value: reverse6(p.ip) },
    { label: t.reverseZone, value: nibbleZone ? reverse6(p.ip, nibbleZone) : "ip6.arpa" },
    { label: t.integer, value: p.ip.toString() },
    { label: t.hex, value: "0x" + p.ip.toString(16).padStart(32, "0") },
    { label: t.binary, value: bin128(p.ip).replace(/(.{16})(?!$)/g, "$1 ") },
  ];

  const subPrefix = sub ? +sub : Math.min(128, p.prefix + 4);
  const subBits = subPrefix - p.prefix;
  const subCount = 1n << BigInt(Math.max(0, subBits));
  const step = 1n << BigInt(128 - subPrefix);
  const subs: string[][] = [];
  for (let i = 0n; i < subCount && i < BigInt(SHOW); i++) {
    const s = net + i * step;
    subs.push([String(i + 1n), `${compress6(s, false)}/${subPrefix}`, compress6(s + step - 1n, false)]);
  }
  const subOpts = Array.from({ length: Math.min(128 - p.prefix, 32) }, (_, i) => p.prefix + 1 + i).map((x) => ({ value: String(x), label: `/${x}` }));

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-64 flex-1">
          <Input label={t.input} value={text} onChange={(e) => setText(e.target.value)} dir="ltr" spellCheck={false} autoComplete="off" />
        </div>
      </Controls>
      <p className="text-xs text-text-tertiary">{p.explicit ? t.hint : t.assumed}</p>
      <KVList rows={rows} c={c} />
      {p.prefix < 128 && (
        <div className="panel space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="text-sm font-medium text-text-primary">{t.subnetsTitle}</h2>
            <Select label={t.subPrefix} value={String(subPrefix)} onChange={setSub} options={subOpts} containerClassName="w-32" size="sm" />
          </div>
          <DataTable head={["#", t.subnet, t.last]} rows={subs} />
          <p className="text-xs text-text-tertiary">{fmt(t.subnetsCount, { n: bigCount(subBits), shown: subs.length })}</p>
        </div>
      )}
    </div>
  );
}
