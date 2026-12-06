"use client";
// The Customize sheet. Layout and look (widgets, background, density, clock style, night, tab-title timer)
// are saved into the active mode; name, search engine, 12/24h and site icons are global.
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, ChevronUp, Download, Image as ImageIcon, LayoutGrid, Trash2, Upload } from "@/components/icons";
import Modal from "@/components/Modal";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Switch } from "@/components/ui/Switch";
import { ENGINES, deleteBgImage, loadBgImage, resetStartLook, saveBgImage, setStart, sizeOf, type StartPrefs, type WidgetId, type WidgetShow, type WidgetSize } from "@/lib/start";
import { exportMode, importMode, resetMode, updateMode, type Accent, type Bg, type Cards, type ClockStyle, type Cols, type Mode, type Radius, type StartFont, type Width } from "@/lib/focus/modes";
import { PALETTES } from "@/lib/palettes";
import { cn } from "@/lib/utils";
import type { Ui } from "../widgets/common";
import { EFFECTS, type Effect } from "@/lib/start-wp";
import { shrink } from "./Background";
import { modeName } from "./ModeSwitcher";

const WallpaperPicker = dynamic(() => import("./WallpaperPicker"), { ssr: false, loading: () => <div className="skeleton mt-3 h-40 rounded-xl" aria-hidden="true" /> });
/** Picture on the "Wallpaper" swatch (the library itself is not loaded for it). */
const WALLPAPER_SWATCH =
  "radial-gradient(circle at 72% 30%, #fff6c8 0 9%, transparent 10%), linear-gradient(160deg, transparent 55%, #6cb6db 56% 70%, #2b7fb3 71%), linear-gradient(180deg, #ffc9b0, #c4b5f5)";

function Field({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <div className="py-3.5">
      <div className="mb-2">
        <h3 className="text-[13.5px] font-semibold text-text-primary">{title}</h3>
        {desc && <p className="mt-0.5 text-[12.5px] leading-5 text-text-secondary">{desc}</p>}
      </div>
      {children}
    </div>
  );
}

export default function Customize({ open, onClose, onEditLayout, prefs, mode, ui, locale }: { open: boolean; onClose: () => void; onEditLayout: () => void; prefs: StartPrefs; mode: Mode; ui: Ui; locale: string }) {
  const file = useRef<HTMLInputElement>(null);
  const modeFile = useRef<HTMLInputElement>(null);
  const [shareMsg, setShareMsg] = useState("");
  const palettes = (ui as unknown as { palettes?: Record<string, string> }).palettes ?? {};
  const fonts = (ui as unknown as { fonts?: Record<string, string> }).fonts ?? {};
  const [hasImage, setHasImage] = useState(false);
  useEffect(() => {
    if (open) loadBgImage().then((b) => setHasImage(!!b));
  }, [open]);
  const set = (p: Partial<Mode>) => updateMode(mode.id, p);
  const move = (i: number, dir: -1 | 1) => {
    const w = [...mode.widgets];
    const j = i + dir;
    if (j < 0 || j >= w.length) return;
    [w[i], w[j]] = [w[j], w[i]];
    set({ widgets: w });
  };
  const widgetName = (id: WidgetId) => ui[`startW_${id}`] ?? id;
  const setSlot = (id: WidgetId, p: { size?: WidgetSize; show?: WidgetShow }) => set({ widgets: mode.widgets.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={ui.startCustomize}
      closeLabel={ui.startClose}
      side
      footer={
        <>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              resetStartLook();
              if (mode.builtin) resetMode(mode.id);
            }}
          >
            {ui.startReset}
          </Button>
          <Button variant="primary" size="sm" onClick={onClose}>
            {ui.startDone}
          </Button>
        </>
      }
    >
      <p className="rounded-xl bg-surface-section px-3 py-2 text-[12.5px] leading-5 text-text-secondary">{ui.startCustomizing.replace("{mode}", modeName(mode, ui))}</p>
      <div className="divide-y divide-border">
        <Field title={ui.startLayout}>
          <div className="space-y-4">
            <div>
              <p className="mb-1.5 text-[12.5px] font-medium text-text-secondary">{ui.startColumns}</p>
              <Segmented value={String(mode.cols)} onChange={(v) => set({ cols: Number(v) as Cols })} label={ui.startColumns} options={["1", "2", "3", "4"].map((v) => ({ value: v, label: v }))} />
              <p className="mt-1.5 text-[12px] leading-5 text-text-tertiary">{ui.startColumnsDesc}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-1.5 text-[12.5px] font-medium text-text-secondary">{ui.startWidth}</p>
                <Select
                  size="sm"
                  value={mode.width}
                  aria-label={ui.startWidth}
                  onChange={(v) => set({ width: v as Width })}
                  options={[
                    { value: "auto", label: ui.startWidthAuto },
                    { value: "narrow", label: ui.startWidthNarrow },
                    { value: "wide", label: ui.startWidthWide },
                    { value: "full", label: ui.startWidthFull },
                  ]}
                />
              </div>
              <div>
                <p className="mb-1.5 text-[12.5px] font-medium text-text-secondary">{ui.startValign}</p>
                <Segmented
                  value={mode.valign}
                  onChange={(v) => set({ valign: v })}
                  label={ui.startValign}
                  options={[
                    { value: "top", label: ui.startValignTop },
                    { value: "center", label: ui.startValignCenter },
                  ]}
                />
              </div>
            </div>
          </div>
        </Field>
        <Field title={ui.startStyle}>
          <div className="space-y-4">
            <div>
              <p className="mb-1.5 text-[12.5px] font-medium text-text-secondary">{ui.startCards}</p>
              <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label={ui.startCards}>
                {(["solid", "glass", "outline", "bare"] as Cards[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={mode.cards === c}
                    onClick={() => set({ cards: c })}
                    className={cn(
                      "flex flex-col items-center gap-1.5 rounded-xl border p-2 text-[12px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                      mode.cards === c ? "border-brand-primary text-text-primary" : "border-border text-text-secondary hover:border-border-hover",
                    )}
                  >
                    <span className="relative h-8 w-full overflow-hidden rounded-lg bg-gradient-to-br from-brand-primary/40 to-brand-primary/5" aria-hidden="true">
                      <span
                        className={cn(
                          "absolute inset-1.5 rounded-md",
                          c === "solid" && "border border-border bg-surface-card",
                          c === "glass" && "border border-white/40 bg-surface-card/50 backdrop-blur",
                          c === "outline" && "border border-text-tertiary/60",
                          c === "bare" && "border border-dashed border-transparent",
                        )}
                      />
                    </span>
                    {ui[`startCards_${c}`]}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-[12.5px] font-medium text-text-secondary">{ui.startRadius}</p>
              <Segmented
                value={mode.radius}
                onChange={(v: Radius) => set({ radius: v })}
                label={ui.startRadius}
                options={[
                  { value: "sharp", label: ui.startRadius_sharp },
                  { value: "rounded", label: ui.startRadius_rounded },
                  { value: "round", label: ui.startRadius_round },
                ]}
              />
            </div>
            <div>
              <p className="mb-1.5 text-[12.5px] font-medium text-text-secondary">{ui.startAccent}</p>
              <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={ui.startAccent}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={mode.accent === "site"}
                  onClick={() => set({ accent: "site" })}
                  className={cn(
                    "h-8 rounded-full border px-3 text-[12.5px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                    mode.accent === "site" ? "border-brand-primary text-text-primary" : "border-border text-text-secondary hover:border-border-hover",
                  )}
                >
                  {ui.startAccentSite}
                </button>
                {PALETTES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={mode.accent === p.id}
                    aria-label={palettes[p.id] ?? p.id}
                    title={palettes[p.id] ?? p.id}
                    onClick={() => set({ accent: p.id as Accent })}
                    className={cn("grid h-8 w-8 place-items-center rounded-full ring-offset-2 ring-offset-surface-card transition-shadow focus-visible:shadow-focus focus-visible:outline-none", mode.accent === p.id && "ring-2 ring-text-primary")}
                    style={{ background: p.swatch }}
                  >
                    {mode.accent === p.id && <Check size={14} className="text-white" aria-hidden="true" />}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-1.5 text-[12.5px] font-medium text-text-secondary">{ui.startFont}</p>
                <Select
                  size="sm"
                  value={mode.font}
                  aria-label={ui.startFont}
                  onChange={(v) => set({ font: v as StartFont })}
                  options={[{ value: "site", label: ui.startFontSite }, ...(["sans", "serif", "mono", "rounded"] as const).map((f) => ({ value: f, label: fonts[f] ?? f }))]}
                />
              </div>
              <div>
                <Slider label={ui.startScale} value={mode.scale} min={80} max={140} step={5} onChange={(v) => set({ scale: v })} thumbLabel={ui.startScale} formatValue={(v) => `${v}%`} />
              </div>
            </div>
          </div>
        </Field>
        <Field title={ui.startWidgets} desc={ui.startWidgetsDesc}>
          <Button variant="secondary" size="sm" className="mb-3 w-full gap-1.5" onClick={onEditLayout}>
            <LayoutGrid size={14} aria-hidden="true" />
            {ui.startEditOnPage}
          </Button>
          <ul className="space-y-1">
            {mode.widgets.map((w, i) => (
              <li key={w.id} className={cn("rounded-xl px-1 py-1", w.on && "bg-surface-section/60")}>
                <div className="flex items-center gap-2">
                  <Switch checked={w.on} onChange={(on) => set({ widgets: mode.widgets.map((x) => (x.id === w.id ? { ...x, on } : x)) })} aria-label={widgetName(w.id)} size="sm" />
                  <span className={cn("min-w-0 flex-1 truncate text-[13.5px]", w.on ? "text-text-primary" : "text-text-tertiary")}>{widgetName(w.id)}</span>
                  <IconButton label={`${ui.startMoveUp}: ${widgetName(w.id)}`} size="sm" disabled={i === 0} onClick={() => move(i, -1)}>
                    <ChevronUp aria-hidden="true" />
                  </IconButton>
                  <IconButton label={`${ui.startMoveDown}: ${widgetName(w.id)}`} size="sm" disabled={i === mode.widgets.length - 1} onClick={() => move(i, 1)}>
                    <ChevronDown aria-hidden="true" />
                  </IconButton>
                </div>
                {w.on && (
                  <div className="mt-1.5 flex flex-wrap gap-2 ps-10 pb-1">
                    {mode.cols > 1 && (
                      <Select
                        size="sm"
                        className="w-auto"
                        value={sizeOf(w)}
                        aria-label={`${ui.startSize}: ${widgetName(w.id)}`}
                        onChange={(v) => setSlot(w.id, { size: v as WidgetSize })}
                        options={[
                          { value: "s", label: ui.startSizeS },
                          { value: "m", label: ui.startSizeM },
                          { value: "l", label: ui.startSizeL },
                        ]}
                      />
                    )}
                    <Select
                      size="sm"
                      className="w-auto"
                      value={w.show ?? "all"}
                      aria-label={`${ui.startShow}: ${widgetName(w.id)}`}
                      onChange={(v) => setSlot(w.id, { show: v as WidgetShow })}
                      options={[
                        { value: "all", label: ui.startShowAll },
                        { value: "desktop", label: ui.startShowDesktop },
                        { value: "mobile", label: ui.startShowMobile },
                      ]}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Field>
        <Field title={ui.startClockStyle}>
          <Segmented
            value={mode.clockStyle}
            onChange={(v: ClockStyle) => set({ clockStyle: v })}
            label={ui.startClockStyle}
            options={[
              { value: "digital", label: ui.startClockDigital },
              { value: "analog", label: ui.startClockAnalog },
              { value: "flip", label: ui.startClockFlip },
            ]}
          />
        </Field>
        <Field title={ui.startBg}>
          <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label={ui.startBg}>
            {(["plain", "wallpaper", "gradient", "aurora", "mesh", "dots", "dusk", "night", "image"] as Bg[]).map((b) => {
              const label = ui[`startBg${b[0].toUpperCase()}${b.slice(1)}`] ?? b;
              return (
                <button
                  key={b}
                  type="button"
                  role="radio"
                  aria-checked={mode.bg === b}
                  title={label}
                  onClick={() => {
                    set({ bg: b });
                    if (b === "image" && !hasImage) file.current?.click();
                  }}
                  className={cn(
                    "flex min-w-0 flex-col items-center gap-1.5 rounded-xl border p-1.5 text-[12px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                    mode.bg === b ? "border-brand-primary text-text-primary" : "border-border text-text-secondary hover:border-border-hover",
                  )}
                >
                  <span
                    className={cn("relative grid h-11 w-full place-items-center overflow-hidden rounded-lg border border-border/60", b === "image" ? "bg-surface-section text-text-tertiary" : b === "wallpaper" ? "" : `start-bg start-bg-${b}`)}
                    style={b === "wallpaper" ? { background: WALLPAPER_SWATCH } : undefined}
                    aria-hidden="true"
                  >
                    {b === "image" && <ImageIcon size={16} />}
                    {mode.bg === b && (
                      <span className="absolute end-1 top-1 grid h-4 w-4 place-items-center rounded-full bg-brand-primary text-brand-on-primary">
                        <Check size={11} />
                      </span>
                    )}
                  </span>
                  <span className="line-clamp-2 w-full text-center leading-tight">{label}</span>
                </button>
              );
            })}
          </div>
          {mode.bg === "wallpaper" && <WallpaperPicker mode={mode} ui={ui} set={set} />}
          {mode.bg === "image" && (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => file.current?.click()}>
                  <ImageIcon size={14} aria-hidden="true" />
                  {ui.startBgPick}
                </Button>
                {hasImage && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1.5"
                    onClick={async () => {
                      await deleteBgImage();
                      setHasImage(false);
                      set({ bg: "plain" });
                    }}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    {ui.startBgRemove}
                  </Button>
                )}
              </div>
              <p className="text-[12.5px] leading-5 text-text-secondary">{ui.startBgNote}</p>
              <Slider label={ui.startDim} value={mode.dim} min={0} max={80} step={5} onChange={(v) => set({ dim: v })} thumbLabel={ui.startDim} formatValue={(v) => `${v}%`} />
            </div>
          )}
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              await saveBgImage(await shrink(f));
              setHasImage(true);
              set({ bg: "image" });
              window.dispatchEvent(new Event("nifkit:start-bg"));
            }}
          />
        </Field>
        <Field title={ui.startFx_title} desc={ui.startFx_desc}>
          <Select size="sm" value={mode.effect} aria-label={ui.startFx_title} onChange={(v) => set({ effect: v as Effect })} options={EFFECTS.map((e) => ({ value: e, label: ui[`startFx_${e}`] ?? e }))} />
        </Field>
        <Field title={ui.startDensity}>
          <Segmented
            value={mode.density}
            onChange={(v) => set({ density: v })}
            label={ui.startDensity}
            options={[
              { value: "comfortable", label: ui.startComfortable },
              { value: "compact", label: ui.startCompact },
            ]}
          />
        </Field>
        <Field title={ui.startNightMode} desc={ui.startNightDesc}>
          <Switch checked={mode.night} onChange={(v) => set({ night: v })} aria-label={ui.startNightMode} />
        </Field>
        <Field title={ui.startTitleCountdown} desc={ui.startTitleCountdownDesc}>
          <Switch checked={mode.titleCountdown} onChange={(v) => set({ titleCountdown: v })} aria-label={ui.startTitleCountdown} />
        </Field>
        <Field title={ui.startName} desc={ui.startNameDesc}>
          <Input value={prefs.name} onChange={(e) => setStart({ name: e.target.value.slice(0, 40) })} aria-label={ui.startName} dir="auto" autoComplete="given-name" />
        </Field>
        <Field title={ui.startEngine} desc={ui.startEngineDesc}>
          <Select size="sm" value={prefs.engine} onChange={(v) => setStart({ engine: v as StartPrefs["engine"] })} options={ENGINES.map((e) => ({ value: e.id, label: e.name }))} aria-label={ui.startEngine} />
        </Field>
        <Field title={ui.startClock}>
          <Segmented
            value={prefs.clock}
            onChange={(v) => setStart({ clock: v })}
            label={ui.startClock}
            options={[
              { value: "auto", label: ui.startClockAuto },
              { value: "12", label: ui.startClock12 },
              { value: "24", label: ui.startClock24 },
            ]}
          />
        </Field>
        <Field title={ui.startChrome} desc={ui.startChromeDesc}>
          <Switch checked={prefs.chrome} onChange={(v) => setStart({ chrome: v })} aria-label={ui.startChrome} />
        </Field>
        <Field title={ui.startIcons} desc={ui.startIconsDesc}>
          <Switch checked={prefs.icons} onChange={(v) => setStart({ icons: v })} aria-label={ui.startIcons} />
        </Field>
        <Field title={ui.startShare} desc={ui.startShareDesc}>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              className="gap-1.5"
              onClick={() => {
                const blob = new Blob([exportMode({ ...mode, name: mode.name || modeName(mode, ui) })], { type: "application/json" });
                const a = document.createElement("a");
                a.href = URL.createObjectURL(blob);
                a.download = `nifkit-start-${(mode.name || modeName(mode, ui)).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "mode"}.json`;
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 1000);
              }}
            >
              <Download size={14} aria-hidden="true" />
              {ui.startExport}
            </Button>
            <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => modeFile.current?.click()}>
              <Upload size={14} aria-hidden="true" />
              {ui.startImport}
            </Button>
            <input
              ref={modeFile}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f || f.size > 200_000) return setShareMsg(ui.startImportBad);
                const id = importMode(await f.text(), ui.startImported);
                setShareMsg(id ? ui.startImportDone : ui.startImportBad);
              }}
            />
          </div>
          <p className="mt-2 min-h-5 text-[12.5px] text-text-secondary" role="status">
            {shareMsg}
          </p>
        </Field>
        <Field title={ui.startHelpTitle} desc={ui.startHelpShort}>
          <Link href={`/${locale}/settings/#s-start`} className="text-[13px] font-medium text-brand-primary hover:underline" onClick={onClose}>
            {ui.startHelpLink}
          </Link>
        </Field>
      </div>
    </Modal>
  );
}
