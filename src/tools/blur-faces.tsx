"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { ClipboardCopy, Download, ImagePlus, ScanSearch, Trash2 } from "@/components/icons";
import { Check, ColorField, ErrorText, FileDrop, MoreOptions, Segmented, Stage, baseName, download, fmt, formatBytes, useUrlState, type ToolProps } from "./kit";
import { fileToCanvas } from "./_vision-sc/source";
import { SAMPLE, sampleFile } from "./_vision-sc/mp";
import { MODEL_MB, detectFaces, hasNativeDetector, newId, type Box, type Engine } from "./_tk-image/faces";
import { grow, redact, type Effect, type Shape } from "./_tk-image/redact";

const ACCEPT = "image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.avif,.bmp";
const PREVIEW_MAX = 1400;
let modelUsed = false;

type Img = { file: File; full: HTMLCanvasElement; prev: HTMLCanvasElement; k: number };
type Draft = { x0: number; y0: number; x1: number; y1: number };

export default function BlurFaces({ t, c }: ToolProps) {
  const [img, setImg] = useState<Img | null>(null);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [effect, setEffect] = useState<Effect>("blur");
  const [shape, setShape] = useState<Shape>("ellipse");
  const [strength, setStrength] = useState(70);
  const [pad, setPad] = useState(20);
  const [color, setColor] = useState("#111111");
  const [thorough, setThorough] = useState(false);
  const [minScore, setMinScore] = useState(50);
  const [showBoxes, setShowBoxes] = useState(true);
  const [state, setState] = useState<"idle" | "finding" | "done">("idle");
  const [engine, setEngine] = useState<Engine | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const view = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);

  useUrlState({
    effect: { value: effect, set: (v) => ["blur", "pixelate", "solid"].includes(v) && setEffect(v as Effect), default: "blur" },
    shape: { value: shape, set: (v) => (v === "rect" || v === "ellipse") && setShape(v), default: "ellipse" },
    strength: { value: strength, set: (v) => setStrength(Math.max(0, Math.min(100, v))), default: 70 },
  });

  const find = useCallback(
    async (im: Img, forceModel = false) => {
      setState("finding");
      setErr(null);
      try {
        // Detect on a copy no larger than 2000 px: plenty for faces, and fast.
        const s = Math.min(1, 2000 / Math.max(im.full.width, im.full.height));
        const cv = s < 1 ? scaled(im.full, s) : im.full;
        const r = await detectFaces(cv, { minScore: minScore / 100, thorough, forceModel });
        if (r.engine === "model") modelUsed = true;
        setEngine(r.engine);
        setBoxes((old) => [...old.filter((b) => b.manual), ...r.boxes.map((b) => ({ ...b, x: b.x / s, y: b.y / s, w: b.w / s, h: b.h / s }))]);
        setSel(null);
        setState("done");
      } catch {
        setErr(t.detectFailed);
        setState("idle");
      }
    },
    [minScore, thorough, t.detectFailed],
  );

  async function open(f: File) {
    setErr(null);
    try {
      const full = await fileToCanvas(f, 8000);
      const k = Math.min(1, PREVIEW_MAX / Math.max(full.width, full.height));
      const im = { file: f, full, prev: k < 1 ? scaled(full, k) : full, k };
      setImg(im);
      setBoxes([]);
      setSel(null);
      setEngine(null);
      setState("idle");
      // Find faces straight away when it costs no download (built-in detector, or the model is already loaded).
      if (hasNativeDetector() || modelUsed) find(im);
    } catch {
      setErr(t.badImage);
    }
  }

  const opts = useMemo(() => ({ effect, shape, strength, pad, color }), [effect, shape, strength, pad, color]);

  // Live preview.
  useEffect(() => {
    if (!img || !view.current) return;
    const out = redact(img.prev, boxes, opts, img.k);
    const v = view.current;
    v.width = out.width;
    v.height = out.height;
    v.getContext("2d")!.drawImage(out, 0, 0);
  }, [img, boxes, opts]);

  // Delete removes the selected box.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (sel == null || !(e.key === "Delete" || e.key === "Backspace")) return;
      if ((e.target as HTMLElement)?.closest("input,textarea,[contenteditable]")) return;
      e.preventDefault();
      setBoxes((l) => l.filter((b) => b.id !== sel));
      setSel(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel]);

  if (!img)
    return (
      <div className="space-y-3">
        <FileDrop c={c} accept={ACCEPT} onFiles={(f) => open(f[0])} hint={t.dropHint} sample={() => sampleFile(SAMPLE.person, "sample-person.jpg")} sampleLabel={c.trySample} />
        <ErrorText msg={err} />
      </div>
    );

  const W = img.full.width,
    H = img.full.height;
  // Pointer position in image pixels.
  const pos = (e: React.PointerEvent) => {
    const r = stage.current!.getBoundingClientRect();
    return { x: Math.max(0, Math.min(W, ((e.clientX - r.left) / r.width) * W)), y: Math.max(0, Math.min(H, ((e.clientY - r.top) / r.height) * H)) };
  };
  const pct = (b: { x: number; y: number; w: number; h: number }) => ({ left: `${(b.x / W) * 100}%`, top: `${(b.y / H) * 100}%`, width: `${(b.w / W) * 100}%`, height: `${(b.h / H) * 100}%` });
  const on = boxes.filter((b) => b.on).length;
  const outType = ["image/jpeg", "image/png", "image/webp"].includes(img.file.type) ? img.file.type : "image/png";
  const outName = `${baseName(img.file.name)}-faces-hidden.${outType === "image/jpeg" ? "jpg" : outType === "image/webp" ? "webp" : "png"}`;
  const render = () => new Promise<Blob>((res, rej) => redact(img.full, boxes, opts).toBlob((b) => (b ? res(b) : rej(new Error("encode"))), outType, 0.92));

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="panel space-y-3 lg:sticky lg:top-20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 text-sm">
              <div className="truncate font-medium text-text-primary" dir="auto">
                {img.file.name}
              </div>
              <div className="text-xs text-text-secondary tabular-nums" dir="ltr">
                {W}×{H} · {formatBytes(img.file.size)}
              </div>
            </div>
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setImg(null)}>
              <ImagePlus size={15} aria-hidden="true" />
              {c.change}
            </Button>
          </div>
          <Stage padded={false} checker={false}>
            <div
              ref={stage}
              className="relative max-w-full touch-none select-none"
              style={{ cursor: "crosshair" }}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                const p = pos(e);
                e.currentTarget.setPointerCapture(e.pointerId);
                setSel(null);
                setDraft({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
              }}
              onPointerMove={(e) => draft && setDraft({ ...draft, x1: pos(e).x, y1: pos(e).y })}
              onPointerUp={() => {
                if (!draft) return;
                const b = { x: Math.min(draft.x0, draft.x1), y: Math.min(draft.y0, draft.y1), w: Math.abs(draft.x1 - draft.x0), h: Math.abs(draft.y1 - draft.y0) };
                setDraft(null);
                // Manual boxes cover exactly what was drawn (no padding added, see grow()).
                if (b.w * img.k > 6 && b.h * img.k > 6) {
                  const nb: Box = { id: newId(), ...b, score: 1, on: true, manual: true };
                  setBoxes((l) => [...l, nb]);
                  setSel(nb.id);
                }
              }}
            >
              <canvas ref={view} className="block h-auto max-h-[70vh] w-auto max-w-full" aria-label={t.previewLabel} />
              {showBoxes &&
                boxes.map((b, i) => (
                  <button
                    key={b.id}
                    type="button"
                    aria-pressed={b.on}
                    aria-label={fmt(b.on ? t.faceOn : t.faceOff, { n: i + 1 })}
                    title={b.on ? t.clickToSkip : t.clickToHide}
                    className={`absolute border-2 ${shape === "ellipse" ? "rounded-[50%]" : "rounded-sm"} ${b.on ? "border-white/90 shadow-[0_0_0_1px_rgba(0,0,0,.5)]" : "border-dashed border-white/70 bg-black/10"} ${sel === b.id ? "outline outline-2 outline-offset-2 outline-brand-primary" : ""}`}
                    style={pct(grow(b, pad))}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (sel === b.id) setBoxes((l) => l.map((x) => (x.id === b.id ? { ...x, on: !x.on } : x)));
                      setSel(b.id);
                    }}
                  />
                ))}
              {draft && <div className="pointer-events-none absolute border-2 border-dashed border-white shadow-[0_0_0_1px_rgba(0,0,0,.5)]" style={pct({ x: Math.min(draft.x0, draft.x1), y: Math.min(draft.y0, draft.y1), w: Math.abs(draft.x1 - draft.x0), h: Math.abs(draft.y1 - draft.y0) })} />}
            </div>
          </Stage>
          <p className="text-xs text-text-tertiary">{t.editHint}</p>
        </div>

        <div className="space-y-4">
          <div className="panel space-y-3" aria-live="polite">
            {state === "finding" ? (
              <p className="text-sm text-text-secondary">{engine === "native" || hasNativeDetector() ? t.findingNative : fmt(t.findingModel, { mb: MODEL_MB })}</p>
            ) : state === "done" ? (
              <p className="text-sm text-text-primary">
                {boxes.length ? fmt(t.found, { n: boxes.filter((b) => !b.manual).length, on }) : t.noneFound}
                <span className="mt-1 block text-xs text-text-tertiary">{engine === "native" ? t.engineNative : t.engineModel}</span>
              </p>
            ) : (
              <p className="text-xs text-text-tertiary">{fmt(t.modelNote, { mb: MODEL_MB })}</p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant={state === "done" ? "secondary" : "primary"} size="sm" className="gap-1.5" isLoading={state === "finding"} onClick={() => find(img)}>
                <ScanSearch size={15} aria-hidden="true" />
                {state === "done" ? t.findAgain : t.findFaces}
              </Button>
              {engine === "native" && state === "done" && (
                <Button variant="ghost" size="sm" onClick={() => find(img, true)}>
                  {fmt(t.useModel, { mb: MODEL_MB })}
                </Button>
              )}
              {sel != null && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => {
                    setBoxes((l) => l.filter((b) => b.id !== sel));
                    setSel(null);
                  }}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  {t.deleteBox}
                </Button>
              )}
              {boxes.length > 0 && (
                <Button variant="ghost" size="sm" onClick={() => (setBoxes([]), setSel(null))}>
                  {t.clearBoxes}
                </Button>
              )}
            </div>
            <Check label={t.smallFaces} v={thorough} set={setThorough} />
            <ErrorText msg={err} />
          </div>

          <div className="panel space-y-4">
            <div>
              <span className="label">{t.effect}</span>
              <Segmented
                label={t.effect}
                value={effect}
                onChange={setEffect}
                options={[
                  { value: "blur", label: t.blur },
                  { value: "pixelate", label: t.pixelate },
                  { value: "solid", label: t.solid },
                ]}
              />
            </div>
            {effect !== "solid" ? (
              <Slider label={t.strength} value={strength} onChange={setStrength} min={0} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.strength} />
            ) : (
              <ColorField label={t.color} value={color} onChange={setColor} />
            )}
            <div>
              <span className="label">{t.shape}</span>
              <Segmented
                label={t.shape}
                value={shape}
                onChange={setShape}
                options={[
                  { value: "ellipse", label: t.oval },
                  { value: "rect", label: t.rect },
                ]}
              />
            </div>
            <MoreOptions c={c}>
              <Slider label={t.padding} value={pad} onChange={setPad} min={0} max={60} showValue formatValue={(v) => `${v}%`} thumbLabel={t.padding} />
              <Slider label={t.confidence} value={minScore} onChange={setMinScore} min={20} max={90} step={5} showValue formatValue={(v) => `${v}%`} thumbLabel={t.confidence} />
              <Check label={t.showBoxes} v={showBoxes} set={setShowBoxes} />
            </MoreOptions>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              className="gap-1.5"
              isLoading={saving}
              disabled={!on}
              onClick={async () => {
                setSaving(true);
                try {
                  download(await render(), outName);
                } catch {
                  setErr(c.error);
                }
                setSaving(false);
              }}
            >
              <Download size={15} aria-hidden="true" />
              {c.download}
            </Button>
            <Button
              variant="secondary"
              className="gap-1.5"
              disabled={!on}
              onClick={async () => {
                try {
                  const png = await new Promise<Blob>((res, rej) => redact(img.full, boxes, opts).toBlob((b) => (b ? res(b) : rej(new Error())), "image/png"));
                  await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
                } catch {
                  setErr(t.noClipboard);
                }
              }}
            >
              <ClipboardCopy size={15} aria-hidden="true" />
              {t.copyImage}
            </Button>
          </div>
          {!on && state === "done" && <p className="text-xs text-text-tertiary">{t.nothingToSave}</p>}
        </div>
      </div>
    </div>
  );
}

function scaled(src: HTMLCanvasElement, s: number) {
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(src.width * s));
  cv.height = Math.max(1, Math.round(src.height * s));
  const x = cv.getContext("2d")!;
  x.imageSmoothingQuality = "high";
  x.drawImage(src, 0, 0, cv.width, cv.height);
  return cv;
}
