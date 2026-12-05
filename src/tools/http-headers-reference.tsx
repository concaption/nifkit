"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { CopyButton, Field, Segmented, fmt, type ToolProps } from "./kit";
import { HEADERS } from "./_developer-2/headers-data";

export default function HttpHeadersReference({ t, c }: ToolProps) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<"all" | "req" | "res">("all");
  const [cat, setCat] = useState("all");
  const cats = useMemo(() => [...new Set(HEADERS.map((h) => h[2]))], []);
  const needle = q.trim().toLowerCase();
  const list = HEADERS.filter(([name, dir, category, ex]) => {
    if (kind !== "all" && dir !== kind && dir !== "both") return false;
    if (cat !== "all" && category !== cat) return false;
    if (!needle) return true;
    return name.toLowerCase().includes(needle) || ex.toLowerCase().includes(needle) || (t[`h_${name.toLowerCase()}`] ?? "").toLowerCase().includes(needle);
  });
  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-4">
        <div className="min-w-[12rem] flex-1">
          <SearchInput value={q} onChange={setQ} placeholder={t.search} />
        </div>
        <Field label={t.kind}>
          <Segmented label={t.kind} value={kind} onChange={setKind} options={[{ value: "all", label: t.all }, { value: "req", label: t.req }, { value: "res", label: t.res }]} />
        </Field>
        <div className="w-52">
          <Select label={t.category} value={cat} onChange={setCat} options={[{ value: "all", label: t.allCats }, ...cats.map((x) => ({ value: x, label: t[`c_${x}`] ?? x }))]} />
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{fmt(t.count, { n: list.length })}</p>
      <div className="grid gap-3 md:grid-cols-2">
        {list.map(([name, dir, category, ex]) => (
          <div key={name} className="panel min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 dir="ltr" className="font-mono text-[15px] font-semibold text-text-primary">{name}</h3>
              <Badge variant={dir === "req" ? "info" : dir === "res" ? "success" : "brand"}>{t[dir]}</Badge>
              <Badge>{t[`c_${category}`]}</Badge>
            </div>
            <p className="text-sm text-text-secondary">{t[`h_${name.toLowerCase()}`]}</p>
            <div className="flex items-center gap-2">
              <code dir="ltr" className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-lg bg-surface-section px-3 py-1.5 font-mono text-[12.5px] text-text-primary">{ex}</code>
              <CopyButton text={ex} c={c} variant="ghost" />
            </div>
          </div>
        ))}
      </div>
      {!list.length && <p className="text-sm text-text-tertiary">{t.none}</p>}
    </div>
  );
}
