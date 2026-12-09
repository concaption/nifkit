"use client";
// Logo maker: a mark (site icon, abstract shape or monogram, optionally in a container) plus a name and tagline in a
// self-hosted OFL font, laid out left, top, as a badge, an emblem or a wordmark. Text is outlined, so the SVG needs
// no fonts. Live mockups (light, dark, brand colour, browser tab, app icon, avatar) and exports: SVG, PNG at sizes,
// a favicon pack and a social avatar. Nothing leaves the browser.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Font } from "opentype.js";
import { Copy, Download, Moon, Redo, Shuffle, Sun, Undo, Image as ImageIcon, Search } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import {
  CanvasToolbar,
  ChipGrid,
  download,
  EditorLayout,
  ErrorText,
  fmt,
  HexField,
  InspectorHint,
  InspectorSection,
  PresetGallery,
  STAGE_CHECKER,
  ToolbarButton,
  ToolbarDivider,
  useUrlState,
  ValueSlider,
  Check,
  type ToolProps,
} from "./kit";
import { canvasToBlob, ctxOf, loadImage, newCanvas } from "./_kit-canvas/raster";
import { kvGet, kvSet } from "./_kit-canvas/idb";
import { buildIco } from "./_kit-canvas/ico";
import { FONTS, fontDef, loadFont, shapeText, taglineFont } from "./_kit-canvas/logo/fonts";
import { caseText, composeLogo, composeMark, darkVariant, LAYOUTS, NAME_SIZE, TAG_SIZE, type Colors, type Layout, type LogoSpec, type Shapes } from "./_kit-canvas/logo/compose";
import { CONTAINERS, containerPath, initialsOf, LOGO_ICONS, onColor, SHAPES, shapeSvg, type ContainerId } from "./_kit-canvas/logo/marks";
import { applyTemplate, DEFAULT_SPEC, PALETTES, sanitize, shuffled, slugOf, TEMPLATES, URL_KEYS } from "./_kit-canvas/logo/spec";

const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
const PNG_SIZES = [512, 1024, 2048, 4096] as const;
const EMPTY_SHAPE = { d: "", width: 0, top: 0, bottom: 0 };
type StageBg = "checker" | "light" | "dark";

/** A font that stays on the last loaded face while the next one loads (no flash of fallback text). */
function useFont(id: string, weight: number, onError: () => void): Font | null {
  const [font, setFont] = useState<Font | null>(null);
  const err = useRef(onError);
  err.current = onError;
  useEffect(() => {
    let live = true;
    loadFont(id, weight)
      .then((f) => live && setFont(f))
      .catch(() => live && err.current());
    return () => {
      live = false;
    };
  }, [id, weight]);
  return font;
}

/** Outlines for a spec with given faces. */
function shapesFor(spec: LogoSpec, nameFont: Font | null, tagFont: Font | null, monoFont: Font | null): Shapes {
  const def = fontDef(spec.font);
  const [tagId, tagW] = taglineFont(spec.font);
  const heavy = def.weights[def.weights.length - 1];
  const monoText = spec.mono.trim() || initialsOf(spec.name) || "A";
  return {
    name: spec.name.trim() ? shapeText(nameFont, caseText(spec.name.trim(), spec.textCase), NAME_SIZE, spec.tracking / 100, def, spec.weight) : EMPTY_SHAPE,
    tag: spec.tagline.trim() ? shapeText(tagFont, caseText(spec.tagline.trim(), spec.textCase), TAG_SIZE, Math.max(spec.tracking / 100, 0.02), fontDef(tagId), tagW) : EMPTY_SHAPE,
    mono: spec.mark === "mono" || spec.mark === "none" ? shapeText(monoFont, monoText, 100, 0, def, heavy) : EMPTY_SHAPE,
  };
}

const colorsOf = (s: LogoSpec): Colors => ({ primary: s.primary, text: s.text, accent: s.accent, bg: s.bg });
const onBrand = (s: LogoSpec): Colors => {
  const c = onColor(s.primary);
  return { primary: c, text: c, accent: c, bg: "transparent" };
};

/** The mark on an opaque brand tile (app icons, avatars). */
function tileSvg(spec: LogoSpec, shapes: Shapes, pad: number, round = 0): string {
  const s: LogoSpec = spec.mark === "none" ? { ...spec, mark: "mono", container: "none" } : { ...spec, container: spec.container === "ring" ? "ring" : "none" };
  return composeMark(s, shapes, { ...colorsOf(spec), primary: onColor(spec.primary) }, { fill: spec.primary, pad, round }).svg;
}

async function rasterize(svg: string, w: number, h: number): Promise<HTMLCanvasElement> {
  const img = await loadImage(svgUrl(svg));
  const cv = newCanvas(w, h);
  const ctx = ctxOf(cv);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, w, h);
  return cv;
}
const pngOf = async (svg: string, w: number, h = w) => canvasToBlob(await rasterize(svg, w, h));

export default function LogoMaker({ t, c }: ToolProps) {
  const [spec, setSpecState] = useState<LogoSpec>(DEFAULT_SPEC);
  const past = useRef<LogoSpec[]>([]);
  const future = useRef<LogoSpec[]>([]);
  const lastMerge = useRef<{ key: string; at: number } | null>(null);
  const [, bump] = useState(0);
  const [stageBg, setStageBg] = useState<StageBg>("checker");
  const [pngSize, setPngSize] = useState<number>(1024);
  const [iconQuery, setIconQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [fontErr, setFontErr] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [tplThumbs, setTplThumbs] = useState<Record<string, string>>({});
  const rootRef = useRef<HTMLDivElement>(null);

  /** Change the design. `merge` groups rapid edits of one control (typing, slider drags) into a single undo step. */
  const setSpec = useCallback((next: LogoSpec | ((s: LogoSpec) => LogoSpec), merge?: string) => {
    setSpecState((cur) => {
      const n = sanitize(typeof next === "function" ? next(cur) : next);
      if (JSON.stringify(n) === JSON.stringify(cur)) return cur;
      const now = Date.now();
      const lm = lastMerge.current;
      if (!(merge && lm && lm.key === merge && now - lm.at < 900)) {
        past.current.push(cur);
        if (past.current.length > 100) past.current.shift();
      }
      lastMerge.current = merge ? { key: merge, at: now } : null;
      future.current = [];
      return n;
    });
    bump((v) => v + 1);
  }, []);
  const patch = useCallback((p: Partial<LogoSpec>, merge?: string) => setSpec((s) => ({ ...s, ...p }), merge), [setSpec]);

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    setSpecState((cur) => {
      future.current.push(cur);
      return prev;
    });
    lastMerge.current = null;
    bump((v) => v + 1);
  }, []);
  const redo = useCallback(() => {
    const nxt = future.current.pop();
    if (!nxt) return;
    setSpecState((cur) => {
      past.current.push(cur);
      return nxt;
    });
    lastMerge.current = null;
    bump((v) => v + 1);
  }, []);

  /* ---------- URL state and local autosave ---------- */
  const fromUrl = useRef(false);
  const urlFields = useMemo(
    () =>
      Object.fromEntries(
        URL_KEYS.map(([k, p]) => [
          p,
          {
            value: spec[k],
            default: DEFAULT_SPEC[k],
            maxLen: 60,
            set: (v: unknown) => {
              fromUrl.current = true;
              setSpecState((s) => sanitize({ ...s, [k]: v }));
            },
          },
        ]),
      ),
    [spec],
  );
  useUrlState(urlFields as never, { enabled: loaded });

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const hasUrl = URL_KEYS.some(([, p]) => q.has(p));
    if (hasUrl) {
      setLoaded(true);
      return;
    }
    kvGet<Partial<LogoSpec>>("logos", "current")
      .then((saved) => {
        if (saved && !fromUrl.current) setSpecState(sanitize(saved));
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const id = window.setTimeout(() => void kvSet("logos", "current", spec), 500);
    return () => window.clearTimeout(id);
  }, [spec, loaded]);

  /* ---------- fonts and outlines ---------- */
  const def = fontDef(spec.font);
  const [tagId, tagW] = taglineFont(spec.font);
  const onFontErr = useCallback(() => setFontErr(true), []);
  const nameFont = useFont(spec.font, spec.weight, onFontErr);
  const tagFont = useFont(tagId, tagW, onFontErr);
  const monoFont = useFont(spec.font, def.weights[def.weights.length - 1], onFontErr);

  const shapes = useMemo(() => shapesFor(spec, nameFont, tagFont, monoFont), [spec, nameFont, tagFont, monoFont]);
  const colors = colorsOf(spec);
  const dark = darkVariant(colors);
  const logo = useMemo(() => composeLogo(spec, shapes, colors), [spec, shapes]); // eslint-disable-line react-hooks/exhaustive-deps
  const logoDark = useMemo(() => composeLogo(spec, shapes, { ...dark, bg: "transparent" }), [spec, shapes]); // eslint-disable-line react-hooks/exhaustive-deps
  const stageLogo = stageBg === "dark" && spec.bg === "transparent" ? logoDark : logo;
  const markSvg = useMemo(() => composeMark(spec, shapes, colors, { pad: 0.04 }).svg, [spec, shapes]); // eslint-disable-line react-hooks/exhaustive-deps

  // Labels in each family's own face (registered from the same self-hosted files).
  useEffect(() => {
    if (typeof FontFace === "undefined") return;
    const id = window.setTimeout(() => {
      for (const f of FONTS) {
        const w = f.weights.reduce((a, b) => (Math.abs(b - 700) < Math.abs(a - 700) ? b : a));
        const face = new FontFace(`kc-logo-${f.id}`, `url(/data/fonts/logo/${f.id}-${w}.woff) format("woff")`, { weight: "400 900", display: "swap" });
        face
          .load()
          .then((ff) => document.fonts.add(ff))
          .catch(() => {});
      }
    }, 400);
    return () => window.clearTimeout(id);
  }, []);

  // Template thumbnails, drawn with the current name so they preview the real result.
  useEffect(() => {
    let live = true;
    const id = window.setTimeout(async () => {
      const out: Record<string, string> = {};
      for (const tpl of TEMPLATES) {
        const s = applyTemplate(spec, tpl);
        const d = fontDef(s.font);
        const [ti, tw] = taglineFont(s.font);
        try {
          const [nf, tf, mf] = await Promise.all([loadFont(s.font, s.weight), loadFont(ti, tw), loadFont(s.font, d.weights[d.weights.length - 1])]);
          out[tpl.id] = svgUrl(composeLogo({ ...s, bg: "transparent" }, shapesFor(s, nf, tf, mf), { ...colorsOf(s), bg: "transparent" }).svg);
        } catch {
          /* leave this one blank */
        }
        if (!live) return;
      }
      if (live) setTplThumbs(out);
    }, 350);
    return () => {
      live = false;
      window.clearTimeout(id);
    };
  }, [spec.name, spec.tagline]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const root = rootRef.current;
      if (!root || !root.contains(document.activeElement)) return;
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, [contenteditable=true]")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  /* ---------- exports ---------- */
  const base = slugOf(spec.name);
  const run = async (what: string, job: () => Promise<void>) => {
    setBusy(what);
    setErr("");
    setMsg("");
    try {
      await job();
    } catch (e) {
      setErr(fmt(t.exportFailed, { error: e instanceof Error ? e.message : String(e) }));
    } finally {
      setBusy(null);
    }
  };

  const exportSvg = (variant: "light" | "dark") => {
    const svg = variant === "dark" ? logoDark.svg : logo.svg;
    download(svg, `${base}${variant === "dark" ? "-dark" : ""}.svg`, "image/svg+xml");
  };

  const exportPng = () =>
    run("png", async () => {
      const k = pngSize / Math.max(logo.width, logo.height);
      const blob = await pngOf(logo.svg, Math.round(logo.width * k), Math.round(logo.height * k));
      download(blob, `${base}-${pngSize}.png`);
    });

  const exportFavicons = () =>
    run("fav", async () => {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      const p16 = await pngOf(markSvg, 16);
      const p32 = await pngOf(markSvg, 32);
      const p48 = await pngOf(markSvg, 48);
      const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
      zip.file("favicon.ico", buildIco([{ size: 16, png: await bytes(p16) }, { size: 32, png: await bytes(p32) }, { size: 48, png: await bytes(p48) }]));
      zip.file("favicon.svg", markSvg);
      zip.file("favicon-16x16.png", p16);
      zip.file("favicon-32x32.png", p32);
      zip.file("apple-touch-icon.png", await pngOf(tileSvg(spec, shapes, 0.16), 180));
      zip.file("android-chrome-192x192.png", await pngOf(tileSvg(spec, shapes, 0.14), 192));
      zip.file("android-chrome-512x512.png", await pngOf(tileSvg(spec, shapes, 0.14), 512));
      zip.file("maskable-512x512.png", await pngOf(tileSvg(spec, shapes, 0.24), 512));
      const manifest = {
        name: spec.name || "Logo",
        short_name: (spec.name || "Logo").slice(0, 12),
        icons: [
          { src: "/android-chrome-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "/android-chrome-512x512.png", sizes: "512x512", type: "image/png" },
          { src: "/maskable-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
        theme_color: spec.primary,
        background_color: "#ffffff",
        display: "standalone",
      };
      zip.file("site.webmanifest", JSON.stringify(manifest, null, 2));
      zip.file(
        "head.html",
        [
          '<link rel="icon" href="/favicon.ico" sizes="48x48">',
          '<link rel="icon" href="/favicon.svg" type="image/svg+xml">',
          '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
          '<link rel="manifest" href="/site.webmanifest">',
          `<meta name="theme-color" content="${spec.primary}">`,
          "",
        ].join("\n"),
      );
      download(await zip.generateAsync({ type: "blob" }), `${base}-favicons.zip`);
      setMsg(t.favDone);
    });

  const exportAvatar = () =>
    run("avatar", async () => {
      download(await pngOf(tileSvg(spec, shapes, 0.26), 800), `${base}-avatar.png`);
    });

  const copySvg = async () => {
    setErr("");
    try {
      await navigator.clipboard.writeText(logo.svg);
      setMsg(t.svgCopied);
    } catch {
      setErr(t.copyFailed);
    }
  };

  /* ---------- UI pieces ---------- */
  const ICON_LABEL = (id: string) => id.replace(/-/g, " ");
  const iconItems = useMemo(() => {
    const q = iconQuery.trim().toLowerCase();
    return LOGO_ICONS.filter((i) => !q || i.id.includes(q)).map((i) => ({
      value: i.id,
      label: ICON_LABEL(i.id),
      preview: (
        <span className="absolute inset-0 flex items-center justify-center text-text-primary">
          <i.Icon size={22} aria-hidden="true" />
        </span>
      ),
    }));
  }, [iconQuery]);

  const shapeItems = SHAPES.map((id) => ({
    value: id,
    label: t[`shape_${id}`] ?? id,
    preview: <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute inset-[14%] text-text-primary" dangerouslySetInnerHTML={{ __html: shapeSvg(id, "currentColor") }} />,
  }));

  const containerIcon = (id: ContainerId) =>
    id === "none" ? undefined : (
      <svg viewBox="0 0 100 100" width="14" height="14" aria-hidden="true">
        <path d={containerPath(id)} fill={id === "ring" ? "none" : "currentColor"} stroke={id === "ring" ? "currentColor" : "none"} strokeWidth="10" />
      </svg>
    );

  const tplItems = TEMPLATES.map((tpl) => ({
    value: tpl.id,
    label: t[`tpl_${tpl.id}`] ?? tpl.id,
    preview: tplThumbs[tpl.id] ? (
      <span className="absolute inset-0 flex items-center justify-center bg-white p-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={tplThumbs[tpl.id]} alt="" draggable={false} className="max-h-full max-w-full object-contain" />
      </span>
    ) : (
      <span className="absolute inset-0 animate-pulse bg-surface-section motion-reduce:animate-none" />
    ),
  }));

  const palItems = PALETTES.map((p) => ({
    value: p.id,
    label: t[`pal_${p.id.replace("-", "_")}`] ?? p.id,
    preview: (
      <span className="absolute inset-0 flex">
        <span className="flex-[2]" style={{ background: p.primary }} />
        <span className="flex-1" style={{ background: p.text }} />
        <span className="flex-1" style={{ background: p.accent }} />
      </span>
    ),
  }));
  const curPalette = PALETTES.find((p) => p.primary === spec.primary && p.text === spec.text && p.accent === spec.accent)?.id ?? null;

  const stageStyle = stageBg === "checker" ? STAGE_CHECKER : { background: stageBg === "dark" ? "#0b0b0f" : "#ffffff" };

  const toolbar = (
    <CanvasToolbar label={t.toolbar}>
      <ToolbarButton label={t.undo} shortcut="Ctrl+Z" onClick={undo} disabled={!past.current.length}>
        <Undo size={18} aria-hidden="true" />
      </ToolbarButton>
      <ToolbarButton label={t.redo} shortcut="Ctrl+Y" onClick={redo} disabled={!future.current.length}>
        <Redo size={18} aria-hidden="true" />
      </ToolbarButton>
      <ToolbarDivider />
      <ToolbarButton label={t.bgChecker} active={stageBg === "checker"} onClick={() => setStageBg("checker")}>
        <ImageIcon size={18} aria-hidden="true" />
      </ToolbarButton>
      <ToolbarButton label={t.bgLight} active={stageBg === "light"} onClick={() => setStageBg("light")}>
        <Sun size={18} aria-hidden="true" />
      </ToolbarButton>
      <ToolbarButton label={t.bgDark} active={stageBg === "dark"} onClick={() => setStageBg("dark")}>
        <Moon size={18} aria-hidden="true" />
      </ToolbarButton>
      <ToolbarDivider />
      <ToolbarButton label={t.shuffle} onClick={() => setSpec((s) => shuffled(s))}>
        <Shuffle size={18} aria-hidden="true" />
      </ToolbarButton>
      <ToolbarButton label={t.copySvg} onClick={copySvg}>
        <Copy size={18} aria-hidden="true" />
      </ToolbarButton>
    </CanvasToolbar>
  );

  const canvas = (
    <div className="flex size-full items-center justify-center overflow-hidden p-6 sm:p-10" style={stageStyle}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img data-kc-logo="" src={svgUrl(stageLogo.svg)} alt={fmt(t.previewAlt, { name: spec.name || t.untitled })} className="h-full max-h-[70%] w-full max-w-[86%] object-contain" draggable={false} />
    </div>
  );

  const markKinds = [
    { value: "icon" as const, label: t.markIcon },
    { value: "shape" as const, label: t.markShape },
    { value: "mono" as const, label: t.markMono },
    { value: "none" as const, label: t.markNone },
  ];

  const inspector = (
    <>
      <InspectorSection label={t.secTemplates}>
        <PresetGallery items={tplItems} value={null} onPick={(id) => setSpec((s) => applyTemplate(s, TEMPLATES.find((x) => x.id === id)!))} label={t.secTemplates} columns={3} captions />
        <Button variant="secondary" size="sm" className="w-full" onClick={() => setSpec((s) => shuffled(s))}>
          <Shuffle size={16} aria-hidden="true" />
          {t.shuffle}
        </Button>
      </InspectorSection>

      <InspectorSection label={t.secText}>
        <label className="block space-y-1">
          <span className="text-xs text-text-secondary">{t.name}</span>
          <Input dir="auto" value={spec.name} maxLength={40} onChange={(e) => patch({ name: e.target.value }, "name")} placeholder={t.namePlaceholder} />
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-text-secondary">{t.tagline}</span>
          <Input dir="auto" value={spec.tagline} maxLength={60} onChange={(e) => patch({ tagline: e.target.value }, "tagline")} placeholder={t.taglinePlaceholder} />
        </label>
        <ChipGrid
          label={t.font}
          showLabel
          value={spec.font}
          onChange={(v) => patch({ font: v })}
          columns={2}
          options={FONTS.map((f) => ({ value: f.id, label: <span style={{ fontFamily: `"kc-logo-${f.id}", ${f.stack}` }}>{f.label}</span>, title: f.label }))}
        />
        {def.weights.length > 1 && (
          <ChipGrid label={t.weight} showLabel value={spec.weight} onChange={(v) => patch({ weight: v })} columns={3} size="compact" options={def.weights.map((w) => ({ value: w, label: t[`w${w}`] ?? String(w) }))} />
        )}
        <ChipGrid
          label={t.textCase}
          showLabel
          value={spec.textCase}
          onChange={(v) => patch({ textCase: v })}
          columns={3}
          size="compact"
          options={[
            { value: "as", label: t.caseAsTyped },
            { value: "upper", label: "AB", dir: "ltr" },
            { value: "lower", label: "ab", dir: "ltr" },
          ]}
        />
        <ValueSlider label={t.tracking} value={spec.tracking} onChange={(v) => patch({ tracking: v }, "tracking")} min={-10} max={50} defaultValue={0} origin={0} />
        {fontErr && <InspectorHint>{t.fontOffline}</InspectorHint>}
      </InspectorSection>

      <InspectorSection label={t.secMark}>
        <ChipGrid label={t.markKind} value={spec.mark} onChange={(v) => patch({ mark: v })} columns={4} size="compact" options={markKinds} />
        {spec.mark === "icon" && (
          <>
            <div className="relative">
              <Search size={16} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-text-tertiary" />
              <Input aria-label={t.searchIcons} placeholder={t.searchIcons} value={iconQuery} onChange={(e) => setIconQuery(e.target.value)} className="ps-9" />
            </div>
            <div className="max-h-64 overflow-y-auto pe-1">
              {iconItems.length ? <PresetGallery items={iconItems} value={spec.icon} onPick={(v) => patch({ icon: v })} label={t.icon} columns={6} /> : <p className="text-xs text-text-tertiary">{t.noIcons}</p>}
            </div>
            <ValueSlider label={t.lineWeight} value={spec.stroke} onChange={(v) => patch({ stroke: v }, "stroke")} min={1} max={3} step={0.25} defaultValue={2} />
          </>
        )}
        {spec.mark === "shape" && <PresetGallery items={shapeItems} value={spec.shape} onPick={(v) => patch({ shape: v })} label={t.shape} columns={4} />}
        {spec.mark === "mono" && (
          <label className="block space-y-1">
            <span className="text-xs text-text-secondary">{t.monoLetters}</span>
            <Input dir="auto" value={spec.mono} maxLength={3} placeholder={initialsOf(spec.name) || "A"} onChange={(e) => patch({ mono: e.target.value }, "mono")} />
          </label>
        )}
        {spec.mark !== "none" && (
          <>
            <ChipGrid label={t.container} showLabel value={spec.container} onChange={(v) => patch({ container: v })} columns={4} size="compact" options={CONTAINERS.map((id) => ({ value: id, label: t[`ct_${id}`] ?? id, icon: containerIcon(id) }))} />
            <ValueSlider label={t.markSize} value={spec.markScale} onChange={(v) => patch({ markScale: v }, "markScale")} min={40} max={180} unit="%" defaultValue={100} />
          </>
        )}
      </InspectorSection>

      <InspectorSection label={t.secLayout}>
        <ChipGrid label={t.layout} value={spec.layout} onChange={(v) => patch({ layout: v as Layout })} columns={3} size="compact" options={LAYOUTS.map((l) => ({ value: l, label: t[`lay_${l}`] ?? l }))} />
        {spec.mark !== "none" && spec.layout !== "wordmark" && <ValueSlider label={t.spacing} value={spec.gap} onChange={(v) => patch({ gap: v }, "gap")} min={0} max={300} unit="%" defaultValue={100} />}
        {spec.layout === "badge" && <InspectorHint>{t.badgeHint}</InspectorHint>}
      </InspectorSection>

      <InspectorSection label={t.secColors}>
        <PresetGallery items={palItems} value={curPalette} onPick={(id) => {
          const p = PALETTES.find((x) => x.id === id)!;
          patch({ primary: p.primary, text: p.text, accent: p.accent });
        }} label={t.palettes} columns={6} />
        <HexField label={t.colorMark} showLabel value={spec.primary} onChange={(v) => patch({ primary: v }, "primary")} eyedropperLabel={t.pickScreen} />
        <HexField label={t.colorName} showLabel value={spec.text} onChange={(v) => patch({ text: v }, "text")} eyedropperLabel={t.pickScreen} />
        <HexField label={t.colorTagline} showLabel value={spec.accent} onChange={(v) => patch({ accent: v }, "accent")} eyedropperLabel={t.pickScreen} />
        <Check label={t.transparentBg} v={spec.bg === "transparent"} set={(b) => patch({ bg: b ? "transparent" : "#ffffff" })} />
        {spec.bg !== "transparent" && <HexField label={t.background} showLabel value={spec.bg} onChange={(v) => patch({ bg: v }, "bg")} />}
      </InspectorSection>

      <InspectorSection label={t.secExport}>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="primary" size="sm" onClick={() => exportSvg("light")}>
            <Download size={16} aria-hidden="true" />
            SVG
          </Button>
          <Button variant="secondary" size="sm" onClick={() => exportSvg("dark")}>
            {t.svgDark}
          </Button>
        </div>
        <ChipGrid label={t.pngSize} showLabel value={pngSize} onChange={setPngSize} columns={4} size="compact" options={PNG_SIZES.map((s) => ({ value: s, label: String(s), dir: "ltr" as const }))} />
        <Button variant="secondary" size="sm" className="w-full" onClick={exportPng} isLoading={busy === "png"} disabled={!!busy}>
          {fmt(t.downloadPng, { size: pngSize })}
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" size="sm" onClick={exportFavicons} isLoading={busy === "fav"} disabled={!!busy}>
            {t.faviconPack}
          </Button>
          <Button variant="secondary" size="sm" onClick={exportAvatar} isLoading={busy === "avatar"} disabled={!!busy}>
            {t.avatarPng}
          </Button>
        </div>
        <Button variant="ghost" size="sm" className="w-full" onClick={copySvg}>
          <Copy size={16} aria-hidden="true" />
          {t.copySvg}
        </Button>
        <InspectorHint>{t.exportHint}</InspectorHint>
      </InspectorSection>
    </>
  );

  return (
    <div ref={rootRef} className="space-y-6">
      <EditorLayout canvas={canvas} inspector={inspector} toolbar={toolbar} inspectorLabel={t.settings} height="min(640px, calc(100dvh - 7rem))" canvasClassName="max-md:h-[42vh]" />
      {(msg || err) && (
        <div aria-live="polite">
          {msg && <p className="text-sm text-text-secondary">{msg}</p>}
          <ErrorText msg={err} />
        </div>
      )}
      <Mockups t={t} spec={spec} shapes={shapes} logo={logo.svg} logoDark={logoDark.svg} markSvg={markSvg} />
    </div>
  );
}

function MockCard({ title, children, className, style }: { title: string; children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <figure className="min-w-0 space-y-2">
      <div className={cn("flex h-40 items-center justify-center overflow-hidden rounded-2xl border border-black/10 p-6 dark:border-white/10", className)} style={style}>
        {children}
      </div>
      <figcaption className="text-xs text-text-secondary">{title}</figcaption>
    </figure>
  );
}

function Mockups({ t, spec, shapes, logo, logoDark, markSvg }: { t: Record<string, string>; spec: LogoSpec; shapes: Shapes; logo: string; logoDark: string; markSvg: string }) {
  const brand = useMemo(() => composeLogo({ ...spec, bg: "transparent", layout: spec.layout === "badge" ? "left" : spec.layout }, shapes, onBrand(spec)).svg, [spec, shapes]);
  const app = useMemo(() => tileSvg(spec, shapes, 0.18, 22), [spec, shapes]);
  const avatar = useMemo(() => tileSvg(spec, shapes, 0.26), [spec, shapes]);
  const name = spec.name || t.untitled;
  const img = (svg: string, cls: string, alt = "") => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={svgUrl(svg)} alt={alt} draggable={false} className={cls} />
  );
  const lightLogo = spec.bg === "transparent" ? logo : composeLogo({ ...spec, bg: "transparent" }, shapes, { ...colorsOf(spec), bg: "transparent" }).svg;
  return (
    <section aria-label={t.mockups} className="space-y-3">
      <h2 className="text-sm font-semibold text-text-primary">{t.mockups}</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <MockCard title={t.mockLight} style={{ background: "#ffffff" }}>
          {img(lightLogo, "max-h-full max-w-full object-contain")}
        </MockCard>
        <MockCard title={t.mockDark} style={{ background: "#0b0b0f" }}>
          {img(logoDark, "max-h-full max-w-full object-contain")}
        </MockCard>
        <MockCard title={t.mockBrand} style={{ background: spec.primary }}>
          {img(brand, "max-h-full max-w-full object-contain")}
        </MockCard>
        <MockCard title={t.mockTab} className="items-start bg-[#dee1e6] p-0 dark:bg-[#202124]">
          <div className="w-full">
            <div className="flex items-end gap-1 px-3 pt-4">
              <div className="flex max-w-[75%] items-center gap-2 rounded-t-lg bg-white px-3 py-2 dark:bg-[#35363a]">
                {img(markSvg, "size-4 shrink-0")}
                <span dir="auto" className="truncate text-xs text-[#202124] dark:text-[#e8eaed]">
                  {name}
                </span>
              </div>
            </div>
            <div className="h-24 bg-white dark:bg-[#35363a]" />
          </div>
        </MockCard>
        <MockCard title={t.mockApp} className="gap-5 bg-[linear-gradient(135deg,#c7d2fe,#fbcfe8)] dark:bg-[linear-gradient(135deg,#1e1b4b,#4a044e)]">
          <div className="flex flex-col items-center gap-1">
            {img(app, "size-16 drop-shadow")}
            <span dir="auto" className="max-w-20 truncate text-[11px] text-[#111827] dark:text-white">
              {name}
            </span>
          </div>
          <div className="flex flex-col items-center gap-2" dir="ltr">
            {img(markSvg, "size-8")}
            {img(markSvg, "size-4")}
          </div>
        </MockCard>
        <MockCard title={t.mockAvatar} className="bg-surface-section">
          <div className="flex items-center gap-3">
            {img(avatar, "size-20 rounded-full shadow")}
            <div className="min-w-0">
              <p dir="auto" className="truncate text-sm font-semibold text-text-primary">
                {name}
              </p>
              <p className="text-xs text-text-tertiary">{t.mockAvatarSub}</p>
            </div>
          </div>
        </MockCard>
      </div>
    </section>
  );
}
