"use client";
import { useMemo, useState } from "react";
import { CheckCircle, XCircle } from "@/components/icons";
import { Check, type ToolProps } from "./kit";
import { Area, CodeOut, GenLayout, Grid, Presets, Rows, Section, Txt, lines } from "./_devops/ui";

type Group = { agents: string; allow: string; disallow: string; delay: string };
type S = { groups: Group[]; sitemaps: string; host: string; comment: boolean };

const AI_BOTS = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "anthropic-ai", "CCBot", "Google-Extended", "Applebot-Extended", "PerplexityBot", "Perplexity-User", "Bytespider", "Amazonbot", "meta-externalagent", "cohere-ai", "Diffbot", "img2dataset"];

const START: S = {
  groups: [{ agents: "*", allow: "", disallow: "/admin/\n/api/\n/*?sort=", delay: "" }],
  sitemaps: "https://example.com/sitemap.xml",
  host: "",
  comment: true,
};

const PRESETS: Record<string, S> = {
  allow: { groups: [{ agents: "*", allow: "", disallow: "", delay: "" }], sitemaps: "https://example.com/sitemap.xml", host: "", comment: true },
  block: { groups: [{ agents: "*", allow: "", disallow: "/", delay: "" }], sitemaps: "", host: "", comment: true },
  ai: {
    groups: [
      { agents: "*", allow: "", disallow: "", delay: "" },
      { agents: AI_BOTS.join("\n"), allow: "", disallow: "/", delay: "" },
    ],
    sitemaps: "https://example.com/sitemap.xml",
    host: "",
    comment: true,
  },
  wordpress: {
    groups: [{ agents: "*", allow: "/wp-admin/admin-ajax.php", disallow: "/wp-admin/\n/?s=\n/search/\n/wp-login.php", delay: "" }],
    sitemaps: "https://example.com/wp-sitemap.xml",
    host: "",
    comment: true,
  },
  shop: {
    groups: [{ agents: "*", allow: "", disallow: "/cart\n/checkout\n/account\n/*?*sort=\n/*?*filter=", delay: "" }],
    sitemaps: "https://example.com/sitemap.xml",
    host: "",
    comment: true,
  },
};

function gen(s: S) {
  const warn: string[] = [];
  const out: string[] = [];
  if (s.comment) out.push(`# robots.txt for ${s.sitemaps.match(/https?:\/\/[^/\s]+/)?.[0] ?? "this site"}`);
  for (const g of s.groups) {
    const agents = lines(g.agents);
    if (!agents.length) {
      warn.push("noAgent");
      continue;
    }
    const block = agents.map((a) => `User-agent: ${a}`);
    for (const p of lines(g.allow)) block.push(`Allow: ${p}`);
    for (const p of lines(g.disallow)) block.push(`Disallow: ${p}`);
    if (!lines(g.allow).length && !lines(g.disallow).length) block.push("Disallow:");
    if (g.delay.trim()) block.push(`Crawl-delay: ${g.delay.trim()}`);
    for (const p of [...lines(g.allow), ...lines(g.disallow)]) if (!p.startsWith("/") && !p.startsWith("*")) warn.push("slash");
    out.push(block.join("\n"));
  }
  for (const sm of lines(s.sitemaps)) if (!/^https?:\/\//.test(sm)) warn.push("sitemapAbs");
  if (lines(s.sitemaps).length) out.push(lines(s.sitemaps).map((x) => `Sitemap: ${x}`).join("\n"));
  if (s.groups.some((g) => g.delay.trim())) warn.push("delay");
  return { text: out.join("\n\n") + "\n", warn: [...new Set(warn)] };
}

function ruleRe(r: string) {
  const end = r.endsWith("$");
  const body = (end ? r.slice(0, -1) : r)
    .split("*")
    .map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp("^" + body + (end ? "$" : ""));
}

/** Google-style matching: most specific user-agent group, then the longest matching rule; Allow wins ties. */
function test(groups: Group[], agent: string, path: string) {
  const ua = agent.trim().toLowerCase();
  let best: Group[] = [];
  let bestLen = -1;
  for (const g of groups) {
    for (const a of lines(g.agents)) {
      const tok = a.toLowerCase();
      const len = tok === "*" ? 0 : ua.includes(tok) ? tok.length : -1;
      if (len > bestLen) {
        best = [g];
        bestLen = len;
      } else if (len === bestLen && len >= 0 && !best.includes(g)) best.push(g);
    }
  }
  if (bestLen < 0) return { allowed: true, rule: null as string | null };
  let match: { allow: boolean; rule: string; len: number } | null = null;
  const p = path.startsWith("/") ? path : "/" + path;
  for (const g of best) {
    for (const [allow, list] of [
      [true, lines(g.allow)],
      [false, lines(g.disallow)],
    ] as const) {
      for (const r of list) {
        const re = ruleRe(r);
        if (re.test(p) && (!match || r.length > match.len || (r.length === match.len && allow))) match = { allow, rule: `${allow ? "Allow" : "Disallow"}: ${r}`, len: r.length };
      }
    }
  }
  return { allowed: match ? match.allow : true, rule: match?.rule ?? null };
}

export default function RobotsTxtGenerator({ t, c }: ToolProps) {
  const [s, setS] = useState<S>(START);
  const [agent, setAgent] = useState("Googlebot");
  const [path, setPath] = useState("/admin/settings");
  const up = (p: Partial<S>) => setS((x) => ({ ...x, ...p }));
  const out = useMemo(() => gen(s), [s]);
  const result = useMemo(() => test(s.groups, agent, path), [s.groups, agent, path]);
  return (
    <GenLayout
      form={
        <>
          <Presets label={t.presets} items={[{ id: "allow", label: t.p_allow }, { id: "block", label: t.p_block }, { id: "ai", label: t.p_ai }, { id: "wordpress", label: "WordPress" }, { id: "shop", label: t.p_shop }]} onPick={(id) => setS(PRESETS[id])} />
          <Section title={t.groups}>
            <Rows
              items={s.groups}
              set={(groups) => up({ groups })}
              make={() => ({ agents: "", allow: "", disallow: "", delay: "" })}
              addLabel={t.addGroup}
              c={c}
              reorder
              min={1}
              render={(g, u) => (
                <div className="space-y-3">
                  <Area label={t.agents} value={g.agents} set={(agents) => u({ agents })} rows={2} placeholder="*" hint={t.agentsHint} />
                  <Grid>
                    <Area label={t.disallow} value={g.disallow} set={(disallow) => u({ disallow })} rows={3} placeholder="/private/" />
                    <Area label={t.allow} value={g.allow} set={(allow) => u({ allow })} rows={3} placeholder="/private/public-page" />
                  </Grid>
                  <Txt label={t.delay} value={g.delay} set={(delay) => u({ delay: delay.replace(/[^\d.]/g, "") })} className="max-w-48" />
                </div>
              )}
            />
            <p className="text-xs text-text-tertiary">{t.patternHint}</p>
          </Section>
          <Section title={t.sitemaps}>
            <Area label={t.sitemapUrls} value={s.sitemaps} set={(sitemaps) => up({ sitemaps })} rows={2} placeholder="https://example.com/sitemap.xml" />
            <Check label={t.comment} v={s.comment} set={(comment) => up({ comment })} />
          </Section>
        </>
      }
      code={
        <>
          <CodeOut value={out.text} c={c} label="robots.txt" filename="robots.txt" rows={18} warnings={out.warn.map((w) => t[`w_${w}`])} note={t.note} />
          <Section title={t.tester}>
            <Grid>
              <Txt label={t.testAgent} value={agent} set={setAgent} />
              <Txt label={t.testPath} value={path} set={setPath} />
            </Grid>
            <p className={result.allowed ? "flex items-center gap-2 text-sm text-semantic-success" : "flex items-center gap-2 text-sm text-semantic-error"} role="status">
              {result.allowed ? <CheckCircle size={16} aria-hidden="true" /> : <XCircle size={16} aria-hidden="true" />}
              {result.allowed ? t.allowed : t.blocked}
              {result.rule && (
                <span className="font-mono text-xs text-text-secondary" dir="ltr">
                  ({result.rule})
                </span>
              )}
            </p>
          </Section>
        </>
      }
    />
  );
}
