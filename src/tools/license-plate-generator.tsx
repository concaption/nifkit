"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Download, Shuffle } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, CopyButton, Panel, PaneHeader, download, fmt, type ToolProps } from "./kit";
import { randInt } from "./_random/rng";
import { clampInt } from "./_random-2/util";
import { FORMATS, makePlate, type PlateFormat } from "./_random-2/plates";

const FONT = '"DIN Alternate", "DIN Condensed", "Roboto Condensed", "Arial Narrow", "Helvetica Neue", Arial, sans-serif';

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Text squeezed horizontally to fit maxW (plates use condensed type). */
function fitText(g: CanvasRenderingContext2D, s: string, cx: number, cy: number, size: number, maxW: number, weight = 700) {
  g.font = `${weight} ${size}px ${FONT}`;
  const w = g.measureText(s).width;
  const k = Math.min(1, maxW / w);
  g.save();
  g.translate(cx, cy);
  g.scale(k, 1);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(s, 0, 0);
  g.restore();
}

function drawPlate(cv: HTMLCanvasElement, f: PlateFormat, text: string, ukFront: boolean) {
  const W = 1040;
  const H = Math.round(W / f.ratio);
  const pad = 16;
  cv.width = W + pad * 2;
  cv.height = H + pad * 2;
  const g = cv.getContext("2d")!;
  g.clearRect(0, 0, cv.width, cv.height);
  g.translate(pad, pad);
  const bg = f.style === "uk" && ukFront ? "#ffffff" : f.bg;
  const r = f.style === "us" || f.style === "ca" ? 36 : 22;
  // Shadow, body and border.
  g.save();
  g.shadowColor = "rgba(0,0,0,.25)";
  g.shadowBlur = 14;
  g.shadowOffsetY = 4;
  roundRect(g, 0, 0, W, H, r);
  g.fillStyle = bg;
  g.fill();
  g.restore();
  g.lineWidth = 6;
  g.strokeStyle = f.style === "us" || f.style === "ca" ? f.accent ?? "#222" : "#1b1b1b";
  roundRect(g, 5, 5, W - 10, H - 10, r - 4);
  g.stroke();
  g.fillStyle = f.fg;
  let left = 20;
  if (f.band) {
    // Blue identifier band on the start side with the country code.
    const bw = Math.round(H * 0.42);
    g.save();
    roundRect(g, 8, 8, bw, H - 16, r - 8);
    g.clip();
    g.fillStyle = f.accent ?? "#003399";
    g.fillRect(8, 8, bw, H - 16);
    if (f.style === "eu") {
      // Ring of twelve stars.
      g.fillStyle = "#ffcc00";
      const cx = 8 + bw / 2,
        cy = 8 + (H - 16) * 0.34,
        rr = bw * 0.26;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        g.beginPath();
        g.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, bw * 0.035, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.fillStyle = "#ffffff";
    fitText(g, f.band, 8 + bw / 2, f.style === "eu" ? 8 + (H - 16) * 0.76 : H / 2, H * (f.band.length > 2 ? 0.2 : 0.28), bw - 12);
    g.restore();
    left = 8 + bw + 10;
  }
  let top = 0;
  if (f.header) {
    g.fillStyle = f.accent ?? f.fg;
    if (f.style === "br") {
      g.fillRect(8, 8, W - 16, H * 0.24);
      g.fillStyle = "#ffffff";
      fitText(g, f.header, W / 2, 8 + H * 0.12, H * 0.16, W * 0.5);
      top = H * 0.26;
    } else {
      const script = f.style === "us" && f.header === "California";
      g.font = script ? `italic 700 ${H * 0.2}px "Brush Script MT", "Segoe Script", cursive` : `700 ${H * 0.13}px ${FONT}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(f.header, W / 2, H * 0.17);
      top = H * 0.22;
    }
  }
  g.fillStyle = f.fg;
  const avail = W - left - 24;
  const mid = top + (H - top) / 2 + (f.header && f.style !== "br" ? -H * 0.02 : 0);
  fitText(g, text, left + avail / 2, mid + H * 0.02, (H - top) * (f.header ? 0.62 : 0.72), avail * 0.94);
  g.setTransform(1, 0, 0, 1, 0, 0);
}

export default function LicensePlateGenerator({ t, c }: ToolProps) {
  const [id, setId] = useState("uk");
  const [count, setCount] = useState<number | null>(8);
  const [list, setList] = useState<string[]>([]);
  const [sel, setSel] = useState(0);
  const [custom, setCustom] = useState("");
  const [ukFront, setUkFront] = useState(false);
  const cv = useRef<HTMLCanvasElement>(null);
  const f = FORMATS.find((x) => x.id === id) ?? FORMATS[0];

  const run = useCallback(() => {
    const n = clampInt(count, 1, 100, 8);
    setList(Array.from({ length: n }, () => makePlate(f, randInt)));
    setSel(0);
  }, [f, count]);
  useEffect(() => {
    run();
  }, [run]);

  const shown = (custom.trim() || list[sel] || "").toUpperCase().slice(0, 12);
  useEffect(() => {
    if (cv.current && shown) drawPlate(cv.current, f, shown, ukFront);
  }, [f, shown, ukFront]);

  const save = () => cv.current?.toBlob((b) => b && download(b, `plate-${shown.replace(/[^A-Z0-9]+/g, "-")}.png`), "image/png");

  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.region} value={id} onChange={setId} containerClassName="w-64" options={FORMATS.map((x) => ({ value: x.id, label: t[`r_${x.id.replace("-", "_")}`] }))} />
        <div className="w-36">
          <NumberField label={t.count} value={count} onChange={setCount} min={1} max={100} />
        </div>
        {f.style === "uk" && <Check label={t.ukFront} v={ukFront} set={setUkFront} />}
        <Button variant="primary" className="gap-1.5" onClick={run}>
          <Shuffle size={15} aria-hidden="true" />
          {c.generate}
        </Button>
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Panel>
          <PaneHeader label={fmt(t.plates, { n: list.length })}>
            <CopyButton text={list.join("\n")} c={c} label={t.copyAll} />
          </PaneHeader>
          <div role="listbox" aria-label={t.plates} className="grid max-h-96 grid-cols-2 gap-2 overflow-auto">
            {list.map((p, i) => (
              <button
                key={i}
                type="button"
                role="option"
                aria-selected={i === sel && !custom}
                onClick={() => {
                  setSel(i);
                  setCustom("");
                }}
                className={cn(
                  "rounded-lg border px-2 py-2 text-center font-mono text-sm font-semibold tracking-wide transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                  i === sel && !custom ? "border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border bg-surface-section text-text-primary hover:border-border-hover",
                )}
                dir="ltr"
              >
                {p}
              </button>
            ))}
          </div>
        </Panel>
        <Panel className="space-y-3">
          <div className="grid place-items-center rounded-xl bg-surface-section p-3">
            <canvas ref={cv} role="img" aria-label={fmt(t.previewAlt, { p: shown })} className="h-auto w-full max-w-xl" />
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-48 flex-1">
              <Input label={t.custom} value={custom} maxLength={12} onChange={(e) => setCustom(e.target.value)} placeholder={list[sel]} dir="ltr" />
            </div>
            <Button variant="primary" className="gap-1.5" onClick={save} disabled={!shown}>
              <Download size={15} aria-hidden="true" />
              PNG
            </Button>
          </div>
          <p className="text-xs text-text-tertiary">{t[`n_${f.id.replace("-", "_")}`]}</p>
        </Panel>
      </div>
      <p className="text-xs text-text-tertiary">{t.disclaimer}</p>
    </div>
  );
}
