"use client";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { Check, Segmented, type ToolProps } from "./kit";
import { Area, CodeOut, GenLayout, Grid, Presets, Rows, Section, Txt } from "./_devops/ui";

type R = { pattern: string; owners: string; comment: string; section: string };
type Platform = "github" | "gitlab";

const START: R[] = [
  { pattern: "*", owners: "@acme/maintainers", comment: "Default owners for everything", section: "" },
  { pattern: "/docs/", owners: "@acme/docs", comment: "", section: "Docs" },
  { pattern: "*.md", owners: "@acme/docs", comment: "", section: "Docs" },
  { pattern: "/.github/", owners: "@acme/devops", comment: "CI and repo settings", section: "Infra" },
  { pattern: "/infra/", owners: "@acme/devops @jane-ops", comment: "", section: "Infra" },
  { pattern: "/src/web/", owners: "@acme/frontend", comment: "", section: "App" },
  { pattern: "/src/api/", owners: "@acme/backend", comment: "", section: "App" },
  { pattern: "package.json", owners: "@acme/maintainers", comment: "Dependency changes", section: "App" },
];

const PRESETS: Record<string, R[]> = {
  starter: [{ pattern: "*", owners: "@your-org/maintainers", comment: "Default owners", section: "" }],
  monorepo: START,
  security: [
    { pattern: "*", owners: "@acme/maintainers", comment: "", section: "" },
    { pattern: "/.github/workflows/", owners: "@acme/security", comment: "Workflow changes can leak secrets", section: "Security" },
    { pattern: "/CODEOWNERS", owners: "@acme/security", comment: "Protect this file itself", section: "Security" },
    { pattern: "/.github/CODEOWNERS", owners: "@acme/security", comment: "", section: "Security" },
    { pattern: "**/auth/", owners: "@acme/security", comment: "", section: "Security" },
    { pattern: "Dockerfile", owners: "@acme/security @acme/devops", comment: "", section: "Security" },
  ],
};

const OWNER = /^(@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\/[A-Za-z0-9._-]+)?|[^@\s]+@[^@\s]+\.[^@\s]+)$/;

/** gitignore-style pattern to a matcher over repo paths (no leading slash). */
function matcher(pattern: string) {
  let p = pattern.trim();
  const dirOnly = p.endsWith("/");
  if (dirOnly) p = p.slice(0, -1);
  const anchored = p.startsWith("/") || p.includes("/");
  p = p.replace(/^\//, "");
  let re = "";
  for (let i = 0; i < p.length; i++) {
    const ch = p[i];
    if (ch === "*" && p[i + 1] === "*") {
      const slash = p[i + 2] === "/";
      re += slash ? "(?:.*/)?" : ".*";
      i += slash ? 2 : 1;
    } else if (ch === "*") re += "[^/]*";
    else if (ch === "?") re += "[^/]";
    else if (ch === "\\" && p[i + 1]) re += "\\" + p[++i];
    else re += ch.replace(/[.+^${}()|[\]]/g, "\\$&");
  }
  const full = new RegExp(`^${anchored ? "" : "(?:.*/)?"}${re}${dirOnly ? "/.*" : /(^|\/)\*$/.test(p) ? "" : "(?:/.*)?"}$`);
  return (path: string) => full.test(path.replace(/^\/+/, ""));
}

function gen(rows: R[], platform: Platform, header: boolean) {
  const warn: string[] = [];
  const out: string[] = [];
  if (header) out.push(`# CODEOWNERS - ${platform === "github" ? "GitHub" : "GitLab"}`, "# Later rules take precedence over earlier ones.", "");
  let section = "";
  const seen = new Set<string>();
  for (const r of rows) {
    const pat = r.pattern.trim();
    if (!pat) continue;
    const owners = r.owners.split(/[\s,]+/).filter(Boolean);
    for (const o of owners) if (!OWNER.test(o)) warn.push("owner");
    if (pat.startsWith("!")) warn.push("negate");
    if (platform === "github" && /\[[^\]]*\]/.test(pat)) warn.push("brackets");
    if (seen.has(pat)) warn.push("dupe");
    seen.add(pat);
    if (platform === "gitlab" && r.section.trim() && r.section.trim() !== section) {
      section = r.section.trim();
      out.push("", `[${section}]`);
    }
    if (r.comment.trim()) out.push(`# ${r.comment.trim()}`);
    out.push(`${pat.replace(/ /g, "\\ ")}${owners.length ? " " + owners.join(" ") : ""}`);
    if (!owners.length && platform === "github") warn.push("noOwner");
  }
  const firstStar = rows.findIndex((r) => r.pattern.trim() === "*");
  if (firstStar > 0 && platform === "github") warn.push("starLate");
  return { text: out.join("\n").replace(/^\n+/, "") + "\n", warn: [...new Set(warn)] };
}

export default function CodeownersGenerator({ t, c }: ToolProps) {
  const [rows, setRows] = useState<R[]>(START);
  const [platform, setPlatform] = useState<Platform>("github");
  const [header, setHeader] = useState(true);
  const [paths, setPaths] = useState("src/api/users.ts\ndocs/setup.md\n.github/workflows/ci.yml\nREADME.md\nsrc/web/app.tsx");
  const out = useMemo(() => gen(rows, platform, header), [rows, platform, header]);

  const tests = useMemo(() => {
    const ms = rows.map((r) => ({ r, m: r.pattern.trim() ? matcher(r.pattern) : () => false }));
    return paths
      .split(/\r?\n/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => {
        if (platform === "github") {
          let hit: R | null = null;
          for (const { r, m } of ms) if (m(p)) hit = r;
          return { path: p, hits: hit ? [hit] : [] };
        }
        // GitLab: last match within each section; sections combine.
        const bySection = new Map<string, R>();
        for (const { r, m } of ms) if (m(p)) bySection.set(r.section.trim(), r);
        return { path: p, hits: [...bySection.values()] };
      });
  }, [rows, paths, platform]);

  return (
    <GenLayout
      form={
        <>
          <Presets label={t.presets} items={[{ id: "starter", label: t.p_starter }, { id: "monorepo", label: t.p_monorepo }, { id: "security", label: t.p_security }]} onPick={(id) => setRows(PRESETS[id].map((r) => ({ ...r })))} />
          <Section title={t.rules}>
            <Segmented label={t.platform} showLabel value={platform} onChange={setPlatform} options={[{ value: "github", label: "GitHub" }, { value: "gitlab", label: "GitLab" }]} />
            <Rows
              items={rows}
              set={setRows}
              make={() => ({ pattern: "", owners: "", comment: "", section: rows[rows.length - 1]?.section ?? "" })}
              addLabel={t.addRule}
              c={c}
              reorder
              render={(r, u) => (
                <Grid>
                  <Txt label={t.pattern} value={r.pattern} set={(pattern) => u({ pattern })} placeholder="/src/api/" />
                  <Txt label={t.owners} value={r.owners} set={(owners) => u({ owners })} placeholder="@org/team @user" />
                  <Txt label={t.comment} value={r.comment} set={(comment) => u({ comment })} mono={false} />
                  {platform === "gitlab" && <Txt label={t.section} value={r.section} set={(section) => u({ section })} mono={false} />}
                </Grid>
              )}
            />
            <p className="text-xs text-text-tertiary">{t.patternHint}</p>
            <Check label={t.header} v={header} set={setHeader} />
          </Section>
        </>
      }
      code={
        <>
          <CodeOut value={out.text} c={c} label=".github/CODEOWNERS" filename="CODEOWNERS" rows={18} warnings={out.warn.map((w) => t[`w_${w}`])} note={platform === "github" ? t.noteGithub : t.noteGitlab} />
          <Section title={t.tester}>
            <Area label={t.paths} value={paths} set={setPaths} rows={4} />
            <ul className="space-y-1.5">
              {tests.map((x) => (
                <li key={x.path} className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border pt-1.5 text-sm">
                  <span className="font-mono text-[13px] text-text-primary" dir="ltr">
                    {x.path}
                  </span>
                  <span className={cn("font-mono text-[12px]", x.hits.length ? "text-text-secondary" : "text-semantic-warning")} dir="ltr">
                    {x.hits.length ? x.hits.map((h) => `${h.owners || t.noOwners} (${h.pattern})`).join("; ") : t.unowned}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        </>
      }
    />
  );
}
