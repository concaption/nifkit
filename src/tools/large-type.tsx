"use client";
// Large type display: text as big as the screen allows, spelled out, scrolling or as a QR code.
// Research and spec: memory/discovery/tool-research/large-type.md. Local only.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Slider } from "@/components/ui/Slider";
import { Switch } from "@/components/ui/Switch";
import { Textarea } from "@/components/ui/Textarea";
import { Close, Maximize } from "@/components/icons";
import { cn } from "@/lib/utils";
import { ChipGroup, ColorField, ErrorText, PresetCards, Presets, Segmented, SettingsCard, SettingsGroup, fmt, usePresets, useUrlState, type ToolProps } from "./kit";

type Mode = "text" | "spell" | "scroll" | "qr";
type Theme = "dark" | "light" | "yellow" | "neon" | "alert" | "custom";
type Font = "sans" | "serif" | "mono" | "round";
const MODES: Mode[] = ["text", "spell", "scroll", "qr"];
const THEMES: Record<Exclude<Theme, "custom">, { bg: string; fg: string; digit: string; sym: string }> = {
  dark: { bg: "#000000", fg: "#ffffff", digit: "#60a5fa", sym: "#f59e0b" },
  light: { bg: "#ffffff", fg: "#0f172a", digit: "#1d4ed8", sym: "#b45309" },
  yellow: { bg: "#000000", fg: "#facc15", digit: "#38bdf8", sym: "#f472b6" },
  neon: { bg: "#050a05", fg: "#39ff14", digit: "#22d3ee", sym: "#f0abfc" },
  alert: { bg: "#b91c1c", fg: "#ffffff", digit: "#fde68a", sym: "#fde68a" },
};
const FONTS: Record<Font, string> = {
  sans: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif",
  serif: "ui-serif, Georgia, 'Times New Roman', serif",
  mono: "ui-monospace, 'SF Mono', Menlo, Consolas, 'DejaVu Sans Mono', monospace",
  round: "ui-rounded, 'SF Pro Rounded', 'Nunito', 'Varela Round', system-ui, sans-serif",
};

type CharKind = "digit" | "upper" | "lower" | "space" | "symbol";
const kindOf = (ch: string): CharKind => (/\p{Nd}/u.test(ch) ? "digit" : /\s/.test(ch) ? "space" : /\p{Lu}/u.test(ch) ? "upper" : /\p{L}/u.test(ch) ? "lower" : "symbol");

/** Largest font size (px) for which `el` fits inside `box`. */
function fitSize(el: HTMLElement, box: HTMLElement, lo = 8, hi = 1600): number {
  const W = box.clientWidth;
  const H = box.clientHeight;
  if (!W || !H) return lo;
  let best = lo;
  while (hi - lo > 0.5) {
    const mid = (lo + hi) / 2;
    el.style.fontSize = `${mid}px`;
    if (el.scrollWidth <= W + 0.5 && el.scrollHeight <= H + 0.5) {
      best = mid;
      lo = mid;
    } else hi = mid;
  }
  el.style.fontSize = `${best}px`;
  return best;
}

export default function LargeType({ t, c }: ToolProps) {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<Mode>("text");
  const [theme, setTheme] = useState<Theme>("dark");
  const [bg, setBg] = useState("#000000");
  const [fg, setFg] = useState("#ffffff");
  const [font, setFont] = useState<Font>("sans");
  const [bold, setBold] = useState(true);
  const [upper, setUpper] = useState(false);
  const [center, setCenter] = useState(true);
  const [rot, setRot] = useState(false);
  const [blink, setBlink] = useState(false);
  const [speed, setSpeed] = useState(4);
  const [full, setFull] = useState<"off" | "api" | "overlay">("off");
  const [qr, setQr] = useState("");
  const [qrErr, setQrErr] = useState(false);
  const [size, setSize] = useState(0);
  const [boxW, setBoxW] = useState(0);
  const [lineW, setLineW] = useState(0);
  const [chrome, setChrome] = useState(0);
  const [chromeVisible, setChromeVisible] = useState(true);
  const stage = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);

  useUrlState({
    text: { value: mode === "spell" ? "" : text, default: "", maxLen: 600, set: setText },
    mode: { value: mode, default: "text", set: (v: string) => { if ((MODES as string[]).includes(v)) setMode(v as Mode); } },
    theme: { value: theme, default: "dark", set: (v: string) => { if (v in THEMES || v === "custom") setTheme(v as Theme); } },
    font: { value: font, default: "sans", set: (v: string) => { if (v in FONTS) setFont(v as Font); } },
    up: { value: upper ? "1" : "", default: "", set: (v: string) => setUpper(v === "1") },
    rot: { value: rot ? "1" : "", default: "", set: (v: string) => setRot(v === "1") },
  });

  const presets = usePresets<{ mode: Mode; theme: Theme; font: Font; upper: boolean; text: string }>(
    [
      { id: "pickup-sign", label: t.presetPickup, hint: t.presetPickupHint, values: { mode: "text", theme: "light", font: "sans", upper: true, text: t.samplePickup } },
      { id: "quiet", label: t.presetQuiet, hint: t.presetQuietHint, values: { mode: "text", theme: "alert", font: "sans", upper: true, text: t.sampleQuiet } },
      { id: "read-code", label: t.presetCode, hint: t.presetCodeHint, values: { mode: "spell", theme: "dark", font: "mono", upper: false, text: "Kx7-l0O1-#9qZ" } },
      { id: "concert", label: t.presetConcert, hint: t.presetConcertHint, values: { mode: "scroll", theme: "neon", font: "round", upper: true, text: t.sampleConcert } },
      { id: "share-qr", label: t.presetQr, hint: t.presetQrHint, values: { mode: "qr", theme: "light", font: "sans", upper: false, text: "https://nifkit.com" } },
    ],
    { mode: [mode, setMode], theme: [theme, setTheme], font: [font, setFont], upper: [upper, setUpper], text: [text, setText] },
  );

  const colours = theme === "custom" ? { bg, fg, digit: fg, sym: fg } : THEMES[theme];
  const shown = (upper ? text.toLocaleUpperCase() : text).trim() ? (upper ? text.toLocaleUpperCase() : text) : t.placeholderShown;
  const isEmpty = !text.trim();

  // ---------- fitting ----------
  const refit = useCallback(() => {
    const b = box.current;
    const el = inner.current;
    if (!b) return;
    setBoxW(b.clientWidth);
    if (mode === "scroll") {
      setSize(Math.max(12, b.clientHeight * 0.62));
      requestAnimationFrame(() => setLineW(inner.current?.scrollWidth ?? 0));
      return;
    }
    if (!el || mode === "qr") return;
    if (mode === "text") {
      el.style.overflowWrap = "normal";
      const normal = fitSize(el, b);
      el.style.overflowWrap = "anywhere";
      const any = fitSize(el, b);
      if (normal >= any * 0.6) {
        el.style.overflowWrap = "normal";
        el.style.fontSize = `${normal}px`;
        setSize(normal);
      } else setSize(any);
    } else setSize(fitSize(el, b));
  }, [mode]);

  useLayoutEffect(() => {
    refit();
  }, [refit, shown, font, bold, full, center]);

  useEffect(() => {
    const b = box.current;
    if (!b || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => refit());
    ro.observe(b);
    return () => ro.disconnect();
  }, [refit]);

  // ---------- QR ----------
  useEffect(() => {
    if (mode !== "qr" || isEmpty) return setQr("");
    let live = true;
    import("qrcode")
      .then((Q) => Q.toString(text, { type: "svg", margin: 2, errorCorrectionLevel: "M", color: { dark: colours.fg, light: colours.bg } }))
      .then((s) => {
        if (!live) return;
        setQr(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`);
        setQrErr(false);
      })
      .catch(() => live && (setQr(""), setQrErr(true)));
    return () => {
      live = false;
    };
  }, [mode, text, isEmpty, colours.fg, colours.bg]);

  // ---------- full screen + wake lock ----------
  const enter = useCallback(() => {
    const el = stage.current;
    if (el?.requestFullscreen && document.fullscreenEnabled) el.requestFullscreen().then(() => setFull("api")).catch(() => setFull("overlay"));
    else setFull("overlay");
  }, []);
  const exit = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    setFull("off");
  }, []);
  useEffect(() => {
    const on = () => {
      if (!document.fullscreenElement) setFull((f) => (f === "api" ? "off" : f));
    };
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  useEffect(() => {
    if (full === "off" || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let dead = false;
    const get = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock
        .request("screen")
        .then((l) => (dead ? void l.release() : (lock = l)))
        .catch(() => {});
    };
    get();
    document.addEventListener("visibilitychange", get);
    return () => {
      dead = true;
      document.removeEventListener("visibilitychange", get);
      void lock?.release();
    };
  }, [full]);
  useEffect(() => {
    if (full !== "overlay") return;
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = old;
    };
  }, [full]);

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input, textarea, [contenteditable='true'], [role='slider'], [role='combobox'], [role='listbox']");
      if (e.key === "Escape" && full === "overlay") return exit();
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        if (full === "off") enter();
        else exit();
      } else if (e.key.toLowerCase() === "m") setMode((m) => MODES[(MODES.indexOf(m) + 1) % MODES.length]);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [full, enter, exit]);

  // Close button shows on entering full screen and after a tap or mouse move, then fades.
  useEffect(() => {
    if (full === "off") return;
    setChromeVisible(true);
    const id = window.setTimeout(() => setChromeVisible(false), 2500);
    return () => window.clearTimeout(id);
  }, [full, chrome]);

  // ---------- render pieces ----------
  const textStyle: CSSProperties = {
    fontFamily: FONTS[font],
    fontWeight: bold ? 800 : 500,
    lineHeight: 1.08,
    color: colours.fg,
    fontSize: size || 32,
    letterSpacing: font === "mono" ? "0.02em" : "-0.01em",
    animation: blink ? "nk-lt-blink 1s steps(1, end) infinite" : undefined,
  };
  const chars = [...shown];
  const groups: { ch: string; i: number }[][] = [];
  chars.forEach((ch, i) => {
    if (i % 4 === 0) groups.push([]);
    groups[groups.length - 1].push({ ch, i });
  });
  const colourFor = (k: CharKind) => (k === "digit" ? colours.digit : k === "symbol" ? colours.sym : colours.fg);
  const durationS = lineW && boxW ? (boxW + lineW) / Math.max(20, (size || 32) * speed * 0.6) : 10;

  const view =
    mode === "qr" ? (
      qrErr ? (
        <p className="px-6 text-center text-lg" style={{ color: colours.fg }}>
          {t.qrTooLong}
        </p>
      ) : qr ? (
        <img src={qr} alt={t.qrAlt} className="h-full max-h-full w-auto max-w-full object-contain" style={{ aspectRatio: "1" }} />
      ) : (
        <p className="text-lg opacity-70" style={{ color: colours.fg }}>
          {t.qrEmpty}
        </p>
      )
    ) : mode === "scroll" ? (
      <div className="relative h-full w-full overflow-hidden">
        <div
          ref={inner}
          dir="auto"
          className="absolute start-0 top-1/2 whitespace-nowrap"
          style={{ ...textStyle, fontSize: size || 32, transform: "translateY(-50%)", animation: `nk-lt-marquee ${durationS}s linear infinite${blink ? ", nk-lt-blink 1s steps(1, end) infinite" : ""}`, ["--nk-from" as string]: `${boxW}px`, ["--nk-to" as string]: `${-lineW}px` }}
        >
          {shown.replace(/\s*\n\s*/g, "   ")}
        </div>
      </div>
    ) : mode === "spell" ? (
      <div ref={inner} dir="ltr" className="flex w-full flex-wrap content-center justify-center gap-[0.35em]" style={{ ...textStyle, lineHeight: 1 }}>
        {groups.map((g, gi) => (
          <span key={gi} className="flex gap-[0.08em]">
            {g.map(({ ch, i }) => {
              const k = kindOf(ch);
              return (
                <span key={i} className="flex flex-col items-center rounded-[0.12em] px-[0.08em] pt-[0.06em]" style={{ background: "rgba(127,127,127,0.16)", minWidth: "0.9em" }}>
                  <span style={{ color: colourFor(k), fontFamily: FONTS.mono }}>{k === "space" ? "␣" : ch}</span>
                  <span className="font-sans" style={{ fontSize: "0.22em", opacity: 0.65, fontWeight: 500, paddingBlock: "0.2em" }}>
                    {i + 1}
                  </span>
                </span>
              );
            })}
          </span>
        ))}
      </div>
    ) : (
      <div ref={inner} dir="auto" className={cn("w-full whitespace-pre-wrap", center ? "text-center" : "text-start")} style={textStyle}>
        {shown}
      </div>
    );

  const fullOn = full !== "off";

  return (
    <div className="space-y-4">
      <style>{`@keyframes nk-lt-blink{50%{opacity:0}}@keyframes nk-lt-marquee{from{transform:translate(var(--nk-from),-50%)}to{transform:translate(var(--nk-to),-50%)}}`}</style>
      <Presets ctl={presets} c={c} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-3">
          <Textarea
            ref={editor}
            label={t.textLabel}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t.placeholder}
            rows={3}
            dir="auto"
            spellCheck={mode !== "spell"}
            autoComplete="off"
          />
          {mode === "spell" && <p className="text-xs text-text-tertiary">{t.spellPrivacy}</p>}
          <Segmented value={mode} onChange={setMode} label={t.mode} options={[{ value: "text", label: t.modeText }, { value: "spell", label: t.modeSpell }, { value: "scroll", label: t.modeScroll }, { value: "qr", label: t.modeQr }]} />

          <div
            ref={stage}
            className={cn(
              "relative overflow-hidden",
              fullOn ? "fixed inset-0 z-[200] h-[100dvh] w-screen" : "aspect-video w-full rounded-2xl border border-border",
            )}
            style={{ background: colours.bg }}
            onClick={() => fullOn && setChrome((x) => x + 1)}
            onMouseMove={() => fullOn && !chromeVisible && setChrome((x) => x + 1)}
          >
            <div ref={box} className={cn("absolute grid place-items-center", fullOn ? "inset-[4vmin]" : "inset-4")} style={{ transform: rot ? "rotate(180deg)" : undefined }}>
              {view}
            </div>
            {isEmpty && !fullOn && <span className="pointer-events-none absolute bottom-2 start-3 text-xs opacity-60" style={{ color: colours.fg }}>{t.previewHint}</span>}
            {fullOn ? (
              <div className={cn("absolute end-3 top-3 transition-opacity", chromeVisible ? "opacity-100" : "opacity-0 focus-within:opacity-100")}>
                <IconButton label={t.exitFull} onClick={(e) => { e.stopPropagation(); exit(); }} className="bg-black/40 text-white hover:bg-black/60">
                  <Close />
                </IconButton>
              </div>
            ) : (
              <div className="absolute bottom-2 end-2">
                <Button size="sm" variant="secondary" className="gap-1.5 shadow" onClick={enter}>
                  <Maximize size={15} aria-hidden="true" />
                  {t.show}
                </Button>
              </div>
            )}
          </div>
          <p className="text-xs text-text-tertiary">
            {mode === "text" || mode === "spell" ? fmt(t.fitInfo, { px: Math.round(size) }) : mode === "scroll" ? t.scrollInfo : t.qrInfo} {t.keys}
          </p>
        </div>

        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <SettingsCard title={t.style}>
            <SettingsGroup label={t.colours}>
              <ChipGroup
                label={t.theme}
                value={theme}
                onChange={setTheme}
                size="sm"
                options={[
                  { value: "dark", label: t.themeDark },
                  { value: "light", label: t.themeLight },
                  { value: "yellow", label: t.themeYellow },
                  { value: "neon", label: t.themeNeon },
                  { value: "alert", label: t.themeAlert },
                  { value: "custom", label: t.themeCustom },
                ]}
              />
              {theme === "custom" && (
                <div className="grid grid-cols-2 gap-3">
                  <ColorField label={t.textColour} value={fg} onChange={setFg} />
                  <ColorField label={t.bgColour} value={bg} onChange={setBg} />
                </div>
              )}
            </SettingsGroup>
            {mode !== "qr" && (
              <SettingsGroup label={t.type}>
                <ChipGroup label={t.font} value={font} onChange={setFont} size="sm" options={[{ value: "sans", label: t.fontSans }, { value: "serif", label: t.fontSerif }, { value: "mono", label: t.fontMono }, { value: "round", label: t.fontRound }]} />
                <Switch checked={bold} onChange={setBold} label={t.bold} size="sm" />
                <Switch checked={upper} onChange={setUpper} label={t.uppercase} size="sm" />
                {mode === "text" && <Switch checked={center} onChange={setCenter} label={t.centre} size="sm" />}
                <Switch checked={blink} onChange={setBlink} label={t.blink} size="sm" />
                {mode === "scroll" && <Slider label={t.speed} value={speed} onChange={setSpeed} min={1} max={10} step={1} showValue />}
              </SettingsGroup>
            )}
            <SettingsGroup label={t.display}>
              <Switch checked={rot} onChange={setRot} label={t.rotate} size="sm" />
              <p className="text-xs text-text-tertiary">{t.wakeNote}</p>
            </SettingsGroup>
          </SettingsCard>
          {qrErr && mode === "qr" && <ErrorText msg={t.qrTooLong} />}
        </div>
      </div>
      <PresetCards ctl={presets} c={c} title={t.useCases} />
    </div>
  );
}
