"use client";
import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, MoreOptions, Segmented, baseName, type ToolProps } from "./kit";
import { TimeInput } from "./_media/ui";
import { EVEN, VideoSource, VideoSplit, encodeArgs, extOf, mimeOf, useVideoFile } from "./_media/video";
import { MultiJob } from "./_media-2/job";
import { ColorField, Chips } from "./_image-3/ui";
import { fileBitmap } from "./kit-image";

type Kind = "text" | "image";
type Pos = "tl" | "tc" | "tr" | "ml" | "mc" | "mr" | "bl" | "bc" | "br" | "tile";
type Font = "sans" | "serif" | "mono" | "display";
const FONTS: Record<Font, string> = {
  sans: "system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif",
  serif: "Georgia,'Times New Roman',serif",
  mono: "ui-monospace,Menlo,Consolas,monospace",
  display: "Impact,'Arial Black','Helvetica Neue',sans-serif",
};

type Opts = { kind: Kind; text: string; font: Font; bold: boolean; color: string; outline: boolean; size: number; pos: Pos; margin: number; opacity: number; rotate: number };

/** Draw the watermark on a transparent W x H canvas: the same picture is the preview overlay and ffmpeg's overlay input. */
function paint(W: number, H: number, o: Opts, logo: HTMLImageElement | ImageBitmap | null) {
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  g.globalAlpha = o.opacity / 100;
  // Mark size: text height as % of video height, logo width as % of video width.
  let mw: number, mh: number;
  let draw: (x: number, y: number) => void;
  if (o.kind === "text") {
    const px = Math.max(8, (H * o.size) / 100);
    g.font = `${o.bold ? "700" : "400"} ${px}px ${FONTS[o.font]}`;
    g.textBaseline = "middle";
    g.textAlign = "center";
    const text = o.text || " ";
    mw = g.measureText(text).width;
    mh = px * 1.2;
    draw = (x, y) => {
      if (o.outline) {
        g.lineWidth = Math.max(1, px / 12);
        g.strokeStyle = "rgba(0,0,0,0.7)";
        g.lineJoin = "round";
        g.strokeText(text, x, y);
      } else {
        g.shadowColor = "rgba(0,0,0,0.45)";
        g.shadowBlur = px / 8;
        g.shadowOffsetY = px / 20;
      }
      g.fillStyle = o.color;
      g.fillText(text, x, y);
      g.shadowColor = "transparent";
    };
  } else {
    if (!logo) return cv;
    const lw = logo instanceof HTMLImageElement ? logo.naturalWidth : logo.width;
    const lh = logo instanceof HTMLImageElement ? logo.naturalHeight : logo.height;
    mw = Math.max(4, (W * o.size) / 100);
    mh = (mw * lh) / lw;
    draw = (x, y) => g.drawImage(logo, x - mw / 2, y - mh / 2, mw, mh);
  }
  const rot = (o.rotate * Math.PI) / 180;
  const at = (x: number, y: number) => {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    draw(0, 0);
    g.restore();
  };
  if (o.pos === "tile") {
    const sx = mw * 1.8 + W * 0.05,
      sy = mh * 3 + H * 0.05;
    for (let y = -sy, r = 0; y < H + sy; y += sy, r++) for (let x = -sx + (r % 2) * (sx / 2); x < W + sx; x += sx) at(x, y);
    return cv;
  }
  const m = (Math.min(W, H) * o.margin) / 100;
  const col = o.pos[1],
    row = o.pos[0];
  const x = col === "l" ? m + mw / 2 : col === "r" ? W - m - mw / 2 : W / 2;
  const y = row === "t" ? m + mh / 2 : row === "b" ? H - m - mh / 2 : H / 2;
  at(x, y);
  return cv;
}

export default function VideoWatermark({ t, c }: ToolProps) {
  const v = useVideoFile();
  const [o, setO] = useState<Opts>({ kind: "text", text: "© Your Name", font: "sans", bold: true, color: "#ffffff", outline: false, size: 6, pos: "br", margin: 4, opacity: 70, rotate: 0 });
  const [logo, setLogo] = useState<{ file: File; img: ImageBitmap } | null>(null);
  const [timed, setTimed] = useState(false);
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(5);
  const [outFmt, setOutFmt] = useState("mp4");
  const [overlay, setOverlay] = useState("");
  const set = <K extends keyof Opts>(k: K, val: Opts[K]) => setO((cur) => ({ ...cur, [k]: val }));
  const m = v.meta;
  const logoInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (m) setTo(Math.round(m.duration * 10) / 10);
  }, [m]);
  // Preview overlay: the same canvas at a smaller size.
  useEffect(() => {
    if (!m) return;
    const k = Math.min(1, 960 / Math.max(m.width, m.height));
    const cv = paint(Math.round(m.width * k), Math.round(m.height * k), o, logo?.img ?? null);
    let url = "";
    cv.toBlob((b) => {
      if (!b) return;
      url = URL.createObjectURL(b);
      setOverlay(url);
    });
    return () => void (url && URL.revokeObjectURL(url));
  }, [m, o, logo]);

  const positions: Pos[] = ["tl", "tc", "tr", "ml", "mc", "mr", "bl", "bc", "br"];

  return v.file ? (
    <VideoSplit source={<VideoSource v={v} t={t} c={c} overlay={overlay ? <img src={overlay} alt="" className="pointer-events-none absolute inset-0 h-full w-full" /> : null} />}>
      <Controls>
        <Segmented
          label={t.kind}
          showLabel
          value={o.kind}
          onChange={(k) => set("kind", k)}
          options={[
            { value: "text", label: t.kindText },
            { value: "image", label: t.kindImage },
          ]}
        />
        {o.kind === "text" ? (
          <div className="w-full">
            <Input label={t.text} value={o.text} dir="auto" onChange={(e) => set("text", e.target.value)} />
          </div>
        ) : (
          <div className="w-full space-y-1.5">
            <span className="label">{t.logo}</span>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="field w-auto cursor-pointer text-start" onClick={() => logoInput.current?.click()}>
                {logo ? logo.file.name : t.chooseLogo}
              </button>
              <input
                ref={logoInput}
                type="file"
                accept="image/png,image/webp,image/svg+xml,image/jpeg,image/gif"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  try {
                    setLogo({ file: f, img: await fileBitmap(f) });
                  } catch {
                    /* unreadable image */
                  }
                }}
              />
            </div>
            <p className="text-xs text-text-tertiary">{t.logoHint}</p>
          </div>
        )}
        <div className="w-full">
          <span className="label">{t.position}</span>
          <div className="flex flex-wrap items-start gap-4">
            <div role="radiogroup" aria-label={t.position} className="grid w-28 grid-cols-3 gap-1" dir="ltr">
              {positions.map((p) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={o.pos === p}
                  aria-label={t["pos_" + p]}
                  title={t["pos_" + p]}
                  onClick={() => set("pos", p)}
                  className={`h-8 rounded-md border transition-colors focus-visible:shadow-focus focus-visible:outline-none ${o.pos === p ? "border-brand-primary bg-brand-primary" : "border-border bg-surface-section hover:border-border-hover"}`}
                />
              ))}
            </div>
            <Chips label={t.pos_tile} value={o.pos === "tile" ? "tile" : null} onChange={() => set("pos", "tile")} options={[{ value: "tile", label: t.pos_tile }]} />
          </div>
        </div>
        <div className="min-w-48 flex-1">
          <Slider label={o.kind === "text" ? t.textSize : t.logoSize} value={o.size} onChange={(x) => set("size", x)} min={2} max={o.kind === "text" ? 25 : 60} showValue formatValue={(x) => `${x}%`} thumbLabel={t.textSize} />
        </div>
        <div className="min-w-48 flex-1">
          <Slider label={t.opacity} value={o.opacity} onChange={(x) => set("opacity", x)} min={5} max={100} showValue formatValue={(x) => `${x}%`} thumbLabel={t.opacity} />
        </div>
        <MoreOptions c={c} className="basis-full">
          {o.kind === "text" && (
            <>
              <Select
                label={t.font}
                value={o.font}
                onChange={(x) => set("font", x as Font)}
                containerClassName="w-40"
                options={(["sans", "serif", "mono", "display"] as Font[]).map((f) => ({ value: f, label: t["font_" + f] }))}
              />
              <ColorField label={t.color} value={o.color} onChange={(x) => set("color", x)} />
              <Check label={t.bold} v={o.bold} set={(x) => set("bold", x)} />
              <Check label={t.outline} v={o.outline} set={(x) => set("outline", x)} />
            </>
          )}
          <div className="w-44">
            <Slider label={t.margin} value={o.margin} onChange={(x) => set("margin", x)} min={0} max={20} showValue formatValue={(x) => `${x}%`} thumbLabel={t.margin} />
          </div>
          <div className="w-44">
            <Slider label={t.rotate} value={o.rotate} onChange={(x) => set("rotate", x)} min={-45} max={45} showValue formatValue={(x) => `${x}°`} thumbLabel={t.rotate} />
          </div>
          <Check label={t.timed} v={timed} set={setTimed} />
          {timed && (
            <>
              <TimeInput label={t.from} value={from} onChange={setFrom} max={m?.duration} />
              <TimeInput label={t.to} value={to} onChange={setTo} max={m?.duration} />
            </>
          )}
          <Select
            label={t.outFormat}
            value={outFmt}
            onChange={setOutFmt}
            containerClassName="w-32"
            options={[
              { value: "mp4", label: "MP4" },
              { value: "webm", label: "WebM" },
            ]}
          />
        </MoreOptions>
      </Controls>
      <div>
        <MultiJob
          t={t}
          c={c}
          before={v.file.size}
          startLabel={t.apply}
          disabled={!m || (o.kind === "image" && !logo) || (o.kind === "text" && !o.text.trim())}
          note={<p className="text-xs text-text-tertiary">{t.slowNote}</p>}
          spec={async () => {
            if (!m || !v.file) return t.failed;
            const cv = paint(m.width, m.height, o, logo?.img ?? null);
            const png = await new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
            const inName = `input.${extOf(v.file.name)}`;
            const enable = timed ? `:enable='between(t,${Math.min(from, to)},${Math.max(from, to)})'` : "";
            return {
              inputs: [
                { name: inName, data: v.file },
                { name: "mark.png", data: png },
              ],
              args: ["-i", `@in/${inName}`, "-i", "@in/mark.png", "-filter_complex", `[0:v][1:v]overlay=0:0${enable},${EVEN}[v]`, "-map", "[v]", "-map", "0:a?", ...encodeArgs(outFmt, 21)],
              ext: outFmt,
              mime: mimeOf(outFmt),
              duration: m.duration,
              name: `${baseName(v.file.name)}-watermarked.${outFmt}`,
            };
          }}
        />
      </div>
    </VideoSplit>
  ) : (
    <VideoSource v={v} t={t} c={c} />
  );
}
