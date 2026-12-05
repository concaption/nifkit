"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Slider } from "@/components/ui/Slider";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Download, Eye, Print, RefreshCw } from "@/components/icons";
import { Controls, Segmented, Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { E, N, S, W, generate, solvePath, step, toSvg, wallPath, type Maze } from "./_games-sc/maze";
import { randInt } from "./_games-sc/rng";
import { Banner, clock, esc, printHtml, useClock, useSwipe } from "./_games-sc/ui";

const CELL = 20;

export default function MazeGame({ t }: ToolProps) {
  const [w, setW] = useState(15);
  const [h, setH] = useState(15);
  const [algo, setAlgo] = useState<"backtracker" | "prim">("backtracker");
  const [seed, setSeed] = useState(0);
  const maze: Maze = useMemo(
    () => generate(w, h, algo, randInt),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [w, h, algo, seed],
  );
  const [pos, setPos] = useState(0);
  const [trail, setTrail] = useState<number[]>([0]);
  const [showSol, setShowSol] = useState(false);
  const [steps, setSteps] = useState(0);
  const boardRef = useRef<HTMLDivElement>(null);
  const goal = w * h - 1;

  useEffect(() => {
    setPos(0);
    setTrail([0]);
    setShowSol(false);
    setSteps(0);
  }, [maze]);

  const solution = useMemo(() => solvePath(maze, 0, goal), [maze, goal]);
  const won = pos === goal;
  const secs = useClock(steps > 0 && !won, maze);

  const move = useCallback(
    (side: number) => {
      if (won) return;
      const j = step(maze, pos, side);
      if (j < 0) return;
      setPos(j);
      setSteps((s) => s + 1);
      // Walking back over the trail shortens it, so it always shows the current route.
      setTrail((tr) => (tr.length > 1 && tr[tr.length - 2] === j ? tr.slice(0, -1) : [...tr, j]));
    },
    [maze, pos, won],
  );

  const keyMap: Record<string, number> = { ArrowUp: N, ArrowDown: S, ArrowLeft: W, ArrowRight: E, w: N, s: S, a: W, d: E, W: N, S: S, A: W, D: E };
  const onKey = (e: React.KeyboardEvent) => {
    const side = keyMap[e.key];
    if (side == null) return;
    e.preventDefault();
    move(side);
  };
  const swipe = useSwipe((d) => move(d === "up" ? N : d === "down" ? S : d === "left" ? W : E));

  const pad = CELL / 2;
  const vw = w * CELL + pad * 2, vh = h * CELL + pad * 2;
  const centre = (i: number) => [pad + (i % w) * CELL + CELL / 2, pad + Math.floor(i / w) * CELL + CELL / 2];
  const pts = (cells: number[]) => cells.map((i) => centre(i).join(" ")).join("L");
  const [px, py] = centre(pos);
  const [gx, gy] = centre(goal);

  const svgFile = (withSol: boolean, cell = 24) => toSvg(maze, cell, { wall: "#111", bg: "#fff", path: withSol ? solution : undefined });

  const downloadPng = async (withSol: boolean) => {
    const svg = svgFile(withSol, 24);
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    img.src = url;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = img.width * 2;
    cv.height = img.height * 2;
    const ctx = cv.getContext("2d")!;
    ctx.scale(2, 2);
    ctx.drawImage(img, 0, 0);
    URL.revokeObjectURL(url);
    cv.toBlob((b) => b && download(b, withSol ? `maze-${w}x${h}-solution.png` : `maze-${w}x${h}.png`), "image/png");
  };

  const print = () =>
    printHtml(
      t.printTitle,
      `<h1>${esc(fmt(t.printHeading, { w, h }))}</h1><p>${esc(t.printHint)}</p>${svgFile(false)}<h1 class="pb">${esc(t.answerKey)}</h1>${svgFile(true)}`,
      "svg{max-width:100%;height:auto}",
    );

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-44">
          <Slider label={t.width} min={5} max={60} value={w} onChange={setW} thumbLabel={t.width} showValue />
        </div>
        <div className="w-44">
          <Slider label={t.height} min={5} max={60} value={h} onChange={setH} thumbLabel={t.height} showValue />
        </div>
        <Segmented value={algo} onChange={setAlgo} label={t.style} showLabel options={[{ value: "backtracker", label: t.longCorridors }, { value: "prim", label: t.manyBranches }]} />
      </Controls>

      <Stats>
        <Stat label={t.steps} value={steps} live />
        <Stat label={t.time} value={clock(secs)} />
        <Stat label={t.shortest} value={solution.length - 1} />
        <Stat label={t.size} value={`${w} x ${h}`} />
      </Stats>

      {won && <Banner tone="win">{fmt(t.won, { steps, best: solution.length - 1, time: clock(secs) })}</Banner>}

      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => setSeed((s) => s + 1)} className="gap-1.5">
          <RefreshCw size={15} aria-hidden="true" />
          {t.newMaze}
        </Button>
        <Button variant="secondary" onClick={() => setShowSol((v) => !v)} aria-pressed={showSol} className="gap-1.5">
          <Eye size={15} aria-hidden="true" />
          {showSol ? t.hideSolution : t.showSolution}
        </Button>
        <Button variant="secondary" onClick={print} className="gap-1.5">
          <Print size={15} aria-hidden="true" />
          {t.print}
        </Button>
        <Button variant="secondary" onClick={() => download(svgFile(false), `maze-${w}x${h}.svg`, "image/svg+xml")} className="gap-1.5">
          <Download size={15} aria-hidden="true" />
          SVG
        </Button>
        <Button variant="secondary" onClick={() => downloadPng(false)} className="gap-1.5">
          <Download size={15} aria-hidden="true" />
          PNG
        </Button>
        <Button variant="ghost" onClick={() => downloadPng(true)}>
          {t.pngSolution}
        </Button>
      </div>

      <div
        ref={boardRef}
        tabIndex={0}
        role="application"
        aria-label={fmt(t.boardLabel, { x: (pos % w) + 1, y: Math.floor(pos / w) + 1 })}
        aria-describedby="maze-help"
        onKeyDown={onKey}
        {...swipe}
        dir="ltr"
        className="touch-none overflow-auto rounded-xl border border-border bg-surface-card p-2 focus-visible:shadow-focus focus-visible:outline-none"
      >
        <svg viewBox={`0 0 ${vw} ${vh}`} className="mx-auto block h-auto w-full text-text-primary" style={{ maxWidth: Math.max(320, w * 28) }}>
          <rect x={gx - CELL / 2 + 2} y={gy - CELL / 2 + 2} width={CELL - 4} height={CELL - 4} rx={3} className="fill-semantic-success-muted" />
          {showSol && <path d={`M${pts(solution)}`} fill="none" className="stroke-semantic-warning" strokeWidth={CELL / 5} strokeLinecap="round" strokeLinejoin="round" opacity={0.7} />}
          {trail.length > 1 && <path d={`M${pts(trail)}`} fill="none" className="stroke-brand-primary" strokeWidth={CELL / 4} strokeLinecap="round" strokeLinejoin="round" opacity={0.45} />}
          <path d={wallPath(maze, CELL, pad)} stroke="currentColor" strokeWidth={2.5} strokeLinecap="square" fill="none" />
          <circle cx={px} cy={py} r={CELL / 3} className="fill-brand-primary" />
        </svg>
      </div>

      <div dir="ltr" className="grid w-max grid-cols-3 gap-1">
        <span />
        <IconButton label={t.up} variant="secondary" onClick={() => move(N)}><ArrowUp /></IconButton>
        <span />
        <IconButton label={t.left} variant="secondary" onClick={() => move(W)}><ArrowLeft /></IconButton>
        <IconButton label={t.down} variant="secondary" onClick={() => move(S)}><ArrowDown /></IconButton>
        <IconButton label={t.right} variant="secondary" onClick={() => move(E)}><ArrowRight /></IconButton>
      </div>
      <p id="maze-help" className="text-xs text-text-tertiary">{t.help}</p>
    </div>
  );
}
