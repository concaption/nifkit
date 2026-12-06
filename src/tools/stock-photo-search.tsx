"use client";
// Stock photo search on the user's own Unsplash or Pexels key, with the attribution and download-tracking each API
// requires. Research and spec: memory/discovery/tool-research/stock-photo-search.md. Keys: src/lib/key-vault.ts.
import { useCallback, useEffect, useRef, useState } from "react";
import { Download, ExternalLink, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { ChipGroup, CopyButton, download, fmt, type ToolProps, useUrlState } from "./kit";
import { credit, isImageHost, searchPhotos, trackDownload, withUtm, type Orientation, type Photo, type PhotoProvider } from "./_tk-byok/photos";
import { byokErrorText, KeyGate, useKeyReady } from "./_tk-byok/ui";

const PROVIDERS: PhotoProvider[] = ["unsplash", "pexels"];
const ORIENT: Orientation[] = ["any", "landscape", "portrait", "square"];
const COLORS = ["", "black_and_white", "black", "white", "yellow", "orange", "red", "purple", "green", "teal", "blue"];
const SIZES = [640, 1280, 1920, 2560, 0];
const SUGGEST = ["office", "nature", "coffee", "city at night", "team meeting", "abstract background", "food", "travel"];
const name = (p: PhotoProvider) => (p === "unsplash" ? "Unsplash" : "Pexels");
const fileName = (p: Photo, w: number) => `${p.provider}-${(p.alt || p.author).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 40)}-${p.id}${w ? `-${w}w` : ""}.jpg`;

export default function StockPhotoSearch({ t, c }: ToolProps) {
  const [provider, setProvider] = useState<PhotoProvider>("unsplash");
  const [q, setQ] = useState("");
  const [orient, setOrient] = useState<Orientation>("any");
  const [color, setColor] = useState("");
  const [size, setSize] = useState(1920);
  useUrlState({
    p: { value: provider, set: (v) => PROVIDERS.includes(v as PhotoProvider) && setProvider(v as PhotoProvider), default: "unsplash" },
    q: { value: q, set: setQ, default: "" },
    o: { value: orient, set: (v) => ORIENT.includes(v as Orientation) && setOrient(v as Orientation), default: "any" },
    color: { value: color, set: (v) => COLORS.includes(v) && setColor(v), default: "" },
  });
  const key = useKeyReady(provider);
  const [items, setItems] = useState<Photo[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [total, setTotal] = useState<number | undefined>();
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<Photo | null>(null);
  const req = useRef(0);
  const ac = useRef<AbortController | null>(null);
  const lang = typeof document !== "undefined" ? document.documentElement.lang || "en" : "en";

  const load = useCallback(
    async (pg = 1) => {
      if (!key.ready) return;
      const id = ++req.current;
      ac.current?.abort();
      const a = new AbortController();
      ac.current = a;
      setBusy(true);
      setErr(null);
      try {
        const r = await searchPhotos({ provider, q, page: pg, perPage: 24, orientation: orient, color, signal: a.signal });
        if (id !== req.current) return;
        setItems((x) => {
          if (pg === 1) return r.items;
          const seen = new Set(x.map((p) => p.id));
          return [...x, ...r.items.filter((p) => !seen.has(p.id))];
        });
        setPage(pg);
        setMore(r.hasMore);
        setTotal(r.total);
      } catch (e) {
        if (id === req.current) setErr(byokErrorText(e, c, provider));
      } finally {
        if (id === req.current) setBusy(false);
      }
    },
    [key.ready, provider, q, orient, color, c],
  );
  useEffect(() => {
    setSel(null);
    load(1);
  }, [load]);
  useEffect(() => () => ac.current?.abort(), []);

  async function save(p: Photo) {
    const url = p.sized(size);
    if (!isImageHost(url)) return;
    setSaving(true);
    setErr(null);
    void trackDownload(p); // Unsplash guideline: count the download
    try {
      const res = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer" });
      if (!res.ok) throw new Error(String(res.status));
      download(await res.blob(), fileName(p, size), "image/jpeg");
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    } finally {
      setSaving(false);
    }
  }

  const cr = sel ? credit(sel) : null;
  const siteUrl = provider === "unsplash" ? withUtm("https://unsplash.com/") : "https://www.pexels.com";
  return (
    <div className="space-y-4">
      <ChipGroup label={t.provider} showLabel="inline" value={provider} onChange={setProvider} options={PROVIDERS.map((p) => ({ value: p, label: name(p) }))} />
      <KeyGate c={c} providers={[provider]} value={provider} />

      <div className="panel space-y-3">
        <SearchInput value={q} onChange={setQ} placeholder={fmt(t.searchPh, { name: name(provider) })} ariaLabel={t.search} debounceMs={400} clearLabel={c.clear} />
        <div className="flex flex-wrap items-end gap-3">
          <ChipGroup label={t.orientation} showLabel="inline" size="sm" value={orient} onChange={setOrient} options={ORIENT.map((o) => ({ value: o, label: t["o_" + o] }))} />
          <Select size="sm" label={t.color} value={color} onChange={setColor} searchable={false} containerClassName="w-44" options={COLORS.map((x) => ({ value: x, label: t["c_" + (x || "any")] }))} />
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

      {sel && cr && (
        <section className="panel space-y-3" aria-label={sel.alt || cr.text} onKeyDown={(e) => e.key === "Escape" && setSel(null)}>
          <div className="flex items-start gap-2">
            <p className="min-w-0 flex-1 text-sm text-text-primary">
              {fmt(t.photoBy, { name: "" })}
              <a href={sel.authorUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-primary hover:underline">
                {sel.author}
              </a>
              {" "}
              {t.on}{" "}
              <a href={siteUrl} target="_blank" rel="noopener noreferrer" className="text-brand-primary hover:underline">
                {name(sel.provider)}
              </a>
            </p>
            <IconButton size="sm" label={c.close ?? t.close} onClick={() => setSel(null)}>
              <X size={14} aria-hidden="true" />
            </IconButton>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={sel.view} alt={sel.alt} className="mx-auto max-h-[28rem] w-auto max-w-full rounded-xl" style={{ backgroundColor: sel.color }} referrerPolicy="no-referrer" />
          {sel.alt && (
            <p className="text-xs text-text-secondary" dir="auto">
              {sel.alt}
            </p>
          )}
          <p className="text-xs text-text-tertiary" dir="ltr">
            {sel.w}x{sel.h}
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <Select size="sm" label={t.size} value={String(size)} onChange={(v) => setSize(Number(v))} searchable={false} containerClassName="w-44" options={SIZES.map((s) => ({ value: String(s), label: s ? fmt(t.sizeW, { w: s }) : t.sizeOriginal, description: s ? `${s}x${Math.round((s * sel.h) / sel.w)}` : `${sel.w}x${sel.h}` }))} />
            <Button type="button" size="sm" variant="primary" className="gap-1.5" isLoading={saving} disabled={saving} onClick={() => save(sel)}>
              <Download size={14} aria-hidden="true" />
              {c.download}
            </Button>
            <CopyButton text={sel.sized(size)} c={c} label={t.copyUrl} />
            <a href={sel.page} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-2 py-1 text-sm text-brand-primary hover:underline">
              <ExternalLink size={14} aria-hidden="true" />
              {fmt(t.openOn, { name: name(sel.provider) })}
            </a>
          </div>
          <div className="space-y-1">
            <p className="text-xs font-medium text-text-secondary">{t.credit}</p>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={cr.text} c={c} label={t.copyText} variant="ghost" />
              <CopyButton text={cr.markdown} c={c} label={t.copyMd} variant="ghost" />
              <CopyButton text={cr.html} c={c} label={t.copyHtml} variant="ghost" />
            </div>
          </div>
        </section>
      )}

      <section aria-live="polite" aria-busy={busy} className="space-y-3">
        {key.ready && <p className="text-xs text-text-tertiary">{q ? (total != null ? fmt(t.results, { n: total.toLocaleString(lang), q }) : fmt(t.resultsFor, { q })) : provider === "unsplash" ? t.latest : t.curated}</p>}
        {key.ready && !busy && !items.length && !err && <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-text-tertiary">{t.none}</p>}
        <div className="columns-2 gap-2 sm:columns-3 lg:columns-4">
          {items.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setSel(p);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className={`group relative mb-2 block w-full overflow-hidden rounded-xl border focus-visible:outline-2 focus-visible:outline-brand-primary ${sel?.id === p.id ? "border-brand-primary" : "border-transparent"}`}
              style={{ backgroundColor: p.color, aspectRatio: `${p.w} / ${p.h}` }}
              title={p.alt || p.author}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.thumb} alt={p.alt} loading="lazy" className="block h-full w-full object-cover" referrerPolicy="no-referrer" />
              <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/60 to-transparent px-2 pb-1 pt-4 text-start text-[11px] text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">{p.author}</span>
            </button>
          ))}
        </div>
        {more && (
          <div className="flex justify-center">
            <Button type="button" variant="secondary" isLoading={busy} disabled={busy} onClick={() => load(page + 1)}>
              {t.more}
            </Button>
          </div>
        )}
      </section>
      <p className="text-xs text-text-tertiary">
        {fmt(t.providedBy, { name: "" })}
        <a href={siteUrl} target="_blank" rel="noopener noreferrer" className="text-brand-primary hover:underline">
          {name(provider)}
        </a>
        . {fmt(t.privacy, { name: name(provider) })}
      </p>
    </div>
  );
}
