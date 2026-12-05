"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, Field, Output, type ToolProps } from "./kit";
import { KVEditor } from "./_developer-2/ui";
import { buildQuery, parsePairs, queryOf } from "./_developer-2/qs";
import type { KV } from "./_developer-2/request";

export default function QueryStringBuilder({ t, c }: ToolProps) {
  const [base, setBase] = useState("https://example.com/search");
  const [rows, setRows] = useState<KV[]>([
    { key: "q", value: "running shoes & socks", on: true },
    { key: "page", value: "2", on: true },
    { key: "filter[color]", value: "blue", on: true },
    { key: "sort", value: "", on: true },
  ]);
  const [o, setO] = useState({ plus: false, strict: true, skipEmpty: true, sort: false, keepBrackets: false });
  const [paste, setPaste] = useState("");
  const qs = buildQuery(rows, o);
  const b = base.trim().replace(/[?&]+$/, "");
  const full = b ? (qs ? `${b}${b.includes("?") ? "&" : "?"}${qs}` : b) : qs ? `?${qs}` : "";
  const flag = (k: keyof typeof o, label: string) => <Check label={label} v={o[k]} set={(v) => setO({ ...o, [k]: v })} />;

  function load() {
    const q = queryOf(paste);
    const pairs = parsePairs(q, true);
    if (pairs.length) setRows(pairs.map((p) => ({ key: p.key, value: p.value, on: true })));
    const s = paste.trim();
    const qi = s.indexOf("?");
    if (qi > 0) setBase(s.slice(0, qi));
    setPaste("");
  }

  return (
    <div className="space-y-4">
      <div className="panel space-y-4">
        <Field label={t.base} hint={t.baseHint}>
          <input className="field font-mono text-[13px]" dir="ltr" value={base} onChange={(e) => setBase(e.target.value)} spellCheck={false} placeholder="https://example.com/path" />
        </Field>
        <div>
          <span className="label">{t.params}</span>
          <KVEditor rows={rows} set={setRows} t={t} />
        </div>
      </div>
      <div className="panel flex flex-wrap gap-x-5">
        {flag("strict", t.strict)}
        {flag("plus", t.plus)}
        {flag("skipEmpty", t.skipEmpty)}
        {flag("sort", t.sort)}
        {flag("keepBrackets", t.keepBrackets)}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Output value={qs} c={c} label={t.query} rows={4} />
        <Output value={full} c={c} label={t.full} rows={4} />
      </div>
      <div className="panel flex flex-wrap items-end gap-3">
        <Field label={t.import} className="min-w-[14rem] flex-1">
          <input className="field font-mono text-[13px]" dir="ltr" value={paste} onChange={(e) => setPaste(e.target.value)} onKeyDown={(e) => e.key === "Enter" && paste.trim() && load()} placeholder="https://example.com/?a=1&b=2" spellCheck={false} />
        </Field>
        <Button type="button" variant="secondary" disabled={!paste.trim()} onClick={load}>
          {t.load}
        </Button>
      </div>
    </div>
  );
}
