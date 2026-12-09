"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Sparkles } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, ErrorText, MoreOptions, ProgressBar, Segmented, fmt, useUrlState, type ToolProps } from "./kit";
import Studio from "./_image-2/Studio";
import { hexToRgb, rgbToHex } from "./_image-2/canvas";
import { cornerColor, onBackground, pickColor, removeColor } from "./_image-2/filters";
import { ColorField, Grow } from "./_image-2/ui";
import { AI_MB, applyMask, pickBackend, useAiMatte, type Backend } from "./_tk-image/matte";

/** Was the AI model downloaded before (transformers.js keeps it in Cache Storage)? Then cut out without asking. */
async function modelCached(b: Backend) {
  try {
    const keys = await (await caches.open("transformers-cache")).keys();
    const file = b.dtype === "fp16" ? "model_fp16.onnx" : "model.onnx";
    return keys.some((k) => k.url.includes("BiRefNet_lite") && k.url.endsWith(file));
  } catch {
    return false;
  }
}

const SWATCHES = ["#ffffff", "#000000", "#f1f5f9", "#fde68a", "#fecaca", "#bfdbfe", "#bbf7d0"];

/** One-click backgrounds: transparent, a few common colours, or any colour. */
function Backgrounds({ value, onChange, t }: { value: string; onChange: (v: string) => void; t: Record<string, string> }) {
  const sw = "h-8 w-8 shrink-0 rounded-full border transition focus-visible:shadow-focus focus-visible:outline-none";
  const on = (v: string) => (value === v ? "border-brand-primary ring-2 ring-brand-primary/40" : "border-border hover:border-border-hover");
  return (
    <div className="w-full space-y-1.5">
      <span className="label">{t.backgroundColor}</span>
      <div role="radiogroup" aria-label={t.backgroundColor} className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          role="radio"
          aria-checked={!value}
          aria-label={t.transparent}
          title={t.transparent}
          onClick={() => onChange("")}
          className={cn(sw, on(""))}
          style={{ background: "repeating-conic-gradient(#d4d4d8 0 25%, #fff 0 50%) 0 0 / 10px 10px" }}
        />
        {SWATCHES.map((h) => (
          <button key={h} type="button" role="radio" aria-checked={value === h} aria-label={h} title={h} onClick={() => onChange(h)} className={cn(sw, on(h))} style={{ background: h }} />
        ))}
      </div>
      <ColorField label={t.customColour} value={value && !SWATCHES.includes(value) ? value : "#2563eb"} onChange={onChange} />
    </div>
  );
}

type Mode = "color" | "ai";
// Once the AI model has run in this tab, new images are cut out straight away (no download left to confirm).
let aiWarm = false;

export default function RemoveBackground({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("ai");
  const [color, setColor] = useState("#ffffff");
  const [tol, setTol] = useState(12);
  const [soft, setSoft] = useState(10);
  const [area, setArea] = useState<"edges" | "all">("edges");
  const [deco, setDeco] = useState(true);
  const [bg, setBg] = useState("");
  const newBg = !!bg;
  const [src, setSrc] = useState<HTMLCanvasElement | null>(null);
  // Enclosed areas the user clicked to remove too (only used with "Touching the edges").
  const [seeds, setSeeds] = useState<[number, number][]>([]);
  const [mask, setMask] = useState<HTMLCanvasElement | null>(null);
  const [bk, setBk] = useState<Backend | null>(null);
  const ai = useAiMatte();
  const [loc, setLoc] = useState("en");
  useEffect(() => setLoc(location.pathname.split("/")[1] || "en"), []);
  useUrlState({ mode: { value: mode, set: (v) => (v === "ai" || v === "color") && setMode(v), default: "ai" } });
  const [cached, setCached] = useState(false);
  useEffect(() => {
    if (mode === "ai" && !bk)
      pickBackend().then(async (b) => {
        setBk(b);
        if (await modelCached(b)) setCached(true);
      });
  }, [mode, bk]);

  async function cutOut(force?: Backend) {
    if (!src) return;
    const m = await ai.run(src, force);
    if (m) {
      aiWarm = true;
      setMask(m);
    }
  }
  // New image in AI mode after the model is loaded: cut it out right away.
  useEffect(() => {
    if (mode === "ai" && src && !mask && (aiWarm || cached) && ai.state.phase !== "download" && ai.state.phase !== "run") cutOut();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, src, cached]);

  // A click on a pixel close to the background colour removes that area; any other click picks a new colour.
  const click = (fx: number, fy: number) => {
    if (!src || mode === "ai") return;
    const [r, g, b] = pickColor(src, fx, fy);
    const [kr, kg, kb] = hexToRgb(color);
    const near = Math.sqrt((r - kr) ** 2 + (g - kg) ** 2 + (b - kb) ** 2) < ((tol + soft / 2) / 100) * 441.7;
    if (near && area === "edges") setSeeds((s) => [...s.slice(-49), [fx, fy]]);
    else {
      setColor(rgbToHex(r, g, b));
      setSeeds([]);
    }
  };

  const busy = ai.state.phase === "download" || ai.state.phase === "run";
  const mb = bk ? AI_MB[bk.device] : AI_MB.webgpu;

  return (
    <Studio
      t={t}
      c={c}
      suffix="no-bg"
      sample="product"
      formats={["image/png", "image/webp", "image/jpeg"]}
      deps={[mode, color, tol, soft, area, deco, bg, seeds, mask]}
      onLoad={(s) => (setSrc(s.cv), setSeeds([]), setMask(null), setColor(rgbToHex(...cornerColor(s.cv))))}
      onPointer={(p) => p.type === "down" && click(p.fx, p.fy)}
      draw={(s) =>
        mode === "ai"
          ? mask
            ? onBackground(applyMask(s.cv, mask), newBg ? bg : null)
            : s.cv
          : onBackground(removeColor(s.cv, { color: hexToRgb(color), tol, soft, mode: area, decontaminate: deco, seeds }), newBg ? bg : null)
      }
      below={
        mode === "ai" ? (
          <div className="space-y-2" aria-live="polite">
            {!mask && !busy && (
              <>
                <Button variant="primary" className="gap-1.5" onClick={() => cutOut()} disabled={!src}>
                  <Sparkles size={15} aria-hidden="true" />
                  {aiWarm || cached ? t.aiRun : fmt(t.aiDownloadRun, { mb })}
                </Button>
                <p className="text-xs text-text-tertiary">{fmt(bk?.device === "wasm" ? t.aiNoteCpu : t.aiNoteGpu, { mb })}</p>
              </>
            )}
            {busy && <ProgressBar value={ai.state.phase === "run" ? null : ai.state.progress} label={ai.state.phase === "download" ? fmt(t.aiDownloading, { p: Math.round(ai.state.progress * 100), mb }) : t.aiWorking} />}
            {mask && <p className="text-xs text-text-tertiary">{t.aiDone}</p>}
            {ai.state.phase === "error" && (
              <>
                <ErrorText msg={t.aiFailed} />
                {bk?.device === "webgpu" && (
                  <Button size="sm" variant="secondary" onClick={() => cutOut({ device: "wasm", dtype: "fp32" })}>
                    {fmt(t.aiTryCpu, { mb: AI_MB.wasm })}
                  </Button>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="space-y-1.5 text-xs text-text-tertiary">
            <p>
              {t.pickHint}{" "}
              {seeds.length > 0 && (
                <Button variant="ghost" size="sm" className="ms-1 h-7 px-2 text-xs" onClick={() => setSeeds([])}>
                  {t.resetAreas ?? "Undo area clicks"}
                </Button>
              )}
            </p>
            <p>
              {t.photoHint}{" "}
              <button type="button" className="font-medium text-brand-primary underline-offset-2 hover:underline" onClick={() => setMode("ai")}>
                {t.useAi}
              </button>
              {" · "}
              <a className="font-medium text-brand-primary underline-offset-2 hover:underline" href={`/${loc}/portrait-background-blur/`}>
                {t.photoLink}
              </a>
            </p>
          </div>
        )
      }
      controls={
        <>
          <div className="w-full">
            <span className="label">{t.method}</span>
            <Segmented
              label={t.method}
              value={mode}
              onChange={setMode}
              options={[
                { value: "ai", label: t.modeAi },
                { value: "color", label: t.modeColor },
              ]}
            />
          </div>
          {mode === "color" ? (
            <>
              <ColorField label={t.bgColor} value={color} onChange={setColor} />
              <Grow>
                <Slider label={t.tolerance} value={tol} onChange={setTol} min={0} max={60} showValue formatValue={(v) => `${v}%`} thumbLabel={t.tolerance} />
              </Grow>
              <MoreOptions c={c} className="w-full">
                <Grow>
                  <Slider label={t.softness} value={soft} onChange={setSoft} min={0} max={50} showValue formatValue={(v) => `${v}%`} thumbLabel={t.softness} />
                </Grow>
                <div>
                  <span className="label">{t.area}</span>
                  <Segmented label={t.area} value={area} onChange={setArea} options={[{ value: "edges", label: t.connected }, { value: "all", label: t.everywhere }]} />
                </div>
                <Check label={t.cleanEdges} v={deco} set={setDeco} />
              </MoreOptions>
            </>
          ) : null}
          <Backgrounds value={bg} onChange={setBg} t={t} />
        </>
      }
    />
  );
}
