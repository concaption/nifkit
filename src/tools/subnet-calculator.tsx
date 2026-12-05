"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Controls, ErrorText, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DataTable, KVList } from "./_developer-3/ui";
import { binDotted, blockSize, classOf, hex32, kindOf4, maskOf, network, parseCidr4, reverse4, v4 } from "./_developer-3/ip";

const PREFIXES = Array.from({ length: 33 }, (_, p) => p);

export default function SubnetCalculator({ t, c }: ToolProps) {
  const [text, setText] = useState("192.168.1.10/24");
  const parsed = useMemo(() => parseCidr4(text, 24), [text]);
  const setPrefix = (p: string) => {
    const ip = text.trim().split(/[\s/]/)[0] || "0.0.0.0";
    setText(`${ip}/${p}`);
  };

  const n = parsed ? network(parsed) : null;
  const rows: { label: string; value: string; highlight?: boolean }[] =
    parsed && n
      ? [
          { label: t.address, value: v4(parsed.ip) },
          { label: t.cidr, value: `${v4(n.net)}/${parsed.prefix}`, highlight: true },
          { label: t.netmask, value: v4(n.mask) },
          { label: t.wildcard, value: v4(n.wildcard) },
          { label: t.network, value: v4(n.net) },
          { label: t.broadcast, value: parsed.prefix >= 31 ? "" : v4(n.bc) },
          { label: t.firstHost, value: v4(n.first) },
          { label: t.lastHost, value: v4(n.last) },
          { label: t.hostRange, value: `${v4(n.first)} - ${v4(n.last)}` },
          { label: t.usable, value: n.usable.toLocaleString("en-US") },
          { label: t.total, value: n.total.toLocaleString("en-US") },
          { label: t.ipClass, value: classOf(parsed.ip) },
          { label: t.type, value: t[kindOf4(parsed.ip)] },
          { label: t.binaryIp, value: binDotted(parsed.ip) },
          { label: t.binaryMask, value: binDotted(n.mask) },
          { label: t.hexIp, value: "0x" + hex32(parsed.ip).toUpperCase() },
          { label: t.integer, value: String(parsed.ip) },
          { label: t.reverse, value: reverse4(parsed.ip) },
        ]
      : [];

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-0 flex-[2] basis-64">
          <Input label={t.ipLabel} value={text} onChange={(e) => setText(e.target.value)} placeholder="10.0.0.1/24" spellCheck={false} dir="ltr" autoComplete="off" />
        </div>
        <Select
          label={t.prefix}
          value={parsed ? String(parsed.prefix) : "24"}
          onChange={setPrefix}
          containerClassName="w-full sm:w-72"
          searchable
          options={PREFIXES.map((p) => ({ value: String(p), label: `/${p}  ${v4(maskOf(p))}` }))}
        />
      </Controls>
      <p className="text-xs text-text-tertiary">{t.hint}</p>
      {!parsed && text.trim() && <ErrorText msg={t.invalid} />}
      {parsed && n && (
        <>
          {parsed.prefix === 31 && <p className="text-sm text-text-secondary">{t.note31}</p>}
          <Stats>
            <Stat live label={t.cidr} value={<span dir="ltr" className="max-sm:text-lg">{`${v4(n.net)}/${parsed.prefix}`}</span>} />
            <Stat label={t.usable} value={n.usable.toLocaleString("en-US")} />
            <Stat label={t.firstHost} value={<span dir="ltr" className="max-sm:text-lg">{v4(n.first)}</span>} />
            <Stat label={t.lastHost} value={<span dir="ltr" className="max-sm:text-lg">{v4(n.last)}</span>} />
          </Stats>
          {/* Two columns on wide screens so the 18 rows don't make a very tall page. */}
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <KVList rows={rows.slice(0, 9)} c={c} />
            <KVList rows={rows.slice(9)} c={c} />
          </div>
        </>
      )}
      <details className="panel">
        <summary className="cursor-pointer text-sm font-medium text-text-primary">{t.reference}</summary>
        <DataTable
          className="mt-3 max-h-96"
          head={[t.prefix, t.netmask, t.wildcard, t.total, t.usable]}
          rows={PREFIXES.slice()
            .reverse()
            .map((p) => [
              <span key="p" className={parsed?.prefix === p ? "font-semibold text-brand-primary" : undefined}>{`/${p}`}</span>,
              v4(maskOf(p)),
              v4(~maskOf(p) >>> 0),
              blockSize(p).toLocaleString("en-US"),
              (p === 32 ? 1 : p === 31 ? 2 : blockSize(p) - 2).toLocaleString("en-US"),
            ])}
        />
        <p className="mt-2 text-xs text-text-tertiary">{fmt(t.referenceHint, { n: 33 })}</p>
      </details>
    </div>
  );
}
