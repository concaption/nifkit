"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { ArrowDown, ArrowUp, Archive, Download, ImagePlus, Trash2 } from "@/components/icons";
import { Check, Controls, ErrorText, FileDrop, MoreOptions, baseName, download, fmt, type ToolProps, useRecordFiles } from "./kit";
import { CHECKER, IMG_ACCEPT } from "./_mockups/Shell";
import { Chips, Range, Swatches } from "./_mockups/ui";
import { encodePng, loadImage } from "./_mockups/canvas";
import { sampleFile } from "./_mockups/sample";
import { PRESETS, renderSlide, type Slide, type SlideOpts } from "./_mockups/appstore";

const BGS = [
  { value: "#4f46e5,#7c3aed", label: "#4f46e5 #7c3aed", css: "linear-gradient(135deg,#4f46e5,#7c3aed)" },
  { value: "#0ea5e9,#22d3ee", label: "#0ea5e9 #22d3ee", css: "linear-gradient(135deg,#0ea5e9,#22d3ee)" },
  { value: "#f97316,#ef4444", label: "#f97316 #ef4444", css: "linear-gradient(135deg,#f97316,#ef4444)" },
  { value: "#10b981,#065f46", label: "#10b981 #065f46", css: "linear-gradient(135deg,#10b981,#065f46)" },
  { value: "#111827", label: "#111827" },
  { value: "#f5f5f4", label: "#f5f5f4" },
];
const PREVIEW_H = 460;

function Preview({ slide, o, label, dir }: { slide: Slide; o: SlideOpts; label: string; dir: "ltr" | "rtl" }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const id = setTimeout(() => {
      const v = ref.current;
      if (!v) return;
      const out = renderSlide(slide, o, Math.min(1, (PREVIEW_H * 2) / o.h), dir);
      v.width = out.width;
      v.height = out.height;
      v.getContext("2d")!.drawImage(out, 0, 0);
    }, 40);
    return () => clearTimeout(id);
  }, [slide, o, dir]);
  return <canvas ref={ref} role="img" aria-label={label} className="block h-auto w-full rounded-md border border-border" style={CHECKER} />;
}

let nextId = 1;

export default function AppStoreScreenshotGenerator({ t, c }: ToolProps) {
  const [slides, setSlides] = useState<Slide[]>([]);
  const [presetId, setPresetId] = useState("ios69");
  const [landscape, setLandscape] = useState(false);
  const [device, setDevice] = useState<SlideOpts["device"]>("phone");
  const [bg, setBg] = useState("#4f46e5,#7c3aed");
  const [textColor, setTextColor] = useState("#ffffff");
  const [position, setPosition] = useState<SlideOpts["position"]>("top");
  const [fontSize, setFontSize] = useState(7.5);
  const [bleed, setBleed] = useState(true);
  const [frameColor, setFrameColor] = useState("#1c1c1e");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  // FileDrop restores after a reload; "Add screens" only records.
  const record = useRecordFiles();
  const [dir, setDir] = useState<"ltr" | "rtl">("ltr");
  useEffect(() => setDir(document.documentElement.dir === "rtl" ? "rtl" : "ltr"), []);

  const preset = PRESETS.find((p) => p.id === presetId)!;
  const [w, h] = landscape ? [preset.h, preset.w] : [preset.w, preset.h];
  const [c1, c2] = bg.includes(",") ? bg.split(",") : [bg, bg];
  const o = useMemo<SlideOpts>(() => ({ w, h, device, bgMode: c1 === c2 ? "solid" : "gradient", c1, c2, textColor, position, fontSize, bleed, frameColor }), [w, h, device, c1, c2, textColor, position, fontSize, bleed, frameColor]);

  const add = async (files: File[]) => {
    setErr(null);
    const added: Slide[] = [];
    for (const f of files) {
      try {
        added.push({ id: nextId++, img: await loadImage(f), name: f.name, caption: "", subtitle: "" });
      } catch {
        setErr(t.badImage);
      }
    }
    setSlides((cur) => [...cur, ...added]);
  };
  const loadSample = async () => {
    const f = await sampleFile("phone");
    const img = await loadImage(f);
    setSlides([
      { id: nextId++, img, name: f.name, caption: t.sampleCaption1, subtitle: t.sampleSub1 },
      { id: nextId++, img, name: f.name, caption: t.sampleCaption2, subtitle: t.sampleSub2 },
    ]);
    return [];
  };
  const patch = (id: number, p: Partial<Slide>) => setSlides((cur) => cur.map((s) => (s.id === id ? { ...s, ...p } : s)));
  const move = (i: number, d: number) =>
    setSlides((cur) => {
      const n = [...cur];
      const j = i + d;
      if (j < 0 || j >= n.length) return cur;
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  const fileName = (i: number, sl: Slide) => `${String(i + 1).padStart(2, "0")}-${baseName(sl.name)}-${w}x${h}.png`;

  const saveOne = async (i: number) => {
    setErr(null);
    try {
      download(await encodePng(renderSlide(slides[i], o, 1, dir)), fileName(i, slides[i]));
    } catch {
      setErr(t.tooBig);
    }
  };
  const saveAll = async () => {
    setBusy(true);
    setErr(null);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      for (let i = 0; i < slides.length; i++) {
        await new Promise((r) => setTimeout(r, 10));
        zip.file(fileName(i, slides[i]), await encodePng(renderSlide(slides[i], o, 1, dir)));
      }
      download(await zip.generateAsync({ type: "blob" }), `screenshots-${presetId}-${w}x${h}.zip`);
    } catch {
      setErr(t.tooBig);
    }
    setBusy(false);
  };

  if (!slides.length)
    return (
      <div className="space-y-4">
        <FileDrop c={c} accept={IMG_ACCEPT} multiple onFiles={add} sample={loadSample} sampleLabel={t.sample} hint={t.screenshotsHint} />
        <ErrorText msg={err} />
      </div>
    );

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="panel space-y-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {slides.map((sl, i) => (
              <div key={sl.id} className="space-y-2">
                <Preview slide={sl} o={o} dir={dir} label={fmt(t.slideN, { n: i + 1 })} />
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs text-text-secondary tabular-nums">{fmt(t.slideN, { n: i + 1 })}</span>
                  <div className="flex gap-0.5">
                    <IconButton size="sm" label={t.moveUp} disabled={i === 0} onClick={() => move(i, -1)}>
                      <ArrowUp size={14} />
                    </IconButton>
                    <IconButton size="sm" label={t.moveDown} disabled={i === slides.length - 1} onClick={() => move(i, 1)}>
                      <ArrowDown size={14} />
                    </IconButton>
                    <IconButton size="sm" label={t.downloadPng} onClick={() => saveOne(i)}>
                      <Download size={14} />
                    </IconButton>
                    <IconButton size="sm" label={c.remove} onClick={() => setSlides((cur) => cur.filter((x) => x.id !== sl.id))}>
                      <Trash2 size={14} />
                    </IconButton>
                  </div>
                </div>
                <Input aria-label={fmt(t.captionFor, { n: i + 1 })} placeholder={t.caption} value={sl.caption} onChange={(e) => patch(sl.id, { caption: e.target.value })} />
                <Input aria-label={fmt(t.subtitleFor, { n: i + 1 })} placeholder={t.subtitle} value={sl.subtitle} onChange={(e) => patch(sl.id, { subtitle: e.target.value })} />
              </div>
            ))}
          </div>
          <p className="text-xs text-text-secondary tabular-nums" dir="ltr">
            {fmt(t.exactSize, { w, h, n: slides.length })}
          </p>
        </div>
        <div className="space-y-4">
          <Controls>
            <Select
              label={t.preset}
              value={presetId}
              onChange={(v) => {
                setPresetId(v);
                const p = PRESETS.find((x) => x.id === v)!;
                setDevice((d) => (d === "none" ? d : p.device));
              }}
              containerClassName="w-full"
              options={PRESETS.map((p) => ({ value: p.id, label: t[`preset_${p.id}`], description: `${p.w} × ${p.h}` }))}
            />
            <Check label={t.landscape} v={landscape} set={setLandscape} />
            <Chips label={t.deviceFrame} value={device} onChange={setDevice} options={[{ value: "phone", label: t.phone }, { value: "tablet", label: t.tablet }, { value: "none", label: t.noFrame }]} />
            <Swatches label={t.background} value={bg} onChange={setBg} colors={BGS} />
            <Chips label={t.captionPosition} value={position} onChange={setPosition} options={[{ value: "top", label: t.top }, { value: "bottom", label: t.bottom }]} />
            <MoreOptions c={c} className="w-full">
              <Range label={t.fontSize} value={fontSize} onChange={setFontSize} min={4} max={11} step={0.5} unit="%" />
              <Swatches label={t.textColor} value={textColor} onChange={setTextColor} colors={[{ value: "#ffffff", label: t.white }, { value: "#111827", label: t.black }]} />
              <Swatches label={t.frameColor} value={frameColor} onChange={setFrameColor} colors={[{ value: "#1c1c1e", label: t.black }, { value: "#e3e4e5", label: t.silver }, { value: "#f4e8ce", label: t.gold }]} />
              <Check label={t.bleed} v={bleed} set={setBleed} />
            </MoreOptions>
          </Controls>
          <Controls>
            <div className="flex w-full flex-wrap gap-2">
              <Button variant="primary" className="flex-1 gap-1.5" isLoading={busy} onClick={saveAll}>
                <Archive size={15} aria-hidden="true" />
                {t.downloadZip}
              </Button>
              <Button variant="secondary" className="gap-1.5" onClick={() => picker.current?.click()}>
                <ImagePlus size={15} aria-hidden="true" />
                {t.addScreens}
              </Button>
              <input ref={picker} type="file" accept={IMG_ACCEPT} multiple hidden onChange={(e) => (add(record(e.target.files)), (e.target.value = ""))} />
            </div>
          </Controls>
        </div>
      </div>
      <ErrorText msg={err} />
    </div>
  );
}
