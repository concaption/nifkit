"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { CopyButton, DataTable, Field, Segmented, fmt, type ToolProps } from "./kit";
import { PORTS } from "./_network/ports";

type ProtoFilter = "all" | "tcp" | "udp";

function rangeNote(t: Record<string, string>, n: number) {
  if (!Number.isInteger(n) || n < 0 || n > 65535) return t.rangeBad;
  if (n <= 1023) return fmt(t.rangeWell, { n });
  if (n <= 49151) return fmt(t.rangeReg, { n });
  return fmt(t.rangeDyn, { n });
}

export default function PortReference({ t, c }: ToolProps) {
  const [q, setQ] = useState("");
  const [proto, setProto] = useState<ProtoFilter>("all");
  const [cat, setCat] = useState("all");
  const cats = useMemo(() => [...new Set(PORTS.map((p) => p[3]))].sort((a, b) => (t[`c_${a}`] ?? a).localeCompare(t[`c_${b}`] ?? b)), [t]);
  const needle = q.trim().toLowerCase();
  const num = /^\d+$/.test(needle) ? Number(needle) : null;
  const rows = PORTS.map((p, i) => ({ port: p[0], proto: p[1], service: p[2], cat: p[3], desc: t[`p${i}`] ?? "" })).filter((r) => {
    if (proto !== "all" && r.proto !== proto && r.proto !== "both") return false;
    if (cat !== "all" && r.cat !== cat) return false;
    if (!needle) return true;
    if (num != null) return String(r.port).startsWith(needle);
    return r.service.toLowerCase().includes(needle) || r.desc.toLowerCase().includes(needle) || (t[`c_${r.cat}`] ?? "").toLowerCase().includes(needle);
  });
  const exact = num != null ? rows.filter((r) => r.port === num) : [];
  const csv = ["port,protocol,service,category,notes", ...rows.map((r) => [r.port, r.proto, r.service, t[`c_${r.cat}`], r.desc].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))].join("\n");
  const protoLabel = (p: string) => (p === "both" ? t.both : p.toUpperCase());
  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-4">
        <div className="min-w-[12rem] flex-1">
          <SearchInput value={q} onChange={setQ} placeholder={t.searchPh} ariaLabel={t.search} />
        </div>
        <Field label={t.protocol}>
          <Segmented label={t.protocol} value={proto} onChange={setProto} options={[{ value: "all", label: t.all }, { value: "tcp", label: "TCP" }, { value: "udp", label: "UDP" }]} />
        </Field>
        <div className="w-56">
          <Select label={t.category} value={cat} onChange={setCat} options={[{ value: "all", label: t.all }, ...cats.map((x) => ({ value: x, label: t[`c_${x}`] ?? x }))]} />
        </div>
      </div>
      {num != null && (
        <div className="panel space-y-1 text-sm" aria-live="polite">
          <p className="text-text-primary">{rangeNote(t, num)}</p>
          {exact.length === 0 && num <= 65535 && <p className="text-text-tertiary">{t.noMatch}</p>}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs text-text-tertiary">{fmt(t.count, { n: rows.length })}</p>
        <span className="ms-auto">
          <CopyButton text={csv} c={c} />
        </span>
      </div>
      {rows.length > 0 ? (
        <DataTable
          maxHeight={null}
          caption={t.service}
          rows={rows}
          rowKey={(r) => `${r.port}-${r.service}`}
          rowClassName={(r) => (num === r.port ? "bg-surface-section" : undefined)}
          columns={[
            { key: "port", header: t.port, numeric: true, align: "start", className: "font-mono font-semibold", render: (r) => r.port },
            { key: "proto", header: t.protocol, render: (r) => <Badge variant={r.proto === "udp" ? "info" : r.proto === "tcp" ? "success" : "brand"}>{protoLabel(r.proto)}</Badge> },
            {
              key: "service",
              header: t.service,
              render: (r) => (
                <>
                  <div dir="ltr" className="text-start font-medium text-text-primary">{r.service}</div>
                  <div className="text-xs text-text-tertiary">{t[`c_${r.cat}`]}</div>
                </>
              ),
            },
            { key: "notes", header: t.notes, wrap: true, className: "min-w-48 text-text-secondary", render: (r) => r.desc },
          ]}
        />
      ) : (
        num == null && <p className="text-sm text-text-tertiary">{t.noMatch}</p>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
