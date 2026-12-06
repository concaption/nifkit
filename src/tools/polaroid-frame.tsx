"use client";
// Polaroid frame, on the design-kit inspector (2026-12-06, design-adopt): EditorLayout with the FileDrop surface and a
// scrolling grid of framed photos (per-photo caption, download, remove), frame styles as a gallery rendered from the
// user's first photo (or a sample), ValueSlider / ChipGrid / HexField settings, undo/redo, URL state, Export section.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Shuffle, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Check, ChipGrid, EditorLayout, FileDrop, HexField, InspectorSection, PresetGallery, ToolbarButton, download, useUndo, useUrlState, ValueSlider, type ToolProps } from "./kit";
import { closeBitmap, dims, encode, isImageFile, makeCanvas, openBitmap, outName, sampleLandscape, zipBlobs } from "./_image-3/img";
import { useObjectUrl } from "./_image-3/ui";
import { EditToolbar } from "./_image/editor";

type Style = "classic" | "wide" | "mini" | "original";
type Font = "hand" | "marker" | "sans" | "serif" | "mono";
type Opts = { style: Style; frame: string; font: Font; textColor: string; textSize: number; tilt: number; shadow: boolean; vintage: boolean; transparent: boolean; bg: string };
type Item = { id: number; file: File; bmp: ImageBitmap | HTMLImageElement; caption: string; jitter: number };

const FONTS: Record<Font, string> = {
  hand: "'Segoe Print','Bradley Hand','Comic Sans MS','Chalkboard SE',cursive",
  marker: "'Marker Felt','Segoe Script','Comic Sans MS',cursive",
  sans: "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif",
  serif: "Georgia,'Times New Roman',serif",
  mono: "'Courier New',Courier,monospace",
};

// Card and photo window in card units (instant film proportions).
function layout(style: Style, aspect: number) {
  if (style === "classic") return { cw: 88, ch: 107, px: 4.5, py: 7, pw: 79, ph: 79 };
  if (style === "wide") return { cw: 108, ch: 86, px: 4.5, py: 6, pw: 99, ph: 62 };
  if (style === "mini") return { cw: 54, ch: 86, px: 4, py: 6, pw: 46, ph: 62 };
  const pw = 100,
    ph = 100 / aspect;
  return { cw: pw + 12, ch: ph + 6 + 26, px: 6, py: 6, pw, ph };
}

let nextId = 1;

function renderPolaroid(src: ImageBitmap | HTMLImageElement, caption: string, o: Opts, angle: number, cardW: number) {
  const { w: sw, h: sh } = dims(src);
  const L = layout(o.style, sw / sh);
  const u = cardW / L.cw;
  const CW = Math.round(L.cw * u),
    CH = Math.round(L.ch * u);
  // Card
  const card = makeCanvas(CW, CH);
  const g = card.getContext("2d")!;
  g.fillStyle = o.frame;
  g.fillRect(0, 0, CW, CH);
  // Very light paper texture so the frame does not look flat.
  const grad = g.createLinearGradient(0, 0, CW, CH);
  grad.addColorStop(0, "rgba(255,255,255,0.06)");
  grad.addColorStop(1, "rgba(0,0,0,0.05)");
  g.fillStyle = grad;
  g.fillRect(0, 0, CW, CH);
  const px = L.px * u,
    py = L.py * u,
    pw = L.pw * u,
    ph = L.ph * u;
  g.save();
  g.beginPath();
  g.rect(px, py, pw, ph);
  g.clip();
  const k = Math.max(pw / sw, ph / sh);
  if (o.vintage) g.filter = "sepia(0.25) saturate(0.85) contrast(0.92) brightness(1.06)";
  g.imageSmoothingQuality = "high";
  g.drawImage(src, px + (pw - sw * k) / 2, py + (ph - sh * k) / 2, sw * k, sh * k);
  g.filter = "none";
  if (o.vintage) {
    const v = g.createRadialGradient(px + pw / 2, py + ph / 2, Math.min(pw, ph) * 0.3, px + pw / 2, py + ph / 2, Math.max(pw, ph) * 0.75);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, "rgba(40,20,0,0.28)");
    g.fillStyle = v;
    g.fillRect(px, py, pw, ph);
  }
  // Inner edge so the print sits "in" the card.
  g.strokeStyle = "rgba(0,0,0,0.12)";
  g.lineWidth = Math.max(1, u * 0.25);
  g.strokeRect(px, py, pw, ph);
  g.restore();
  if (caption.trim()) {
    const areaTop = py + ph;
    const areaH = CH - areaTop;
    let size = Math.min(areaH * 0.42, u * o.textSize);
    g.fillStyle = o.textColor;
    g.textAlign = "center";
    g.textBaseline = "middle";
    const font = (s: number) => `${s}px ${FONTS[o.font]}`;
    g.font = font(size);
    while (size > 6 && g.measureText(caption).width > CW - 2 * px) {
      size *= 0.92;
      g.font = font(size);
    }
    g.direction = "inherit";
    g.fillText(caption, CW / 2, areaTop + areaH / 2);
  }
  if (!angle && !o.shadow && o.transparent) return card;
  // Rotate onto a page with room for the shadow.
  const rad = (angle * Math.PI) / 180;
  const bw = Math.abs(CW * Math.cos(rad)) + Math.abs(CH * Math.sin(rad));
  const bh = Math.abs(CW * Math.sin(rad)) + Math.abs(CH * Math.cos(rad));
  const pad = o.shadow ? Math.round(CW * 0.08) : Math.round(CW * 0.02);
  const out = makeCanvas(bw + 2 * pad, bh + 2 * pad);
  const q = out.getContext("2d")!;
  if (!o.transparent) {
    q.fillStyle = o.bg;
    q.fillRect(0, 0, out.width, out.height);
  }
  q.translate(out.width / 2, out.height / 2);
  q.rotate(rad);
  if (o.shadow) {
    q.shadowColor = "rgba(0,0,0,0.35)";
    q.shadowBlur = CW * 0.04;
    q.shadowOffsetX = CW * 0.012;
    q.shadowOffsetY = CW * 0.02;
  }
  q.imageSmoothingQuality = "high";
  q.drawImage(card, -CW / 2, -CH / 2);
  return out;
}

function Preview({ item, o, angle, label }: { item: Item; o: Opts; angle: number; label: string }) {
  const [blob, setBlob] = useState<Blob | null>(null);
  useEffect(() => {
    let live = true;
    const id = setTimeout(() => {
      renderPolaroid(item.bmp, item.caption, o, angle, 520).toBlob((b) => live && setBlob(b), "image/png");
    }, 80);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [item.bmp, item.caption, o, angle]);
  const url = useObjectUrl(blob);
  return url ? <img src={url} alt={label} className="mx-auto block h-auto max-h-72 max-w-full" /> : <div className="h-60" />;
}

type St = Opts & { randomTilt: boolean; caption: string; fmtOut: "png" | "jpg" };
const INIT: St = { style: "classic", frame: "#fbfaf6", font: "hand", textColor: "#2b2b2b", textSize: 7, tilt: 4, shadow: true, vintage: false, transparent: true, bg: "#ffffff", randomTilt: true, caption: "", fmtOut: "png" };
const STYLES: Style[] = ["classic", "wide", "mini", "original"];
const FONT_IDS: Font[] = ["hand", "marker", "sans", "serif", "mono"];
const hexField = (v: string) => (/^[0-9a-f]{6}$/i.test(v) ? `#${v.toLowerCase()}` : null);

let samplePhoto: Promise<ImageBitmap | HTMLImageElement> | null = null;

export default function PolaroidFrame({ t, c }: ToolProps) {
  const [items, setItems] = useState<Item[]>([]);
  const u = useUndo<St>(INIT);
  const st = u.state;
  const { randomTilt, caption: defaultCaption, fmtOut } = st;
  const o: Opts = st;
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof St>(k: K, v: St[K], merge?: boolean) => u.set((cur) => ({ ...cur, [k]: v }), merge ? { merge: String(k) } : undefined);
  const quiet = (p: Partial<St>) => u.set((cur) => ({ ...cur, ...p }), { history: false });
  useEffect(() => () => items.forEach((i) => closeBitmap(i.bmp)), []); // eslint-disable-line react-hooks/exhaustive-deps

  useUrlState({
    style: { value: st.style as string, default: INIT.style as string, set: (v: string) => STYLES.includes(v as Style) && quiet({ style: v as Style }) },
    font: { value: st.font as string, default: INIT.font as string, set: (v: string) => FONT_IDS.includes(v as Font) && quiet({ font: v as Font }) },
    tilt: { value: st.tilt, default: INIT.tilt, set: (v: number) => quiet({ tilt: Math.min(15, Math.max(0, v)) }) },
    rt: { value: st.randomTilt, default: INIT.randomTilt, set: (v: boolean) => quiet({ randomTilt: v }) },
    frame: { value: st.frame.slice(1), default: INIT.frame.slice(1), set: (v: string) => hexField(v) && quiet({ frame: hexField(v)! }) },
    ink: { value: st.textColor.slice(1), default: INIT.textColor.slice(1), set: (v: string) => hexField(v) && quiet({ textColor: hexField(v)! }) },
    ts: { value: st.textSize, default: INIT.textSize, set: (v: number) => quiet({ textSize: Math.min(14, Math.max(3, v)) }) },
    sh: { value: st.shadow, default: INIT.shadow, set: (v: boolean) => quiet({ shadow: v }) },
    vin: { value: st.vintage, default: INIT.vintage, set: (v: boolean) => quiet({ vintage: v }) },
    cap: { value: st.caption, default: "", maxLen: 80, set: (v: string) => quiet({ caption: v }) },
  });

  const add = useCallback(
    async (files: File[]) => {
      const list: Item[] = [];
      for (const f of files.filter(isImageFile)) {
        try {
          list.push({ id: nextId++, file: f, bmp: await openBitmap(f), caption: defaultCaption, jitter: Math.random() * 2 - 1 });
        } catch {
          /* skip unreadable */
        }
      }
      if (list.length) setItems((cur) => [...cur, ...list]);
    },
    [defaultCaption],
  );

  const angleOf = (i: Item) => (randomTilt ? o.tilt * i.jitter : o.tilt);
  const effective: Opts = useMemo(
    () => ({ style: st.style, frame: st.frame, font: st.font, textColor: st.textColor, textSize: st.textSize, tilt: st.tilt, shadow: st.shadow, vintage: st.vintage, transparent: fmtOut === "jpg" ? false : st.transparent, bg: st.bg }),
    [st.style, st.frame, st.font, st.textColor, st.textSize, st.tilt, st.shadow, st.vintage, st.transparent, st.bg, fmtOut],
  );

  // Frame styles gallery: the first photo (or a sample) in each frame, rendered small.
  const [thumbSrc, setThumbSrc] = useState<ImageBitmap | HTMLImageElement | null>(null);
  useEffect(() => {
    if (items[0]) return setThumbSrc(items[0].bmp);
    let live = true;
    samplePhoto ??= sampleLandscape(0, 480, 320).then(openBitmap);
    samplePhoto.then((b) => live && setThumbSrc(b)).catch(() => {});
    return () => {
      live = false;
    };
  }, [items]);
  const styleThumbs = useMemo(() => {
    if (!thumbSrc) return {} as Record<string, string>;
    return Object.fromEntries(STYLES.map((sy) => [sy, renderPolaroid(thumbSrc, "", { ...effective, style: sy, transparent: true, shadow: false }, 0, 140).toDataURL("image/png")]));
  }, [thumbSrc, effective]);

  async function render(i: Item) {
    const cv = renderPolaroid(i.bmp, i.caption, effective, angleOf(i), 1400);
    const type = fmtOut === "png" ? "image/png" : "image/jpeg";
    return { blob: await encode(cv, type, 0.93, o.bg), name: outName(i.file.name, type, "-polaroid") };
  }
  async function downloadAll() {
    setBusy(true);
    try {
      const outs = [];
      for (const i of items) outs.push(await render(i));
      if (outs.length === 1) download(outs[0].blob, outs[0].name);
      else download(await zipBlobs(outs), "polaroids.zip");
    } finally {
      setBusy(false);
    }
  }
  const reshuffle = () => setItems((cur) => cur.map((i) => ({ ...i, jitter: Math.random() * 2 - 1 })));
  const sample = async () => [await sampleLandscape(0), await sampleLandscape(2)];

  const canvas = !items.length ? (
    <div className="h-full w-full">
      <FileDrop variant="surface" c={c} accept="image/*" multiple onFiles={add} hint={t.dropHint} sample={sample} />
    </div>
  ) : (
    <div className="h-full w-full overflow-y-auto overscroll-contain">
      <div className="grid gap-4 sm:grid-cols-2">
        {items.map((i) => (
          <div key={i.id} className="space-y-2 rounded-xl border border-border bg-surface-card p-3 shadow-xs">
            <div className="rounded-lg bg-surface-section p-2" style={fmtOut === "jpg" ? { background: o.bg } : undefined}>
              <Preview item={i} o={effective} angle={angleOf(i)} label={i.file.name} />
            </div>
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Input
                  label={t.thisCaption}
                  value={i.caption}
                  dir="auto"
                  onChange={(e) => {
                    const v = e.target.value;
                    setItems((cur) => cur.map((x) => (x.id === i.id ? { ...x, caption: v } : x)));
                  }}
                />
              </div>
              <IconButton
                label={c.download}
                variant="secondary"
                onClick={async () => {
                  const r = await render(i);
                  download(r.blob, r.name);
                }}
              >
                <Download aria-hidden="true" />
              </IconButton>
              <IconButton
                label={c.remove}
                variant="ghost"
                onClick={() => {
                  closeBitmap(i.bmp);
                  setItems((cur) => cur.filter((x) => x.id !== i.id));
                }}
              >
                <X aria-hidden="true" />
              </IconButton>
            </div>
          </div>
        ))}
        <div className="flex min-h-40 sm:col-span-2">
          <div className="w-full">
            <FileDrop c={c} accept="image/*" multiple compact onFiles={add} />
          </div>
        </div>
      </div>
    </div>
  );

  const inspector = (
    <>
      <InspectorSection label={t.style}>
        <PresetGallery captions label={t.style} value={st.style} onPick={(v) => set("style", v)} items={STYLES.map((sy) => ({ value: sy, label: t[sy], src: styleThumbs[sy] }))} />
      </InspectorSection>
      <InspectorSection label={t.thisCaption}>
        <Input
          label={t.caption}
          value={defaultCaption}
          dir="auto"
          placeholder={t.captionPlaceholder}
          onChange={(e) => {
            const v = e.target.value;
            setItems((cur) => cur.map((i) => (i.caption === defaultCaption ? { ...i, caption: v } : i)));
            set("caption", v, true);
          }}
        />
        <ChipGrid label={t.font} showLabel value={st.font} onChange={(v) => set("font", v)} columns={3} options={FONT_IDS.map((f) => ({ value: f, label: t["font_" + f] }))} />
        <HexField label={t.textColor} showLabel value={st.textColor} onChange={(v) => set("textColor", v, true)} />
        <ValueSlider label={t.textSize} value={st.textSize} onChange={(v) => set("textSize", v, true)} onChangeEnd={u.commit} min={3} max={14} defaultValue={INIT.textSize} />
      </InspectorSection>
      <InspectorSection label={t.frameColor}>
        <HexField label={t.frameColor} value={st.frame} onChange={(v) => set("frame", v, true)} />
        <ValueSlider label={t.tilt} value={st.tilt} onChange={(v) => set("tilt", v, true)} onChangeEnd={u.commit} min={0} max={15} unit="°" defaultValue={INIT.tilt} />
        <Check label={t.randomTilt} v={randomTilt} set={(v) => set("randomTilt", v)} />
        <Check label={t.shadow} v={st.shadow} set={(v) => set("shadow", v)} />
        <Check label={t.vintage} v={st.vintage} set={(v) => set("vintage", v)} />
      </InspectorSection>
      <InspectorSection label={c.export ?? c.download}>
        <ChipGrid
          label={t.format}
          value={fmtOut}
          onChange={(v) => set("fmtOut", v)}
          size="compact"
          columns={2}
          options={[
            { value: "png" as const, label: t.pngTransparent },
            { value: "jpg" as const, label: "JPG", dir: "ltr" as const },
          ]}
        />
        {fmtOut === "jpg" && <HexField label={t.background} showLabel value={st.bg} onChange={(v) => set("bg", v, true)} />}
        <Button variant="primary" className="w-full gap-1.5" disabled={!items.length} isLoading={busy} onClick={downloadAll}>
          <Download size={16} aria-hidden="true" />
          {items.length > 1 ? c.downloadAll : c.download}
        </Button>
        {items.length > 0 && (
          <Button size="sm" variant="ghost" className="w-full" onClick={() => (items.forEach((i) => closeBitmap(i.bmp)), setItems([]))}>
            {c.clear}
          </Button>
        )}
      </InspectorSection>
    </>
  );

  return (
    <EditorLayout
      canvas={canvas}
      inspector={inspector}
      dots={!items.length}
      inspectorLabel={c.settings}
      toolbar={
        items.length ? (
          <EditToolbar c={c} u={u} onReset={() => u.set({ ...INIT, caption: st.caption })} label={t.style}>
            <ToolbarButton label={t.reshuffle} disabled={!randomTilt || !o.tilt} onClick={reshuffle}>
              <Shuffle />
            </ToolbarButton>
            <ToolbarButton label={c.clear} onClick={() => (items.forEach((i) => closeBitmap(i.bmp)), setItems([]))}>
              <X />
            </ToolbarButton>
          </EditToolbar>
        ) : undefined
      }
    />
  );
}
