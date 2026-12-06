"use client";
import { useMemo, useState } from "react";
import { Eye, EyeOff } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { Check, FileDrop, Output, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { envLine, parseEnv } from "./_devops/env";
import { Rows, Section } from "./_devops/ui";

type F = { name: string; text: string };

const SAMPLE: F[] = [
  { name: ".env.example", text: "# Server\nPORT=3000\nNODE_ENV=development\nDATABASE_URL=\nREDIS_URL=\n# Third parties\nSTRIPE_SECRET_KEY=\nSENTRY_DSN=\n" },
  { name: ".env.local", text: "PORT=3000\nNODE_ENV=development\nDATABASE_URL=postgres://localhost:5432/app\nSTRIPE_SECRET_KEY=sk_test_123\nDEBUG=app:*\n" },
  { name: ".env.production", text: "PORT=8080\nNODE_ENV=production\nDATABASE_URL=postgres://prod-db:5432/app\nREDIS_URL=redis://cache:6379\nSTRIPE_SECRET_KEY=sk_live_456\nSENTRY_DSN=https://abc@sentry.example/1\n" },
];

type Filter = "all" | "missing" | "diff";

export default function EnvVariableManager({ t, c }: ToolProps) {
  const [files, setFiles] = useState<F[]>(SAMPLE);
  const [mask, setMask] = useState(true);
  const [filter, setFilter] = useState<Filter>("all");
  const [strategy, setStrategy] = useState<"first" | "last">("last");
  const [sorted, setSorted] = useState(false);
  const [blankOnly, setBlankOnly] = useState(false);

  async function addFiles(list: File[]) {
    const read = await Promise.all(list.map(async (f) => ({ name: f.name, text: await f.text() })));
    setFiles((cur) => [...cur.filter((x) => x.text.trim()), ...read]);
  }

  const data = useMemo(() => {
    const parsed = files.map((f) => parseEnv(f.text));
    const maps = parsed.map((p) => {
      const m = new Map<string, string>();
      for (const e of p.entries) m.set(e.key, e.value);
      return m;
    });
    const keys: string[] = [];
    const comments = new Map<string, string>();
    for (const p of parsed) for (const e of p.entries) {
      if (!keys.includes(e.key)) keys.push(e.key);
      if (e.comment && !comments.has(e.key)) comments.set(e.key, e.comment);
    }
    const rows = keys.map((k) => {
      const vals = maps.map((m) => (m.has(k) ? m.get(k)! : null));
      const present = vals.filter((v) => v !== null) as string[];
      return { key: k, vals, missing: vals.some((v) => v === null), diff: new Set(present).size > 1, empty: present.every((v) => v === "") };
    });
    const ordered = sorted ? [...rows].sort((a, b) => a.key.localeCompare(b.key)) : rows;
    const merged = ordered
      .map((r) => {
        const present = r.vals.filter((v) => v !== null) as string[];
        const v = blankOnly ? "" : strategy === "first" ? present[0] : present[present.length - 1];
        return envLine(r.key, v ?? "");
      })
      .join("\n");
    const missingPer = files.map((f, i) => ({ name: f.name, keys: rows.filter((r) => r.vals[i] === null).map((r) => r.key) }));
    return { parsed, rows: ordered, merged: merged ? merged + "\n" : "", missingPer, comments };
  }, [files, sorted, strategy, blankOnly]);

  const shown = data.rows.filter((r) => (filter === "missing" ? r.missing : filter === "diff" ? r.diff : true));
  const dupes = data.parsed.flatMap((p, i) => p.duplicates.map((d) => `${files[i].name}: ${d}`));
  const errors = data.parsed.flatMap((p, i) => p.errors.map((e) => `${files[i].name}:${e.line}`));
  const maskV = (v: string) => (mask && v ? (v.length <= 4 ? "••••" : v.slice(0, 2) + "•".repeat(Math.min(10, v.length - 2))) : v);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <Section title={t.files}>
          <Rows
            items={files}
            set={setFiles}
            make={() => ({ name: `.env.${files.length + 1}`, text: "" })}
            addLabel={t.addFile}
            c={c}
            min={1}
            render={(f, u) => (
              <div className="space-y-2">
                <input aria-label={t.fileName} className="field h-8 font-mono text-[13px]" dir="ltr" value={f.name} onChange={(e) => u({ name: e.target.value })} />
                <textarea aria-label={fmt(t.fileText, { name: f.name })} className="code-field min-h-32" dir="ltr" value={f.text} onChange={(e) => u({ text: e.target.value })} spellCheck={false} placeholder="KEY=value" />
              </div>
            )}
          />
          <FileDrop multiple compact onFiles={addFiles} c={c} hint={t.dropHint} />
        </Section>
        <div className="min-w-0 space-y-4 lg:sticky lg:top-20">
          <Stats>
            <Stat label={t.keys} value={data.rows.length} />
            <Stat label={t.missing} value={data.rows.filter((r) => r.missing).length} />
            <Stat label={t.differ} value={data.rows.filter((r) => r.diff).length} />
          </Stats>
          {(dupes.length > 0 || errors.length > 0) && (
            <ul className="space-y-1 rounded-xl border border-semantic-warning/30 bg-semantic-warning-muted p-3 text-xs text-semantic-warning-muted-foreground">
              {dupes.length > 0 && <li>{fmt(t.dupes, { list: dupes.join(", ") })}</li>}
              {errors.length > 0 && <li>{fmt(t.errors, { list: errors.join(", ") })}</li>}
            </ul>
          )}
          <div className="panel space-y-2">
            <span className="label">{t.missingPer}</span>
            {data.missingPer.map((m) => (
              <p key={m.name} className="text-sm">
                <span className="font-mono text-[13px] text-text-primary" dir="ltr">
                  {m.name}
                </span>
                {": "}
                {m.keys.length ? (
                  <span className="font-mono text-[13px] text-semantic-error" dir="ltr">
                    {m.keys.join(", ")}
                  </span>
                ) : (
                  <span className="text-semantic-success">{t.complete}</span>
                )}
              </p>
            ))}
          </div>
        </div>
      </div>

      <div className="panel space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented label={t.show} value={filter} onChange={setFilter} options={[{ value: "all", label: t.fAll }, { value: "missing", label: t.fMissing }, { value: "diff", label: t.fDiff }]} />
          <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => setMask(!mask)}>
            {mask ? <Eye size={15} aria-hidden="true" /> : <EyeOff size={15} aria-hidden="true" />}
            {mask ? t.reveal : t.hide}
          </Button>
        </div>
        <div className="overflow-auto">
          <table className="w-full min-w-[32rem] text-sm">
            <thead>
              <tr className="text-xs text-text-tertiary">
                <th className="pb-2 pe-3 text-start font-medium">{t.key}</th>
                {files.map((f, i) => (
                  <th key={i} className="pb-2 pe-3 text-start font-mono font-medium" dir="ltr">
                    {f.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.key} className="border-t border-border align-top">
                  <td className="py-1.5 pe-3 font-mono text-[13px] text-text-primary" dir="ltr" title={data.comments.get(r.key)}>
                    {r.key}
                  </td>
                  {r.vals.map((v, i) => (
                    <td key={i} className={cn("max-w-[14rem] break-all py-1.5 pe-3 font-mono text-[12px]", v === null ? "text-semantic-error" : r.diff ? "text-semantic-warning" : "text-text-secondary")} dir="ltr">
                      {v === null ? t.missingCell : v === "" ? <span className="text-text-tertiary">{t.emptyCell}</span> : maskV(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!shown.length && <p className="py-3 text-sm text-text-tertiary">{t.nothing}</p>}
        </div>
      </div>

      <Section title={t.merged}>
        <div className="flex flex-wrap items-end gap-4">
          <Segmented label={t.strategy} showLabel value={strategy} onChange={setStrategy} options={[{ value: "last", label: t.last }, { value: "first", label: t.first }]} />
          <Check label={t.sort} v={sorted} set={setSorted} />
          <Check label={t.blank} v={blankOnly} set={setBlankOnly} />
        </div>
        <Output value={data.merged} c={c} label={blankOnly ? ".env.example" : ".env"} filename={blankOnly ? ".env.example" : ".env.merged"} rows={12} />
      </Section>
    </div>
  );
}
