"use client";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Check, Copy, ExternalLink, RotateCcw } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { ChipGroup, Disclosure, EmptyState, ErrorText, Segmented, copyText, fmt, useUrlState, type ToolProps } from "./kit";
import { descParts, pageUrls, parseIndex, parsePage, placeholders, renderCmd, searchIndex, type Entry, type OptStyle, type Page, type Tok } from "./_tk-rc-dev/tldr";
import { isTyping } from "./_tk-rc-dev/print";

type Idx = { tag: string; platforms: string[]; langs: string[]; list: Entry[]; byName: Map<string, Entry> };

const PLAT_LABEL: Record<string, string> = { common: "Common", linux: "Linux", osx: "macOS", windows: "Windows", android: "Android", freebsd: "FreeBSD", netbsd: "NetBSD", openbsd: "OpenBSD", sunos: "SunOS", "cisco-ios": "Cisco IOS" };
const LANG_LABEL: Record<string, string> = { en: "English", zh: "中文", ja: "日本語", es: "Español", fr: "Français", ar: "العربية", hi: "हिन्दी", zh_TW: "繁體中文", ko: "한국어", de: "Deutsch", pt_BR: "Português (BR)" };
const FILTERS = ["all", "common", "linux", "osx", "windows", "android", "bsd", "sunos", "cisco-ios"] as const;
type Filter = (typeof FILTERS)[number];
const RECENT_KEY = "tldr:recent";

let idxPromise: Promise<Idx> | null = null;
function loadIndex(): Promise<Idx> {
  idxPromise ??= import("./_tk-rc-dev/tldr-index").then((m) => {
    const list = parseIndex(m.TLDR_INDEX);
    return { tag: m.TLDR_TAG, platforms: m.TLDR_PLATFORMS, langs: m.TLDR_LANGS, list, byName: new Map(list.map((e) => [e.name, e])) };
  });
  return idxPromise;
}

const pageCache = new Map<string, string>();
async function fetchPage(urls: string[], signal: AbortSignal): Promise<string | null> {
  let lastErr: unknown = null;
  for (const u of urls) {
    if (pageCache.has(u)) return pageCache.get(u)!;
    try {
      const r = await fetch(u, { signal });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const txt = await r.text();
      pageCache.set(u, txt);
      return txt;
    } catch (e) {
      if (signal.aborted) throw e;
      lastErr = e;
    }
  }
  throw lastErr ?? new Error("network");
}

function maskOf(idx: Idx, f: Filter): number {
  if (f === "all") return 0;
  const bit = (p: string) => 1 << idx.platforms.indexOf(p);
  return f === "bsd" ? bit("freebsd") | bit("netbsd") | bit("openbsd") : bit(f);
}

function Desc({ text }: { text: string }) {
  return (
    <>
      {descParts(text).map((p, i) =>
        p.k === "code" ? (
          <code key={i} dir="ltr" className="rounded bg-surface-section px-1 font-mono text-[13px]">
            {p.v}
          </code>
        ) : p.k === "mn" ? (
          <span key={i} className="font-semibold text-text-primary underline decoration-brand-primary decoration-2 underline-offset-2">
            {p.v}
          </span>
        ) : (
          <span key={i}>{p.v}</span>
        ),
      )}
    </>
  );
}

function CommandBox({ toks, fill, opt, copyLabel, copiedLabel }: { toks: Tok[]; fill: Record<string, string>; opt: OptStyle; copyLabel: string; copiedLabel: string }) {
  const [done, setDone] = useState(false);
  const text = renderCmd(toks, fill, opt);
  return (
    <div className="flex items-start gap-2 rounded-xl border border-border bg-surface-section p-2.5 ps-3">
      <code dir="ltr" className="min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-[13px] leading-6 text-text-primary">
        {toks.map((t, i) => {
          if (t.k === "text") return <span key={i}>{t.v}</span>;
          if (t.k === "opt") return <span key={i} className="text-brand-primary">{opt === "long" ? t.long : opt === "both" ? `${t.short}|${t.long}` : t.short}</span>;
          const v = fill[t.v]?.trim();
          return v ? (
            <span key={i} className="rounded bg-brand-primary/15 px-0.5 text-brand-primary">
              {v}
            </span>
          ) : (
            <span key={i} className="rounded border border-dashed border-border-hover px-0.5 text-text-secondary">
              {t.v}
            </span>
          );
        })}
      </code>
      <IconButton
        label={done ? copiedLabel : copyLabel}
        size="sm"
        onClick={() => {
          void copyText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        }}
      >
        {done ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      </IconButton>
    </div>
  );
}

export default function TldrPages({ t, c }: ToolProps) {
  const [idx, setIdx] = useState<Idx | null>(null);
  const [idxErr, setIdxErr] = useState(false);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [cmd, setCmd] = useState("tar");
  const [plat, setPlat] = useState("");
  const [lang, setLang] = useState("en");
  const [opt, setOpt] = useState<OptStyle>("short");
  const [fill, setFill] = useState<Record<string, string>>({});
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const [state, setState] = useState<{ status: "idle" | "loading" | "ok" | "missing" | "error"; page?: Page; fellBack?: boolean; url?: string }>({ status: "idle" });
  const [retry, setRetry] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);

  useUrlState({
    cmd: { value: cmd, set: setCmd, default: "tar", maxLen: 80 },
    p: { value: plat, set: setPlat, default: "" },
    lang: { value: lang, set: setLang, default: "en", maxLen: 8 },
    opt: { value: opt, set: (v) => ["short", "long", "both"].includes(v) && setOpt(v as OptStyle), default: "short" },
  });

  useEffect(() => {
    loadIndex().then(setIdx, () => setIdxErr(true));
    try {
      const r = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
      if (Array.isArray(r)) setRecent(r.filter((x) => typeof x === "string").slice(0, 8));
    } catch {}
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && !isTyping(e) && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const entry = idx?.byName.get(cmd) ?? null;
  const platforms = useMemo(() => (idx && entry ? idx.platforms.filter((_, i) => entry.plat & (1 << i)) : []), [idx, entry]);
  const pagePlat = platforms.includes(plat) ? plat : (platforms.find((p) => filter !== "all" && maskOf(idx!, filter) & (1 << idx!.platforms.indexOf(p))) ?? (platforms.includes("common") ? "common" : platforms[0]));
  const langs = useMemo(() => (idx && entry ? ["en", ...idx.langs.filter((_, i) => entry.lang & (1 << i))] : ["en"]), [idx, entry]);

  const results = useMemo(() => (idx ? searchIndex(idx.list, q, maskOf(idx, filter)) : []), [idx, q, filter]);
  useEffect(() => setActive(0), [q, filter]);

  // Load the page.
  useEffect(() => {
    if (!idx || !entry || !pagePlat) return;
    const ac = new AbortController();
    setState((s) => ({ status: "loading", page: s.page }));
    const go = async () => {
      const want = lang !== "en" && langs.includes(lang) ? lang : "en";
      let urls = pageUrls(idx.tag, want, pagePlat, cmd);
      let md = await fetchPage(urls, ac.signal);
      let fellBack = lang !== "en" && want !== lang;
      if (md == null && want !== "en") {
        // Translation listed for another platform only: fall back to English.
        urls = pageUrls(idx.tag, "en", pagePlat, cmd);
        md = await fetchPage(urls, ac.signal);
        fellBack = true;
      }
      if (md == null) return setState({ status: "missing" });
      setState({ status: "ok", page: parsePage(md), fellBack, url: `https://github.com/tldr-pages/tldr/blob/main/${want === "en" || fellBack ? "pages" : `pages.${want}`}/${pagePlat}/${cmd}.md` });
    };
    go().catch(() => !ac.signal.aborted && setState({ status: "error" }));
    return () => ac.abort();
  }, [idx, entry, pagePlat, lang, langs, cmd, retry]);

  const open = (name: string) => {
    setCmd(name);
    setPlat("");
    setQ("");
    setFill({});
    setRecent((r) => {
      const next = [name, ...r.filter((x) => x !== name)].slice(0, 8);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const onSearchKey = (e: ReactKeyboardEvent) => {
    if (!results.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(results.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      open(results[active].name);
    }
  };

  useEffect(() => {
    document.getElementById(`tldr-opt-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const page = state.page;
  const phs = useMemo(() => (page ? placeholders(page) : []), [page]);
  const hasOpts = !!page?.examples.some((e) => e.cmd.some((x) => x.k === "opt"));
  const platLabel = (p: string) => PLAT_LABEL[p] ?? p;

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <div onKeyDown={onSearchKey} className="relative">
          <SearchInput inputRef={searchRef} value={q} onChange={setQ} placeholder={idx ? fmt(t.searchPh, { n: idx.list.length.toLocaleString() }) : t.loadingIndex} ariaLabel={t.search} />
        </div>
        <ChipGroup
          label={t.platform}
          showLabel="inline"
          size="sm"
          value={filter}
          onChange={(v: Filter) => setFilter(v)}
          options={FILTERS.map((f) => ({ value: f, label: f === "all" ? t.all : f === "bsd" ? "BSD" : platLabel(f) }))}
        />
        {idxErr && <ErrorText msg={t.indexError} />}
        {q.trim() && idx && (
          <div role="listbox" aria-label={t.results} className="max-h-80 overflow-auto rounded-xl border border-border">
            {!results.length && <p className="p-3 text-sm text-text-secondary">{t.noResults}</p>}
            {results.map((e, i) => (
              <button
                type="button"
                role="option"
                id={`tldr-opt-${i}`}
                aria-selected={i === active}
                key={e.name}
                onMouseEnter={() => setActive(i)}
                onClick={() => open(e.name)}
                className={`flex w-full items-start gap-3 border-b border-border px-3 py-2 text-start last:border-b-0 ${i === active ? "bg-brand-primary/10" : "hover:bg-surface-section"}`}
              >
                <code dir="ltr" className="shrink-0 font-mono text-[13px] font-semibold text-text-primary">
                  {e.name}
                </code>
                <span className="min-w-0 flex-1 truncate text-[13px] text-text-secondary">{e.desc}</span>
                <span className="hidden shrink-0 gap-1 sm:flex">
                  {idx.platforms
                    .filter((_, b) => e.plat & (1 << b))
                    .slice(0, 3)
                    .map((p) => (
                      <Badge key={p} size="xs">
                        {platLabel(p)}
                      </Badge>
                    ))}
                </span>
              </button>
            ))}
          </div>
        )}
        {!q.trim() && recent.length > 0 && (
          <ChipGroup label={t.recent} showLabel="inline" size="sm" onPick={(v: string) => open(v)} options={recent.map((r) => ({ value: r, label: r, dir: "ltr" as const }))} />
        )}
      </div>

      {idx && !entry && <EmptyState title={fmt(t.unknown, { cmd })}>{t.unknownHint}</EmptyState>}

      {idx && entry && (
        <article className="space-y-4" aria-busy={state.status === "loading"}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-mono text-xl font-semibold text-text-primary" dir="ltr">
                {cmd}
              </h2>
              {page && state.status === "ok" && (
                <div className="mt-1 space-y-0.5 text-sm text-text-secondary">
                  {page.desc.map((d, i) => (
                    <p key={i}>
                      <Desc text={d} />
                    </p>
                  ))}
                  {page.more && (
                    <a href={page.more} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-primary hover:underline">
                      {t.moreInfo}
                      <ExternalLink size={13} aria-hidden="true" />
                    </a>
                  )}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {langs.length > 1 && <Select size="sm" aria-label={t.language} value={langs.includes(lang) ? lang : "en"} onChange={setLang} options={langs.map((l) => ({ value: l, label: LANG_LABEL[l] ?? l }))} />}
            </div>
          </div>

          {platforms.length > 1 && (
            <ChipGroup label={t.pageFor} showLabel="inline" size="sm" value={pagePlat} onChange={(v: string) => setPlat(v)} options={platforms.map((p) => ({ value: p, label: platLabel(p) }))} />
          )}
          {state.fellBack && state.status === "ok" && <p className="text-xs text-text-tertiary">{t.fellBack}</p>}

          {state.status === "loading" && !page && (
            <p className="flex items-center gap-2 text-sm text-text-secondary">
              <Spinner size="sm" /> {t.loading}
            </p>
          )}
          {state.status === "error" && (
            <ErrorText
              variant="panel"
              title={t.netTitle}
              msg={
                <span className="flex flex-wrap items-center gap-2">
                  {t.netError}
                  <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setRetry((r) => r + 1)}>
                    <RotateCcw size={15} aria-hidden="true" />
                    {t.retry}
                  </Button>
                </span>
              }
            />
          )}
          {state.status === "missing" && <EmptyState title={fmt(t.unknown, { cmd })}>{t.unknownHint}</EmptyState>}

          {page && (state.status === "ok" || state.status === "loading") && (
            <>
              {(phs.length > 0 || hasOpts) && (
                <Disclosure summary={fmt(t.fillSummary, { n: phs.length })} defaultOpen>
                  <div className="space-y-3">
                    {hasOpts && (
                      <Segmented
                        label={t.options}
                        showLabel
                        value={opt}
                        onChange={setOpt}
                        size="sm"
                        options={[
                          { value: "short", label: t.optShort },
                          { value: "long", label: t.optLong },
                          { value: "both", label: t.optBoth },
                        ]}
                      />
                    )}
                    {phs.length > 0 && (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {phs.map((p) => (
                          <label key={p} className="block min-w-0">
                            <span className="mb-1 block truncate font-mono text-xs text-text-tertiary" dir="ltr">
                              {p}
                            </span>
                            <input className="field font-mono" dir="ltr" spellCheck={false} value={fill[p] ?? ""} placeholder={p} onChange={(e) => setFill((f) => ({ ...f, [p]: e.target.value }))} />
                          </label>
                        ))}
                      </div>
                    )}
                    {Object.values(fill).some(Boolean) && (
                      <Button size="sm" variant="ghost" onClick={() => setFill({})}>
                        {t.clearFill}
                      </Button>
                    )}
                    <p className="text-xs text-text-tertiary">{t.fillHint}</p>
                  </div>
                </Disclosure>
              )}

              <ol className="space-y-3" aria-live="polite">
                {page.examples.map((ex, i) => (
                  <li key={i} className="panel space-y-2">
                    <p className="text-sm text-text-secondary">
                      <Desc text={ex.desc} />
                    </p>
                    <CommandBox toks={ex.cmd} fill={fill} opt={opt} copyLabel={c.copy} copiedLabel={c.copied} />
                  </li>
                ))}
              </ol>

              {page.seeAlso.length > 0 && (
                <ChipGroup
                  label={t.seeAlso}
                  showLabel="inline"
                  size="sm"
                  onPick={(v: string) => open(v)}
                  options={page.seeAlso.filter((s) => idx.byName.has(s)).map((s) => ({ value: s, label: s, dir: "ltr" as const }))}
                />
              )}
            </>
          )}

          <p className="text-xs text-text-tertiary">
            {fmt(t.attribution, { tag: idx.tag })}{" "}
            <a href="https://github.com/tldr-pages/tldr" target="_blank" rel="noopener noreferrer" className="text-brand-primary hover:underline">
              tldr-pages
            </a>
            {" · "}
            <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="text-brand-primary hover:underline">
              CC BY 4.0
            </a>
            {state.url && (
              <>
                {" · "}
                <a href={state.url} target="_blank" rel="noopener noreferrer" className="text-brand-primary hover:underline">
                  {t.editPage}
                </a>
              </>
            )}
          </p>
        </article>
      )}
      {!idx && !idxErr && (
        <p className="flex items-center gap-2 text-sm text-text-secondary">
          <Spinner size="sm" /> {t.loadingIndex}
        </p>
      )}
    </div>
  );
}
