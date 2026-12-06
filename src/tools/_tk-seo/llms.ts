// llms.txt (https://llmstxt.org): an H1 name, a > summary, optional details, then H2 sections of "- [title](url): notes".

export type Link = { title: string; url: string; note: string };
export type Section = { id: number; title: string; links: string };

/** Read one link line: "[Title](url): note", "Title | url | note", "url Title" or a bare url. */
export function parseLink(line: string): Link | null {
  const s = line.trim().replace(/^[-*]\s+/, "");
  if (!s) return null;
  const md = s.match(/^\[([^\]]*)\]\(([^)\s]+)\)\s*(?::\s*(.*))?$/);
  if (md) return { title: md[1].trim(), url: md[2], note: (md[3] ?? "").trim() };
  if (s.includes("|")) {
    const [a, b = "", ...rest] = s.split("|").map((x) => x.trim());
    const urlFirst = /^(https?:)?\/\//i.test(a) || a.startsWith("/");
    return urlFirst ? { url: a, title: b || titleFromUrl(a), note: rest.join(" | ") } : { title: a, url: b, note: rest.join(" | ") };
  }
  const m = s.match(/^(\S+)\s+(.+)$/);
  if (m && (/^https?:\/\//i.test(m[1]) || m[1].startsWith("/"))) return { url: m[1], title: m[2].trim(), note: "" };
  return { url: s, title: titleFromUrl(s), note: "" };
}

/** "https://x.com/docs/getting-started.md" -> "Getting started". */
export function titleFromUrl(u: string): string {
  let path = u;
  try {
    path = new URL(u).pathname;
  } catch {}
  const seg = path.split("/").filter(Boolean).pop() ?? "";
  const words = decodeSafe(seg)
    .replace(/\.(md|html?|txt|php|aspx?)$/i, "")
    .replace(/[-_]+/g, " ")
    .trim();
  if (!words) {
    try {
      return new URL(u).hostname.replace(/^www\./, "");
    } catch {
      return u;
    }
  }
  return words[0].toUpperCase() + words.slice(1);
}
function decodeSafe(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function buildLlms(o: { name: string; summary: string; details: string; sections: Section[]; base: string }): string {
  const out: string[] = [`# ${o.name.trim() || "Untitled"}`];
  if (o.summary.trim()) out.push("", `> ${o.summary.trim().replace(/\s*\n\s*/g, " ")}`);
  if (o.details.trim()) out.push("", o.details.trim());
  for (const s of o.sections) {
    const links = s.links
      .split(/\r?\n/)
      .map(parseLink)
      .filter((x): x is Link => !!x);
    if (!links.length && !s.title.trim()) continue;
    out.push("", `## ${s.title.trim() || "Links"}`, "");
    for (const l of links) out.push(`- [${l.title.replace(/[[\]]/g, "")}](${absolute(l.url, o.base)})${l.note ? `: ${l.note}` : ""}`);
  }
  return out.join("\n") + "\n";
}

export function absolute(u: string, base: string): string {
  if (!base.trim() || /^[a-z]+:/i.test(u)) return u;
  try {
    return new URL(u, base.trim().replace(/\/?$/, "/")).href;
  } catch {
    return u;
  }
}

export type LlmsIssue = { kind: "noName" | "noSummary" | "noLinks" | "relative" | "badUrl" | "duplicate" | "noTitle"; detail: string };

export function checkLlms(o: { name: string; summary: string; sections: Section[]; base: string }): LlmsIssue[] {
  const issues: LlmsIssue[] = [];
  if (!o.name.trim()) issues.push({ kind: "noName", detail: "" });
  if (!o.summary.trim()) issues.push({ kind: "noSummary", detail: "" });
  const seen = new Set<string>();
  let n = 0;
  for (const s of o.sections)
    for (const line of s.links.split(/\r?\n/)) {
      const l = parseLink(line);
      if (!l) continue;
      n++;
      const url = absolute(l.url, o.base);
      if (!/^https?:\/\//i.test(url)) issues.push({ kind: "relative", detail: l.url });
      else {
        try {
          new URL(url);
        } catch {
          issues.push({ kind: "badUrl", detail: l.url });
        }
      }
      if (seen.has(url)) issues.push({ kind: "duplicate", detail: url });
      seen.add(url);
      if (!l.title) issues.push({ kind: "noTitle", detail: url });
    }
  if (!n) issues.push({ kind: "noLinks", detail: "" });
  return issues;
}

/** Turn a sitemap.xml (or a plain list of URLs) into sections grouped by the first path folder. */
export function sectionsFromUrls(text: string): { title: string; links: string }[] {
  const locs = [...text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, "&"));
  const urls = locs.length ? locs : text.split(/\s+/).filter((s) => /^https?:\/\//i.test(s));
  const groups = new Map<string, string[]>();
  for (const u of urls) {
    let first = "";
    try {
      first = new URL(u).pathname.split("/").filter(Boolean)[0] ?? "";
    } catch {
      continue;
    }
    const key = first && new URL(u).pathname.split("/").filter(Boolean).length > 1 ? first : "";
    groups.set(key, [...(groups.get(key) ?? []), u]);
  }
  return [...groups].map(([k, us]) => ({
    title: k ? titleFromUrl("/" + k) : "Pages",
    links: us.map((u) => `[${titleFromUrl(u)}](${u})`).join("\n"),
  }));
}
