"use client";
import { useMemo, useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Check, ErrorText, Field, MoreOptions, Panel, fmt, type ToolProps } from "./kit";
import { checkHreflang, checkSet, type AltLink, type HreflangIssue } from "./_tk-seo/hreflang";
import { CheckRow, CodeOut } from "./_tk-seo/ui";

type Row = { id: number; lang: string; url: string };

const SAMPLE: Omit<Row, "id">[] = [
  { lang: "en", url: "https://www.example.com/" },
  { lang: "en-GB", url: "https://www.example.com/uk/" },
  { lang: "de", url: "https://www.example.com/de/" },
  { lang: "fr-CA", url: "https://www.example.com/fr-ca/" },
  { lang: "x-default", url: "https://www.example.com/" },
];
let nextId = 1;
const withIds = (rows: Omit<Row, "id">[]) => rows.map((r) => ({ ...r, id: nextId++ }));
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** "en-GB https://..." / "en-GB, https://..." / tab separated, one per line. */
function parseBulk(text: string): Omit<Row, "id">[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = l.match(/^(\S+?)[\s,;|=]+(\S+)$/);
      return m ? { lang: m[1], url: m[2] } : { lang: l, url: "" };
    });
}

export default function HreflangGenerator({ t, c }: ToolProps) {
  const [rows, setRows] = useState<Row[]>(() => withIds(SAMPLE));
  const [format, setFormat] = useState("html");
  const [normalize, setNormalize] = useState(true);
  const [bulk, setBulk] = useState("");

  const update = (id: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const links: AltLink[] = useMemo(
    () => rows.filter((r) => r.lang.trim() && r.url.trim()).map((r) => ({ hreflang: normalize ? checkHreflang(r.lang).normalized || r.lang.trim() : r.lang.trim(), href: r.url.trim() })),
    [rows, normalize],
  );
  const checks = rows.map((r) => (r.lang.trim() ? checkHreflang(r.lang) : null));
  const setIssues = checkSet(links);
  // x-default goes last, the rest keep the user's order.
  const ordered = [...links.filter((l) => l.hreflang !== "x-default"), ...links.filter((l) => l.hreflang === "x-default")];

  const html = ordered.map((l) => `<link rel="alternate" hreflang="${esc(l.hreflang)}" href="${esc(l.href)}" />`).join("\n");
  const pages = [...new Set(ordered.filter((l) => l.hreflang !== "x-default").map((l) => l.href))];
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
${pages
  .map((p) => `  <url>\n    <loc>${esc(p)}</loc>\n${ordered.map((l) => `    <xhtml:link rel="alternate" hreflang="${esc(l.hreflang)}" href="${esc(l.href)}" />`).join("\n")}\n  </url>`)
  .join("\n")}
</urlset>`;
  const header = `Link: ${ordered.map((l) => `<${l.href}>; rel="alternate"; hreflang="${l.hreflang}"`).join(",\n      ")}`;

  const issueText = (i: HreflangIssue, fix?: string) => {
    const msg = t[`issue_${i}`] ?? i;
    return fix ? `${msg} ${fmt(t.didYouMean, { fix })}` : msg;
  };
  const errors = checks.filter((x) => x && !x.ok).length;

  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <div className="hidden gap-2 text-[13px] font-medium text-text-secondary sm:grid sm:grid-cols-[10rem_1fr_2.5rem]">
          <span>{t.lang}</span>
          <span>{t.url}</span>
        </div>
        <ul className="space-y-3">
          {rows.map((r, i) => {
            const ck = checks[i];
            return (
              <li key={r.id} className="space-y-1">
                <div className="grid grid-cols-[1fr_2.5rem] gap-2 sm:grid-cols-[10rem_1fr_2.5rem]">
                  <Input aria-label={t.lang} value={r.lang} onChange={(e) => update(r.id, { lang: e.target.value })} placeholder="en-GB" dir="ltr" spellCheck={false} className="font-mono" aria-invalid={ck && !ck.ok ? true : undefined} />
                  <div className="col-start-1 row-start-2 sm:col-start-auto sm:row-start-auto">
                    <Input aria-label={t.url} value={r.url} onChange={(e) => update(r.id, { url: e.target.value })} placeholder="https://example.com/en/" dir="ltr" spellCheck={false} />
                  </div>
                  <IconButton label={fmt(t.removeRow, { n: i + 1 })} variant="ghost" onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))} className="col-start-2 row-start-1 self-start sm:col-start-auto sm:row-start-auto">
                    <Trash2 size={16} aria-hidden="true" />
                  </IconButton>
                </div>
                {ck && !ck.ok && (
                  <div className="flex flex-wrap items-center gap-2 text-[13px] text-semantic-error">
                    <span>{issueText(ck.issue!, ck.fix)}</span>
                    {ck.fix && (
                      <Button type="button" size="sm" variant="ghost" onClick={() => update(r.id, { lang: ck.fix! })}>
                        {fmt(t.useFix, { fix: ck.fix })}
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => setRows((rs) => [...rs, ...withIds([{ lang: "", url: "" }])])}>
            <Plus size={15} aria-hidden="true" />
            {t.addRow}
          </Button>
          {!rows.some((r) => r.lang.trim().toLowerCase() === "x-default") && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setRows((rs) => [...rs, ...withIds([{ lang: "x-default", url: rs[0]?.url ?? "" }])])}>
              {t.addXDefault}
            </Button>
          )}
          <Button type="button" size="sm" variant="ghost" disabled={!rows.length} onClick={() => setRows([])}>
            {c.clear}
          </Button>
        </div>
      </Panel>

      <MoreOptions c={c}>
        <div className="space-y-3">
          <Check label={t.normalize} v={normalize} set={setNormalize} />
          <Field label={t.bulk} htmlFor="hl-bulk" hint={t.bulkHint}>
            <textarea id="hl-bulk" className="code-field" rows={4} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={"en https://example.com/\nde https://example.com/de/"} dir="ltr" spellCheck={false} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="secondary" disabled={!bulk.trim()} onClick={() => setRows(withIds(parseBulk(bulk)))}>
              {t.replaceRows}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={!bulk.trim()} onClick={() => setRows((rs) => [...rs, ...withIds(parseBulk(bulk))])}>
              {t.appendRows}
            </Button>
          </div>
        </div>
      </MoreOptions>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel>
          {links.length ? (
            <CodeOut
              c={c}
              label={t.output}
              value={format}
              onChange={setFormat}
              tabs={[
                { id: "html", label: "HTML <head>", code: html, filename: "hreflang.html" },
                { id: "sitemap", label: "XML sitemap", code: sitemap, filename: "sitemap-hreflang.xml" },
                { id: "header", label: "HTTP header", code: header, filename: "hreflang-header.txt" },
              ]}
            />
          ) : (
            <ErrorText msg={t.empty} />
          )}
          {format === "html" && links.length > 0 && <p className="mt-2 text-xs text-text-tertiary">{t.htmlHint}</p>}
          {format === "sitemap" && links.length > 0 && <p className="mt-2 text-xs text-text-tertiary">{t.sitemapHint}</p>}
          {format === "header" && links.length > 0 && <p className="mt-2 text-xs text-text-tertiary">{t.headerHint}</p>}
        </Panel>
        <Panel aria-live="polite">
          <h2 className="text-sm font-medium text-text-primary">{t.checks}</h2>
          <ul className="divide-y divide-border">
            {errors === 0 && setIssues.length === 0 && links.length > 0 && <CheckRow level="pass" levelLabel={t.pass} title={t.allGood} detail={fmt(t.allGoodDetail, { n: links.length })} />}
            {errors > 0 && <CheckRow level="fail" levelLabel={t.fail} title={fmt(t.badCodes, { n: errors })} detail={t.badCodesDetail} />}
            {setIssues.map((s, i) => (
              <CheckRow key={i} level={s.kind === "noXDefault" || s.kind === "langWithoutGeneric" ? "warn" : "fail"} levelLabel={s.kind === "noXDefault" || s.kind === "langWithoutGeneric" ? t.warn : t.fail} title={t[`set_${s.kind}`] ?? s.kind} detail={s.detail} />
            ))}
          </ul>
          <p className="mt-2 text-xs text-text-tertiary">{t.reciprocal}</p>
        </Panel>
      </div>
    </div>
  );
}
