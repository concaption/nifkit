"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { SearchInput } from "@/components/ui/SearchInput";
import { Segmented, fmt, type ToolProps } from "./kit";
import { BASIC, ENHANCED, PROVIDER, type Action, type Kind } from "./_outreach/smtp-data";

const KIND_VARIANT: Record<Kind, "success" | "info" | "warning" | "error"> = { ok: "success", int: "info", soft: "warning", hard: "error", block: "error" };

type Row = { id: string; code: string; group: "basic" | "enhanced" | "provider"; kind: Kind; action: Action; text: string; provider?: string; enh?: string };

export default function SmtpResponseCodes({ t }: ToolProps) {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState<"all" | "basic" | "enhanced" | "provider">("all");

  const rows = useMemo<Row[]>(
    () => [
      ...PROVIDER.map(([id, provider, code, kind, action]) => ({ id: `p_${id}`, code, group: "provider" as const, kind, action, provider, text: t[`p_${id}`] ?? "" })),
      ...BASIC.map(([code, kind, action]) => ({ id: `b_${code}`, code, group: "basic" as const, kind, action, text: t[`b_${code}`] ?? "" })),
      ...ENHANCED.map(([sd, kind, action]) => ({ id: `e_${sd}`, code: `X.${sd}`, enh: sd, group: "enhanced" as const, kind, action, text: t[`e_${sd.replace(".", "_")}`] ?? "" })),
    ],
    [t],
  );

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const basic = [...needle.matchAll(/(?:^|[^\d.])([2-5]\d\d)(?![\d.])/g)].map((m) => m[1]);
    const enh = [...needle.matchAll(/([245x])\.(\d{1,3})\.(\d{1,3})/g)].map((m) => `${m[2]}.${m[3]}`);
    return rows.filter((r) => {
      if (group !== "all" && r.group !== group) return false;
      if (!needle) return true;
      if (basic.length || enh.length) {
        if (r.group === "basic") return basic.includes(r.code);
        if (r.group === "enhanced") return enh.includes(r.enh!);
        return (basic.some((b) => r.code.startsWith(b)) && (!enh.length || enh.some((e) => r.code.includes(`.${e}`)))) || r.code.toLowerCase().includes(needle);
      }
      return r.code.toLowerCase().includes(needle) || r.text.toLowerCase().includes(needle) || (r.provider ?? "").toLowerCase().includes(needle);
    });
  }, [rows, q, group]);

  const kindLabel = (k: Kind) => t[`k_${k}`];

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-4">
        <div className="min-w-[12rem] flex-1">
          <SearchInput value={q} onChange={setQ} placeholder={t.search} />
        </div>
        <Segmented
          label={t.group}
          value={group}
          onChange={setGroup}
          options={[
            { value: "all", label: t.all },
            { value: "basic", label: t.basic },
            { value: "enhanced", label: t.enhanced },
            { value: "provider", label: t.provider },
          ]}
        />
      </div>
      <p className="text-xs text-text-tertiary">{fmt(t.count, { n: list.length })}</p>
      <div className="grid gap-3 md:grid-cols-2">
        {list.map((r) => (
          <div key={r.id} className="panel min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 dir="ltr" className="font-mono text-[15px] font-semibold text-text-primary">
                {r.code}
              </h3>
              {r.provider && <Badge variant="brand">{r.provider}</Badge>}
              {r.group === "enhanced" ? (
                r.kind === "ok" ? (
                  <Badge variant="success">{kindLabel("ok")}</Badge>
                ) : (
                  <>
                    <Badge variant="warning">4.{r.enh}: {kindLabel("soft")}</Badge>
                    <Badge variant={KIND_VARIANT[r.kind]}>5.{r.enh}: {kindLabel(r.kind)}</Badge>
                  </>
                )
              ) : (
                <Badge variant={KIND_VARIANT[r.kind]}>{kindLabel(r.kind)}</Badge>
              )}
            </div>
            <p className="text-sm text-text-primary">{r.text}</p>
            {r.action !== "none" && <p className="text-sm text-text-secondary">{t[`a_${r.action}`]}</p>}
          </div>
        ))}
      </div>
      <p className="text-xs text-text-tertiary">{t.legend}</p>
    </div>
  );
}
