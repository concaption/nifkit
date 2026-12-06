"use client";
// Icon search across open icon sets (Iconify API). Research and spec: memory/discovery/tool-research/icon-search.md.
// Only sets under permissive licences are searched; CC BY sets are opt-in and labelled. Licence shown per icon.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Spinner } from "@/components/ui/Spinner";
import { Switch } from "@/components/ui/Switch";
import { Close, Copy, Download, ExternalLink, Search } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Chip, ChipGroup, ColorField, CopyButton, EmptyState, ErrorText, Segmented, copyText, download, fmt, useUrlState, type ToolProps } from "./kit";
import { getJson, netKind, type NetErrorKind } from "./_tk-rc-life/net";
import { ICONIFY, allowedSets, attribution, buildSvg, cssMask, iconUrl, isIconName, licenceClass, resolveIcon, searchUrl, splitName, strokeOf, variantsOf, type IconJson, type SetMap, type Style } from "./_tk-rc-life/iconify";
import { componentName, dataUri, svgPng, toReact } from "./_tk-rc-life/svgout";

const PAGE = 96;
const SIZES = [64, 128, 256, 512, 1024] as const;
const SAMPLES = ["home", "arrow right", "settings", "user", "chart", "invoice"];
type SearchRes = { icons: string[]; total: number };

export default function IconSearch({ t, c }: ToolProps) {
  const [sets, setSets] = useState<SetMap | null>(null);
  const [setsErr, setSetsErr] = useState<NetErrorKind | null>(null);
  const [nonce, setNonce] = useState(0);
  const [q, setQ] = useState("");
  const [typed, setTyped] = useState("");
  const [set, setSet] = useState("");
  const [style, setStyle] = useState<Style>("all");
  const [ccby, setCcby] = useState(false);
  const [old, setOld] = useState(false);
  const [res, setRes] = useState<SearchRes | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<NetErrorKind | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [sel, setSel] = useState("");
  const [data, setData] = useState<ReturnType<typeof resolveIcon>>(null);
  const [dataErr, setDataErr] = useState(false);
  const [colourOn, setColourOn] = useState(false);
  const [colour, setColour] = useState("#2563eb");
  const [size, setSize] = useState(24);
  const [stroke, setStroke] = useState<number | null>(null);
  const [png, setPng] = useState<number>(256);
  const [bg, setBg] = useState<"light" | "dark">("light");
  const [flash, setFlash] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLUListElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useUrlState({
    q: { value: q, default: "", maxLen: 60, set: (v: string) => { setQ(v); setTyped(v); } },
    set: { value: set, default: "", maxLen: 40, set: setSet },
    style: { value: style, default: "all", set: (v: string) => { if (v === "line" || v === "solid" || v === "all") setStyle(v); } },
    icon: { value: sel, default: "", maxLen: 90, set: (v: string) => { if (isIconName(v)) setSel(v); } },
    ccby: { value: ccby ? "1" : "", default: "", set: (v: string) => setCcby(v === "1") },
  });

  // Set list (with licences) once.
  useEffect(() => {
    const ctl = new AbortController();
    setSetsErr(null);
    getJson<SetMap>(`${ICONIFY}/collections`, { signal: ctl.signal, ttl: Infinity, timeout: 20000 })
      .then(setSets)
      .catch((e) => netKind(e) !== "abort" && setSetsErr(netKind(e)));
    return () => ctl.abort();
  }, [nonce]);

  const allowed = useMemo(() => (sets ? allowedSets(sets, ccby, old) : []), [sets, ccby, old]);
  const prefixes = useMemo(() => (set && allowed.includes(set) ? [set] : allowed), [set, allowed]);

  // Debounce typing into the query.
  useEffect(() => {
    if (typed === q) return;
    const id = window.setTimeout(() => setQ(typed), 300);
    return () => window.clearTimeout(id);
  }, [typed, q]);

  useEffect(() => {
    if (!q.trim() || !prefixes.length) {
      setRes(null);
      setErr(null);
      return;
    }
    const ctl = new AbortController();
    setBusy(true);
    setErr(null);
    setLimit(PAGE);
    getJson<SearchRes>(searchUrl(q, prefixes, style), { signal: ctl.signal })
      .then((r) => setRes({ icons: r.icons ?? [], total: r.total ?? 0 }))
      .catch((e) => netKind(e) !== "abort" && setErr(netKind(e)))
      .finally(() => !ctl.signal.aborted && setBusy(false));
    return () => ctl.abort();
  }, [q, prefixes, style, nonce]);

  const [selPrefix, selName] = splitName(sel);
  const selSet = sets?.[selPrefix];
  const palette = !!selSet?.palette;
  const lic = selSet ? licenceClass(selSet) : "free";

  useEffect(() => {
    if (!sel) return;
    const ctl = new AbortController();
    setData(null);
    setDataErr(false);
    getJson<IconJson>(`${ICONIFY}/${selPrefix}.json?icons=${encodeURIComponent(selName)}`, { signal: ctl.signal, ttl: Infinity })
      .then((j) => {
        const d = resolveIcon(j, selName);
        setData(d);
        setDataErr(!d);
        setStroke(d ? strokeOf(d.body) : null);
        if (d) setSize(Math.max(d.width, d.height) <= 32 ? Math.max(d.width, d.height) : 24);
      })
      .catch((e) => netKind(e) !== "abort" && setDataErr(true));
    return () => ctl.abort();
  }, [sel, selPrefix, selName]);

  const svg = data ? buildSvg(data, { colour: colourOn && !palette ? colour : null, size, stroke }) : "";
  // Exports with currentColor resolved for files and PNG; SVG/React keep currentColor so they follow text colour.
  const fileSvg = data ? buildSvg(data, { colour: palette ? null : colourOn ? colour : "#000000", size, stroke }) : "";
  const react = svg ? toReact(svg.replace(/ width="\d+" height="\d+"/, ' width="1em" height="1em"'), selName) : "";
  const uri = fileSvg ? dataUri(fileSvg) : "";
  const css = svg ? cssMask(dataUri(buildSvg(data!, { colour: "#000000", size, stroke })), `icon-${selName}`) : "";

  const done = (id: string) => {
    setFlash(id);
    window.setTimeout(() => setFlash((f) => (f === id ? "" : f)), 1300);
  };
  const copy = async (id: string, text: string) => {
    await copyText(text);
    done(id);
  };

  useEffect(() => {
    const on = (e: globalThis.KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input, textarea, [contenteditable='true'], [role='combobox'], [role='listbox']");
      if (e.key === "/" && !typing) {
        e.preventDefault();
        input.current?.focus();
      } else if (e.key === "Escape" && sel && !typing) setSel("");
      else if (e.key.toLowerCase() === "c" && !typing && !e.ctrlKey && !e.metaKey && svg) void copy("svg", svg);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  const open = (name: string) => {
    setSel(name);
    requestAnimationFrame(() => {
      if (window.matchMedia("(max-width: 1023px)").matches) panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const onGridKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const items = [...(gridRef.current?.querySelectorAll<HTMLButtonElement>("button[data-icon]") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const cols = getComputedStyle(gridRef.current!).gridTemplateColumns.split(" ").length || 1;
    const rtl = document.documentElement.dir === "rtl";
    const step: Record<string, number> = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowDown: cols, ArrowUp: -cols, Home: -i, End: items.length - 1 - i };
    if (step[e.key] == null) return;
    e.preventDefault();
    items[Math.max(0, Math.min(items.length - 1, i + step[e.key]))]?.focus();
  };

  const setOptions = useMemo(
    () => [
      { value: "", label: fmt(t.allSets, { n: allowed.length }) },
      ...allowed.map((p) => ({ value: p, label: sets![p].name, description: `${sets![p].license.title} · ${sets![p].total.toLocaleString()}` })),
    ],
    [allowed, sets, t.allSets],
  );

  const icons = res?.icons ?? [];
  const shown = icons.slice(0, limit);
  const variants = sel ? variantsOf(icons, sel) : [];
  const tile = (name: string) => {
    const pal = !!sets?.[splitName(name)[0]]?.palette;
    return pal ? (
      <img src={iconUrl(name)} alt="" className="h-7 w-7" loading="lazy" />
    ) : (
      <span
        aria-hidden="true"
        className="h-7 w-7 bg-current"
        style={{ WebkitMaskImage: `url(${iconUrl(name)})`, maskImage: `url(${iconUrl(name)})`, WebkitMaskSize: "contain", maskSize: "contain", WebkitMaskRepeat: "no-repeat", maskRepeat: "no-repeat", WebkitMaskPosition: "center", maskPosition: "center" }}
      />
    );
  };

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <div className="relative">
          <label htmlFor="is-q" className="sr-only">
            {t.searchLabel}
          </label>
          <Search size={16} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-text-tertiary" />
          <input
            id="is-q"
            ref={input}
            type="search"
            className="field ps-9"
            placeholder={t.searchPlaceholder}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") setQ(typed);
              else if (e.key === "ArrowDown") gridRef.current?.querySelector<HTMLButtonElement>("button[data-icon]")?.focus();
            }}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
          />
        </div>
        {!q && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-text-secondary">{c.trySample}:</span>
            {SAMPLES.map((s) => (
              <Chip key={s} size="sm" onClick={() => { setTyped(s); setQ(s); }}>
                {s}
              </Chip>
            ))}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <Select label={t.iconSet} value={set} onChange={setSet} options={setOptions} searchable disabled={!sets} />
          <Segmented value={style} onChange={setStyle} label={t.style} showLabel options={[{ value: "all", label: t.styleAll }, { value: "line", label: t.styleLine }, { value: "solid", label: t.styleSolid }]} />
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <Switch checked={ccby} onChange={setCcby} label={t.includeCcby} size="sm" />
          <Switch checked={old} onChange={setOld} label={t.includeOld} size="sm" />
        </div>
        <p className="text-xs text-text-tertiary">{ccby ? t.licenceNoteCcby : t.licenceNote}</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-3">
          {setsErr ? (
            <div className="space-y-3">
              <ErrorText variant="panel" msg={setsErr === "offline" ? t.offline : t.loadFailed} />
              <Button size="sm" variant="secondary" onClick={() => setNonce((n) => n + 1)}>
                {c.tryAgain}
              </Button>
            </div>
          ) : !sets ? (
            <div className="grid min-h-48 place-items-center">
              <Spinner label={t.loadingSets} />
            </div>
          ) : !q.trim() ? (
            <EmptyState title={t.startTitle}>{fmt(t.startHint, { sets: allowed.length, icons: allowed.reduce((n, p) => n + sets[p].total, 0).toLocaleString() })}</EmptyState>
          ) : err ? (
            <div className="space-y-3">
              <ErrorText variant="panel" msg={err === "offline" ? t.offline : err === "ratelimit" ? t.rateLimited : t.searchFailed} />
              <Button size="sm" variant="secondary" onClick={() => setNonce((n) => n + 1)}>
                {c.tryAgain}
              </Button>
            </div>
          ) : busy && !res ? (
            <div className="grid min-h-48 place-items-center">
              <Spinner label={t.searching} />
            </div>
          ) : !icons.length ? (
            <EmptyState title={fmt(t.noMatch, { q: q.trim() })}>{t.noMatchHint}</EmptyState>
          ) : (
            <>
              <p className="flex items-center gap-2 text-sm text-text-secondary" aria-live="polite">
                {fmt(icons.length >= 999 ? t.matchesCapped : t.matches, { n: icons.length.toLocaleString(), q: q.trim() })}
                {busy && <Spinner size="sm" label={t.searching} />}
              </p>
              <ul ref={gridRef} onKeyDown={onGridKey} className={cn("grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8 xl:grid-cols-10", busy && "opacity-60")} aria-label={t.results}>
                {shown.map((name) => (
                  <li key={name}>
                    <button
                      type="button"
                      data-icon={name}
                      onClick={() => open(name)}
                      aria-pressed={sel === name}
                      aria-label={name}
                      title={`${name} (${sets[splitName(name)[0]]?.license.title ?? ""})`}
                      className={cn(
                        "grid aspect-square w-full place-items-center rounded-xl border bg-surface-card text-text-primary transition-colors focus-visible:outline-2 focus-visible:outline-brand-primary",
                        sel === name ? "border-brand-primary ring-2 ring-brand-primary/30" : "border-border hover:border-border-hover",
                      )}
                    >
                      {tile(name)}
                    </button>
                  </li>
                ))}
              </ul>
              {icons.length > limit && (
                <Button variant="secondary" className="w-full" onClick={() => setLimit((l) => l + PAGE * 2)}>
                  {fmt(t.showMore, { n: (icons.length - limit).toLocaleString() })}
                </Button>
              )}
            </>
          )}
        </div>

        <div ref={panelRef} className="scroll-mt-24 space-y-3 lg:sticky lg:top-20 lg:self-start">
          {!sel ? (
            <EmptyState title={t.pickTitle}>{t.pickHint}</EmptyState>
          ) : (
            <div className="panel space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold text-text-primary [overflow-wrap:anywhere]" dir="ltr">
                    {selName}
                  </h2>
                  <button type="button" onClick={() => void copy("name", sel)} className="mt-0.5 inline-flex items-center gap-1.5 text-sm text-text-secondary hover:text-text-primary">
                    <span className="font-mono" dir="ltr">
                      {sel}
                    </span>
                    <span className="text-xs text-text-tertiary">{flash === "name" ? c.copied : t.copyName}</span>
                  </button>
                </div>
                <IconButton label={t.close} onClick={() => setSel("")}>
                  <Close />
                </IconButton>
              </div>

              <div className={cn("relative grid aspect-[16/9] place-items-center rounded-xl border border-border", bg === "dark" ? "bg-[#0f172a] text-white" : "bg-white text-[#0f172a]")}>
                {svg ? (
                  <img src={dataUri(buildSvg(data!, { colour: palette ? null : colourOn ? colour : bg === "dark" ? "#ffffff" : "#0f172a", size, stroke }))} alt={selName} className="h-24 w-24" />
                ) : dataErr ? (
                  <span className="text-sm text-semantic-error">{t.iconFailed}</span>
                ) : (
                  <Spinner label={t.loadingIcon} />
                )}
                <div className="absolute end-2 top-2">
                  <Segmented size="sm" value={bg} onChange={setBg} label={t.background} options={[{ value: "light", label: t.light }, { value: "dark", label: t.dark }]} />
                </div>
              </div>

              {selSet && (
                <div className="space-y-1.5 rounded-lg bg-surface-section p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-text-primary">{selSet.name}</span>
                    {selSet.license.url ? (
                      <a href={selSet.license.url} target="_blank" rel="noopener noreferrer">
                        <Badge size="xs" variant={lic === "free" ? "success" : "warning"}>
                          {selSet.license.title}
                        </Badge>
                      </a>
                    ) : (
                      <Badge size="xs" variant={lic === "free" ? "success" : "warning"}>
                        {selSet.license.title}
                      </Badge>
                    )}
                  </div>
                  {selSet.author && (
                    <p className="text-text-secondary">
                      {t.by}{" "}
                      {selSet.author.url ? (
                        <a href={selSet.author.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-primary hover:underline">
                          {selSet.author.name}
                          <ExternalLink size={12} aria-hidden="true" />
                        </a>
                      ) : (
                        selSet.author.name
                      )}
                    </p>
                  )}
                  <p className="text-xs text-text-tertiary">{lic === "free" ? t.licFree : t.licAttribution}</p>
                  {lic === "attribution" && (
                    <div className="flex items-start gap-2">
                      <p className="min-w-0 flex-1 text-xs [overflow-wrap:anywhere]" dir="ltr">
                        {attribution(sel, selSet)}
                      </p>
                      <CopyButton text={attribution(sel, selSet)} c={c} />
                    </div>
                  )}
                  {selSet.category === "Logos" && <p className="text-xs text-text-tertiary">{t.trademark}</p>}
                </div>
              )}

              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <Switch checked={colourOn && !palette} onChange={setColourOn} label={t.setColour} size="sm" disabled={palette} />
                  {colourOn && !palette && <ColorField label={t.colour} hideLabel value={colour} onChange={setColour} />}
                </div>
                {palette && <p className="text-xs text-text-tertiary">{t.paletteNote}</p>}
                <Slider label={t.size} value={size} onChange={setSize} min={12} max={128} step={1} showValue formatValue={(v) => `${v} px`} />
                {stroke != null && <Slider label={t.stroke} value={stroke} onChange={setStroke} min={0.5} max={4} step={0.25} showValue formatValue={(v) => `${v}`} />}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button variant="primary" className="col-span-2 gap-1.5" disabled={!svg} onClick={() => void copy("svg", svg)}>
                  <Copy size={15} aria-hidden="true" />
                  {flash === "svg" ? c.copied : t.copySvg}
                </Button>
                <Button variant="secondary" size="sm" disabled={!react} onClick={() => void copy("react", react)}>
                  {flash === "react" ? c.copied : t.copyReact}
                </Button>
                <Button variant="secondary" size="sm" disabled={!uri} onClick={() => void copy("uri", uri)}>
                  {flash === "uri" ? c.copied : t.copyDataUri}
                </Button>
                <Button variant="secondary" size="sm" disabled={!css || palette} onClick={() => void copy("css", css)}>
                  {flash === "css" ? c.copied : t.copyCss}
                </Button>
                <Button variant="secondary" size="sm" className="gap-1.5" disabled={!fileSvg} onClick={() => download(fileSvg, `${selName}.svg`, "image/svg+xml")}>
                  <Download size={15} aria-hidden="true" />
                  {t.downloadSvg}
                </Button>
              </div>

              <div className="space-y-2 border-t border-border pt-3">
                <ChipGroup label={t.pngSize} showLabel value={png} onChange={setPng} size="sm" options={SIZES.map((s) => ({ value: s, label: `${s}`, dir: "ltr" as const }))} />
                <Button variant="secondary" size="sm" className="w-full gap-1.5" disabled={!fileSvg} onClick={async () => fileSvg && download(await svgPng(fileSvg, png), `${selName}-${png}.png`, "image/png")}>
                  <Download size={15} aria-hidden="true" />
                  {fmt(t.downloadPng, { size: png })}
                </Button>
              </div>

              {variants.length > 0 && (
                <div className="space-y-2 border-t border-border pt-3">
                  <p className="text-sm font-medium text-text-secondary">{t.variants}</p>
                  <div className="flex flex-wrap gap-2">
                    {variants.map((v) => (
                      <button key={v} type="button" onClick={() => setSel(v)} title={v} aria-label={v} className="grid h-11 w-11 place-items-center rounded-lg border border-border text-text-primary hover:border-border-hover">
                        {tile(v)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <p className="font-mono text-[11px] text-text-muted" dir="ltr">
                {componentName(selName)}
              </p>
            </div>
          )}
          {react && (
            <details className="panel text-sm">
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
      <p className="text-xs text-text-tertiary">{t.credit}</p>
    </div>
  );
}
