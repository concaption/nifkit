"use client";
// The Customize sheet. Layout and look (widgets, background, density, clock style, night, tab-title timer)
// are saved into the active mode; name, search engine, 12/24h and site icons are global.
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Image as ImageIcon, Trash2 } from "@/components/icons";
import Modal from "@/components/Modal";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Switch } from "@/components/ui/Switch";
import { ENGINES, deleteBgImage, loadBgImage, resetStartLook, saveBgImage, setStart, type StartPrefs, type WidgetId } from "@/lib/start";
import { resetMode, updateMode, type Bg, type ClockStyle, type Mode } from "@/lib/focus/modes";
import { cn } from "@/lib/utils";
import type { Ui } from "../widgets/common";
import { shrink } from "./Background";
import { modeName } from "./ModeSwitcher";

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

export default function Customize({ open, onClose, prefs, mode, ui, locale }: { open: boolean; onClose: () => void; prefs: StartPrefs; mode: Mode; ui: Ui; locale: string }) {
  const file = useRef<HTMLInputElement>(null);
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
        <Field title={ui.startWidgets}>
          <ul className="space-y-1">
            {mode.widgets.map((w, i) => (
              <li key={w.id} className="flex items-center gap-2 rounded-xl px-1 py-1">
                <Switch checked={w.on} onChange={(on) => set({ widgets: mode.widgets.map((x) => (x.id === w.id ? { ...x, on } : x)) })} aria-label={widgetName(w.id)} size="sm" />
                <span className={cn("min-w-0 flex-1 truncate text-[13.5px]", w.on ? "text-text-primary" : "text-text-tertiary")}>{widgetName(w.id)}</span>
                <IconButton label={`${ui.startMoveUp}: ${widgetName(w.id)}`} size="sm" disabled={i === 0} onClick={() => move(i, -1)}>
                  <ChevronUp aria-hidden="true" />
                </IconButton>
                <IconButton label={`${ui.startMoveDown}: ${widgetName(w.id)}`} size="sm" disabled={i === mode.widgets.length - 1} onClick={() => move(i, 1)}>
                  <ChevronDown aria-hidden="true" />
                </IconButton>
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
          <Select
            size="sm"
            value={mode.bg}
            aria-label={ui.startBg}
            onChange={(v) => {
              set({ bg: v as Bg });
              if (v === "image" && !hasImage) file.current?.click();
            }}
            options={[
              { value: "plain", label: ui.startBgPlain },
              { value: "gradient", label: ui.startBgGradient },
              { value: "aurora", label: ui.startBgAurora },
              { value: "night", label: ui.startBgNight },
              { value: "image", label: ui.startBgImage },
            ]}
          />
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
        <Field title={ui.startHelpTitle} desc={ui.startHelpShort}>
          <Link href={`/${locale}/settings/#s-start`} className="text-[13px] font-medium text-brand-primary hover:underline" onClick={onClose}>
            {ui.startHelpLink}
          </Link>
        </Field>
      </div>
    </Modal>
  );
}
