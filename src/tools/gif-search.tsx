"use client";
// GIF and sticker search on the user's own Giphy or Tenor key. Research and spec:
// memory/discovery/tool-research/gif-search.md. Keys: src/lib/key-vault.ts (sent only to the provider's API host).
import { useCallback, useEffect, useRef, useState } from "react";
import { Download, ExternalLink, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { ChipGroup, CopyButton, download, fmt, formatBytes, Segmented, type ToolProps, useUrlState } from "./kit";
import { isMediaUrl, searchGifs, snippets, type Gif, type GifKind, type GifProvider, type Rating } from "./_tk-byok/gifs";
import { byokErrorText, KeyGate, useKeyReady } from "./_tk-byok/ui";

const PROVIDERS: GifProvider[] = ["giphy", "tenor"];
const RATINGS: Rating[] = ["g", "pg", "pg-13", "r"];
const SUGGEST = ["thank you", "happy friday", "mind blown", "facepalm", "celebrate", "good morning", "shrug", "applause"];
const fileName = (g: Gif, ext: string) => `${g.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 40) || "gif"}-${g.id}.${ext}`;

export default function GifSearch({ t, c }: ToolProps) {
  const [provider, setProvider] = useState<GifProvider>("giphy");
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<GifKind>("gifs");
  const [rating, setRating] = useState<Rating>("g");
  useUrlState({
    p: { value: provider, set: (v) => PROVIDERS.includes(v as GifProvider) && setProvider(v as GifProvider), default: "giphy" },
    q: { value: q, set: setQ, default: "" },
    kind: { value: kind, set: (v) => (v === "gifs" || v === "stickers") && setKind(v), default: "gifs" },
    rating: { value: rating, set: (v) => RATINGS.includes(v as Rating) && setRating(v as Rating), default: "g" },
  });
  const key = useKeyReady(provider);
  const [items, setItems] = useState<Gif[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [total, setTotal] = useState<number | undefined>();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<Gif | null>(null);
  const req = useRef(0);
  const ac = useRef<AbortController | null>(null);
  const lang = typeof document !== "undefined" ? document.documentElement.lang || "en" : "en";

  const load = useCallback(
    async (cursor?: string) => {
      if (!key.ready) return;
      const id = ++req.current;
      ac.current?.abort();
      const a = new AbortController();
      ac.current = a;
      setBusy(true);
      setErr(null);
      try {
        const page = await searchGifs({ provider, q, kind, rating, cursor, lang, limit: 24, signal: a.signal });
        if (id !== req.current) return;
        setItems((x) => {
          if (!cursor) return page.items;
          const seen = new Set(x.map((g) => g.id));
          return [...x, ...page.items.filter((g) => !seen.has(g.id))];
        });
        setNext(page.next);
        setTotal(page.total);
      } catch (e) {
        if (id === req.current) setErr(byokErrorText(e, c, provider));
      } finally {
        if (id === req.current) setBusy(false);
      }
    },
    [key.ready, provider, q, kind, rating, lang, c],
  );
  useEffect(() => {
    setSel(null);
    load();
  }, [load]);
  useEffect(() => () => ac.current?.abort(), []);

  async function save(url: string, ext: string, g: Gif) {
    if (!isMediaUrl(url)) return;
    try {
      const res = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer" });
      if (!res.ok) throw new Error(String(res.status));
      download(await res.blob(), fileName(g, ext), ext === "mp4" ? "video/mp4" : `image/${ext}`);
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }

  const brand = provider === "giphy" ? "GIPHY" : "Tenor";
  return (
    <div className="space-y-4">
      <ChipGroup label={t.provider} showLabel="inline" value={provider} onChange={setProvider} options={PROVIDERS.map((p) => ({ value: p, label: p === "giphy" ? "Giphy" : "Tenor" }))} />
      <KeyGate c={c} providers={[provider]} value={provider} />

      <div className="panel space-y-3">
        <SearchInput value={q} onChange={setQ} placeholder={fmt(t.searchPh, { name: brand })} ariaLabel={t.search} debounceMs={400} clearLabel={c.clear} />
        <div className="flex flex-wrap items-end gap-3">
          <Segmented label={t.kind} value={kind} onChange={setKind} options={[{ value: "gifs" as const, label: t.gifs }, { value: "stickers" as const, label: t.stickers }]} />
          <Select size="sm" label={t.rating} value={rating} onChange={(v) => setRating(v as Rating)} searchable={false} containerClassName="w-44" options={RATINGS.map((r) => ({ value: r, label: t["rating_" + r.replace("-", "")] }))} />
        </div>
        {!q && (
          <div className="flex flex-wrap gap-1.5">
            {SUGGEST.map((s) => (
              <Button key={s} type="button" size="sm" variant="ghost" onClick={() => setQ(s)}>
                {s}
              </Button>
            ))}
          </div>
        )}
      </div>

      {err && (
        <p role="alert" className="text-sm text-semantic-error">
          {err}
        </p>
      )}

      {sel && (
        <section className="panel space-y-3" aria-label={sel.title} onKeyDown={(e) => e.key === "Escape" && setSel(null)}>
          <div className="flex items-start gap-2">
            <h2 className="min-w-0 flex-1 text-sm font-semibold text-text-primary" dir="auto">
              {sel.title}
              {sel.user && <span className="ms-2 font-normal text-text-tertiary">@{sel.user}</span>}
            </h2>
            <IconButton size="sm" label={c.close ?? t.close} onClick={() => setSel(null)}>
              <X size={14} aria-hidden="true" />
            </IconButton>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={sel.gif.url} alt={sel.title} width={sel.gif.w || undefined} height={sel.gif.h || undefined} className="mx-auto max-h-96 w-auto max-w-full rounded-xl" referrerPolicy="no-referrer" />
          <p className="text-xs text-text-tertiary" dir="ltr">
            {sel.gif.w}x{sel.gif.h}
            {sel.gif.size ? ` · ${formatBytes(sel.gif.size)}` : ""}
          </p>
          <div className="flex flex-wrap gap-2">
            <CopyButton text={snippets(sel).url} c={c} label={t.copyLink} />
            <CopyButton text={snippets(sel).markdown} c={c} label={t.copyMd} />
            <CopyButton text={snippets(sel).html} c={c} label={t.copyHtml} />
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => save(sel.gif.url, "gif", sel)}>
              <Download size={14} aria-hidden="true" />
              {t.downloadGif}
            </Button>
            {sel.mp4 && (
              <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => save(sel.mp4!, "mp4", sel)}>
                <Download size={14} aria-hidden="true" />
                {t.downloadMp4}
              </Button>
            )}
            <a href={sel.page} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-2 text-sm text-brand-primary hover:underline">
              <ExternalLink size={14} aria-hidden="true" />
              {fmt(t.openOn, { name: brand })}
            </a>
          </div>
        </section>
      )}

      <section aria-live="polite" aria-busy={busy} className="space-y-3">
        {key.ready && (
          <p className="text-xs text-text-tertiary">
            {q ? (total != null ? fmt(t.results, { n: total.toLocaleString(lang), q }) : fmt(t.resultsFor, { q })) : provider === "giphy" ? t.trending : t.featured}
          </p>
        )}
        {key.ready && !busy && !items.length && !err && <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-text-tertiary">{t.none}</p>}
        <div className="columns-2 gap-2 sm:columns-3 lg:columns-4">
          {items.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => {
                setSel(g);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className={`mb-2 block w-full overflow-hidden rounded-xl border bg-surface-section focus-visible:outline-2 focus-visible:outline-brand-primary ${sel?.id === g.id ? "border-brand-primary" : "border-transparent"}`}
              title={g.title}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={g.preview.url} alt={g.title} loading="lazy" width={g.preview.w || undefined} height={g.preview.h || undefined} className="block h-auto w-full" referrerPolicy="no-referrer" />
            </button>
          ))}
        </div>
        {next && (
          <div className="flex justify-center">
            <Button type="button" variant="secondary" isLoading={busy} disabled={busy} onClick={() => load(next)}>
              {t.more}
            </Button>
          </div>
        )}
      </section>
      <p className="text-xs font-semibold tracking-wide text-text-secondary">{fmt(t.poweredBy, { name: brand })}</p>
      <p className="text-xs text-text-tertiary">{fmt(t.privacy, { name: brand })}</p>
    </div>
  );
}
