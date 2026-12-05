"use client";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Check, MoreOptions, type ToolProps } from "./kit";
import Studio, { type PointerInfo } from "./_image-2/Studio";
import { ctx2d, newCanvas } from "./_image-2/canvas";
import { BASIC, Chips, ColorField, Grow, Swatches } from "./_image-2/ui";

export default function CircleCrop({ t, c }: ToolProps) {
  const [zoom, setZoom] = useState(100);
  const [ox, setOx] = useState(0); // -1..1 of the free travel
  const [oy, setOy] = useState(0);
  const [size, setSize] = useState("0");
  const [ring, setRing] = useState(0);
  const [ringColor, setRingColor] = useState("#ffffff");
  const [fill, setFill] = useState(false);
  const [bg, setBg] = useState("#ffffff");
  const drag = useRef<{ fx: number; fy: number; ox: number; oy: number } | null>(null);

  const onPointer = (p: PointerInfo) => {
    if (p.type === "down") drag.current = { fx: p.fx, fy: p.fy, ox, oy };
    else if (p.type === "move" && drag.current) {
      const d = drag.current;
      const k = 2 * Math.max(1, zoom / 100);
      setOx(Math.max(-1, Math.min(1, d.ox - (p.fx - d.fx) * k)));
      setOy(Math.max(-1, Math.min(1, d.oy - (p.fy - d.fy) * k)));
    } else drag.current = null;
  };

  return (
    <Studio
      t={t}
      c={c}
      suffix="circle"
      formats={["image/png", "image/webp", "image/jpeg"]}
      deps={[zoom, ox, oy, size, ring, ringColor, fill, bg]}
      cursor="grab"
      onPointer={onPointer}
      draw={(s) => {
        const side = Math.min(s.w, s.h) / (zoom / 100);
        const cx = s.w / 2 + ((s.w - side) / 2) * ox;
        const cy = s.h / 2 + ((s.h - side) / 2) * oy;
        const outSide = +size ? +size * s.k : side;
        const out = newCanvas(outSide, outSide);
        const x = ctx2d(out);
        const R = out.width / 2;
        const rw = (ring / 100) * R;
        x.save();
        x.beginPath();
        x.arc(R, R, R, 0, Math.PI * 2);
        x.clip();
        if (fill) {
          x.fillStyle = bg;
          x.fillRect(0, 0, out.width, out.height);
        }
        x.imageSmoothingQuality = "high";
        x.drawImage(s.cv, cx - side / 2, cy - side / 2, side, side, 0, 0, out.width, out.height);
        x.restore();
        if (rw > 0) {
          x.beginPath();
          x.arc(R, R, R - rw / 2, 0, Math.PI * 2);
          x.lineWidth = rw;
          x.strokeStyle = ringColor;
          x.stroke();
        }
        return out;
      }}
      below={<p className="text-xs text-text-tertiary">{t.dragHint}</p>}
      controls={
        <>
          <Grow w="min-w-56">
            <Slider label={t.zoom} value={zoom} onChange={setZoom} min={100} max={400} showValue formatValue={(v) => `${(v / 100).toFixed(2)}×`} thumbLabel={t.zoom} />
          </Grow>
          <Button variant="ghost" size="sm" onClick={() => (setOx(0), setOy(0), setZoom(100))}>
            {t.center}
          </Button>
          <Chips label={t.size} value={size} onChange={setSize} className="w-full" options={[{ value: "0", label: t.original }, ...[1024, 512, 256, 128].map((v) => ({ value: String(v), label: `${v}px` }))]} />
          <MoreOptions c={c} className="w-full">
          <Grow>
            <Slider label={t.ring} value={ring} onChange={setRing} min={0} max={20} showValue formatValue={(v) => `${v}%`} thumbLabel={t.ring} />
          </Grow>
          {ring > 0 && <Swatches label={t.ringColor} value={ringColor} onChange={setRingColor} colors={BASIC} />}
          <Check label={t.fillBehind} v={fill} set={setFill} />
          {fill && <ColorField label={t.background} value={bg} onChange={setBg} />}
          </MoreOptions>
        </>
      }
    />
  );
}
