"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Shuffle, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, MoreOptions, Segmented, download, type ToolProps } from "./kit";
import { closeBitmap, dims, encode, isImageFile, makeCanvas, openBitmap, outName, sampleLandscape, zipBlobs } from "./_image-3/img";
import { ColorField, ImageDrop, useObjectUrl } from "./_image-3/ui";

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
  return url ? <img src={url} alt={label} className="mx-auto block h-auto max-h-80 max-w-full" /> : <div className="h-60" />;
}

export default function PolaroidFrame({ t, c }: ToolProps) {
  const [items, setItems] = useState<Item[]>([]);
  const [o, setO] = useState<Opts>({ style: "classic", frame: "#fbfaf6", font: "hand", textColor: "#2b2b2b", textSize: 7, tilt: 4, shadow: true, vintage: false, transparent: true, bg: "#ffffff" });
  const [randomTilt, setRandomTilt] = useState(true);
  const [defaultCaption, setDefaultCaption] = useState("");
  const [fmtOut, setFmtOut] = useState<"png" | "jpg">("png");
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Opts>(k: K, v: Opts[K]) => setO((cur) => ({ ...cur, [k]: v }));
  useEffect(() => () => items.forEach((i) => closeBitmap(i.bmp)), []); // eslint-disable-line react-hooks/exhaustive-deps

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
  const effective: Opts = useMemo(() => (fmtOut === "jpg" ? { ...o, transparent: false } : o), [o, fmtOut]);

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

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.style}
          showLabel
          value={o.style}
          onChange={(v) => set("style", v)}
          options={[
            { value: "classic", label: t.classic },
            { value: "wide", label: t.wide },
            { value: "mini", label: t.mini },
            { value: "original", label: t.original },
          ]}
        />
        <div className="w-full sm:w-64">
          <Input
            label={t.caption}
            value={defaultCaption}
            dir="auto"
            placeholder={t.captionPlaceholder}
            onChange={(e) => {
              const v = e.target.value;
              setItems((cur) => cur.map((i) => (i.caption === defaultCaption ? { ...i, caption: v } : i)));
              setDefaultCaption(v);
            }}
          />
        </div>
        <div className="min-w-48 flex-1">
          <Slider label={t.tilt} value={o.tilt} onChange={(v) => set("tilt", v)} min={0} max={15} showValue formatValue={(v) => `${v}°`} thumbLabel={t.tilt} />
        </div>
        <MoreOptions c={c} className="basis-full">
          <ColorField label={t.frameColor} value={o.frame} onChange={(v) => set("frame", v)} />
          <Select
            label={t.font}
            value={o.font}
            onChange={(v) => set("font", v as Font)}
            containerClassName="w-44"
            options={(["hand", "marker", "sans", "serif", "mono"] as Font[]).map((f) => ({ value: f, label: t["font_" + f] }))}
          />
          <ColorField label={t.textColor} value={o.textColor} onChange={(v) => set("textColor", v)} />
          <div className="w-48">
            <Slider label={t.textSize} value={o.textSize} onChange={(v) => set("textSize", v)} min={3} max={14} showValue thumbLabel={t.textSize} />
          </div>
          <Check label={t.randomTilt} v={randomTilt} set={setRandomTilt} />
          <Check label={t.shadow} v={o.shadow} set={(v) => set("shadow", v)} />
          <Check label={t.vintage} v={o.vintage} set={(v) => set("vintage", v)} />
          <Segmented
            label={t.format}
            showLabel
            value={fmtOut}
            onChange={setFmtOut}
            options={[
              { value: "png", label: t.pngTransparent },
              { value: "jpg", label: "JPG" },
            ]}
          />
          {fmtOut === "jpg" && <ColorField label={t.background} value={o.bg} onChange={(v) => set("bg", v)} />}
        </MoreOptions>
      </Controls>

      {!items.length && <ImageDrop c={c} t={t} multiple onFiles={add} sample={async () => [await sampleLandscape(0), await sampleLandscape(2)]} />}

      {items.length > 0 && (
        <>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {randomTilt && o.tilt > 0 && (
              <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => setItems((cur) => cur.map((i) => ({ ...i, jitter: Math.random() * 2 - 1 })))}>
                <Shuffle size={14} aria-hidden="true" />
                {t.reshuffle}
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={() => setItems([])}>
              {c.clear}
            </Button>
            <Button size="sm" variant="primary" className="gap-1.5" isLoading={busy} onClick={downloadAll}>
              <Download size={15} aria-hidden="true" />
              {items.length > 1 ? c.downloadAll : c.download}
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((i) => (
              <div key={i.id} className="panel space-y-3">
                <div className="rounded-xl bg-surface-section p-3" style={fmtOut === "jpg" ? { background: o.bg } : undefined}>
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
          </div>
          <ImageDrop c={c} t={t} multiple compact onFiles={add} />
        </>
      )}
    </div>
  );
}
