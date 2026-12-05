"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, ErrorText, FileResult, Panel, Segmented, fmt, type ToolProps } from "./kit";
import { closeBitmap, dims, encode, openBitmap, samplePortrait } from "./_image-3/img";
import { PAPERS, PRESETS, XF0, mmToPx, printSheet, renderFrame, replaceBackground, type Preset, type Xf } from "./_image-3/passport";
import { Chips, ImageDrop } from "./_image-3/ui";

type Bg = "keep" | "#ffffff" | "#eeeeee" | "#dfeaf5";
type Src = { file: File; bmp: ImageBitmap | HTMLImageElement; w: number; h: number };

export default function PassportPhotoMaker({ t, c }: ToolProps) {
  const [src, setSrc] = useState<Src | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [presetId, setPresetId] = useState("us");
  const [custom, setCustom] = useState<Preset>({ id: "custom", w: 35, h: 45, headMin: 32, headMax: 36, top: 4 });
  const [xf, setXf] = useState<Xf>(XF0);
  const [bg, setBg] = useState<Bg>("keep");
  const [tol, setTol] = useState(40);
  const [guides, setGuides] = useState(true);
  const [dpi, setDpi] = useState<"300" | "600">("300");
  const [paperId, setPaperId] = useState("4x6");
  const [copies, setCopies] = useState<number | null>(null);
  const [cut, setCut] = useState(true);
  const [out, setOut] = useState<{ blob: Blob; name: string; label: string } | null>(null);
  const [busy, setBusy] = useState<"photo" | "sheet" | null>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; xf: Xf } | null>(null);

  // Wheel zoom needs a non-passive listener so the page does not scroll at the same time.
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const h = (e: WheelEvent) => {
      e.preventDefault();
      setXf((x) => ({ ...x, zoom: Math.min(6, Math.max(0.5, x.zoom * (e.deltaY < 0 ? 1.05 : 1 / 1.05))) }));
    };
    el.addEventListener("wheel", h, { passive: false });
    return () => el.removeEventListener("wheel", h);
  }, [src]);

  const preset = presetId === "custom" ? custom : PRESETS.find((p) => p.id === presetId)!;
  useEffect(() => () => closeBitmap(src?.bmp), [src]);
  useEffect(() => setOut(null), [src, presetId, custom, xf, bg, tol, dpi, paperId, copies, cut]);

  async function load(files: File[]) {
    const f = files[0];
    if (!f) return;
    setErr(null);
    try {
      const bmp = await openBitmap(f);
      const { w, h } = dims(bmp);
      setSrc({ file: f, bmp, w, h });
      setXf(XF0);
    } catch {
      setErr(t.badImage);
    }
  }

  // Preview: same renderer at screen size.
  const PW = 360;
  const PH = Math.round((PW * preset.h) / preset.w);
  useEffect(() => {
    const cv = preview.current;
    if (!cv || !src) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(PW * dpr),
      H = Math.round(PH * dpr);
    const r = renderFrame(src.bmp, src.w, src.h, W, H, xf);
    if (bg !== "keep") replaceBackground(r, bg, tol);
    cv.width = W;
    cv.height = H;
    cv.getContext("2d")!.drawImage(r, 0, 0);
  }, [src, xf, bg, tol, PH]);

  function renderFull() {
    const d = +dpi;
    const W = mmToPx(preset.w, d),
      H = mmToPx(preset.h, d);
    const r = renderFrame(src!.bmp, src!.w, src!.h, W, H, xf);
    if (bg !== "keep") replaceBackground(r, bg, tol);
    return r;
  }
  const base = src ? src.file.name.replace(/\.[^.]+$/, "") : "photo";
  const sizeLabel = `${preset.w}×${preset.h} mm`;

  async function savePhoto() {
    setBusy("photo");
    await new Promise((r) => setTimeout(r, 0));
    const r = renderFull();
    const blob = await encode(r, "image/jpeg", 0.95);
    setOut({ blob, name: `${base}-passport-${preset.w}x${preset.h}mm.jpg`, label: `${r.width}×${r.height} px · ${dpi} dpi` });
    setBusy(null);
  }
  async function saveSheet() {
    setBusy("sheet");
    await new Promise((r) => setTimeout(r, 0));
    const paper = PAPERS.find((p) => p.id === paperId)!;
    const { sheet, count } = printSheet(renderFull(), paper, +dpi, copies ?? 0, cut);
    const blob = await encode(sheet, "image/jpeg", 0.95);
    setOut({ blob, name: `${base}-passport-sheet-${paper.id}.jpg`, label: fmt(t.sheetInfo, { n: count, paper: t["paper_" + paper.id] }) });
    setBusy(null);
  }

  const maxCopies = useMemo(() => {
    const paper = PAPERS.find((p) => p.id === paperId)!;
    const d = +dpi;
    const pw = mmToPx(preset.w, d),
      ph = mmToPx(preset.h, d);
    const gap = Math.round(0.08 * d),
      m = Math.round(0.15 * d);
    const fit = (W: number, H: number) => Math.floor((W - 2 * m + gap) / (pw + gap)) * Math.floor((H - 2 * m + gap) / (ph + gap));
    return Math.max(fit(paper.w * d, paper.h * d), fit(paper.h * d, paper.w * d));
  }, [paperId, dpi, preset.w, preset.h]);

  if (!src)
    return (
      <div className="space-y-4">
        <PresetPicker t={t} value={presetId} onChange={setPresetId} />
        <ImageDrop c={c} t={t} onFiles={load} sample={async () => [await samplePortrait()]} />
        <ErrorText msg={err} />
        <p className="text-xs text-text-tertiary">{t.disclaimer}</p>
      </div>
    );

  // Guide positions as fractions of the frame height.
  const crown = preset.top / preset.h;
  const chinMin = (preset.top + preset.headMin) / preset.h;
  const chinMax = (preset.top + preset.headMax) / preset.h;
  const headMid = (preset.headMin + preset.headMax) / 2 / preset.h;

  return (
    <div className="space-y-4">
      <Controls>
        <PresetPicker t={t} value={presetId} onChange={setPresetId} />
        {presetId === "custom" && (
          <>
            {(["w", "h", "headMin", "headMax", "top"] as const).map((k) => (
              <div key={k} className="w-32">
                <NumberField label={t["c_" + k]} value={custom[k]} onChange={(v) => v != null && setCustom((p) => ({ ...p, [k]: v }))} min={k === "top" ? 0 : 5} max={200} step={0.5} suffix="mm" />
              </div>
            ))}
          </>
        )}
      </Controls>
      <div className="grid items-start gap-4 lg:grid-cols-[auto_minmax(0,1fr)]">
        <div className="mx-auto space-y-2">
          <div
            ref={frame}
            className="relative cursor-grab touch-none overflow-hidden rounded-md border border-border shadow-card active:cursor-grabbing"
            style={{ width: PW, maxWidth: "calc(100vw - 48px)", aspectRatio: `${preset.w} / ${preset.h}` }}
            dir="ltr"
            onPointerDown={(e) => {
              drag.current = { x: e.clientX, y: e.clientY, xf };
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              const r = frame.current?.getBoundingClientRect();
              if (!d || !r) return;
              setXf({ ...d.xf, dx: d.xf.dx + (e.clientX - d.x) / r.width, dy: d.xf.dy + (e.clientY - d.y) / r.height });
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            role="img"
            aria-label={t.frameLabel}
          >
            <canvas ref={preview} className="block h-full w-full" />
            {guides && (
              <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <rect x="0" y={chinMin * 100} width="100" height={(chinMax - chinMin) * 100} fill="rgba(34,197,94,0.18)" />
                <line x1="0" x2="100" y1={crown * 100} y2={crown * 100} stroke="#16a34a" strokeWidth="0.6" vectorEffect="non-scaling-stroke" strokeDasharray="4 3" />
                <line x1="0" x2="100" y1={chinMin * 100} y2={chinMin * 100} stroke="#16a34a" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                <line x1="0" x2="100" y1={chinMax * 100} y2={chinMax * 100} stroke="#16a34a" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                <line x1="50" x2="50" y1="0" y2="100" stroke="rgba(22,163,74,0.6)" strokeWidth="1" vectorEffect="non-scaling-stroke" strokeDasharray="3 4" />
                <ellipse cx="50" cy={(crown + headMid / 2) * 100} rx={((headMid * preset.h * 0.72) / preset.w) * 50} ry={(headMid / 2) * 100} fill="none" stroke="#16a34a" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              </svg>
            )}
          </div>
          <p className="max-w-[360px] text-xs text-text-tertiary">{t.guideHint}</p>
        </div>
        <div className="min-w-0 space-y-4">
          <Panel className="space-y-3">
            <Slider label={t.zoom} value={Math.round(xf.zoom * 100)} onChange={(v) => setXf((x) => ({ ...x, zoom: v / 100 }))} min={50} max={600} showValue formatValue={(v) => `${v}%`} thumbLabel={t.zoom} />
            <Slider label={t.rotate} value={xf.rot} onChange={(v) => setXf((x) => ({ ...x, rot: v }))} min={-20} max={20} step={0.5} showValue formatValue={(v) => `${v}°`} thumbLabel={t.rotate} />
            <div className="flex flex-wrap items-center gap-3">
              <Check label={t.showGuides} v={guides} set={setGuides} />
              <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => setXf(XF0)}>
                <RotateCcw size={14} aria-hidden="true" />
                {t.resetPos}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setSrc(null)}>
                {c.change}
              </Button>
            </div>
          </Panel>
          <Panel className="space-y-3">
            <Chips
              label={t.background}
              showLabel
              value={bg}
              onChange={setBg}
              options={[
                { value: "keep", label: t.bgKeep },
                { value: "#ffffff", label: t.bgWhite },
                { value: "#eeeeee", label: t.bgGrey },
                { value: "#dfeaf5", label: t.bgBlue },
              ]}
            />
            {bg !== "keep" && <Slider label={t.tolerance} value={tol} onChange={setTol} min={10} max={90} showValue thumbLabel={t.tolerance} />}
            <p className="text-xs text-text-tertiary">{t.bgNote}</p>
          </Panel>
          <Panel className="space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              <Segmented
                label={t.resolution}
                showLabel
                value={dpi}
                onChange={setDpi}
                options={[
                  { value: "300", label: "300 dpi" },
                  { value: "600", label: "600 dpi" },
                ]}
              />
              <Button variant="primary" isLoading={busy === "photo"} onClick={savePhoto}>
                {fmt(t.savePhoto, { size: sizeLabel })}
              </Button>
            </div>
            <div className="flex flex-wrap items-end gap-3 border-t border-border pt-3">
              <Select label={t.paper} value={paperId} onChange={setPaperId} containerClassName="w-48" options={PAPERS.map((p) => ({ value: p.id, label: t["paper_" + p.id] }))} />
              <div className="w-32">
                <NumberField label={t.copies} value={copies} onChange={setCopies} min={1} max={maxCopies} allowEmpty placeholder={String(maxCopies)} />
              </div>
              <Check label={t.cutLines} v={cut} set={setCut} />
              <Button variant="secondary" isLoading={busy === "sheet"} onClick={saveSheet}>
                {t.saveSheet}
              </Button>
            </div>
            <p className="text-xs text-text-tertiary">{fmt(t.sheetHint, { n: maxCopies })}</p>
          </Panel>
          {out && <FileResult c={c} blob={out.blob} filename={out.name} extra={<span className="text-[13px] text-text-secondary tabular-nums">{out.label}</span>} />}
          <p className="text-xs text-text-tertiary">{t.disclaimer}</p>
        </div>
      </div>
    </div>
  );
}

function PresetPicker({ t, value, onChange }: { t: Record<string, string>; value: string; onChange: (v: string) => void }) {
  return (
    <Select
      label={t.document}
      value={value}
      onChange={onChange}
      searchable
      containerClassName="w-full sm:w-80"
      options={[
        ...PRESETS.map((p) => ({ value: p.id, label: `${t["p_" + p.id]} (${p.w === 51 && p.h === 51 ? "2×2 in" : `${p.w}×${p.h} mm`})` })),
        { value: "custom", label: t.p_custom },
      ]}
    />
  );
}
