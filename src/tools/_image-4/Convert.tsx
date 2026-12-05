"use client";
// "X to Y" converter for the image-4 pack: adds BMP and GIF output and ICO/TIFF/HEIC input on top of what
// a canvas can do. Batch, live, with a zip for many files. Settings depend on the target format.
import { useMemo, useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { Check, ErrorText, Segmented, type ToolProps } from "../kit";
import { Chips, ColorField, Grow } from "../_image-2/ui";
import Batch, { type Out } from "./Batch";
import { DEFAULTS, MIME, canEncode, decodeAnimated, decodePages, encodeAnimatedGif, encodeTo, outName, sniff, type EncodeOptions, type Target } from "./img";
import { sampleFor, type SourceKind } from "./samples";

const SOURCE: Record<SourceKind, { accept: string; ext: RegExp }> = {
  png: { accept: "image/png", ext: /\.png$/i },
  jpg: { accept: "image/jpeg", ext: /\.jpe?g$/i },
  webp: { accept: "image/webp", ext: /\.webp$/i },
  bmp: { accept: "image/bmp", ext: /\.(bmp|dib)$/i },
  gif: { accept: "image/gif", ext: /\.gif$/i },
  ico: { accept: "image/x-icon,image/vnd.microsoft.icon,.ico,.cur", ext: /\.(ico|cur)$/i },
  tiff: { accept: "image/tiff,.tif,.tiff", ext: /\.tiff?$/i },
  heic: { accept: "image/heic,image/heif,.heic,.heif", ext: /\.(heic|heif)$/i },
};
const OTHER = "image/jpeg,image/png,image/webp,image/gif,image/bmp,image/avif,image/svg+xml";
const READABLE = /\.(png|jpe?g|webp|gif|bmp|dib|avif|svg|ico|cur|tiff?|heic|heif)$/i;

export default function Convert({ t, c, from, to, choices }: ToolProps & { from: SourceKind; to: Target; choices?: Target[] }) {
  const [target, setTarget] = useState<Target>(to);
  const [q, setQ] = useState(90);
  const [bg, setBg] = useState("#ffffff");
  const [bits, setBits] = useState<"24" | "32">("24");
  const [colors, setColors] = useState("256");
  const [dither, setDither] = useState(true);
  const [alpha, setAlpha] = useState(true);
  const [anim, setAnim] = useState(true);
  const multi = from === "ico" || from === "tiff";
  const [all, setAll] = useState(from === "tiff" || (from === "ico" && to === "png"));
  const ok = useMemo(() => target === "bmp" || target === "gif" || canEncode(MIME[target]), [target]);
  const src = SOURCE[from];
  const opts: EncodeOptions = { ...DEFAULTS, quality: q / 100, bg, bmpBits: bits === "32" ? 32 : 24, gifColors: +colors, dither, keepAlpha: target === "bmp" ? bits === "32" : alpha };
  const showBg = target === "jpg" || (target === "bmp" && bits === "24") || (target === "gif" && !alpha);

  async function process(f: File): Promise<Out[]> {
    if (target === "gif" && anim && from === "webp" && (await sniff(f)) === "webp") {
      const a = await decodeAnimated(f, "image/webp");
      if (a) {
        const blob = await encodeAnimatedGif(a, opts);
        return [{ blob, name: outName(f.name, "gif"), dims: `${a.w}×${a.h} · ${a.frames.length} ${t.frames}` }];
      }
    }
    const pages = await decodePages(f, all);
    const outs: Out[] = [];
    for (const p of pages) {
      const blob = await encodeTo(p.cv, target, opts);
      outs.push({ blob, name: outName(f.name, target === "jpg" ? "jpg" : target, p.tag), dims: `${p.cv.width}×${p.cv.height}` });
    }
    return outs;
  }

  return (
    <div className="space-y-3">
      <ErrorText msg={ok ? null : t.noEncode} />
      <Batch
        c={c}
        accept={`${src.accept},${OTHER}`}
        accepts={(f) => src.ext.test(f.name) || f.type.startsWith("image/") || READABLE.test(f.name)}
        sample={sampleFor(from)}
        zipName={`images-${target}`}
        errorText={t.readError}
        skippedText={t.skipped}
        deps={[target, q, bg, bits, colors, dither, alpha, anim, all]}
        process={process}
        controls={
          <>
            {choices && (
              <div>
                <span className="label">{t.format}</span>
                <Segmented label={t.format} value={target} onChange={setTarget} options={choices.map((v) => ({ value: v, label: v.toUpperCase() }))} />
              </div>
            )}
            {multi && (
              <div>
                <span className="label">{from === "ico" ? t.sizes : t.pages}</span>
                <Segmented
                  label={from === "ico" ? t.sizes : t.pages}
                  value={all ? "all" : "one"}
                  onChange={(v) => setAll(v === "all")}
                  options={[
                    { value: "one", label: from === "ico" ? t.largest : t.firstPage },
                    { value: "all", label: from === "ico" ? t.allSizes : t.allPages },
                  ]}
                />
              </div>
            )}
            {target === "bmp" && (
              <div>
                <span className="label">{t.bitDepth}</span>
                <Segmented
                  label={t.bitDepth}
                  value={bits}
                  onChange={setBits}
                  options={[
                    { value: "24", label: t.bits24 },
                    { value: "32", label: t.bits32 },
                  ]}
                />
              </div>
            )}
            {target === "gif" && (
              <>
                <Chips label={t.colors} value={colors} onChange={setColors} options={["256", "128", "64", "32", "16"].map((v) => ({ value: v, label: v }))} />
                <Check label={t.dither} v={dither} set={setDither} />
                <Check label={t.keepTransparency} v={alpha} set={setAlpha} />
                {from === "webp" && <Check label={t.keepAnimation} v={anim} set={setAnim} />}
              </>
            )}
            {(target === "jpg" || target === "webp") && (
              <Grow w="min-w-56">
                <Slider label={t.quality} value={q} onChange={setQ} min={10} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.quality} />
              </Grow>
            )}
            {showBg && <ColorField label={t.background} value={bg} onChange={setBg} />}
          </>
        }
      />
      {t.note && <p className="text-xs text-text-tertiary">{t.note}</p>}
    </div>
  );
}
