"use client";
import { useMemo, useState } from "react";
import { SearchInput } from "@/components/ui/SearchInput";
import { Button } from "@/components/ui/Button";
import { Check, Field, Output, type ToolProps } from "./kit";
import { Chip, GenLayout } from "./_developer-2/ui";
import { GITIGNORE } from "./_developer-2/gitignore-data";

const GROUPS = ["lang", "framework", "tool", "os", "editor"] as const;

export default function GitignoreGenerator({ t, c }: ToolProps) {
  const [sel, setSel] = useState<string[]>(["node", "nextjs", "env", "logs", "macos", "windows", "vscode"]);
  const [q, setQ] = useState("");
  const [custom, setCustom] = useState("");
  const [headers, setHeaders] = useState(true);
  const [dedupe, setDedupe] = useState(true);
  const toggle = (k: string) => setSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));
  const needle = q.trim().toLowerCase();

  const out = useMemo(() => {
    const seen = new Set<string>();
    const blocks: string[] = [];
    const ordered = GITIGNORE.filter(([k]) => sel.includes(k));
    const add = (label: string, body: string) => {
      const lines = body.split("\n").map((l) => l.trimEnd()).filter((l) => {
        if (!l.trim() || l.startsWith("#") || !dedupe) return true;
        if (seen.has(l)) return false;
        seen.add(l);
        return true;
      });
      if (!lines.some((l) => l.trim())) return;
      blocks.push((headers ? `# ${label}\n` : "") + lines.join("\n"));
    };
    for (const [, , label, body] of ordered) add(label, body);
    if (custom.trim()) add(t.customHeader, custom);
    return blocks.join("\n\n") + (blocks.length ? "\n" : "");
  }, [sel, custom, headers, dedupe, t.customHeader]);

  return (
    <GenLayout
      form={
        <div className="panel space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-[12rem] flex-1">
              <SearchInput value={q} onChange={setQ} placeholder={t.search} />
            </div>
            <Button type="button" size="sm" variant="ghost" onClick={() => setSel([])} disabled={!sel.length}>
              {t.clearAll}
            </Button>
          </div>
          {GROUPS.map((g) => {
            const items = GITIGNORE.filter(([k, grp, label]) => grp === g && (!needle || label.toLowerCase().includes(needle) || k.includes(needle)));
            if (!items.length) return null;
            return (
              <div key={g}>
                <span className="label">{t[`g_${g}`]}</span>
                <div className="flex flex-wrap gap-1.5">
                  {items.map(([k, , label]) => (
                    <Chip key={k} on={sel.includes(k)} onClick={() => toggle(k)}>
                      {label}
                    </Chip>
                  ))}
                </div>
              </div>
            );
          })}
          <Field label={t.custom} htmlFor="gi-custom" hint={t.customHint}>
            <textarea id="gi-custom" className="code-field min-h-24" dir="ltr" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder={"/uploads/\n*.sqlite"} spellCheck={false} />
          </Field>
          <div className="flex flex-wrap gap-x-5">
            <Check label={t.headers} v={headers} set={setHeaders} />
            <Check label={t.dedupe} v={dedupe} set={setDedupe} />
          </div>
        </div>
      }
      code={
        <div className="space-y-2">
          <Output value={out} c={c} label=".gitignore" rows={18} filename=".gitignore" />
          <p className="text-xs text-text-tertiary">{t.note}</p>
        </div>
      }
    />
  );
}
