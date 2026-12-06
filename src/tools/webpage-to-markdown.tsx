"use client";
// Web page to Markdown on the user's own Firecrawl key: one page (rendered, main content only) or several pages found
// with the site map. Research and spec: memory/discovery/tool-research/webpage-to-markdown.md.
import { useMemo, useRef, useState } from "react";
import { Download, FileText } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, download, fmt, MoreOptions, Presets, Segmented, type ToolProps, usePresets, useUrlState } from "./kit";
import { joinPages, mapSite, scrape, selectors, slugOf, toUrl, withHeader, type Page } from "./_tk-byok/firecrawl";
import { Markdown } from "./_tk-byok/Markdown";
import { byokErrorText, KeyGate, useKeyReady } from "./_tk-byok/ui";

const WAITS = ["0", "1000", "3000", "5000", "10000"];
const MAX_BATCH = 20;

export default function WebpageToMarkdown({ t, c }: ToolProps) {
  const key = useKeyReady("firecrawl");
  const [url, setUrl] = useState("https://en.wikipedia.org/wiki/Markdown");
  const [mainOnly, setMainOnly] = useState(true);
  const [wait, setWait] = useState("0");
  const [mobile, setMobile] = useState(false);
  const [exclude, setExclude] = useState("");
  const [include, setInclude] = useState("");
  useUrlState({ u: { value: url, set: setUrl, default: "https://en.wikipedia.org/wiki/Markdown" } });
  const presets = usePresets(
    [
      { id: "article", label: t.preArticle, hint: t.preArticleHint, values: { mainOnly: true, exclude: "", wait: "0" } },
      { id: "docs", label: t.preDocs, hint: t.preDocsHint, values: { mainOnly: true, exclude: "nav, footer, aside, .sidebar, .toc", wait: "0" } },
      { id: "full", label: t.preFull, hint: t.preFullHint, values: { mainOnly: false, exclude: "", wait: "0" } },
      { id: "app", label: t.preApp, hint: t.preAppHint, values: { mainOnly: true, exclude: "", wait: "3000" } },
    ],
    { mainOnly: [mainOnly, setMainOnly], exclude: [exclude, setExclude], wait: [wait, setWait] },
  );

  const [page, setPage] = useState<Page | null>(null);
  const [view, setView] = useState<"preview" | "markdown" | "links">("preview");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const ac = useRef<AbortController | null>(null);
  const [found, setFound] = useState<string[] | null>(null);
  const [filter, setFilter] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [batch, setBatch] = useState<Page[]>([]);
  const target = toUrl(url);
  const opts = () => ({ mainOnly, waitMs: Number(wait), mobile, exclude: selectors(exclude), include: selectors(include) });
  const errText = (e: unknown) => byokErrorText(e, c, "firecrawl", { quota: t.errCredits, other: /timeout/i.test((e as Error)?.message ?? "") ? t.errTimeout : undefined });

  async function convert() {
    if (!target || busy || !key.ready) return;
    const a = new AbortController();
    ac.current = a;
    setBusy("one");
    setErr(null);
    try {
      setPage(await scrape(target, { ...opts(), signal: a.signal }));
      setView("preview");
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(null);
    }
  }
  async function findPages() {
    if (!target || busy || !key.ready) return;
    setBusy("map");
    setErr(null);
    try {
      const links = await mapSite(target, { limit: 500 });
      setFound(links);
      setPicked(new Set(links.slice(0, 5)));
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(null);
    }
  }
  async function convertPicked() {
    const list = [...picked].slice(0, MAX_BATCH);
    if (!list.length || busy) return;
    const a = new AbortController();
    ac.current = a;
    setBatch([]);
    setErr(null);
    for (let i = 0; i < list.length; i++) {
      if (a.signal.aborted) break;
      setBusy(fmt(t.batchProgress, { i: i + 1, n: list.length }));
      try {
        const p = await scrape(list[i], { ...opts(), signal: a.signal });
        setBatch((b) => [...b, p]);
      } catch (e) {
        const kind = (e as { kind?: string }).kind;
        if ((e as { name?: string }).name === "AbortError") break;
        setBatch((b) => [...b, { url: list[i], title: "", markdown: `> ${errText(e) ?? t.errPage}`, links: [] }]);
        if (kind === "quota" || kind === "badKey" || kind === "locked") {
          setErr(errText(e));
          break;
        }
      }
    }
    setBusy(null);
  }
  async function zipAll() {
    const { default: JSZip } = await import("jszip");
    const z = new JSZip();
    const used = new Set<string>();
    for (const p of batch) {
      let n = slugOf(p);
      while (used.has(n)) n += "-2";
      used.add(n);
      z.file(`${n}.md`, withHeader(p));
    }
    download(await z.generateAsync({ type: "blob" }), "pages-markdown.zip", "application/zip");
  }

  const shown = useMemo(() => (found ?? []).filter((u) => !filter.trim() || u.toLowerCase().includes(filter.trim().toLowerCase())), [found, filter]);
  const md = page ? withHeader(page) : "";
  const words = page ? (page.markdown.match(/\S+/g)?.length ?? 0) : 0;

  return (
    <div className="space-y-4">
      <KeyGate c={c} providers={["firecrawl"]} value="firecrawl" />
      <Presets ctl={presets} c={c} />
      <form
        className="panel space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          convert();
        }}
      >
        <Input label={t.url} dir="ltr" type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/article" error={url.trim() && !target ? t.badUrl : undefined} />
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <Check label={t.mainOnly} v={mainOnly} set={setMainOnly} />
          <Check label={t.mobile} v={mobile} set={setMobile} />
        </div>
        <MoreOptions c={c}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Select size="sm" label={t.wait} value={wait} onChange={setWait} searchable={false} options={WAITS.map((w) => ({ value: w, label: w === "0" ? t.waitNone : fmt(t.waitS, { s: Number(w) / 1000 }) }))} />
            <Input label={t.exclude} dir="ltr" value={exclude} onChange={(e) => setExclude(e.target.value)} placeholder="nav, footer, .ads" />
            <Input label={t.include} dir="ltr" value={include} onChange={(e) => setInclude(e.target.value)} placeholder="article, .content" />
          </div>
        </MoreOptions>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" className="gap-1.5" isLoading={busy === "one"} disabled={!target || !key.ready || !!busy}>
            <FileText size={15} aria-hidden="true" />
            {t.convert}
          </Button>
          <Button type="button" variant="ghost" isLoading={busy === "map"} disabled={!target || !key.ready || !!busy} onClick={findPages}>
            {t.findPages}
          </Button>
          {busy && busy !== "map" && (
            <Button type="button" size="sm" variant="ghost" onClick={() => ac.current?.abort()}>
              {c.cancel ?? t.stop}
            </Button>
          )}
          <span className="text-xs text-text-tertiary">{t.credits}</span>
        </div>
        {busy && busy !== "one" && busy !== "map" && <p className="text-xs text-text-tertiary">{busy}</p>}
        {err && (
          <p role="alert" className="text-sm text-semantic-error">
            {err}
          </p>
        )}
      </form>

      {page && (
        <section className="panel space-y-3">
          <div>
            <h2 className="text-base font-semibold text-text-primary" dir="auto">
              {page.title || page.url}
            </h2>
            {page.description && (
              <p className="text-sm text-text-secondary" dir="auto">
                {page.description}
              </p>
            )}
            <p className="text-xs text-text-tertiary">
              <span dir="ltr">{page.url}</span> · {fmt(t.stats, { words: words.toLocaleString(), links: page.links.length })}
              {page.status && page.status >= 400 ? ` · HTTP ${page.status}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              label={t.view}
              value={view}
              onChange={setView}
              options={[
                { value: "preview" as const, label: t.preview },
                { value: "markdown" as const, label: "Markdown" },
                { value: "links" as const, label: fmt(t.linksN, { n: page.links.length }) },
              ]}
            />
            <CopyButton text={view === "links" ? page.links.join("\n") : md} c={c} />
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(md, `${slugOf(page)}.md`, "text/markdown;charset=utf-8")}>
              <Download size={14} aria-hidden="true" />
              .md
            </Button>
          </div>
          {view === "preview" && (
            <div className="max-h-[32rem] overflow-auto rounded-xl border border-border p-4" dir="auto">
              <Markdown text={page.markdown} c={c} />
            </div>
          )}
          {view === "markdown" && (
            <pre className="max-h-[32rem] overflow-auto whitespace-pre-wrap rounded-xl border border-border bg-surface-section p-4 font-mono text-xs" dir="ltr">
              {md}
            </pre>
          )}
          {view === "links" && (
            <ul className="max-h-[32rem] space-y-1 overflow-auto text-xs" dir="ltr">
              {page.links.map((l) => (
                <li key={l} className="truncate">
                  <a href={l} target="_blank" rel="noopener noreferrer" className="text-brand-primary hover:underline">
                    {l}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {found && (
        <section className="panel space-y-3">
          <p className="text-sm font-semibold text-text-primary">{fmt(t.foundN, { n: found.length })}</p>
          <Input label={t.filter} dir="ltr" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="/blog/" />
          <div className="flex flex-wrap gap-2 text-xs">
            <Button type="button" size="sm" variant="ghost" onClick={() => setPicked(new Set(shown.slice(0, MAX_BATCH)))}>
              {fmt(t.pickFirst, { n: Math.min(MAX_BATCH, shown.length) })}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setPicked(new Set())}>
              {t.pickNone}
            </Button>
          </div>
          <ul className="max-h-72 space-y-1 overflow-auto" dir="ltr">
            {shown.slice(0, 500).map((u) => (
              <li key={u} className="text-xs">
                <Check
                  label={<span className="break-all">{u}</span>}
                  v={picked.has(u)}
                  disabled={!picked.has(u) && picked.size >= MAX_BATCH}
                  set={(b) =>
                    setPicked((s) => {
                      const n = new Set(s);
                      if (b) n.add(u);
                      else n.delete(u);
                      return n;
                    })
                  }
                />
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="primary" disabled={!picked.size || !!busy} onClick={convertPicked}>
              {fmt(t.convertN, { n: picked.size })}
            </Button>
            {batch.length > 0 && (
              <>
                <Button type="button" size="sm" variant="secondary" onClick={() => download(joinPages(batch), "pages.md", "text/markdown;charset=utf-8")}>
                  {t.oneFile}
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={zipAll}>
                  {t.zip}
                </Button>
                <span className="text-xs text-text-tertiary">{fmt(t.doneN, { n: batch.length })}</span>
              </>
            )}
          </div>
        </section>
      )}
      <p className="text-xs text-text-tertiary">{t.privacy}</p>
    </div>
  );
}
