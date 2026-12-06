"use client";
// AI web search on the user's own Exa key: search with highlights and summaries, cited answers, similar pages, and a
// hand-off to AI chat with the sources. Research and spec: memory/discovery/tool-research/ai-web-search.md.
import { useRef, useState } from "react";
import { ExternalLink, MessageCircle, Search } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, ChipGroup, CopyButton, download, fmt, MoreOptions, Segmented, type ToolProps, useUrlState } from "./kit";
import { answer, CATEGORIES, domains, groundedPrompt, hitsToMarkdown, search, similar, type Answer, type Category, type ExaType, type Hit } from "./_tk-byok/exa";
import { Markdown } from "./_tk-byok/Markdown";
import { byokErrorText, KeyGate, useKeyReady } from "./_tk-byok/ui";

type Mode = "search" | "answer" | "similar";
const TYPES: ExaType[] = ["auto", "fast", "neural", "keyword"];
const WHEN = ["any", "week", "month", "year"] as const;
type When = (typeof WHEN)[number];
const sinceOf = (w: When) => (w === "any" ? undefined : new Date(Date.now() - { week: 7, month: 31, year: 366 }[w] * 864e5).toISOString().slice(0, 10));
const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};

export default function AiWebSearch({ t, c }: ToolProps) {
  const key = useKeyReady("exa");
  const [mode, setMode] = useState<Mode>("search");
  const [type, setType] = useState<ExaType>("auto");
  const [category, setCategory] = useState<Category>("");
  const [when, setWhen] = useState<When>("any");
  const [num, setNum] = useState("10");
  useUrlState({
    mode: { value: mode, set: (v) => (v === "search" || v === "answer" || v === "similar") && setMode(v), default: "search" },
    type: { value: type, set: (v) => TYPES.includes(v as ExaType) && setType(v as ExaType), default: "auto" },
    cat: { value: category, set: (v) => (CATEGORIES as readonly string[]).includes(v) && setCategory(v as Category), default: "" },
    when: { value: when, set: (v) => (WHEN as readonly string[]).includes(v) && setWhen(v as When), default: "any" },
  });
  const [q, setQ] = useState(t.sampleQuery);
  const [include, setInclude] = useState("");
  const [exclude, setExclude] = useState("");
  const [summaries, setSummaries] = useState(false);
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [ans, setAns] = useState<Answer | null>(null);
  const [asked, setAsked] = useState("");
  const [cost, setCost] = useState<number | undefined>();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ac = useRef<AbortController | null>(null);

  async function go(override?: { mode: Mode; q: string }) {
    const m = override?.mode ?? mode;
    const query = (override?.q ?? q).trim();
    if (!query || busy || !key.ready) return;
    if (override) {
      setMode(override.mode);
      setQ(override.q);
    }
    const a = new AbortController();
    ac.current = a;
    setBusy(true);
    setErr(null);
    setAsked(query);
    const opts = { type, num: Number(num), category, include: domains(include), exclude: domains(exclude), since: sinceOf(when), summary: summaries, signal: a.signal };
    try {
      if (m === "answer") {
        const r = await answer(query, a.signal);
        setAns(r);
        setHits(null);
        setCost(r.cost);
      } else {
        const r = m === "similar" ? await similar(/^https?:\/\//i.test(query) ? query : "https://" + query, opts) : await search(query, opts);
        setHits(r.hits);
        setAns(null);
        setCost(r.cost);
      }
    } catch (e) {
      setErr(byokErrorText(e, c, "exa", { network: t.errNetwork, quota: t.errCredits }));
    } finally {
      setBusy(false);
    }
  }

  function toChat() {
    if (!hits?.length) return;
    try {
      localStorage.setItem("nifkit:chat:handoff", JSON.stringify({ prompt: groundedPrompt(asked, hits) }));
    } catch {}
    const loc = location.pathname.split("/")[1] || "en";
    window.open(`/${loc}/ai-chat`, "_blank", "noopener");
  }

  const md = hits ? hitsToMarkdown(asked, hits) : ans ? `# ${asked}\n\n${ans.answer}\n\n${ans.citations.map((x, i) => `[${i + 1}] [${x.title}](${x.url})`).join("\n")}\n` : "";
  return (
    <div className="space-y-4">
      <KeyGate c={c} providers={["exa"]} value="exa" />
      <form
        className="panel space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
      >
        <Segmented
          label={t.mode}
          value={mode}
          onChange={setMode}
          options={[
            { value: "search" as const, label: t.modeSearch },
            { value: "answer" as const, label: t.modeAnswer },
            { value: "similar" as const, label: t.modeSimilar },
          ]}
        />
        <Input label={mode === "similar" ? t.urlLabel : t.query} dir={mode === "similar" ? "ltr" : "auto"} value={q} onChange={(e) => setQ(e.target.value)} placeholder={mode === "similar" ? "https://example.com/article" : mode === "answer" ? t.answerPh : t.queryPh} />
        {mode !== "answer" && (
          <>
            <ChipGroup label={t.when} showLabel="inline" size="sm" value={when} onChange={setWhen} options={WHEN.map((w) => ({ value: w, label: t["when_" + w] }))} />
            <MoreOptions c={c}>
              <div className="grid gap-3 sm:grid-cols-3">
                <Select size="sm" label={t.type} value={type} onChange={(v) => setType(v as ExaType)} searchable={false} options={TYPES.map((x) => ({ value: x, label: t["type_" + x], description: t["type_" + x + "Hint"] }))} />
                <Select size="sm" label={t.category} value={category} onChange={(v) => setCategory(v as Category)} searchable={false} options={CATEGORIES.map((x) => ({ value: x, label: t["cat_" + (x || "any").replace(/ /g, "_")] }))} />
                <Select size="sm" label={t.num} value={num} onChange={setNum} searchable={false} options={["5", "10", "25"].map((x) => ({ value: x, label: x }))} />
                <Input label={t.include} dir="ltr" value={include} onChange={(e) => setInclude(e.target.value)} placeholder="arxiv.org, github.com" />
                <Input label={t.exclude} dir="ltr" value={exclude} onChange={(e) => setExclude(e.target.value)} placeholder="pinterest.com" />
                <div className="flex items-end pb-2">
                  <Check label={t.summaries} v={summaries} set={setSummaries} />
                </div>
              </div>
            </MoreOptions>
          </>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" className="gap-1.5" isLoading={busy} disabled={!q.trim() || !key.ready || busy}>
            <Search size={15} aria-hidden="true" />
            {mode === "answer" ? t.ask : mode === "similar" ? t.findSimilar : t.search}
          </Button>
          {busy && (
            <Button type="button" size="sm" variant="ghost" onClick={() => ac.current?.abort()}>
              {c.cancel ?? t.stop}
            </Button>
          )}
          {cost != null && <span className="text-xs text-text-tertiary">{fmt(t.cost, { cost: `$${cost.toFixed(4)}` })}</span>}
        </div>
        {err && (
          <p role="alert" className="text-sm text-semantic-error">
            {err}
          </p>
        )}
      </form>

      {(hits || ans) && (
        <div className="flex flex-wrap gap-2">
          <CopyButton text={md} c={c} label={t.copyMd} />
          <Button type="button" size="sm" variant="ghost" onClick={() => download(md, "search-results.md", "text/markdown;charset=utf-8")}>
            {t.downloadMd}
          </Button>
          {hits && hits.length > 0 && (
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={toChat}>
              <MessageCircle size={14} aria-hidden="true" />
              {t.toChat}
            </Button>
          )}
        </div>
      )}

      {ans && (
        <section className="panel space-y-3" aria-live="polite">
          <div dir="auto">
            <Markdown text={ans.answer} c={c} />
          </div>
          {ans.citations.length > 0 && (
            <ol className="list-inside list-decimal space-y-1 border-t border-border pt-3 text-sm">
              {ans.citations.map((x, i) => (
                <li key={i}>
                  <a href={x.url} target="_blank" rel="noopener noreferrer" className="text-brand-primary hover:underline" dir="auto">
                    {x.title}
                  </a>{" "}
                  <span className="text-xs text-text-tertiary" dir="ltr">
                    {host(x.url)}
                    {x.published ? ` · ${x.published}` : ""}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {hits && (
        <section aria-live="polite" className="space-y-3">
          {!hits.length && <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-text-tertiary">{t.none}</p>}
          {hits.map((h, i) => (
            <article key={h.id || h.url} className="panel space-y-1.5">
              <p className="flex items-center gap-2 text-xs text-text-tertiary" dir="ltr">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {h.favicon && <img src={h.favicon} alt="" width={14} height={14} className="rounded-sm" referrerPolicy="no-referrer" />}
                <span className="truncate">{host(h.url)}</span>
                {h.published && <span>· {h.published}</span>}
                {h.author && <span className="truncate">· {h.author}</span>}
              </p>
              <h3 className="text-[15px] font-semibold" dir="auto">
                <span className="me-1 text-text-tertiary">{i + 1}.</span>
                <a href={h.url} target="_blank" rel="noopener noreferrer" className="text-brand-primary hover:underline">
                  {h.title}
                </a>
              </h3>
              {h.summary && (
                <p className="text-sm text-text-secondary" dir="auto">
                  {h.summary}
                </p>
              )}
              {h.highlights.map((x, k) => (
                <blockquote key={k} className="border-s-2 border-border ps-3 text-[13px] text-text-secondary" dir="auto">
                  {x}
                </blockquote>
              ))}
              <div className="flex flex-wrap gap-1 pt-1">
                <CopyButton text={h.url} c={c} variant="ghost" label={t.copyLink} />
                <Button type="button" size="sm" variant="ghost" onClick={() => go({ mode: "similar", q: h.url })}>
                  {t.moreLikeThis}
                </Button>
                <a href={h.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 px-2 text-xs text-brand-primary hover:underline">
                  <ExternalLink size={12} aria-hidden="true" />
                  {t.open}
                </a>
              </div>
            </article>
          ))}
        </section>
      )}
      <p className="text-xs text-text-tertiary">{t.privacy}</p>
    </div>
  );
}
