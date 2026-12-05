"use client";
import { useCallback, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Headphones, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, FileDrop, MoreOptions, Panel, fmt, formatBytes, type ToolProps } from "./kit";
import { fmtTime } from "./_media/audio";
import { encodeArgs, mimeOf } from "./_media/video";
import { MultiJob } from "./_media-2/job";
import { closeBitmap, dims, isImageFile, openBitmap, sampleLandscape } from "./_image-3/img";
import { ColorField, Thumb } from "./_image-3/ui";

type Img = { id: number; file: File };
type Fit = "contain" | "blur" | "cover";
const RES: Record<string, [number, number]> = { "1080p": [1920, 1080], "720p": [1280, 720], square: [1080, 1080], vertical: [1080, 1920], portrait: [1080, 1350], "4k": [3840, 2160] };
const TRANSITIONS = ["none", "fade", "fadeblack", "fadewhite", "dissolve", "wipeleft", "slideleft", "slideup", "smoothleft", "circleopen", "radial"];
let nextId = 1;

/** Paint one slide at the output size: fitted with bars, a blurred fill, or cropped. JPEG keeps ffmpeg's memory low. */
async function slide(file: File, W: number, H: number, fit: Fit, bg: string, zoomRoom: number): Promise<Blob> {
  const bmp = await openBitmap(file);
  const { w, h } = dims(bmp);
  const cw = Math.round(W * zoomRoom),
    ch = Math.round(H * zoomRoom);
  const cv = document.createElement("canvas");
  cv.width = cw;
  cv.height = ch;
  const g = cv.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.fillStyle = bg;
  g.fillRect(0, 0, cw, ch);
  const cover = Math.max(cw / w, ch / h),
    contain = Math.min(cw / w, ch / h);
  if (fit === "blur") {
    g.filter = `blur(${Math.round(cw / 40)}px) brightness(0.7)`;
    g.drawImage(bmp, (cw - w * cover * 1.1) / 2, (ch - h * cover * 1.1) / 2, w * cover * 1.1, h * cover * 1.1);
    g.filter = "none";
  }
  const k = fit === "cover" ? cover : contain;
  g.drawImage(bmp, (cw - w * k) / 2, (ch - h * k) / 2, w * k, h * k);
  closeBitmap(bmp);
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), "image/jpeg", 0.92));
}

export default function ImagesToVideo({ t, c }: ToolProps) {
  const [imgs, setImgs] = useState<Img[]>([]);
  const [dur, setDur] = useState(3);
  const [trans, setTrans] = useState("fade");
  const [tdur, setTdur] = useState(0.8);
  const [res, setRes] = useState("1080p");
  const [fit, setFit] = useState<Fit>("blur");
  const [bg, setBg] = useState("#000000");
  const [fps, setFps] = useState("30");
  const [kenBurns, setKenBurns] = useState(false);
  const [audio, setAudio] = useState<File | null>(null);
  const [loop, setLoop] = useState(true);
  const [fadeOut, setFadeOut] = useState(true);
  const [outFmt, setOutFmt] = useState("mp4");
  const audioIn = useRef<HTMLInputElement>(null);

  const add = useCallback((files: File[]) => {
    const list = files.filter(isImageFile);
    if (list.length) setImgs((cur) => [...cur, ...list.map((file) => ({ id: nextId++, file }))]);
  }, []);
  const move = (i: number, d: number) =>
    setImgs((cur) => {
      const n = [...cur];
      const j = i + d;
      if (j < 0 || j >= n.length) return cur;
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });

  const n = imgs.length;
  const T = trans === "none" ? 0 : Math.min(tdur, dur / 2);
  const total = n ? n * dur - (n - 1) * T : 0;
  const [W, H] = RES[res];

  async function spec() {
    if (n < 1) return t.needImages;
    const F = +fps;
    const room = kenBurns ? 1.25 : 1;
    const inputs = [];
    for (let i = 0; i < n; i++) inputs.push({ name: `s${i}.jpg`, data: await slide(imgs[i].file, W, H, fit, bg, room) });
    const args: string[] = [];
    const frames = Math.round(dur * F);
    for (let i = 0; i < n; i++) {
      if (kenBurns) args.push("-i", `@in/s${i}.jpg`);
      else args.push("-loop", "1", "-framerate", String(F), "-t", String(dur), "-i", `@in/s${i}.jpg`);
    }
    const parts: string[] = [];
    for (let i = 0; i < n; i++) {
      // Ken Burns: zoompan over one still frame gives exactly `frames` frames; alternate zoom in and out.
      const kb = kenBurns
        ? `zoompan=z='${i % 2 ? `1.18-0.18*on/${frames}` : `1+0.18*on/${frames}`}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${W}x${H}:fps=${F},`
        : "";
      parts.push(`[${i}:v]${kb}scale=${W}:${H},setsar=1,fps=${F},format=yuv420p,settb=AVTB[v${i}]`);
    }
    let last = "v0";
    if (n > 1) {
      if (T > 0) {
        for (let i = 1; i < n; i++) {
          const off = (i * (dur - T)).toFixed(3);
          parts.push(`[${last}][v${i}]xfade=transition=${trans}:duration=${T.toFixed(3)}:offset=${off}[x${i}]`);
          last = `x${i}`;
        }
      } else {
        parts.push(`${imgs.map((_, i) => `[v${i}]`).join("")}concat=n=${n}:v=1:a=0[cat]`);
        last = "cat";
      }
    }
    const map = ["-map", `[${last}]`];
    const all = [...inputs];
    if (audio) {
      const ext = (/\.[a-z0-9]+$/i.exec(audio.name)?.[0] ?? ".mp3").toLowerCase();
      all.push({ name: `audio${ext}`, data: audio });
      if (loop) args.push("-stream_loop", "-1");
      args.push("-i", `@in/audio${ext}`);
      const af = fadeOut && total > 3 ? ["-af", `afade=t=out:st=${(total - 2).toFixed(2)}:d=2`] : [];
      map.push("-map", `${n}:a`, ...af);
    }
    return {
      inputs: all,
      args: [...args, "-filter_complex", parts.join(";"), ...map, "-t", total.toFixed(3), ...encodeArgs(outFmt, 20, audio ? 160 : null), "-r", String(F)],
      ext: outFmt,
      mime: mimeOf(outFmt),
      duration: total,
      name: `slideshow.${outFmt}`,
    };
  }

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-48 flex-1">
          <Slider label={t.perImage} value={dur} onChange={setDur} min={0.5} max={15} step={0.5} showValue formatValue={(v) => `${v} s`} thumbLabel={t.perImage} />
        </div>
        <Select label={t.transition} value={trans} onChange={setTrans} containerClassName="w-44" options={TRANSITIONS.map((x) => ({ value: x, label: t["tr_" + x] }))} />
        {trans !== "none" && (
          <div className="min-w-44 flex-1">
            <Slider label={t.transitionLength} value={tdur} onChange={setTdur} min={0.2} max={2} step={0.1} showValue formatValue={(v) => `${v} s`} thumbLabel={t.transitionLength} />
          </div>
        )}
        <Select label={t.resolution} value={res} onChange={setRes} containerClassName="w-56" options={Object.keys(RES).map((k) => ({ value: k, label: `${t["res_" + k]} (${RES[k][0]}×${RES[k][1]})` }))} />
        <Select
          label={t.fit}
          value={fit}
          onChange={(v) => setFit(v as Fit)}
          containerClassName="w-48"
          options={[
            { value: "blur", label: t.fitBlur },
            { value: "contain", label: t.fitContain },
            { value: "cover", label: t.fitCover },
          ]}
        />
        <MoreOptions c={c} className="basis-full">
          {fit === "contain" && <ColorField label={t.background} value={bg} onChange={setBg} />}
          <Select label={t.fps} value={fps} onChange={setFps} containerClassName="w-32" options={["24", "25", "30", "60"].map((f) => ({ value: f, label: `${f} fps` }))} />
          <Check label={t.kenBurns} v={kenBurns} set={setKenBurns} />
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

      {!n ? (
        <FileDrop c={c} accept="image/*" multiple onFiles={add} hint={t.dropHint} sample={async () => Promise.all([0, 1, 2].map((v) => sampleLandscape(v, 1600, 1067)))} />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <div className="min-w-0 space-y-3">
            <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs">
              {imgs.map((im, i) => (
                <li key={im.id} className="flex items-center gap-3 p-2.5">
                  <span className="w-6 text-center text-xs text-text-tertiary tabular-nums">{i + 1}</span>
                  <Thumb file={im.file} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-text-primary" dir="auto">
                      {im.file.name}
                    </div>
                    <div className="text-xs text-text-tertiary tabular-nums" dir="ltr">
                      {fmtTime(i * (dur - T), 1)} · {formatBytes(im.file.size)}
                    </div>
                  </div>
                  <IconButton label={c.moveUp} size="sm" variant="ghost" disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowUp aria-hidden="true" />
                  </IconButton>
                  <IconButton label={c.moveDown} size="sm" variant="ghost" disabled={i === n - 1} onClick={() => move(i, 1)}>
                    <ArrowDown aria-hidden="true" />
                  </IconButton>
                  <IconButton label={c.remove} size="sm" variant="ghost" onClick={() => setImgs((cur) => cur.filter((x) => x.id !== im.id))}>
                    <X aria-hidden="true" />
                  </IconButton>
                </li>
              ))}
            </ul>
            <FileDrop c={c} accept="image/*" multiple compact onFiles={add} hint={t.addMore} />
          </div>
          <div className="min-w-0 space-y-4">
            <Panel className="space-y-3">
              <span className="label">{t.music}</span>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => audioIn.current?.click()}>
                  <Headphones size={14} aria-hidden="true" />
                  {audio ? c.change : t.addMusic}
                </Button>
                {audio && (
                  <>
                    <span className="min-w-0 truncate text-sm text-text-primary" dir="auto">
                      {audio.name}
                    </span>
                    <IconButton label={c.remove} size="sm" variant="ghost" onClick={() => setAudio(null)}>
                      <X aria-hidden="true" />
                    </IconButton>
                  </>
                )}
                <input
                  ref={audioIn}
                  type="file"
                  accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac,.aac"
                  hidden
                  onChange={(e) => {
                    setAudio(e.target.files?.[0] ?? null);
                    e.target.value = "";
                  }}
                />
              </div>
              {audio && (
                <div className="flex flex-wrap gap-x-4">
                  <Check label={t.loopMusic} v={loop} set={setLoop} />
                  <Check label={t.fadeOut} v={fadeOut} set={setFadeOut} />
                </div>
              )}
            </Panel>
            <p className="text-sm text-text-secondary" aria-live="polite">
              {fmt(t.summary, { n, total: fmtTime(total, 1), size: `${W}×${H}` })}
            </p>
            <MultiJob t={t} c={c} spec={spec} startLabel={t.create} note={<p className="text-xs text-text-tertiary">{t.slowNote}</p>} />
          </div>
        </div>
      )}
    </div>
  );
}
