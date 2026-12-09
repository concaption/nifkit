"use client";
import { useEffect, useRef, useState } from "react";
import { Check } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { Segmented } from "@/components/ui/Segmented";
import { Switch } from "@/components/ui/Switch";
import { setSoundOn, useSoundOn } from "@/lib/ui-sound";
import { cn } from "@/lib/utils";
import { track } from "@/lib/analytics";
import { DEFAULT_PALETTE, PALETTES, type PaletteId } from "@/lib/palettes";
import { applyFont, applyStyle, FONT_PREVIEW, FONTS, readFont, readStyle, STYLE_PREVIEW, STYLES, syncIconStyle, type FontId, type StyleId } from "@/lib/styles";

export type ThemePickerUi = {
  label: string;
  mode: string;
  modes: { system: string; light: string; dark: string };
  style: string;
  font: string;
  colour: string;
  monoNote: string;
  sound: string;
  palettes: Record<string, string>;
  styles: Record<string, string>;
  fonts: Record<string, string>;
};

type Mode = "system" | "light" | "dark";

/** Light, dark or follow the device. Same "theme" key the boot script in the layout reads. */
function applyMode(m: Mode) {
  try {
    if (m === "system") localStorage.removeItem("theme");
    else localStorage.setItem("theme", m);
  } catch {}
  document.documentElement.classList.toggle("dark", m === "dark" || (m === "system" && matchMedia("(prefers-color-scheme: dark)").matches));
}
const readMode = (): Mode => {
  try {
    const t = localStorage.getItem("theme");
    return t === "dark" || t === "light" ? t : "system";
  } catch {
    return "system";
  }
};

/** Header popover: light or dark, the look (style), the typeface and the accent colour. Saved in localStorage. */
export default function ThemePicker({ ui }: { ui: ThemePickerUi }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<PaletteId>(DEFAULT_PALETTE);
  const [style, setStyle] = useState<StyleId>("default");
  const [font, setFont] = useState<FontId>("auto");
  const sound = useSoundOn();
  const [mode, setMode] = useState<Mode>("system");
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const p = document.documentElement.dataset.palette as PaletteId | undefined;
    if (p) setCurrent(p);
    setStyle(readStyle());
    setFont(readFont());
    setMode(readMode());
    syncIconStyle();
    const sync = () => {
      setStyle(readStyle());
      setFont(readFont());
      setCurrent((document.documentElement.dataset.palette as PaletteId | undefined) ?? DEFAULT_PALETTE);
      setMode(readMode());
    };
    window.addEventListener("nifkit:style", sync);
    window.addEventListener("toolkit:theme", sync);
    window.addEventListener("nifkit:palette", sync);
    return () => {
      window.removeEventListener("nifkit:style", sync);
      window.removeEventListener("toolkit:theme", sync);
      window.removeEventListener("nifkit:palette", sync);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <IconButton label={ui.label} variant="secondary" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((o) => !o)}>
        <span aria-hidden="true" className="block h-4 w-4 rounded-full bg-brand-primary ring-2 ring-brand-primary/25" />
      </IconButton>
      {open && (
        <div className="animate-dropdown-in absolute end-0 top-11 z-30 max-h-[min(80vh,36rem)] w-72 overflow-y-auto rounded-2xl border border-border bg-surface-card p-2 shadow-elevated">
          <div className="px-2 pb-1.5 pt-1 text-xs font-medium text-text-tertiary" aria-hidden="true">
            {ui.mode}
          </div>
          <div className="px-1 pb-2">
            <Segmented
              value={mode}
              onChange={(m) => (setMode(m), applyMode(m))}
              label={ui.mode}
              className="w-full [&>*]:flex-1"
              options={[
                { value: "system", label: ui.modes.system },
                { value: "light", label: ui.modes.light },
                { value: "dark", label: ui.modes.dark },
              ]}
            />
          </div>
          <StyleGrid label={ui.style} names={ui.styles} value={style} onPick={(id) => (setStyle(id), applyStyle(id))} />
          <div className="mt-2 px-2 pb-1.5 pt-1 text-xs font-medium text-text-tertiary" id="tp-font">
            {ui.font}
          </div>
          <FontChips labelledBy="tp-font" names={ui.fonts} value={font} onPick={(id) => (setFont(id), applyFont(id))} />
          <div className="mt-2 px-2 pb-1.5 pt-1 text-xs font-medium text-text-tertiary" id="tp-colour">
            {ui.colour}
          </div>
          {style === "mono" && <p className="px-2 pb-1.5 text-xs text-text-tertiary">{ui.monoNote}</p>}
          <div role="radiogroup" aria-labelledby="tp-colour" className={cn("grid grid-cols-2 gap-1", style === "mono" && "opacity-50")}>
            {PALETTES.map((p) => {
              const on = p.id === current;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    setCurrent(p.id);
                    applyPalette(p.id);
                  }}
                  className={cn(
                    "flex items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm text-text-secondary transition-colors hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none",
                    on && "bg-surface-section text-text-primary",
                  )}
                >
                  <span className="grid h-5 w-5 flex-shrink-0 place-items-center rounded-full text-white" style={{ background: p.swatch }}>
                    {on && <Check size={12} strokeWidth={2.5} aria-hidden="true" />}
                  </span>
                  <span className="truncate">{ui.palettes[p.id] ?? p.id}</span>
                </button>
              );
            })}
          </div>
          <div className="mt-2 border-t border-border px-2 pb-1 pt-2.5">
            <Switch size="sm" checked={sound} onChange={setSoundOn} label={ui.sound} />
          </div>
        </div>
      )}
    </div>
  );
}

/** Six style cards, each previewing its own typeface and corner. Shared with the Settings page. */
export function StyleGrid({ label, names, value, onPick, showLabel = true }: { label: string; names: Record<string, string>; value: StyleId; onPick: (id: StyleId) => void; showLabel?: boolean }) {
  return (
    <div>
      {showLabel && <div className="px-2 pb-1.5 pt-1 text-xs font-medium text-text-tertiary">{label}</div>}
      <div role="radiogroup" aria-label={label} className="grid grid-cols-3 gap-1.5">
        {STYLES.map((id) => {
          const on = id === value;
          const pv = STYLE_PREVIEW[id];
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={on}
              title={names[id] ?? id}
              onClick={() => onPick(id)}
              className={cn(
                "flex min-w-0 flex-col items-center gap-1 rounded-lg p-1 text-[11px] text-text-secondary transition-colors hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none",
                on && "bg-surface-section text-text-primary",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "grid h-10 w-full place-items-center border text-[15px] font-semibold",
                  id === "studio" && "border-[#2b2b2b] bg-[#161616] tracking-tight text-[#f5f5f5] shadow-[inset_0_1px_0_rgb(255_255_255/0.08)]",
                  id === "paper" && "border-[#d9ccb4] bg-[#faf6ee] text-[#29241f]",
                  id === "mono" && "border-neutral-900 bg-white text-neutral-900",
                  id === "soft" && "border-transparent bg-[#f3f4f7] text-neutral-800 shadow-[0_4px_12px_-4px_rgb(var(--fx-brand-primary)/0.45)]",
                  id === "sharp" && "border-neutral-900 bg-white text-neutral-900 shadow-[2px_2px_0_#171717]",
                  id === "default" && "border-border bg-surface-card text-text-primary shadow-xs",
                  on && "ring-2 ring-brand-primary ring-offset-1 ring-offset-surface-card",
                )}
                style={{ fontFamily: pv.font, borderRadius: pv.radius }}
              >
                Aa
              </span>
              <span className="w-full truncate text-center">{names[id] ?? id}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Typeface chips, each written in its own face. */
export function FontChips({ labelledBy, names, value, onPick }: { labelledBy: string; names: Record<string, string>; value: FontId; onPick: (id: FontId) => void }) {
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="flex flex-wrap gap-1">
      {FONTS.map((id) => {
        const on = id === value;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onPick(id)}
            style={id === "auto" ? undefined : { fontFamily: FONT_PREVIEW[id] }}
            className={cn(
              "inline-flex h-8 items-center whitespace-nowrap rounded-lg border border-border px-2.5 text-[13px] text-text-secondary transition-colors hover:border-border-hover hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none",
              on && "border-brand-primary bg-brand-primary-light/60 text-text-primary",
            )}
          >
            {names[id] ?? id}
          </button>
        );
      })}
    </div>
  );
}

/** Apply and save a colour theme (also used by the Settings page). */
export function applyPalette(id: PaletteId) {
  const el = document.documentElement;
  if (id === DEFAULT_PALETTE) delete el.dataset.palette;
  else el.dataset.palette = id;
  try {
    localStorage.setItem("palette", id);
  } catch {}
  syncIconStyle();
  track("Look Changed", { palette: id });
  window.dispatchEvent(new Event("nifkit:palette"));
}
