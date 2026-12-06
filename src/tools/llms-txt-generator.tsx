"use client";
import { useMemo, useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { CopyButton, DownloadButton, Field, MoreOptions, PaneHeader, Panel, fmt, type ToolProps } from "./kit";
import { buildLlms, checkLlms, sectionsFromUrls, type Section } from "./_tk-seo/llms";
import { CheckRow } from "./_tk-seo/ui";

let nextId = 1;
const sec = (title: string, links: string): Section => ({ id: nextId++, title, links });

const SAMPLE = {
  name: "Northwind",
  base: "https://northwind.dev",
  summary: "Northwind is an open-source job queue for Node.js and Postgres: durable jobs, retries, cron schedules and a web dashboard, with no Redis needed.",
  details: "Jobs are stored in your existing Postgres database. The API is the same in TypeScript and JavaScript.",
  sections: () => [
    sec("Docs", "[Quickstart](/docs/quickstart.md): install, create a queue and run your first job\n[Retries and backoff](/docs/retries.md)\n[Cron schedules](/docs/cron.md): repeatable jobs with cron syntax"),
    sec("API", "[Queue API](/docs/api/queue.md): every method with examples\n[Worker API](/docs/api/worker.md)"),
    sec("Optional", "[Changelog](/changelog.md)\n[Comparison with BullMQ](/docs/vs-bullmq.md)"),
  ],
};

export default function LlmsTxtGenerator({ t, c }: ToolProps) {
  const [name, setName] = useState(SAMPLE.name);
  const [base, setBase] = useState(SAMPLE.base);
  const [summary, setSummary] = useState(SAMPLE.summary);
  const [details, setDetails] = useState(SAMPLE.details);
  const [sections, setSections] = useState<Section[]>(SAMPLE.sections);
  const [sitemap, setSitemap] = useState("");
  const [importMsg, setImportMsg] = useState("");

  const out = useMemo(() => buildLlms({ name, summary, details, sections, base }), [name, summary, details, sections, base]);
  const issues = useMemo(() => checkLlms({ name, summary, sections, base }), [name, summary, sections, base]);
  const edit = (id: number, patch: Partial<Section>) => setSections((ss) => ss.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const linkCount = (out.match(/^- \[/gm) ?? []).length;

  function importUrls(replace: boolean) {
    const found = sectionsFromUrls(sitemap);
    const n = found.reduce((a, s) => a + s.links.split("\n").length, 0);
    if (!n) return setImportMsg(t.importNone);
    const add = found.map((s) => sec(s.title, s.links));
    setSections((ss) => (replace ? add : [...ss, ...add]));
    setImportMsg(fmt(t.imported, { n }));
  }

  const clearAll = () => {
    setName("");
    setBase("");
    setSummary("");
    setDetails("");
    setSections([sec("Docs", "")]);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="min-w-0 space-y-4">
        <Panel className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label={t.name} value={name} onChange={(e) => setName(e.target.value)} dir="auto" />
            <Input label={t.base} value={base} onChange={(e) => setBase(e.target.value)} placeholder="https://example.com" dir="ltr" spellCheck={false} />
          </div>
          <Field label={t.summary} htmlFor="llms-sum" hint={t.summaryHint}>
            <textarea id="llms-sum" className="field resize-y [field-sizing:content]" rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} dir="auto" />
          </Field>
          <Field label={t.details} htmlFor="llms-det" hint={t.detailsHint}>
            <textarea id="llms-det" className="field resize-y [field-sizing:content]" rows={2} value={details} onChange={(e) => setDetails(e.target.value)} dir="auto" />
          </Field>
        </Panel>

        {sections.map((s, i) => (
          <Panel key={s.id} className="space-y-2">
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Input label={fmt(t.sectionN, { n: i + 1 })} value={s.title} onChange={(e) => edit(s.id, { title: e.target.value })} dir="auto" />
              </div>
              <IconButton label={fmt(t.removeSection, { n: i + 1 })} variant="ghost" onClick={() => setSections((ss) => ss.filter((x) => x.id !== s.id))}>
                <Trash2 size={16} aria-hidden="true" />
              </IconButton>
            </div>
            <textarea className="code-field" rows={3} aria-label={fmt(t.linksOf, { s: s.title || fmt(t.sectionN, { n: i + 1 }) })} value={s.links} onChange={(e) => edit(s.id, { links: e.target.value })} placeholder={t.linksPh} dir="ltr" spellCheck={false} />
          </Panel>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => setSections((ss) => [...ss, sec("", "")])}>
            <Plus size={15} aria-hidden="true" />
            {t.addSection}
          </Button>
          {!sections.some((s) => s.title.trim().toLowerCase() === "optional") && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setSections((ss) => [...ss, sec("Optional", "")])}>
              {t.addOptional}
            </Button>
          )}
          <Button type="button" size="sm" variant="ghost" onClick={clearAll}>
            {c.clear}
          </Button>
        </div>
        <p className="text-xs text-text-tertiary">{t.linksHint}</p>

        <MoreOptions c={c} more={t.importTitle}>
          <div className="space-y-2">
            <Field label={t.sitemap} htmlFor="llms-map" hint={t.sitemapHint}>
              <textarea id="llms-map" className="code-field" rows={4} value={sitemap} onChange={(e) => setSitemap(e.target.value)} placeholder={"<urlset>\n  <url><loc>https://example.com/docs/intro</loc></url>\n</urlset>"} dir="ltr" spellCheck={false} />
            </Field>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="secondary" disabled={!sitemap.trim()} onClick={() => importUrls(true)}>
                {t.replaceSections}
              </Button>
              <Button type="button" size="sm" variant="ghost" disabled={!sitemap.trim()} onClick={() => importUrls(false)}>
                {t.appendSections}
              </Button>
              <span className="text-sm text-text-secondary" aria-live="polite">
                {importMsg}
              </span>
            </div>
          </div>
        </MoreOptions>
      </div>

      <div className="min-w-0 space-y-4 lg:sticky lg:top-20 lg:self-start">
        <div>
          <PaneHeader label={fmt(t.output, { n: linkCount })} htmlFor="llms-out">
            <DownloadButton data={out} filename="llms.txt" c={c} />
            <CopyButton text={out} c={c} variant="primary" />
          </PaneHeader>
          <textarea id="llms-out" className="code-field bg-surface-section" readOnly value={out} dir="ltr" spellCheck={false} />
          <p className="mt-2 text-xs text-text-tertiary">{t.outputHint}</p>
        </div>
        <Panel aria-live="polite">
          <h2 className="text-sm font-medium text-text-primary">{t.checks}</h2>
          <ul className="divide-y divide-border">
            {issues.length === 0 && <CheckRow level="pass" levelLabel={t.pass} title={t.allGood} />}
            {issues.map((x, i) => (
              <CheckRow key={i} level={x.kind === "noSummary" || x.kind === "duplicate" ? "warn" : "fail"} levelLabel={x.kind === "noSummary" || x.kind === "duplicate" ? t.warn : t.fail} title={t[`issue_${x.kind}`] ?? x.kind} detail={x.detail ? <span dir="ltr">{x.detail}</span> : undefined} />
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
