"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Controls, CopyButton, DownloadButton, ErrorText, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DataTable } from "./_developer-3/ui";
import { blockSize, network, parseCidr4, v4, type Cidr4 } from "./_developer-3/ip";

type Mode = "count" | "prefix" | "hosts" | "vlsm";
const SHOW = 512; // rows rendered on screen
const MAX = 65536; // rows generated for export

type Row = { name: string; net: Cidr4; need?: number };

export default function CidrSplitter({ t, c }: ToolProps) {
  const [text, setText] = useState("10.0.0.0/24");
  const [mode, setMode] = useState<Mode>("count");
  const [count, setCount] = useState<number | null>(4);
  const [newPrefix, setNewPrefix] = useState("26");
  const [hosts, setHosts] = useState<number | null>(50);
  const [vlsm, setVlsm] = useState("Sales 100\nEngineering 50\nGuests 20\nLink 2");

  const base = useMemo(() => {
    const p = parseCidr4(text, 24);
    return p ? { ip: network(p).net, prefix: p.prefix } : null;
  }, [text]);

  const result = useMemo((): { rows: Row[]; err?: string; total?: number; prefix?: number } => {
    if (!base) return { rows: [] };
    if (mode === "vlsm") {
      const reqs = vlsm
        .split("\n")
        .map((l, i) => {
          const m = l.trim().match(/^(.*?)[\s,:;]*(\d+)$/);
          return m ? { name: m[1].trim() || fmt(t.subnetN, { n: i + 1 }), need: +m[2] } : null;
        })
        .filter((x): x is { name: string; need: number } => !!x && x.need > 0)
        .sort((a, b) => b.need - a.need);
      let cur = base.ip;
      const end = base.ip + blockSize(base.prefix);
      const rows: Row[] = [];
      for (const r of reqs) {
        let p = 32;
        while (p > 0 && (p >= 31 ? blockSize(p) : blockSize(p) - 2) < r.need) p--;
        if (r.need === 1) p = 32;
        if (p < base.prefix) return { rows, err: fmt(t.vlsmTooBig, { name: r.name }) };
        // align
        const size = blockSize(p);
        cur = Math.ceil(cur / size) * size;
        if (cur + size > end) return { rows, err: fmt(t.vlsmNoRoom, { name: r.name }) };
        rows.push({ name: r.name, net: { ip: cur, prefix: p }, need: r.need });
        cur += size;
      }
      return { rows, total: rows.length };
    }
    let p: number;
    if (mode === "prefix") p = +newPrefix;
    else if (mode === "count") {
      if (!count || count < 1) return { rows: [] };
      p = base.prefix + Math.ceil(Math.log2(count));
    } else {
      if (!hosts || hosts < 1) return { rows: [] };
      p = 32;
      while (p > 0 && (p >= 31 ? blockSize(p) : blockSize(p) - 2) < hosts) p--;
    }
    if (p > 32) return { rows: [], err: t.tooMany };
    if (p < base.prefix) return { rows: [], err: t.tooLarge };
    const total = 2 ** (p - base.prefix);
    const rows: Row[] = [];
    const size = blockSize(p);
    for (let i = 0; i < Math.min(total, MAX); i++) rows.push({ name: String(i + 1), net: { ip: base.ip + i * size, prefix: p } });
    return { rows, total, prefix: p };
  }, [base, mode, count, newPrefix, hosts, vlsm, t]);

  const csvRows = result.rows.map((r) => {
    const n = network(r.net);
    return [r.name, `${v4(n.net)}/${r.net.prefix}`, v4(n.mask), v4(n.first), v4(n.last), r.net.prefix >= 31 ? "" : v4(n.bc), String(n.usable), r.need ? String(r.need) : ""];
  });
  const csv = [["#", "subnet", "netmask", "first_host", "last_host", "broadcast", "usable_hosts", "requested"].join(","), ...csvRows.map((r) => r.join(","))].join("\n");
  const list = csvRows.map((r) => r[1]).join("\n");
  const prefixOpts = base ? Array.from({ length: 32 - base.prefix }, (_, i) => base.prefix + 1 + i).map((p) => ({ value: String(p), label: `/${p}` })) : [];

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-56 flex-1">
          <Input label={t.network} value={text} onChange={(e) => setText(e.target.value)} placeholder="10.0.0.0/16" dir="ltr" spellCheck={false} autoComplete="off" />
        </div>
        <Field label={t.splitBy}>
          <Segmented
            value={mode}
            onChange={setMode}
            label={t.splitBy}
            options={[
              { value: "count", label: t.byCount },
              { value: "prefix", label: t.byPrefix },
              { value: "hosts", label: t.byHosts },
              { value: "vlsm", label: t.byVlsm },
            ]}
          />
        </Field>
        {mode === "count" && <NumberField label={t.count} value={count} onChange={setCount} min={1} max={65536} className="w-40" />}
        {mode === "prefix" && <Select label={t.newPrefix} value={newPrefix} onChange={setNewPrefix} options={prefixOpts} containerClassName="w-36" />}
        {mode === "hosts" && <NumberField label={t.hostsPer} value={hosts} onChange={setHosts} min={1} className="w-40" />}
      </Controls>
      {mode === "vlsm" && (
        <Field label={t.vlsmLabel} hint={t.vlsmHint}>
          <textarea className="code-field min-h-32" value={vlsm} onChange={(e) => setVlsm(e.target.value)} dir="auto" spellCheck={false} />
        </Field>
      )}
      {!base && text.trim() && <ErrorText msg={t.invalid} />}
      <ErrorText msg={result.err} />
      {base && result.rows.length > 0 && (
        <>
          <Stats>
            <Stat label={t.parent} value={<span dir="ltr">{`${v4(base.ip)}/${base.prefix}`}</span>} />
            <Stat label={t.subnets} value={(result.total ?? result.rows.length).toLocaleString("en-US")} />
            {result.prefix !== undefined && <Stat label={t.newPrefix} value={`/${result.prefix}`} />}
            {result.prefix !== undefined && <Stat label={t.hostsEach} value={(result.prefix >= 31 ? blockSize(result.prefix) : blockSize(result.prefix) - 2).toLocaleString("en-US")} />}
          </Stats>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <CopyButton text={list} c={c} />
            <DownloadButton data={csv} filename="subnets.csv" type="text/csv;charset=utf-8" c={c} label={t.csv} />
          </div>
          <DataTable
            className="max-h-[32rem]"
            head={[mode === "vlsm" ? t.name : "#", t.subnet, t.range, t.broadcast, t.usable, ...(mode === "vlsm" ? [t.requested] : [])]}
            rows={csvRows.slice(0, SHOW).map((r) => [r[0], r[1], `${r[3]} - ${r[4]}`, r[5] || "-", r[6], ...(mode === "vlsm" ? [r[7]] : [])])}
          />
          {result.rows.length > SHOW && <p className="text-xs text-text-tertiary">{fmt(t.truncated, { shown: SHOW, total: Math.min(result.total ?? 0, MAX).toLocaleString("en-US") })}</p>}
          {(result.total ?? 0) > MAX && <p className="text-xs text-text-tertiary">{fmt(t.capped, { max: MAX.toLocaleString("en-US") })}</p>}
          {mode === "count" && count && 2 ** Math.ceil(Math.log2(count)) !== count && <p className="text-xs text-text-tertiary">{fmt(t.rounded, { n: count, m: 2 ** Math.ceil(Math.log2(count)) })}</p>}
        </>
      )}
    </div>
  );
}
