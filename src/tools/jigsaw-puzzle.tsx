"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { RefreshCw, Shuffle } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, ErrorText, FileDrop, Segmented, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { edgesOf, gridFor, tabs, tracePiece } from "./_games-sc/jigsaw";
import { randInt, shuffle } from "./_games-sc/rng";
import { Banner, clock, useClock } from "./_games-sc/ui";
import { fileBitmap } from "./kit-image";

const COUNTS = ["12", "24", "48", "96", "150"] as const;
const MAX_W = 720; // board size in logical px
const MAX_H = 520;

type Piece = { r: number; c: number; x: number; y: number; locked: boolean };

/** A colourful built-in picture so the puzzle works before any upload. */
function sampleImage(): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = 960;
  cv.height = 640;
  const g = cv.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, 640);
  sky.addColorStop(0, "#0f172a");
  sky.addColorStop(0.55, "#7c3aed");
  sky.addColorStop(1, "#f97316");
  g.fillStyle = sky;
  g.fillRect(0, 0, 960, 640);
  g.fillStyle = "#fde68a";
  g.beginPath();
  g.arc(700, 250, 90, 0, Math.PI * 2);
  g.fill();
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(255,255,255,${0.3 + (i % 5) / 10})`;
    g.fillRect((i * 137) % 960, (i * 71) % 300, 2, 2);
  }
  const hills = [["#14532d", 430, 0.004], ["#166534", 480, 0.006], ["#15803d", 540, 0.009]] as const;
  for (const [col, base, f] of hills) {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(0, 640);
    for (let x = 0; x <= 960; x += 10) g.lineTo(x, base + Math.sin(x * f + base) * 40 + Math.cos(x * f * 2.3) * 18);
    g.lineTo(960, 640);
    g.fill();
  }
  g.fillStyle = "#0b3b1e";
  for (let k = 0; k < 14; k++) {
    const x = 40 + k * 68, y = 560 + ((k * 37) % 50);
    g.beginPath();
    g.moveTo(x, y - 70);
    g.lineTo(x - 22, y);
    g.lineTo(x + 22, y);
    g.fill();
  }
  return cv;
}

export default function JigsawPuzzle({ t, c }: ToolProps) {
  const [count, setCount] = useState<(typeof COUNTS)[number]>("24");
  const [img, setImg] = useState<CanvasImageSource | null>(null);
  const [imgSize, setImgSize] = useState({ w: 960, h: 640 });
  const [file, setFile] = useState<File | null>(null);
  const [ghost, setGhost] = useState(true);
  const [seed, setSeed] = useState(0);
  const [pieces, setPieces] = useState<Piece[]>([]);
  const [order, setOrder] = useState<number[]>([]);
  const [scale, setScale] = useState(1);
  const [gameId, setGameId] = useState(0);
  const [started, setStarted] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const drag = useRef<{ i: number; dx: number; dy: number; el: HTMLElement } | null>(null);

  useEffect(() => {
    const s = sampleImage();
    setImg(s);
    setImgSize({ w: s.width, h: s.height });
  }, []);

  const [err, setErr] = useState<string | null>(null);
  const loadFile = async (f: File) => {
    let bmp: ImageBitmap;
    try {
      bmp = await fileBitmap(f);
    } catch {
      return setErr(t.badImage);
    }
    setErr(null);
    setFile(f);
    setImg(bmp);
    setImgSize({ w: bmp.width, h: bmp.height });
  };

  // Board fits inside MAX_W x MAX_H; the play area adds a tray below for loose pieces.
  const fit = Math.min(MAX_W / imgSize.w, MAX_H / imgSize.h);
  const bw = Math.round(imgSize.w * fit), bh = Math.round(imgSize.h * fit);
  const { cols, rows } = useMemo(() => gridFor(Number(count), imgSize.w / imgSize.h), [count, imgSize]);
  const pw = bw / cols, ph = bh / rows;
  const pad = Math.min(pw, ph) * 0.25;
  const margin = 24;
  const areaW = bw + margin * 2;
  const trayH = Math.max(ph * 2.2, Math.ceil((cols * rows) / Math.max(1, Math.floor(areaW / (pw * 0.9)))) * ph * 0.55 + ph);
  const areaH = bh + margin * 2 + trayH;
  const edges = useMemo(
    () => tabs(cols, rows, randInt),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cols, rows, seed, img],
  );

  const pieceEdges = useMemo(
    () => Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, cc) => edgesOf(r, cc, cols, rows, edges))),
    [edges, cols, rows],
  );

  const scatter = useCallback(() => {
    const ps: Piece[] = [];
    for (let r = 0; r < rows; r++)
      for (let cc = 0; cc < cols; cc++)
        ps.push({ r, c: cc, x: randInt(Math.max(1, Math.floor(areaW - pw))), y: bh + margin * 2 + randInt(Math.max(1, Math.floor(trayH - ph))), locked: false });
    setPieces(ps);
    setOrder(shuffle(ps.map((_, i) => i)));
    setStarted(false);
    setGameId((g) => g + 1);
  }, [rows, cols, areaW, pw, bh, trayH, ph]);

  useEffect(() => {
    if (img) scatter();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img, cols, rows, seed]);

  // Scale the logical play area to the container width.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1.4, el.clientWidth / areaW)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [areaW]);

  const placed = pieces.filter((p) => p.locked).length;
  const done = pieces.length > 0 && placed === pieces.length;
  const secs = useClock(started && !done, gameId);

  const home = (p: Piece) => ({ x: margin + p.c * pw - pad, y: margin + p.r * ph - pad });

  const settle = (i: number, x: number, y: number) => {
    setPieces((ps) =>
      ps.map((p, k) => {
        if (k !== i) return p;
        const h = home(p);
        const near = Math.hypot(x - h.x, y - h.y) < Math.min(pw, ph) * 0.3;
        if (near) setOrder((o) => [i, ...o.filter((k) => k !== i)]); // placed pieces sit under loose ones
        return near ? { ...p, x: h.x, y: h.y, locked: true } : { ...p, x, y };
      }),
    );
  };

  const toFront = (i: number) => setOrder((o) => [...o.filter((k) => k !== i), i]);

  const onDown = (e: React.PointerEvent, i: number) => {
    const p = pieces[i];
    if (p.locked) return;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const rect = wrap.current!.getBoundingClientRect();
    setStarted(true);
    drag.current = { i, el, dx: (e.clientX - rect.left) / scale - p.x, dy: (e.clientY - rect.top) / scale - p.y };
    toFront(i);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const rect = wrap.current!.getBoundingClientRect();
    const x = Math.max(-pad, Math.min(areaW - pw, (e.clientX - rect.left) / scale - d.dx));
    const y = Math.max(-pad, Math.min(areaH - ph, (e.clientY - rect.top) / scale - d.dy));
    d.el.style.transform = `translate(${x}px, ${y}px)`;
    d.el.dataset.x = String(x);
    d.el.dataset.y = String(y);
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.el.dataset.x == null) return;
    settle(d.i, Number(d.el.dataset.x), Number(d.el.dataset.y));
    delete d.el.dataset.x;
    delete d.el.dataset.y;
  };
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const p = pieces[i];
    if (p.locked) return;
    const step = e.shiftKey ? 40 : 8;
    const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (!d[e.key]) return;
    e.preventDefault();
    setStarted(true);
    toFront(i);
    settle(i, Math.max(-pad, Math.min(areaW - pw, p.x + d[e.key][0])), Math.max(-pad, Math.min(areaH - ph, p.y + d[e.key][1])));
  };

  return (
    <div className="space-y-4">
      <FileDrop onFiles={(fs) => fs[0] && loadFile(fs[0])} accept="image/*" c={c} hint={t.drop} compact />
      <ErrorText msg={err} />
      {file && <p className="text-sm text-text-secondary">{fmt(t.using, { name: file.name, size: formatBytes(file.size) })}</p>}
      <Controls>
        <Segmented value={count} onChange={setCount} label={t.pieces} showLabel options={COUNTS.map((n) => ({ value: n, label: n }))} />
        <Check label={t.ghost} v={ghost} set={setGhost} />
        <Button variant="secondary" onClick={() => setSeed((s) => s + 1)} className="gap-1.5">
          <Shuffle size={15} aria-hidden="true" />
          {t.newCut}
        </Button>
        <Button variant="secondary" onClick={scatter} className="gap-1.5">
          <RefreshCw size={15} aria-hidden="true" />
          {t.restart}
        </Button>
      </Controls>

      <Stats>
        <Stat label={t.placed} value={`${placed} / ${pieces.length}`} live />
        <Stat label={t.grid} value={`${cols} x ${rows}`} />
        <Stat label={t.time} value={clock(secs)} />
        <Stat label={t.progress} value={`${pieces.length ? Math.round((placed / pieces.length) * 100) : 0}%`} />
      </Stats>

      {done && <Banner tone="win">{fmt(t.won, { n: pieces.length, time: clock(secs) })}</Banner>}

      <div ref={wrap} dir="ltr" className="relative w-full overflow-hidden rounded-2xl border border-border bg-surface-section" style={{ height: areaH * scale }} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <div className="absolute start-0 top-0 origin-top-left" style={{ width: areaW, height: areaH, transform: `scale(${scale})` }}>
          <div className="absolute rounded-sm border-2 border-dashed border-border-hover bg-surface-card" style={{ left: margin, top: margin, width: bw, height: bh }}>
            {ghost && img && <GhostImage img={img} w={bw} h={bh} />}
          </div>
          {img &&
            order.map((i) => {
              const p = pieces[i];
              if (!p) return null;
              return (
                <PieceCanvas
                  key={`${gameId}-${i}`}
                  img={img}
                  imgW={imgSize.w}
                  r={p.r}
                  c={p.c}
                  pw={pw}
                  ph={ph}
                  pad={pad}
                  fit={fit}
                  edges={pieceEdges[p.r]?.[p.c] ?? edgesOf(0, 0, 1, 1, edges)}
                  x={p.x}
                  y={p.y}
                  locked={p.locked}
                  label={fmt(p.locked ? t.pieceLocked : t.piece, { r: p.r + 1, c: p.c + 1 })}
                  onPointerDown={(e) => onDown(e, i)}
                  onKeyDown={(e) => onKey(e, i)}
                />
              );
            })}
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.help}</p>
    </div>
  );
}

function GhostImage({ img, w, h }: { img: CanvasImageSource; w: number; h: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    cv.width = w;
    cv.height = h;
    cv.getContext("2d")!.drawImage(img, 0, 0, w, h);
  }, [img, w, h]);
  return <canvas ref={ref} className="h-full w-full opacity-25" aria-hidden="true" />;
}

function PieceCanvas(props: {
  img: CanvasImageSource; imgW: number; r: number; c: number; pw: number; ph: number; pad: number; fit: number;
  edges: ReturnType<typeof edgesOf>; x: number; y: number; locked: boolean; label: string;
  onPointerDown: (e: React.PointerEvent) => void; onKeyDown: (e: React.KeyboardEvent) => void;
}) {
  const { img, r, c, pw, ph, pad, fit, edges, x, y, locked, label } = props;
  const ref = useRef<HTMLCanvasElement>(null);
  const W = Math.ceil(pw + pad * 2), H = Math.ceil(ph + pad * 2);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * dpr;
    cv.height = H * dpr;
    const g = cv.getContext("2d")!;
    g.scale(dpr, dpr);
    g.beginPath();
    tracePiece(g, pad, pad, pw, ph, edges);
    g.save();
    g.clip();
    // Source rect in image pixels for this piece plus its tab padding.
    g.drawImage(img, (c * pw - pad) / fit, (r * ph - pad) / fit, W / fit, H / fit, 0, 0, W, H);
    g.restore();
    g.lineWidth = 1.2;
    g.strokeStyle = "rgba(0,0,0,0.45)";
    g.stroke();
  }, [img, r, c, pw, ph, pad, fit, edges, W, H]);
  return (
    <canvas
      ref={ref}
      tabIndex={locked ? -1 : 0}
      role="img"
      aria-label={label}
      onPointerDown={props.onPointerDown}
      onKeyDown={props.onKeyDown}
      className={cn("absolute start-0 top-0 touch-none focus-visible:outline-2 focus-visible:outline-brand-primary", locked ? "pointer-events-none" : "cursor-grab drop-shadow-md active:cursor-grabbing")}
      style={{ width: W, height: H, transform: `translate(${x}px, ${y}px)` }}
    />
  );
}
