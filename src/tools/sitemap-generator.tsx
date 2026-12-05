"use client";
import { useMemo, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { Check, DownloadButton, FileDrop, Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { CodeOut, GenLayout, Grid, Pick, Section, Txt } from "./_devops/ui";

const FREQS = ["always", "hourly", "daily", "weekly", "monthly", "yearly", "never"];
const MAX = 50000;

const SAMPLE = `/
/about
/pricing, 2026-11-20, monthly, 0.8
/blog
/blog/first-post, 2026-10-02
https://example.com/contact`;

type Entry = { loc: string; lastmod?: string; changefreq?: string; priority?: string };

const xmlEsc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

function today() {
  return new Date().toISOString().slice(0, 10);
}

export default function SitemapGenerator({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [base, setBase] = useState("https://example.com");
  const [freq, setFreq] = useState("");
  const [prio, setPrio] = useState<"none" | "auto" | "fixed">("auto");
  const [fixed, setFixed] = useState("0.5");
  const [lastmod, setLastmod] = useState<"none" | "today" | "custom">("none");
  const [date, setDate] = useState(today());
  const [dedupe, setDedupe] = useState(true);
  const [sort, setSort] = useState(false);
  const [slash, setSlash] = useState(false);

  async function onFiles(files: File[]) {
    const txt = await files[0].text();
    // Accept an existing sitemap.xml (pull out <loc>) or a plain/CSV list.
    const locs = [...txt.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
    setText(locs.length ? locs.join("\n") : txt);
  }

  const res = useMemo(() => {
    const bad: string[] = [];
    const seen = new Set<string>();
    const entries: Entry[] = [];
    const b = base.trim().replace(/\/+$/, "");
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const cols = line.split(/\s*[,\t]\s*|\s+(?=\d{4}-\d{2}-\d{2}|always|hourly|daily|weekly|monthly|yearly|never|[01](?:\.\d)?$)/);
      let loc = cols[0];
      if (loc.startsWith("/")) loc = b + loc;
      else if (!/^https?:\/\//i.test(loc)) loc = b + "/" + loc;
      let u: URL;
      try {
        u = new URL(loc);
      } catch {
        bad.push(line);
        continue;
      }
      if (slash && !u.pathname.endsWith("/") && !/\.[a-z0-9]{2,5}$/i.test(u.pathname)) u.pathname += "/";
      const href = u.href;
      if (dedupe && seen.has(href)) continue;
      seen.add(href);
      const e: Entry = { loc: href };
      for (const col of cols.slice(1)) {
        if (/^\d{4}-\d{2}-\d{2}/.test(col)) e.lastmod = col;
        else if (FREQS.includes(col.toLowerCase())) e.changefreq = col.toLowerCase();
        else if (/^(0(\.\d+)?|1(\.0+)?)$/.test(col)) e.priority = Number(col).toFixed(1);
      }
      if (!e.lastmod && lastmod !== "none") e.lastmod = lastmod === "today" ? today() : date;
      if (!e.changefreq && freq) e.changefreq = freq;
      if (!e.priority && prio !== "none") {
        if (prio === "fixed") e.priority = Math.min(1, Math.max(0, Number(fixed) || 0.5)).toFixed(1);
        else {
          const depth = u.pathname.split("/").filter(Boolean).length;
          e.priority = Math.max(0.1, 1 - depth * 0.2).toFixed(1);
        }
      }
      entries.push(e);
    }
    if (sort) entries.sort((a, z) => a.loc.localeCompare(z.loc));
    const hosts = new Set(entries.map((e) => new URL(e.loc).host));
    const toXml = (list: Entry[]) =>
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
      list
        .map((e) => `  <url>\n    <loc>${xmlEsc(e.loc)}</loc>\n${e.lastmod ? `    <lastmod>${e.lastmod}</lastmod>\n` : ""}${e.changefreq ? `    <changefreq>${e.changefreq}</changefreq>\n` : ""}${e.priority ? `    <priority>${e.priority}</priority>\n` : ""}  </url>`)
        .join("\n") +
      `\n</urlset>\n`;
    const chunks: Entry[][] = [];
    for (let i = 0; i < entries.length; i += MAX) chunks.push(entries.slice(i, i + MAX));
    const files = chunks.map((ch, i) => ({ name: chunks.length > 1 ? `sitemap-${i + 1}.xml` : "sitemap.xml", xml: toXml(ch) }));
    const index =
      chunks.length > 1
        ? `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${files.map((f) => `  <sitemap>\n    <loc>${xmlEsc(b)}/${f.name}</loc>\n    <lastmod>${today()}</lastmod>\n  </sitemap>`).join("\n")}\n</sitemapindex>\n`
        : "";
    return { entries, bad, files, index, hosts: hosts.size };
  }, [text, base, freq, prio, fixed, lastmod, date, dedupe, sort, slash]);

  const first = res.files[0]?.xml ?? "";
  const preview = first.length > 200_000 ? first.slice(0, 200_000) + "\n<!-- preview truncated, download for the full file -->" : first;
  const size = new Blob([first]).size;
  const warn: string[] = [];
  if (res.bad.length) warn.push(fmt(t.bad, { n: res.bad.length, list: res.bad.slice(0, 3).join(" | ") }));
  if (res.hosts > 1) warn.push(t.hosts);
  if (size > 50 * 1024 * 1024) warn.push(t.tooBig);
  if (res.files.length > 1) warn.push(fmt(t.split, { n: res.files.length }));

  async function zipAll() {
    const { default: JSZip } = await import("jszip");
    const z = new JSZip();
    for (const f of res.files) z.file(f.name, f.xml);
    z.file("sitemap-index.xml", res.index);
    download(await z.generateAsync({ type: "blob" }), "sitemaps.zip");
  }

  return (
    <GenLayout
      form={
        <>
          <Section title={t.urls}>
            <Txt label={t.base} value={base} set={setBase} hint={t.baseHint} />
            <label className="label" htmlFor="sm-urls">
              {t.list}
            </label>
            <textarea id="sm-urls" className="code-field min-h-64" dir="ltr" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
            <p className="text-xs text-text-tertiary">{t.listHint}</p>
            <FileDrop compact accept=".txt,.csv,.xml" onFiles={onFiles} c={c} hint={t.dropHint} />
          </Section>
          <Section title={t.defaults}>
            <Grid>
              <Pick label={t.freq} value={freq} set={setFreq} options={[{ value: "", label: t.omit }, ...FREQS.map((f) => ({ value: f, label: f }))]} />
              <Pick label={t.priority} value={prio} set={setPrio} options={[{ value: "none", label: t.omit }, { value: "auto", label: t.prioAuto }, { value: "fixed", label: t.prioFixed }]} />
              {prio === "fixed" && <Txt label={t.fixed} value={fixed} set={setFixed} />}
              <Pick label={t.lastmod} value={lastmod} set={setLastmod} options={[{ value: "none", label: t.omit }, { value: "today", label: t.today }, { value: "custom", label: t.custom }]} />
              {lastmod === "custom" && <DatePicker label={t.date} value={date} onChange={setDate} />}
            </Grid>
            <div className="flex flex-wrap gap-x-5">
              <Check label={t.dedupe} v={dedupe} set={setDedupe} />
              <Check label={t.sort} v={sort} set={setSort} />
              <Check label={t.slash} v={slash} set={setSlash} />
            </div>
            <p className="text-xs text-text-tertiary">{t.googleNote}</p>
          </Section>
        </>
      }
      code={
        <>
          <Stats>
            <Stat label={t.count} value={res.entries.length.toLocaleString()} />
            <Stat label={t.files} value={res.files.length} />
          </Stats>
          <CodeOut value={preview} c={c} label={res.files[0]?.name ?? "sitemap.xml"} filename={preview === first ? res.files[0]?.name ?? "sitemap.xml" : undefined} rows={22} warnings={warn} />
          {preview !== first && <DownloadButton data={first} filename={res.files[0]?.name ?? "sitemap.xml"} c={c} type="application/xml" />}
          {res.files.length > 1 && (
            <Button type="button" variant="primary" className="gap-1.5" onClick={zipAll}>
              <Download size={15} aria-hidden="true" />
              {c.downloadAll}
            </Button>
          )}
        </>
      }
    />
  );
}
