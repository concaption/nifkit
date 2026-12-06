"use client";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import { DataTable, MiniStats, MoreOptions, Panel, ResultHero, TextInput, fmt, type ToolProps } from "./kit";
import { analyze, type CheckResult, type Group } from "./_tk-seo/onpage";
import { CheckRow } from "./_tk-seo/ui";

const SAMPLE = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Sourdough Bread for Beginners: A Simple 24-Hour Recipe | Crumb & Co</title>
  <meta name="description" content="Bake your first sourdough loaf with this simple 24-hour schedule.">
  <link rel="canonical" href="https://crumbandco.com/recipes/sourdough-for-beginners/">
  <link rel="alternate" hreflang="en" href="https://crumbandco.com/recipes/sourdough-for-beginners/">
  <link rel="alternate" hreflang="de-DE" href="https://crumbandco.com/de/rezepte/sauerteig/">
  <meta property="og:title" content="Sourdough Bread for Beginners">
  <meta property="og:image" content="/img/sourdough-og.jpg">
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"Recipe","name":"Sourdough Bread for Beginners"}</script>
</head>
<body>
  <nav><a href="/">Home</a> <a href="/recipes/">Recipes</a></nav>
  <h1>Sourdough bread for beginners</h1>
  <p>Sourdough bread needs only flour, water and salt, plus a starter and some patience. This recipe spreads the work over 24 hours, so each step fits around a normal day.</p>
  <img src="/img/starter.jpg" alt="Bubbly sourdough starter in a glass jar">
  <h3>What you need</h3>
  <ul><li>500 g bread flour</li><li>350 g water</li><li>100 g active starter</li><li>10 g salt</li></ul>
  <img src="/img/dough.jpg">
  <h2>The schedule</h2>
  <p>Feed your starter in the morning, mix the dough in the evening, shape it before bed and bake the next morning. <a href="/guides/starter/">Read our starter guide</a> or <a href="https://www.kingarthurbaking.com/">see more recipes</a>.</p>
  <a href="#"><img src="/img/print.svg"></a>
</body>
</html>`;

const GROUPS: Group[] = ["basics", "content", "links", "social", "tech"];

export default function OnPageSeoChecker({ t, c }: ToolProps) {
  const [html, setHtml] = useState(SAMPLE);
  const [keyword, setKeyword] = useState("sourdough");
  const [pageUrl, setPageUrl] = useState("");
  const dHtml = useDeferredValue(html);
  // DOMParser and canvas exist only in the browser: analyse after mount, never during the static render.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const report = useMemo(() => (ready && dHtml.trim() ? analyze(dHtml, { keyword, pageUrl }) : null), [ready, dHtml, keyword, pageUrl]);

  const levelLabel = (l: string) => (l === "pass" ? t.pass : l === "warn" ? t.warn : l === "fail" ? t.fail : t.info);
  const msg = (r: CheckResult) => fmt(t[`m_${r.msg}`] ?? r.msg, Object.fromEntries(Object.entries(r.vars ?? {}).map(([k, v]) => [k, typeof v === "number" ? v.toLocaleString() : v])));
  // List items are a key ("title", "noXDefault") or "key: detail".
  const label = (x: string) => {
    const i = x.indexOf(": ");
    const k = i < 0 ? x : x.slice(0, i);
    return (t[`w_${k}`] ?? k) + (i < 0 ? "" : x.slice(i));
  };
  const grade = (s: number) => (s >= 90 ? t.gradeGreat : s >= 70 ? t.gradeGood : s >= 50 ? t.gradeFair : t.gradePoor);
  const counts = report ? (["fail", "warn", "pass"] as const).map((l) => report.checks.filter((x) => x.level === l).length) : [0, 0, 0];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="min-w-0 space-y-3">
          <TextInput id="seo-html" value={html} set={setHtml} c={c} label={t.html} mono example={SAMPLE} accept=".html,.htm,.xhtml,.txt,text/html" placeholder={t.placeholder} />
          <p className="text-xs text-text-tertiary">{t.htmlHint}</p>
          <Input label={t.keyword} value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder={t.keywordPh} dir="auto" />
          <MoreOptions c={c}>
            <Input label={t.pageUrl} value={pageUrl} onChange={(e) => setPageUrl(e.target.value)} placeholder="https://example.com/page/" dir="ltr" spellCheck={false} />
            <p className="mt-1 text-xs text-text-tertiary">{t.pageUrlHint}</p>
          </MoreOptions>
        </div>

        <div className="min-w-0 space-y-4" aria-live="polite">
          {!report ? (
            ready && <Panel>
              <p className="text-sm text-text-secondary">{t.empty}</p>
            </Panel>
          ) : (
            <>
              <ResultHero label={t.score} value={`${report.score} / 100`} sub={`${grade(report.score)} · ${fmt(t.counts, { f: counts[0], w: counts[1], p: counts[2] })}`}>
                <div className="h-2 overflow-hidden rounded-full bg-surface-section" aria-hidden="true">
                  <div className={cn("h-full rounded-full", report.score >= 70 ? "bg-semantic-success" : report.score >= 50 ? "bg-semantic-warning" : "bg-semantic-error")} style={{ width: `${report.score}%` }} />
                </div>
              </ResultHero>
              <MiniStats
                items={[
                  [t.words, report.words.toLocaleString()],
                  [t.headings, report.headings.length],
                  [t.images, report.images.length],
                  [t.links, report.links.length],
                ]}
              />
              {GROUPS.map((g) => {
                const rows = report.checks.filter((x) => x.group === g);
                if (!rows.length) return null;
                return (
                  <Panel key={g}>
                    <h2 className="text-sm font-medium text-text-primary">{t[`g_${g}`]}</h2>
                    <ul className="divide-y divide-border">
                      {rows
                        .sort((a, b) => order(a.level) - order(b.level))
                        .map((r) =>
                          r.level === "info" ? (
                            <li key={r.id} className="py-2.5 text-[13px] text-text-tertiary">
                              <span className="font-medium text-text-secondary">{t[`c_${r.id}`]}:</span> {msg(r)}
                            </li>
                          ) : (
                            <CheckRow key={r.id} level={r.level} levelLabel={levelLabel(r.level)} title={t[`c_${r.id}`] ?? r.id} detail={msg(r)}>
                              {r.list && r.list.length > 0 && (
                                <ul className="mt-1 max-h-32 list-disc space-y-0.5 overflow-auto ps-5 text-[12px] text-text-tertiary">
                                  {r.list.slice(0, 20).map((x, i) => (
                                    <li key={i} dir="auto" className="[overflow-wrap:anywhere]">
                                      {label(x)}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </CheckRow>
                          ),
                        )}
                    </ul>
                  </Panel>
                );
              })}
            </>
          )}
        </div>
      </div>

      {report && report.headings.length > 0 && (
        <Panel>
          <h2 className="mb-2 text-sm font-medium text-text-primary">{t.outline}</h2>
          <ol className="space-y-1 text-sm">
            {report.headings.map((h, i) => (
              <li key={i} className={cn("flex gap-2", h.skipped && "text-semantic-warning")} style={{ paddingInlineStart: `${(h.level - 1) * 16}px` }}>
                <span className="w-7 shrink-0 font-mono text-[12px] text-text-tertiary">H{h.level}</span>
                <span className="min-w-0 [overflow-wrap:anywhere]" dir="auto">
                  {h.text}
                </span>
              </li>
            ))}
          </ol>
        </Panel>
      )}
      {report && report.links.length > 0 && (
        <DataTable
          title={t.linksTitle}
          caption={t.linksTitle}
          dense
          maxHeight="20rem"
          columns={[
            { key: "text", header: t.linkText, wrap: true, render: (l) => l.text || <span className="text-semantic-warning">{t.noText}</span> },
            { key: "href", header: "URL", mono: true, wrap: true },
            { key: "kind", header: t.linkKind, render: (l) => t[`k_${l.kind}`] ?? l.kind },
            { key: "rel", header: "rel", mono: true },
          ]}
          rows={report.links}
        />
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}

const order = (l: string) => (l === "fail" ? 0 : l === "warn" ? 1 : l === "pass" ? 2 : 3);
