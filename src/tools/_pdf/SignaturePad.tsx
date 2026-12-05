"use client";
// Create a signature image: draw it, type it in a handwriting-style font, or upload a photo/scan.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, FileDrop, Segmented, type Common } from "../kit";
import { fileBitmap } from "../kit-image";

export type Sig = { src: string; w: number; h: number };

const FONTS = [
  { value: '"Brush Script MT", "Segoe Script", "Lucida Handwriting", cursive', label: "Script" },
  { value: '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive', label: "Handwritten" },
  { value: '"Snell Roundhand", "Apple Chancery", "URW Chancery L", cursive', label: "Formal" },
  { value: 'Georgia, "Times New Roman", serif', label: "Serif" },
];

/** Crop transparent/white margins and return a PNG data URL with its size. */
function trim(cv: HTMLCanvasElement, makeTransparent = false): Sig | null {
  const ctx = cv.getContext("2d")!;
  const { width: W, height: H } = cv;
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  let x0 = W,
    y0 = H,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const light = d[i] > 200 && d[i + 1] > 200 && d[i + 2] > 200;
      if (makeTransparent && light) d[i + 3] = 0;
      else if (makeTransparent) {
        // Keep ink, flatten to a dark tone so scans of blue/black pens stay crisp.
        d[i + 3] = 255;
      }
      if (d[i + 3] > 20 && !(makeTransparent && light)) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  if (x1 < 0) return null;
  if (makeTransparent) ctx.putImageData(img, 0, 0);
  const pad = 4;
  const out = document.createElement("canvas");
  out.width = x1 - x0 + 1 + pad * 2;
  out.height = y1 - y0 + 1 + pad * 2;
  out.getContext("2d")!.drawImage(cv, x0 - pad, y0 - pad, out.width, out.height, 0, 0, out.width, out.height);
  return { src: out.toDataURL("image/png"), w: out.width, h: out.height };
}

export function SignaturePad({ t, c, onDone }: { t: Record<string, string>; c: Common; onDone: (s: Sig) => void }) {
  const [mode, setMode] = useState<"draw" | "type" | "upload">("draw");
  const [ink, setInk] = useState("#1a237e");
  const [name, setName] = useState("");
  const [font, setFont] = useState(FONTS[0].value);
  const [clean, setClean] = useState(true);
  const [empty, setEmpty] = useState(true);
  const cv = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const c2 = cv.current;
    if (!c2) return;
    c2.width = 900;
    c2.height = 300;
    setEmpty(true);
  }, [mode]);

  const pos = (e: React.PointerEvent) => {
    const r = cv.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 900, y: ((e.clientY - r.top) / r.height) * 300 };
  };
  const stroke = (a: { x: number; y: number }, b: { x: number; y: number }, pressure: number) => {
    const ctx = cv.current!.getContext("2d")!;
    ctx.strokeStyle = ink;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 3 + 4 * (pressure || 0.5);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };

  const typed = (): Sig | null => {
    if (!name.trim()) return null;
    const c2 = document.createElement("canvas");
    c2.width = 1400;
    c2.height = 300;
    const ctx = c2.getContext("2d")!;
    ctx.font = `120px ${font}`;
    ctx.fillStyle = ink;
    ctx.textBaseline = "middle";
    ctx.fillText(name, 20, 150, 1360);
    return trim(c2);
  };

  const upload = async (f: File) => {
    const bmp = await fileBitmap(f);
    const s = Math.min(1, 1200 / bmp.width);
    const c2 = document.createElement("canvas");
    c2.width = Math.round(bmp.width * s);
    c2.height = Math.round(bmp.height * s);
    c2.getContext("2d")!.drawImage(bmp, 0, 0, c2.width, c2.height);
    bmp.close();
    const sig = trim(c2, clean);
    if (sig) onDone(sig);
  };

  return (
    <div className="space-y-3">
      <Segmented
        label={t.signatureMode}
        value={mode}
        onChange={setMode}
        options={[
          { value: "draw", label: t.draw },
          { value: "type", label: t.type },
          { value: "upload", label: t.upload },
        ]}
      />
      {mode !== "upload" && (
        <div className="flex items-center gap-2">
          <span className="text-sm text-text-secondary">{t.ink}</span>
          {["#1a237e", "#000000", "#0d47a1", "#b71c1c"].map((s) => (
            <button key={s} type="button" aria-label={s} aria-pressed={ink === s} onClick={() => setInk(s)} className={`h-6 w-6 rounded-full border ${ink === s ? "ring-2 ring-brand-primary/50" : "border-border"}`} style={{ background: s }} />
          ))}
        </div>
      )}
      {mode === "draw" && (
        <>
          <canvas
            ref={cv}
            aria-label={t.drawHere}
            className="aspect-[3/1] w-full touch-none rounded-xl border border-dashed border-border-hover bg-white"
            onPointerDown={(e) => {
              (e.target as Element).setPointerCapture(e.pointerId);
              drawing.current = pos(e);
              stroke(drawing.current, { x: drawing.current.x + 0.1, y: drawing.current.y }, e.pressure);
              setEmpty(false);
            }}
            onPointerMove={(e) => {
              if (!drawing.current) return;
              const p = pos(e);
              stroke(drawing.current, p, e.pressure);
              drawing.current = p;
            }}
            onPointerUp={() => (drawing.current = null)}
          />
          <p className="text-xs text-text-tertiary">{t.drawHere}</p>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => (cv.current!.getContext("2d")!.clearRect(0, 0, 900, 300), setEmpty(true))}>
              {c.clear}
            </Button>
            <Button
              size="sm"
              disabled={empty}
              onClick={() => {
                const copy = document.createElement("canvas");
                copy.width = 900;
                copy.height = 300;
                copy.getContext("2d")!.drawImage(cv.current!, 0, 0);
                const s = trim(copy);
                if (s) onDone(s);
              }}
            >
              {t.useSignature}
            </Button>
          </div>
        </>
      )}
      {mode === "type" && (
        <>
          <Input label={t.yourName} value={name} onChange={(e) => setName(e.target.value)} dir="auto" />
          <Select label={t.style} value={font} onChange={setFont} options={FONTS} />
          <div className="grid min-h-20 place-items-center overflow-hidden rounded-xl border border-border bg-white px-3 text-4xl" style={{ fontFamily: font, color: ink }} dir="auto">
            {name || " "}
          </div>
          <Button size="sm" disabled={!name.trim()} onClick={() => {
              const s = typed();
              if (s) onDone(s);
            }}>
            {t.useSignature}
          </Button>
        </>
      )}
      {mode === "upload" && (
        <>
          <FileDrop c={c} compact accept="image/*" hint={t.uploadHint} onFiles={(f) => f[0] && upload(f[0])} />
          <Check label={t.removeBackground} v={clean} set={setClean} />
        </>
      )}
    </div>
  );
}
