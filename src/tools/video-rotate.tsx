"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ArrowLeftRight, ArrowUpDown, RotateCcw, RotateCw } from "@/components/icons";
import { type ToolProps } from "./kit";
import { EVEN, VideoJob, VideoSource, VideoSplit, encodeArgs, useVideoFile } from "./_media/video";

export default function VideoRotate({ t, c }: ToolProps) {
  const v = useVideoFile();
  const [rot, setRot] = useState(90);
  const [fh, setFh] = useState(false);
  const [fv, setFv] = useState(false);
  const turn = (d: number) => setRot((r) => (((r + d) % 360) + 360) % 360);
  const side = rot % 180 !== 0;
  const m = v.meta;
  const k = side && m ? Math.min(m.width / m.height, m.height / m.width) : 1;
  const filters = () => {
    const f: string[] = [];
    if (rot === 90) f.push("transpose=1");
    else if (rot === 270) f.push("transpose=2");
    else if (rot === 180) f.push("hflip", "vflip");
    if (fh) f.push("hflip");
    if (fv) f.push("vflip");
    return f;
  };
  return v.file ? (
    <VideoSplit
      source={
        <VideoSource
          v={v}
          t={t}
          c={c}
          videoStyle={{
            transform: `rotate(${rot}deg) scale(${(fh ? -1 : 1) * k}, ${(fv ? -1 : 1) * k})`,
          }}
        />
      }
    >
      <div className="panel flex flex-wrap items-center gap-2">
        <Button variant="secondary" className="gap-1.5" onClick={() => turn(-90)}>
          <RotateCcw size={15} aria-hidden="true" />
          {t.left}
        </Button>
        <Button variant="secondary" className="gap-1.5" onClick={() => turn(90)}>
          <RotateCw size={15} aria-hidden="true" />
          {t.right}
        </Button>
        <Button variant={fh ? "primary" : "secondary"} className="gap-1.5" aria-pressed={fh} onClick={() => setFh(!fh)}>
          <ArrowLeftRight size={15} aria-hidden="true" />
          {t.flipH}
        </Button>
        <Button variant={fv ? "primary" : "secondary"} className="gap-1.5" aria-pressed={fv} onClick={() => setFv(!fv)}>
          <ArrowUpDown size={15} aria-hidden="true" />
          {t.flipV}
        </Button>
        <span className="ms-2 text-sm text-text-secondary tabular-nums" dir="ltr">
          {rot}°
        </span>
      </div>
      <VideoJob
        v={v}
        t={t}
        c={c}
        note={<p className="text-xs text-text-tertiary">{t.slowNote}</p>}
        spec={() => {
          const f = filters();
          if (!f.length) return t.nothing;
          return {
            args: ["-i", "@input", "-vf", [...f, EVEN].join(","), ...encodeArgs("mp4", 20)],
            ext: "mp4",
            mime: "video/mp4",
            suffix: "-rotated",
          };
        }}
      />
    </VideoSplit>
  ) : (
    <VideoSource
      v={v}
      t={t}
      c={c}
      videoStyle={{
        transform: `rotate(${rot}deg) scale(${(fh ? -1 : 1) * k}, ${(fv ? -1 : 1) * k})`,
      }}
    />
  );
}
