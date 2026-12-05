"use client";
import { useMemo, useState } from "react";
import { ExternalLink } from "@/components/icons";
import { CopyButton, ErrorText, Field, type ToolProps } from "./kit";
import { Table } from "./_developer-2/ui";

type Kind = "repo" | "tree" | "blob" | "raw" | "commit" | "pull" | "issue" | "release" | "gist" | "pages" | "user";
type Gh = { owner: string; repo: string; kind: Kind; ref: string; path: string; num: string };

function parse(input: string): Gh | null {
  let s = input.trim();
  if (!s) return null;
  const base: Gh = { owner: "", repo: "", kind: "repo", ref: "", path: "", num: "" };
  let m = s.match(/^(?:ssh:\/\/)?git@github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/i) || s.match(/^git:\/\/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/i);
  if (m) return { ...base, owner: m[1], repo: m[2] };
  m = s.match(/^([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)$/);
  if (m) return { ...base, owner: m[1], repo: m[2].replace(/\.git$/, "") };
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  const seg = u.pathname.split("/").filter(Boolean).map((x) => decodeURIComponent(x));
  const host = u.hostname.toLowerCase();
  if (host === "raw.githubusercontent.com" && seg.length >= 3) {
    let rest = seg.slice(2);
    let ref = rest[0];
    if (rest[0] === "refs" && (rest[1] === "heads" || rest[1] === "tags")) {
      ref = rest[2];
      rest = rest.slice(2);
    }
    return { ...base, owner: seg[0], repo: seg[1], kind: "raw", ref, path: rest.slice(1).join("/") };
  }
  if (host === "gist.github.com" || host === "gist.githubusercontent.com") return { ...base, owner: seg[0] ?? "", repo: seg[1] ?? "", kind: "gist" };
  if (host === "api.github.com" && seg[0] === "repos" && seg.length >= 3) return { ...base, owner: seg[1], repo: seg[2] };
  if (host === "cdn.jsdelivr.net" && seg[0] === "gh" && seg.length >= 3) {
    const [repo, ref = ""] = seg[2].split("@");
    return { ...base, owner: seg[1], repo, kind: seg.length > 3 ? "blob" : "repo", ref, path: seg.slice(3).join("/") };
  }
  if (host.endsWith(".github.io")) return { ...base, owner: host.split(".")[0], repo: seg[0] ?? host, kind: "pages", path: seg.slice(1).join("/") };
  if (host !== "github.com" && host !== "www.github.com") return null;
  if (!seg.length) return null;
  if (seg.length === 1) return { ...base, owner: seg[0], kind: "user" };
  const g: Gh = { ...base, owner: seg[0], repo: seg[1].replace(/\.git$/, "") };
  const [, , kind, a, ...rest] = seg;
  switch (kind) {
    case "tree":
    case "blob":
    case "raw":
    case "blame":
    case "edit":
      return { ...g, kind: kind === "tree" ? "tree" : kind === "raw" ? "raw" : "blob", ref: a ?? "", path: rest.join("/") };
    case "commit":
    case "commits":
      return { ...g, kind: "commit", ref: a ?? "", num: a ?? "" };
    case "pull":
      return { ...g, kind: "pull", num: a ?? "" };
    case "issues":
      return a ? { ...g, kind: "issue", num: a } : g;
    case "releases":
      return a === "tag" && rest[0] ? { ...g, kind: "release", ref: rest[0] } : g;
    case "archive": {
      const tail = [a, ...rest].join("/").replace(/\.(zip|tar\.gz)$/, "").replace(/^refs\/(heads|tags)\//, "");
      return { ...g, kind: "tree", ref: tail };
    }
    default:
      return g;
  }
}

export default function GithubUrlParser({ t, c }: ToolProps) {
  const [input, setInput] = useState("https://github.com/vercel/next.js/blob/canary/packages/next/package.json");
  const g = useMemo(() => parse(input), [input]);
  const enc = (p: string) => p.split("/").map(encodeURIComponent).join("/");
  const links: [string, string][] = [];
  if (g && g.kind === "gist") {
    links.push([t.gist, `https://gist.github.com/${g.owner}/${g.repo}`], [t.httpsClone, `https://gist.github.com/${g.repo}.git`], [t.sshClone, `git@gist.github.com:${g.repo}.git`]);
  } else if (g && g.kind === "user") {
    links.push([t.profile, `https://github.com/${g.owner}`], [t.apiUser, `https://api.github.com/users/${g.owner}`], [t.pages, `https://${g.owner.toLowerCase()}.github.io/`]);
  } else if (g) {
    const r = `https://github.com/${g.owner}/${g.repo}`;
    const ref = g.ref || "HEAD";
    links.push([t.repoPage, r], [t.httpsClone, `${r}.git`], [t.sshClone, `git@github.com:${g.owner}/${g.repo}.git`], [t.ghClone, `gh repo clone ${g.owner}/${g.repo}`]);
    if (g.ref && g.kind !== "pull" && g.kind !== "issue") links.push([t.cloneBranch, `git clone --branch ${g.ref} --single-branch ${r}.git`]);
    links.push([t.zip, `${r}/archive/${enc(ref)}.zip`], [t.tarball, `${r}/archive/${enc(ref)}.tar.gz`]);
    if (g.path && g.kind !== "tree") {
      links.push([t.blob, `${r}/blob/${enc(ref)}/${enc(g.path)}`], [t.raw, `https://raw.githubusercontent.com/${g.owner}/${g.repo}/${enc(ref)}/${enc(g.path)}`], [t.jsdelivr, `https://cdn.jsdelivr.net/gh/${g.owner}/${g.repo}@${g.ref || "latest"}/${enc(g.path)}`], [t.history, `${r}/commits/${enc(ref)}/${enc(g.path)}`]);
    }
    if (g.kind === "tree" && g.path) links.push([t.tree, `${r}/tree/${enc(ref)}/${enc(g.path)}`]);
    if (g.kind === "commit") links.push([t.patch, `${r}/commit/${g.num}.patch`], [t.diff, `${r}/commit/${g.num}.diff`]);
    if (g.kind === "pull") links.push([t.patch, `${r}/pull/${g.num}.patch`], [t.fetchPr, `git fetch origin pull/${g.num}/head:pr-${g.num}`], [t.ghCheckout, `gh pr checkout ${g.num} -R ${g.owner}/${g.repo}`]);
    links.push([t.api, `https://api.github.com/repos/${g.owner}/${g.repo}`]);
    if (g.path) links.push([t.apiContents, `https://api.github.com/repos/${g.owner}/${g.repo}/contents/${enc(g.path)}${g.ref ? `?ref=${encodeURIComponent(g.ref)}` : ""}`]);
    links.push([t.pages, `https://${g.owner.toLowerCase()}.github.io/${g.repo}/`]);
  }
  const fields: [string, string][] = g
    ? [
        [t.owner, g.owner],
        [g.kind === "gist" ? t.gistId : t.repo, g.kind === "user" ? "" : g.repo],
        [t.kind, t[`k_${g.kind}`]],
        [t.ref, g.ref],
        [t.path, g.path],
        [t.number, g.kind === "pull" || g.kind === "issue" ? `#${g.num}` : ""],
      ]
    : [];
  return (
    <div className="space-y-4">
      <div className="panel">
        <Field label={t.input} htmlFor="gh-in" hint={t.inputHint}>
          <input id="gh-in" className="field font-mono text-[13px]" dir="ltr" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} placeholder="https://github.com/owner/repo" />
        </Field>
        {input.trim() && !g && <ErrorText msg={t.invalid} />}
      </div>
      {g && (
        <>
          <Table head={[t.part, t.value]} rows={fields.filter(([, v]) => v).map(([k, v]) => [<span key="k" className="text-text-secondary">{k}</span>, <span key="v" dir="ltr" className="break-all font-mono">{v}</span>])} />
          {g.ref.includes("/") || (g.kind === "tree" || g.kind === "blob") ? <p className="text-xs text-text-tertiary">{t.refNote}</p> : null}
          <Table
            head={[t.link, "", ""]}
            rows={links.map(([k, v]) => [
              <span key="k" className="whitespace-nowrap text-text-secondary">{k}</span>,
              <span key="v" dir="ltr" className="break-all font-mono">{v}</span>,
              <span key="a" className="flex items-center gap-1">
                <CopyButton text={v} c={c} variant="ghost" />
                {v.startsWith("https://") && (
                  <a href={v} target="_blank" rel="noopener noreferrer" aria-label={t.open} title={t.open} className="grid h-8 w-8 place-items-center rounded-lg text-text-tertiary hover:bg-surface-section hover:text-text-primary">
                    <ExternalLink size={15} aria-hidden="true" />
                  </a>
                )}
              </span>,
            ])}
          />
        </>
      )}
    </div>
  );
}
