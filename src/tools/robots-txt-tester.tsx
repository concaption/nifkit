"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Controls, CopyButton, Field, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { CodeInput, IssuesPanel, jumpTo, useDeferred } from "./_dev-validate/ui";
import { parseRobots, pathOf, pickGroup, testPath } from "./_dev-validate/robots";

const SAMPLE = `# Example robots.txt
User-agent: *
Disallow: /admin/
Disallow: /cart
Allow: /admin/help/
Disallow: /*.pdf$
Disallow: /*?sessionid=

User-agent: Googlebot
Allow: /
Disallow: /private/

User-agent: GPTBot
User-agent: CCBot
Disallow: /

Sitemap: https://www.example.com/sitemap.xml
`;
const URLS = `https://www.example.com/
/admin/settings
/admin/help/faq
/cart?item=4
/docs/guide.pdf
/docs/guide.pdf?v=2
/products?sessionid=123
/private/report`;

const AGENTS = ["Googlebot", "Googlebot-Image", "Googlebot-News", "Bingbot", "DuckDuckBot", "Applebot", "YandexBot", "Baiduspider", "GPTBot", "ChatGPT-User", "ClaudeBot", "Claude-User", "anthropic-ai", "PerplexityBot", "CCBot", "Google-Extended", "facebookexternalhit", "Twitterbot", "AhrefsBot", "SemrushBot"];

export default function RobotsTxtTester({ t, c }: ToolProps) {
  const [robots, setRobots] = useState(SAMPLE);
  const [agent, setAgent] = useState("Googlebot");
  const [custom, setCustom] = useState("");
  const [urls, setUrls] = useState(URLS);
  const d = useDeferred(robots);
  const parsed = useMemo(() => parseRobots(d), [d]);
  const ua = agent === "custom" ? custom || "*" : agent;
  const { group, name } = useMemo(() => pickGroup(parsed, ua), [parsed, ua]);
  const results = useMemo(
    () =>
      urls
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 2000)
        .map((u) => ({ url: u, ...testPath(group, pathOf(u)) })),
    [urls, group],
  );
  const blocked = results.filter((r) => !r.allowed).length;
  const report = results.map((r) => `${r.allowed ? "ALLOWED" : "BLOCKED"}\t${r.url}\t${r.rule ? `${r.rule.allow ? "Allow" : "Disallow"}: ${r.rule.path} (line ${r.rule.line})` : ""}`).join("\n");
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <CodeInput id="robots-in" value={robots} onChange={setRobots} label="robots.txt" accept=".txt,text/plain" sample={SAMPLE} t={t} c={c} placeholder={t.placeholder} className="min-h-96" />
        <div className="min-w-0 space-y-4">
          <Controls>
            <Select
              label={t.agent}
              value={agent}
              onChange={setAgent}
              searchable
              containerClassName="w-full sm:w-60"
              options={[...AGENTS.map((a) => ({ value: a, label: a })), { value: "*", label: t.anyBot }, { value: "custom", label: t.custom }]}
            />
            {agent === "custom" && (
              <div className="min-w-0 flex-1 basis-48">
                <Input label={t.customUa} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Mozilla/5.0 (compatible; MyBot/1.0)" dir="ltr" spellCheck={false} />
              </div>
            )}
          </Controls>
          <Field label={t.urls} htmlFor="robots-urls" hint={t.urlsHint}>
            <textarea id="robots-urls" className="code-field min-h-44" value={urls} onChange={(e) => setUrls(e.target.value)} spellCheck={false} dir="ltr" />
          </Field>
        </div>
      </div>
      <Stats>
        <Stat label={t.groupUsed} value={name ? (name === "*" ? `* (${t.anyBot})` : name) : t.noGroup} />
        <Stat label={t.tested} value={results.length} />
        <Stat label={t.allowedN} value={results.length - blocked} />
        <Stat label={t.blockedN} value={blocked} />
      </Stats>
      {group?.crawlDelay && <p className="text-sm text-text-secondary">{fmt(t.delay, { s: group.crawlDelay })}</p>}
      {results.length > 0 && (
        <Panel className="space-y-2 p-0">
          <div className="flex items-center justify-between gap-2 px-4 pt-3">
            <h3 className="text-sm font-semibold text-text-primary">{t.results}</h3>
            <CopyButton text={report} c={c} />
          </div>
          <ul className="divide-y divide-border border-t border-border">
            {results.map((r, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 px-4 py-2 text-sm">
                <Badge variant={r.allowed ? "success" : "error"}>{r.allowed ? t.allowed : t.blocked}</Badge>
                <code dir="ltr" className="min-w-0 flex-1 font-mono text-[13px] text-text-primary [overflow-wrap:anywhere]">
                  {r.url}
                </code>
                {r.rule ? (
                  <button type="button" className="font-mono text-xs text-brand-primary hover:underline rounded-sm focus-visible:shadow-focus focus-visible:outline-none" dir="ltr" onClick={() => jumpTo("robots-in", r.rule!.line)}>
                    {r.rule.allow ? "Allow" : "Disallow"}: {r.rule.path} ({fmt(t.lineN, { n: r.rule.line })})
                  </button>
                ) : (
                  <span className="text-xs text-text-tertiary">{t.noRule}</span>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <IssuesPanel issues={parsed.issues} t={t} c={c} targetId="robots-in" okText={t.syntaxOk} reportName="robots-report.txt" />
      {parsed.sitemaps.length > 0 && (
        <Panel className="space-y-1">
          <h3 className="text-sm font-semibold text-text-primary">{t.sitemaps}</h3>
          {parsed.sitemaps.map((s) => (
            <p key={s} className="font-mono text-[13px] text-text-secondary [overflow-wrap:anywhere]" dir="ltr">
              {s}
            </p>
          ))}
        </Panel>
      )}
    </div>
  );
}
