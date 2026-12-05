"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { CopyButton, Field, Segmented, fmt, type ToolProps } from "./kit";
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
        <div className="panel overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-start text-xs text-text-tertiary">
                <th className="px-3 py-2 text-start font-medium">{t.port}</th>
                <th className="px-3 py-2 text-start font-medium">{t.protocol}</th>
                <th className="px-3 py-2 text-start font-medium">{t.service}</th>
                <th className="px-3 py-2 text-start font-medium">{t.notes}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.port}-${r.service}`} className={`border-b border-border last:border-0 ${num === r.port ? "bg-surface-section" : ""}`}>
                  <td dir="ltr" className="px-3 py-2 text-start font-mono font-semibold tabular-nums text-text-primary">{r.port}</td>
                  <td className="px-3 py-2"><Badge variant={r.proto === "udp" ? "info" : r.proto === "tcp" ? "success" : "brand"}>{protoLabel(r.proto)}</Badge></td>
                  <td className="px-3 py-2">
                    <div dir="ltr" className="text-start font-medium text-text-primary">{r.service}</div>
                    <div className="text-xs text-text-tertiary">{t[`c_${r.cat}`]}</div>
                  </td>
                  <td className="px-3 py-2 text-text-secondary">{r.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        num == null && <p className="text-sm text-text-tertiary">{t.noMatch}</p>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
