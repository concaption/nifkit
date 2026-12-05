"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Check, CopyButton, DownloadButton, Field, MoreOptions, Panel, type ToolProps } from "./kit";
import { PROSE } from "./_text/md";
import { useMarkdown } from "./_text/useMarkdown";
import { Chips, LabeledSeg, SplitLayout, ToggleChip } from "./_devdocs/ui";

type Tpl = "library" | "cli" | "webapp";
type Data = {
  name: string;
  tagline: string;
  repo: string;
  pkg: string;
  badges: { license: boolean; npm: boolean; ci: boolean; stars: boolean };
  features: string;
  install: string;
  usage: string;
  usageLang: string;
  config: string;
  contributing: boolean;
  license: string;
  author: string;
  toc: boolean;
};

const LICENSES = ["MIT", "Apache-2.0", "GPL-3.0", "BSD-3-Clause", "ISC", "MPL-2.0", "Unlicense", "none"];
const LANGS = ["js", "ts", "bash", "python", "go", "rust", "json", "yaml", "text"];

const TEMPLATES: Record<Tpl, Omit<Data, "badges" | "contributing" | "license" | "author" | "toc">> = {
  library: {
    name: "tinyqueue-js",
    tagline: "A tiny, fast priority queue for JavaScript and TypeScript with zero dependencies.",
    repo: "acme/tinyqueue-js",
    pkg: "tinyqueue-js",
    features: "Under 1 KB minified and gzipped\nTyped API with generics\nCustom compare functions\nWorks in Node.js, Deno and the browser",
    install: "npm install tinyqueue-js",
    usage: 'import { Queue } from "tinyqueue-js";\n\nconst q = new Queue<number>([5, 1, 3]);\nq.push(2);\nconsole.log(q.pop()); // 1',
    usageLang: "ts",
    config: "compare | (a, b) => number | Order of items, smallest first\ncapacity | number | Optional maximum size",
  },
  cli: {
    name: "logtail",
    tagline: "Follow, filter and colorize log files from your terminal.",
    repo: "acme/logtail",
    pkg: "logtail",
    features: "Follow several files at once\nFilter by level or regular expression\nJSON log pretty-printing\nSingle static binary",
    install: "brew install acme/tap/logtail\n# or\ngo install github.com/acme/logtail@latest",
    usage: "logtail app.log --level warn\nlogtail api.log worker.log --grep \"timeout\"",
    usageLang: "bash",
    config: "--level | string | Minimum level to show (debug, info, warn, error)\n--grep | regex | Only show matching lines\n--json | flag | Pretty-print JSON lines",
  },
  webapp: {
    name: "Pantry Planner",
    tagline: "Plan weekly meals from what is already in your kitchen.",
    repo: "acme/pantry-planner",
    pkg: "",
    features: "Track pantry items and expiry dates\nSuggest recipes from what you have\nShopping list that syncs across devices\nInstallable as a PWA",
    install: "git clone https://github.com/acme/pantry-planner.git\ncd pantry-planner\nnpm install\nnpm run dev",
    usage: "Open http://localhost:3000, add a few pantry items and press Plan my week.",
    usageLang: "text",
    config: "DATABASE_URL | string | Postgres connection string\nPORT | number | Port to listen on (default 3000)",
  },
};

const anchor = (s: string) => "#" + s.toLowerCase().replace(/[^\w\s-]/g, "").replace(/\s+/g, "-");

function build(d: Data, tpl: Tpl) {
  const out: string[] = [];
  const repo = d.repo.trim();
  const pkg = d.pkg.trim();
  out.push(`# ${d.name.trim() || "Project name"}`, "");
  const b: string[] = [];
  if (d.badges.npm && pkg) b.push(`[![npm](https://img.shields.io/npm/v/${pkg})](https://www.npmjs.com/package/${pkg})`);
  if (d.badges.ci && repo) b.push(`[![CI](https://github.com/${repo}/actions/workflows/ci.yml/badge.svg)](https://github.com/${repo}/actions)`);
  if (d.badges.license && d.license !== "none") b.push(`[![License: ${d.license}](https://img.shields.io/badge/license-${d.license.replace(/-/g, "--")}-blue)](LICENSE)`);
  if (d.badges.stars && repo) b.push(`[![GitHub stars](https://img.shields.io/github/stars/${repo}?style=social)](https://github.com/${repo})`);
  if (b.length) out.push(b.join(" "), "");
  if (d.tagline.trim()) out.push(d.tagline.trim(), "");

  const feats = d.features.split("\n").map((x) => x.trim()).filter(Boolean);
  const cfg = d.config.split("\n").map((x) => x.split("|").map((y) => y.trim())).filter((r) => r[0]);
  const sections: string[] = [];
  if (feats.length) sections.push("Features");
  if (d.install.trim()) sections.push("Installation");
  if (d.usage.trim()) sections.push("Usage");
  if (cfg.length) sections.push(tpl === "cli" ? "Options" : "Configuration");
  if (d.contributing) sections.push("Contributing");
  if (d.license !== "none") sections.push("License");

  if (d.toc && sections.length > 2) {
    out.push("## Table of contents", "", ...sections.map((s) => `- [${s}](${anchor(s)})`), "");
  }
  if (feats.length) out.push("## Features", "", ...feats.map((f) => `- ${f}`), "");
  if (d.install.trim()) {
    const lang = tpl === "webapp" || /^(npm|pnpm|yarn|brew|go|pip|cargo|git|curl|apt)\b/m.test(d.install) ? "bash" : "";
    out.push("## Installation", "", "```" + lang, d.install.trim(), "```", "");
  }
  if (d.usage.trim()) {
    out.push("## Usage", "");
    if (d.usageLang === "text") out.push(d.usage.trim(), "");
    else out.push("```" + d.usageLang, d.usage.trim(), "```", "");
  }
  if (cfg.length) {
    out.push(`## ${tpl === "cli" ? "Options" : "Configuration"}`, "", "| Name | Type | Description |", "| --- | --- | --- |");
    for (const r of cfg) out.push(`| \`${r[0]}\` | ${r[1] ?? ""} | ${(r[2] ?? "").replace(/\|/g, "\\|")} |`);
    out.push("");
  }
  if (d.contributing) {
    out.push(
      "## Contributing",
      "",
      "Contributions are welcome. Please open an issue first to discuss what you would like to change, then:",
      "",
      "1. Fork the repository",
      "2. Create a branch (`git checkout -b feature/my-change`)",
      "3. Commit your changes and open a pull request",
      "",
    );
  }
  if (d.license !== "none") {
    const who = d.author.trim() ? ` © ${new Date().getFullYear()} ${d.author.trim()}` : "";
    out.push("## License", "", d.license === "Unlicense" ? "Released into the public domain under the [Unlicense](LICENSE)." : `[${d.license}](LICENSE)${who}`, "");
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

export default function ReadmeGenerator({ t, c }: ToolProps) {
  const [tpl, setTpl] = useState<Tpl>("library");
  const [d, setD] = useState<Data>({ ...TEMPLATES.library, badges: { license: true, npm: true, ci: true, stars: false }, contributing: true, license: "MIT", author: "Acme Labs", toc: false });
  const [view, setView] = useState<"preview" | "markdown">("preview");
  const p = (x: Partial<Data>) => setD((o) => ({ ...o, ...x }));
  const md = useMemo(() => build(d, tpl), [d, tpl]);
  const { html } = useMarkdown(md, { newTab: true });

  const pickTpl = (v: Tpl) => {
    setTpl(v);
    setD((o) => ({ ...o, ...TEMPLATES[v], badges: { ...o.badges, npm: v === "library" } }));
  };

  const text = (key: keyof Data, label: string, opts: { mono?: boolean; rows?: number; hint?: string; ph?: string } = {}) => (
    <Field label={label} htmlFor={`rg-${key}`} hint={opts.hint}>
      {opts.rows ? (
        <textarea id={`rg-${key}`} rows={opts.rows} className={cn("field resize-y", opts.mono && "font-mono text-[13px] leading-5")} dir={opts.mono ? "ltr" : "auto"} spellCheck={!opts.mono} value={d[key] as string} placeholder={opts.ph} onChange={(e) => p({ [key]: e.target.value } as Partial<Data>)} />
      ) : (
        <input id={`rg-${key}`} className={cn("field", opts.mono && "font-mono text-[13px]")} dir={opts.mono ? "ltr" : "auto"} value={d[key] as string} placeholder={opts.ph} onChange={(e) => p({ [key]: e.target.value } as Partial<Data>)} />
      )}
    </Field>
  );

  return (
    <SplitLayout
      form={
        <>
          <Panel className="space-y-4">
            <Chips label={t.template} value={tpl} onChange={pickTpl} options={[{ value: "library", label: t.tplLibrary }, { value: "cli", label: t.tplCli }, { value: "webapp", label: t.tplWebapp }]} />
            {text("name", t.projectName)}
            {text("tagline", t.tagline)}
            {text("features", t.features, { rows: 4, hint: t.featuresHint })}
            {text("install", t.install, { mono: true, rows: 2 })}
            <div className="space-y-2">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <label className="label mb-0" htmlFor="rg-usage">{t.usage}</label>
                <div className="w-32">
                  <Select size="sm" aria-label={t.usageLang} value={d.usageLang} onChange={(v) => p({ usageLang: v })} options={LANGS.map((l) => ({ value: l, label: l === "text" ? t.plainText : l }))} />
                </div>
              </div>
              <textarea id="rg-usage" rows={4} className="field resize-y font-mono text-[13px] leading-5" dir="ltr" spellCheck={false} value={d.usage} onChange={(e) => p({ usage: e.target.value })} />
            </div>
            <div>
              <span className="label">{t.badges}</span>
              <div className="flex flex-wrap gap-1.5">
                <ToggleChip on={d.badges.license} set={(v) => p({ badges: { ...d.badges, license: v } })}>{t.bLicense}</ToggleChip>
                <ToggleChip on={d.badges.npm} set={(v) => p({ badges: { ...d.badges, npm: v } })}>{t.bNpm}</ToggleChip>
                <ToggleChip on={d.badges.ci} set={(v) => p({ badges: { ...d.badges, ci: v } })}>{t.bCi}</ToggleChip>
                <ToggleChip on={d.badges.stars} set={(v) => p({ badges: { ...d.badges, stars: v } })}>{t.bStars}</ToggleChip>
              </div>
            </div>
            <MoreOptions c={c} className="border-t border-border pt-3">
              <div className="grid w-full gap-4 sm:grid-cols-2">
                {text("repo", t.repo, { mono: true, ph: "owner/repo", hint: t.repoHint })}
                {text("pkg", t.pkg, { mono: true, ph: "my-package" })}
                <Select label={t.license} value={d.license} onChange={(v) => p({ license: v })} options={LICENSES.map((l) => ({ value: l, label: l === "none" ? t.noLicense : l }))} />
                {text("author", t.author)}
              </div>
              <div className="w-full">{text("config", tpl === "cli" ? t.options : t.config, { mono: true, rows: 3, hint: t.configHint })}</div>
              <div className="flex flex-wrap gap-x-5">
                <Check label={t.contributing} v={d.contributing} set={(v) => p({ contributing: v })} />
                <Check label={t.toc} v={d.toc} set={(v) => p({ toc: v })} />
              </div>
            </MoreOptions>
          </Panel>
        </>
      }
      result={
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <LabeledSeg label={t.view} value={view} onChange={setView} options={[{ value: "preview", label: t.preview }, { value: "markdown", label: "Markdown" }]} />
            <div className="flex flex-wrap gap-1.5">
              <DownloadButton data={md} filename="README.md" type="text/markdown;charset=utf-8" c={c} />
              <CopyButton text={md} c={c} variant="primary" />
            </div>
          </div>
          {view === "preview" ? (
            <div className={cn(PROSE, "[&_p_img]:my-0 [&_p_img]:me-1 [&_p_img]:inline-block max-h-[75vh] overflow-auto rounded-xl border border-border bg-surface-card p-5")} dir="ltr" aria-live="polite" dangerouslySetInnerHTML={{ __html: html }} />
          ) : (
            <textarea readOnly value={md} aria-label="README.md" dir="ltr" spellCheck={false} className="code-field max-h-[75vh] bg-surface-section" />
          )}
          <p className="text-xs text-text-tertiary">{t.englishNote}</p>
        </div>
      }
    />
  );
}

