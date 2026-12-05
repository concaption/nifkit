"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { SearchInput } from "@/components/ui/SearchInput";
import { Check, CopyButton, Panel, PaneHeader, Segmented, copyText, fmt, type ToolProps } from "./kit";
import { cn } from "@/lib/utils";
import { findVars, renderVars, varKey } from "./_outreach-2/text";

type Cat = "first" | "follow" | "breakup" | "referral" | "reengage";
// Template ids and categories. The words live in the strings file (tpl_<id>_name, _when, _subject, _body).
const TEMPLATES: { id: string; cat: Cat }[] = [
  { id: "aida", cat: "first" },
  { id: "pas", cat: "first" },
  { id: "bab", cat: "first" },
  { id: "quick", cat: "first" },
  { id: "trigger", cat: "first" },
  { id: "oia", cat: "first" },
  { id: "proof", cat: "first" },
  { id: "resource", cat: "first" },
  { id: "video", cat: "first" },
  { id: "plain", cat: "first" },
  { id: "bump", cat: "follow" },
  { id: "angle", cat: "follow" },
  { id: "value", cat: "follow" },
  { id: "breakup", cat: "breakup" },
  { id: "rightperson", cat: "referral" },
  { id: "mutual", cat: "referral" },
  { id: "revive", cat: "reengage" },
  { id: "moved", cat: "reengage" },
];

export default function ColdEmailTemplates({ t, c }: ToolProps) {
  const [cat, setCat] = useState<"all" | Cat>("all");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState("aida");
  const [values, setValues] = useState<Record<string, string>>({});
  const [keepEmpty, setKeepEmpty] = useState(true);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return TEMPLATES.filter((x) => (cat === "all" || x.cat === cat) && (!needle || [t[`tpl_${x.id}_name`], t[`tpl_${x.id}_when`], t[`tpl_${x.id}_body`]].join(" ").toLowerCase().includes(needle)));
  }, [cat, q, t]);

  const cur = TEMPLATES.find((x) => x.id === sel) ?? TEMPLATES[0];
  const subject = t[`tpl_${cur.id}_subject`] ?? "";
  const body = t[`tpl_${cur.id}_body`] ?? "";
  const vars = useMemo(() => findVars(`${subject}\n${body}`), [subject, body]);
  const get = (k: string) => values[k];
  const fill = (s: string) =>
    keepEmpty
      ? s.replace(/\{\{\s*([^{}|]+?)\s*(?:\|\s*([^{}]*?)\s*)?\}\}/g, (m, name: string) => {
          const v = values[varKey(name)];
          return v && v.trim() ? v.trim() : m;
        })
      : renderVars(s, get);
  const filledSubject = fill(subject);
  const filledBody = fill(body);
  const words = filledBody.split(/\s+/).filter(Boolean).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Segmented
          label={t.category}
          value={cat}
          onChange={setCat}
          options={[
            { value: "all", label: t.all },
            { value: "first", label: t.cat_first },
            { value: "follow", label: t.cat_follow },
            { value: "breakup", label: t.cat_breakup },
            { value: "referral", label: t.cat_referral },
            { value: "reengage", label: t.cat_reengage },
          ]}
        />
        <div className="w-full sm:w-64">
          <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} />
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <ul className="space-y-2" aria-label={t.library}>
          {list.map((x) => (
            <li key={x.id}>
              <button
                type="button"
                onClick={() => setSel(x.id)}
                aria-pressed={sel === x.id}
                className={cn(
                  "w-full rounded-xl border px-3 py-2.5 text-start transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                  sel === x.id ? "border-brand-primary bg-brand-primary-light/40" : "border-border bg-surface-card hover:border-border-hover",
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-text-primary">{t[`tpl_${x.id}_name`]}</span>
                  <Badge>{t[`cat_${x.cat}`]}</Badge>
                </span>
                <span className="mt-0.5 block text-[13px] text-text-tertiary">{t[`tpl_${x.id}_when`]}</span>
              </button>
            </li>
          ))}
          {!list.length && <li className="text-sm text-text-tertiary">{t.noMatch}</li>}
        </ul>
        <div className="min-w-0 space-y-4">
          <Panel className="space-y-3">
            <div>
              <p className="text-base font-semibold text-text-primary">{t[`tpl_${cur.id}_name`]}</p>
              <p className="text-sm text-text-secondary">{t[`tpl_${cur.id}_when`]}</p>
            </div>
            {vars.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2">
                {vars.map((v) => (
                  <Input key={v.key} label={v.name.replace(/_/g, " ")} value={values[v.key] ?? ""} onChange={(e) => setValues((p) => ({ ...p, [v.key]: e.target.value }))} placeholder={v.fallback ?? `{{${v.name}}}`} dir="auto" />
                ))}
              </div>
            )}
            <Check label={t.keepEmpty} v={keepEmpty} set={setKeepEmpty} />
          </Panel>
          <Panel className="space-y-3">
            <PaneHeader label={fmt(t.result, { n: words })}>
              <Button size="sm" variant="ghost" onClick={() => copyText(filledSubject)}>
                {t.copySubject}
              </Button>
              <CopyButton text={`${filledSubject}\n\n${filledBody}`} c={c} variant="primary" />
            </PaneHeader>
            <p className="text-xs text-text-tertiary">{t.subjectLabel}</p>
            <p className="break-words text-[15px] font-semibold text-text-primary" dir="auto">
              {filledSubject}
            </p>
            <div className="whitespace-pre-wrap break-words rounded-xl border border-border bg-surface-section p-3 text-sm leading-6 text-text-primary" dir="auto">
              {filledBody}
            </div>
            <p className="text-xs text-text-tertiary">{t.tip}</p>
          </Panel>
        </div>
      </div>
    </div>
  );
}
