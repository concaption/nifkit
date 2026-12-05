"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { SearchInput } from "@/components/ui/SearchInput";
import { Check, Controls, CopyButton, DownloadButton, Panel, Segmented, type ToolProps } from "./kit";
import { MiniStats } from "./_text/MiniStats";
import { TextInput } from "./_text/TextInput";
import { eachLine } from "./_text/md";
import { csv } from "./_text/text";

type Kind = "link" | "image" | "reference" | "definition" | "autolink" | "html";
type Item = { kind: Kind; text: string; url: string; line: number; note?: "undefined" | "unused" };

function extract(src: string, bare: boolean): Item[] {
  const items: Item[] = [];
  const defs = new Map<string, { url: string; line: number }>();
  const used = new Set<string>();
  const lines: { l: string; i: number }[] = [];
  eachLine(src, (l, i, inCode) => {
    if (!inCode) lines.push({ l: l.replace(/`[^`]*`/g, (m) => " ".repeat(m.length)), i: i + 1 });
  });
  for (const { l, i } of lines) {
    const d = l.match(/^\s{0,3}\[([^\]]+)\]:\s*<?([^\s>]+)>?(?:\s+["'(].*["')])?\s*$/);
    if (d) {
      defs.set(d[1].toLowerCase(), { url: d[2], line: i });
      items.push({ kind: "definition", text: d[1], url: d[2], line: i });
      continue;
    }
    for (const m of l.matchAll(/(!?)\[((?:[^\[\]]|\[[^\]]*\])*)\]\(\s*<?([^\s)>]*)>?(?:\s+["'][^"']*["'])?\s*\)/g)) items.push({ kind: m[1] ? "image" : "link", text: m[2], url: m[3], line: i });
    for (const m of l.matchAll(/(!?)\[([^\]]+)\]\[([^\]]*)\]/g)) {
      const key = (m[3] || m[2]).toLowerCase();
      used.add(key);
      items.push({ kind: "reference", text: m[2], url: `[${m[3] || m[2]}]`, line: i });
    }
    for (const m of l.matchAll(/<((?:https?|ftp|mailto):[^\s>]+)>/gi)) items.push({ kind: "autolink", text: m[1], url: m[1], line: i });
    for (const m of l.matchAll(/<(a|img)\b[^>]*?\b(href|src)\s*=\s*["']([^"']+)["'][^>]*>/gi)) items.push({ kind: "html", text: m[1].toLowerCase(), url: m[3], line: i });
    if (bare) {
      const stripped = l.replace(/\]\([^)]*\)|<[^>]+>|\[[^\]]*\]:\s*\S+/g, " ");
      for (const m of stripped.matchAll(/\bhttps?:\/\/[^\s<>()[\]"']+[^\s<>()[\]"'.,;:!?]/g)) items.push({ kind: "autolink", text: m[0], url: m[0], line: i });
    }
  }
  for (const it of items) {
    if (it.kind === "reference") {
      const key = it.url.slice(1, -1).toLowerCase();
      const def = defs.get(key);
      if (def) it.url = def.url;
      else it.note = "undefined";
    }
    if (it.kind === "definition" && !used.has(it.text.toLowerCase())) it.note = "unused";
  }
  return items;
}

export default function MarkdownLinkExtractor({ t, c }: ToolProps) {
  const [src, setSrc] = useState(
    "# Docs\n\nSee the [guide](https://example.com/guide \"Guide\") and ![logo](./img/logo.png).\nRead the [FAQ][faq] or [missing ref][nope].\nAutolink: <https://example.org> and bare https://example.net/page.\n\n[faq]: https://example.com/faq\n[old]: https://example.com/old\n",
  );
  const [filter, setFilter] = useState<"all" | "link" | "image" | "issues">("all");
  const [q, setQ] = useState("");
  const [bare, setBare] = useState(true);
  const [unique, setUnique] = useState(false);
  const text = useDeferredValue(src);
  const items = useMemo(() => extract(text, bare), [text, bare]);
  let shown = items.filter((x) =>
    filter === "all" ? true : filter === "link" ? x.kind !== "image" && x.kind !== "definition" : filter === "image" ? x.kind === "image" || (x.kind === "html" && x.text === "img") : !!x.note,
  );
  if (q.trim()) shown = shown.filter((x) => (x.text + " " + x.url).toLowerCase().includes(q.toLowerCase()));
  if (unique) {
    const seen = new Set<string>();
    shown = shown.filter((x) => !seen.has(x.url) && (seen.add(x.url), true));
  }
  const urls = [...new Set(shown.filter((x) => x.url && x.kind !== "definition").map((x) => x.url))].join("\n");
  const kindLabel: Record<Kind, string> = { link: t.kLink, image: t.kImage, reference: t.kReference, definition: t.kDefinition, autolink: t.kAutolink, html: "HTML" };
  return (
    <div className="space-y-4">
      <TextInput value={src} set={setSrc} c={c} label={t.markdown} openLabel={t.openFile} mono accept=".md,.markdown,.mdx,.txt,text/*" className="min-h-56" />
      <MiniStats
        items={[
          [t.links, items.filter((x) => ["link", "reference", "autolink"].includes(x.kind) || (x.kind === "html" && x.text === "a")).length],
          [t.images, items.filter((x) => x.kind === "image" || (x.kind === "html" && x.text === "img")).length],
          [t.definitions, items.filter((x) => x.kind === "definition").length],
          [t.issues, items.filter((x) => x.note).length],
        ]}
      />
      <Controls>
        <Segmented
          label={t.show}
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: t.all },
            { value: "link", label: t.links },
            { value: "image", label: t.images },
            { value: "issues", label: t.issues },
          ]}
        />
        <div className="min-w-48 flex-1">
          <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} />
        </div>
        <Check label={t.bare} v={bare} set={setBare} />
        <Check label={t.unique} v={unique} set={setUnique} />
        <DownloadButton data={csv([[t.type, t.text, "URL", t.line, t.note], ...shown.map((x) => [kindLabel[x.kind], x.text, x.url, x.line, x.note ? t[x.note] : ""])])} filename="markdown-links.csv" type="text/csv;charset=utf-8" c={c} label="CSV" size="md" />
        <CopyButton text={urls} c={c} size="md" />
      </Controls>
      <Panel className="overflow-auto p-0">
        <table className="w-full min-w-[36rem] text-sm">
          <thead className="bg-surface-section text-text-secondary">
            <tr>
              <th className="px-3 py-2 text-start font-medium">{t.line}</th>
              <th className="px-3 py-2 text-start font-medium">{t.type}</th>
              <th className="px-3 py-2 text-start font-medium">{t.text}</th>
              <th className="px-3 py-2 text-start font-medium">URL</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((x, i) => (
              <tr key={i} className="border-t border-border align-top">
                <td className="px-3 py-1.5 tabular-nums text-text-muted">{x.line}</td>
                <td className="px-3 py-1.5">
                  <Badge variant={x.kind === "image" ? "info" : x.kind === "definition" ? "default" : "brand"}>{kindLabel[x.kind]}</Badge>
                </td>
                <td className="max-w-56 break-words px-3 py-1.5 text-text-primary" dir="auto">
                  {x.text}
                  {x.note && (
                    <Badge variant="warning" className="ms-2">
                      {t[x.note]}
                    </Badge>
                  )}
                </td>
                <td className="break-all px-3 py-1.5 font-mono text-[13px] text-text-secondary" dir="ltr">
                  {x.url}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="p-4 text-sm text-text-tertiary">{t.none}</p>}
      </Panel>
    </div>
  );
}
