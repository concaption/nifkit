"use client";
// Brand logo search. Research and spec: memory/discovery/tool-research/brand-logos.md.
// Simple Icons (pinned on jsDelivr) loads on demand; search runs locally, so what you type is never sent.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Spinner } from "@/components/ui/Spinner";
import { Switch } from "@/components/ui/Switch";
import { Close, Copy, Download, ExternalLink, Search } from "@/components/icons";
import { cn } from "@/lib/utils";
import { ChipGroup, ColorField, CopyButton, EmptyState, ErrorText, Segmented, copyText, download, fmt, useUrlState, type ToolProps } from "./kit";
import { getJson, getText, netKind, type NetErrorKind } from "./_tk-rc-life/net";
import { POPULAR, SI_BASE, SI_VERSION, searchBrands, siIconUrl, type Brand } from "./_tk-rc-life/brands";
import { colourSvg, componentName, dataUri, luminance, svgPng, toReact } from "./_tk-rc-life/svgout";

type Mode = "brand" | "black" | "white" | "custom";
const PAGE = 60;
const SIZES = [64, 128, 256, 512, 1024] as const;

export default function BrandLogos({ t, c }: ToolProps) {
  const [list, setList] = useState<Brand[] | null>(null);
  const [loadErr, setLoadErr] = useState<NetErrorKind | null>(null);
  const [nonce, setNonce] = useState(0);
  const [q, setQ] = useState("");
  const [mode, setMode] = useState<Mode>("brand");
  const [custom, setCustom] = useState("#111827");
  const [bg, setBg] = useState<"light" | "dark">("light");
  const [sel, setSel] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [svg, setSvg] = useState<string | null>(null);
  const [svgErr, setSvgErr] = useState(false);
  const [size, setSize] = useState<number>(256);
  const [pad, setPad] = useState(false);
  const [flash, setFlash] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLUListElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useUrlState({
    q: { value: q, default: "", maxLen: 60, set: setQ },
    icon: { value: sel, default: "", maxLen: 80, set: setSel },
    color: {
      value: mode === "custom" ? custom.replace("#", "") : mode,
      default: "brand",
      set: (v: string) => {
        if (v === "brand" || v === "black" || v === "white") setMode(v);
        else if (/^[0-9a-f]{6}$/i.test(v)) {
          setMode("custom");
          setCustom(`#${v.toLowerCase()}`);
        }
      },
    },
  });

  useEffect(() => {
    const ctl = new AbortController();
    setLoadErr(null);
    getJson<Brand[]>(`${SI_BASE}/data/simple-icons.json`, { signal: ctl.signal, ttl: Infinity, timeout: 30000 })
      .then(setList)
      .catch((e) => netKind(e) !== "abort" && setLoadErr(netKind(e)));
    return () => ctl.abort();
  }, [nonce]);

  const results = useMemo(() => {
    if (!list) return [];
    if (!q.trim()) return POPULAR.map((s) => list.find((b) => b.slug === s)).filter((b): b is Brand => !!b);
    return searchBrands(list, q);
  }, [list, q]);
  useEffect(() => setLimit(PAGE), [q]);

  const brand = list?.find((b) => b.slug === sel) ?? null;
  const colourOf = (b: Brand) => (mode === "brand" ? `#${b.hex}` : mode === "black" ? "#000000" : mode === "white" ? "#ffffff" : custom);

  useEffect(() => {
    if (!brand) return;
    const ctl = new AbortController();
    setSvg(null);
    setSvgErr(false);
    getText(siIconUrl(brand.slug), { signal: ctl.signal, ttl: Infinity })
      .then(setSvg)
      .catch((e) => netKind(e) !== "abort" && setSvgErr(true));
    return () => ctl.abort();
  }, [brand]);

  const coloured = svg && brand ? colourSvg(svg, colourOf(brand)) : "";
  const react = coloured && brand ? toReact(coloured, brand.title) : "";
  const uri = coloured ? dataUri(coloured) : "";

  const done = (id: string) => {
    setFlash(id);
    window.setTimeout(() => setFlash((f) => (f === id ? "" : f)), 1300);
  };
  const copy = async (id: string, text: string) => {
    await copyText(text);
    done(id);
  };

  // "/" focuses search; Escape closes the panel; C copies the SVG while it is open.
  useEffect(() => {
    const on = (e: globalThis.KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input, textarea, [contenteditable='true']");
      if (e.key === "/" && !typing) {
        e.preventDefault();
        input.current?.focus();
      } else if (e.key === "Escape" && sel && !typing) setSel("");
      else if (e.key.toLowerCase() === "c" && !typing && !e.ctrlKey && !e.metaKey && coloured) void copy("svg", coloured);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  const open = (slug: string) => {
    setSel(slug);
    requestAnimationFrame(() => {
      if (window.matchMedia("(max-width: 1023px)").matches) panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const onGridKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const items = [...(gridRef.current?.querySelectorAll<HTMLButtonElement>("button[data-slug]") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const cols = getComputedStyle(gridRef.current!).gridTemplateColumns.split(" ").length || 1;
    const rtl = document.documentElement.dir === "rtl";
    const step: Record<string, number> = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowDown: cols, ArrowUp: -cols, Home: -i, End: items.length - 1 - i };
    if (step[e.key] == null) return;
    e.preventDefault();
    items[Math.max(0, Math.min(items.length - 1, i + step[e.key]))]?.focus();
  };

  const shown = results.slice(0, limit);
  const previewBg = bg === "dark" ? "bg-[#0f172a]" : "bg-white";

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <div className="relative">
          <label htmlFor="bl-q" className="sr-only">
            {t.searchLabel}
          </label>
          <Search size={16} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-text-tertiary" />
          <input
            id="bl-q"
            ref={input}
            type="search"
            className="field ps-9"
            placeholder={list ? fmt(t.searchPlaceholder, { n: list.length.toLocaleString() }) : t.loading}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && results[0]) open(results[0].slug);
              else if (e.key === "ArrowDown") gridRef.current?.querySelector<HTMLButtonElement>("button[data-slug]")?.focus();
            }}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
          />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <ChipGroup
            label={t.colour}
            showLabel="inline"
            value={mode}
            onChange={(v) => setMode(v)}
            options={[
              { value: "brand", label: t.brandColour },
              { value: "black", label: t.black },
              { value: "white", label: t.white },
              { value: "custom", label: t.custom },
            ]}
          />
          {mode === "custom" && <ColorField label={t.customColour} hideLabel value={custom} onChange={setCustom} />}
          <Segmented value={bg} onChange={setBg} label={t.background} options={[{ value: "light", label: t.light }, { value: "dark", label: t.dark }]} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-3">
          <p className="text-sm text-text-secondary" aria-live="polite">
            {!list ? "" : q.trim() ? fmt(t.matches, { n: results.length.toLocaleString(), q: q.trim() }) : t.popular}
          </p>
          {loadErr ? (
            <div className="space-y-3">
              <ErrorText variant="panel" msg={loadErr === "offline" ? t.offline : t.loadFailed} />
              <Button size="sm" variant="secondary" onClick={() => setNonce((n) => n + 1)}>
                {c.tryAgain}
              </Button>
            </div>
          ) : !list ? (
            <div className="grid min-h-48 place-items-center">
              <Spinner label={t.loading} />
            </div>
          ) : !results.length ? (
            <EmptyState title={fmt(t.noMatch, { q: q.trim() })}>{t.noMatchHint}</EmptyState>
          ) : (
            <>
              <ul ref={gridRef} onKeyDown={onGridKey} className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8" aria-label={t.results}>
                {shown.map((b) => {
                  const col = colourOf(b);
                  const light = luminance(col) > 0.85;
                  const tileDark = bg === "dark" ? !(luminance(col) < 0.08) : light;
                  return (
                    <li key={b.slug}>
                      <button
                        type="button"
                        data-slug={b.slug}
                        onClick={() => open(b.slug)}
                        aria-pressed={sel === b.slug}
                        title={b.title}
                        className={cn(
                          "flex w-full flex-col items-center gap-2 rounded-xl border p-3 text-center transition-colors focus-visible:outline-2 focus-visible:outline-brand-primary",
                          sel === b.slug ? "border-brand-primary ring-2 ring-brand-primary/30" : "border-border hover:border-border-hover",
                          tileDark ? "bg-[#0f172a] text-white/80" : "bg-surface-card text-text-secondary",
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className="h-8 w-8 [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]"
                          style={{ backgroundColor: col, WebkitMaskImage: `url(${siIconUrl(b.slug)})`, maskImage: `url(${siIconUrl(b.slug)})`, WebkitMaskSize: "contain", WebkitMaskRepeat: "no-repeat", WebkitMaskPosition: "center" }}
                        />
                        <span className="line-clamp-2 w-full text-xs leading-tight [overflow-wrap:anywhere]" dir="ltr">
                          {b.title}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {results.length > limit && (
                <Button variant="secondary" className="w-full" onClick={() => setLimit((l) => l + PAGE * 2)}>
                  {fmt(t.showMore, { n: (results.length - limit).toLocaleString() })}
                </Button>
              )}
            </>
          )}
        </div>

        <div ref={panelRef} className="scroll-mt-24 lg:sticky lg:top-20 lg:self-start">
          {!brand ? (
            <EmptyState title={t.pickTitle}>{t.pickHint}</EmptyState>
          ) : (
            <div className="panel space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold text-text-primary [overflow-wrap:anywhere]" dir="ltr">
                    {brand.title}
                  </h2>
                  <button type="button" onClick={() => void copy("hex", `#${brand.hex}`)} className="mt-0.5 inline-flex items-center gap-1.5 text-sm text-text-secondary hover:text-text-primary" title={t.copyHex}>
                    <span className="h-3.5 w-3.5 rounded-sm border border-border" style={{ backgroundColor: `#${brand.hex}` }} aria-hidden="true" />
                    <span className="font-mono" dir="ltr">
                      #{brand.hex}
                    </span>
                    <span className="text-xs text-text-tertiary">{flash === "hex" ? c.copied : t.copyHex}</span>
                  </button>
                </div>
                <IconButton label={t.close} onClick={() => setSel("")}>
                  <Close />
                </IconButton>
              </div>

              <div className={cn("grid aspect-[16/9] place-items-center rounded-xl border border-border", previewBg)}>
                {coloured ? <img src={uri} alt={brand.title} className="h-24 w-24" /> : svgErr ? <span className="text-sm text-semantic-error">{t.iconFailed}</span> : <Spinner label={t.loading} />}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button variant="primary" className="col-span-2 gap-1.5" disabled={!coloured} onClick={() => void copy("svg", coloured)}>
                  <Copy size={15} aria-hidden="true" />
                  {flash === "svg" ? c.copied : t.copySvg}
                </Button>
                <Button variant="secondary" size="sm" disabled={!react} onClick={() => void copy("react", react)}>
                  {flash === "react" ? c.copied : t.copyReact}
                </Button>
                <Button variant="secondary" size="sm" disabled={!uri} onClick={() => void copy("uri", uri)}>
                  {flash === "uri" ? c.copied : t.copyDataUri}
                </Button>
                <Button variant="secondary" size="sm" className="col-span-2 gap-1.5" disabled={!coloured} onClick={() => download(coloured, `${brand.slug}.svg`, "image/svg+xml")}>
                  <Download size={15} aria-hidden="true" />
                  {t.downloadSvg}
                </Button>
              </div>

              <div className="space-y-2 border-t border-border pt-3">
                <ChipGroup label={t.pngSize} showLabel value={size} onChange={setSize} size="sm" options={SIZES.map((s) => ({ value: s, label: `${s}`, dir: "ltr" as const }))} />
                <Switch checked={pad} onChange={setPad} label={t.padding} size="sm" />
                <Button variant="secondary" size="sm" className="w-full gap-1.5" disabled={!coloured} onClick={async () => coloured && download(await svgPng(coloured, size, pad ? 0.12 : 0), `${brand.slug}-${size}.png`, "image/png")}>
                  <Download size={15} aria-hidden="true" />
                  {fmt(t.downloadPng, { size })}
                </Button>
              </div>

              <div className="space-y-2 border-t border-border pt-3 text-sm">
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  <a href={brand.source} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-primary hover:underline">
                    {t.source}
                    <ExternalLink size={13} aria-hidden="true" />
                  </a>
                  {brand.guidelines && (
                    <a href={brand.guidelines} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-primary hover:underline">
                      {t.guidelines}
                      <ExternalLink size={13} aria-hidden="true" />
                    </a>
                  )}
                  {brand.license && (
                    <span className="inline-flex items-center gap-1.5 text-text-secondary">
                      {t.licence}
                      {brand.license.url ? (
                        <a href={brand.license.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                          <Badge size="xs">{brand.license.type}</Badge>
                        </a>
                      ) : (
                        <Badge size="xs">{brand.license.type}</Badge>
                      )}
                    </span>
                  )}
                </div>
                <p className="text-xs leading-5 text-text-tertiary">{t.trademark}</p>
                <p className="font-mono text-[11px] text-text-muted" dir="ltr">
                  {componentName(brand.title)}
                </p>
              </div>
            </div>
          )}
          {react && (
            <details className="panel mt-3 text-sm">
              <summary className="cursor-pointer text-text-secondary">{t.seeReact}</summary>
              <div className="mt-2 flex justify-end">
                <CopyButton text={react} c={c} />
              </div>
              <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-surface-section p-3 text-[12px] leading-5" dir="ltr">
                {react}
              </pre>
            </details>
          )}
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{fmt(t.credit, { version: SI_VERSION })}</p>
    </div>
  );
}
