"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Maximize, Play } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Panel, Segmented, fmt, type ToolProps } from "./kit";

const COLORS = [
  { id: "black", hex: "#000000" },
  { id: "white", hex: "#ffffff" },
  { id: "red", hex: "#ff0000" },
  { id: "green", hex: "#00ff00" },
  { id: "blue", hex: "#0000ff" },
  { id: "cyan", hex: "#00ffff" },
  { id: "magenta", hex: "#ff00ff" },
  { id: "yellow", hex: "#ffff00" },
  { id: "gray", hex: "#808080" },
] as const;

type Mode = "solid" | "flash";

export default function DeadPixelTest({ t }: ToolProps) {
  const [idx, setIdx] = useState(0);
  const [full, setFull] = useState(false);
  const [auto, setAuto] = useState(false);
  const [mode, setMode] = useState<Mode>("solid");
  const [flashOk, setFlashOk] = useState(false);
  const [hideHint, setHideHint] = useState(false);
  const [size, setSize] = useState("100");
  const [pos, setPos] = useState({ x: 40, y: 40 });
  const [screen, setScreen] = useState("");
  const stage = useRef<HTMLDivElement>(null);
  const flashBox = useRef<HTMLDivElement>(null);
  const n = COLORS.length;
  const col = COLORS[idx];

  useEffect(() => {
    const dpr = window.devicePixelRatio || 1;
    setScreen(`${Math.round(window.screen.width * dpr)} × ${Math.round(window.screen.height * dpr)}`);
  }, []);

  const go = (d: number) => setIdx((i) => (i + d + n) % n);

  // Fullscreen enter/exit tracking.
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === stage.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const enter = async () => {
    setHideHint(false);
    try {
      await stage.current?.requestFullscreen();
    } catch {
      setFull(true); // no Fullscreen API (iPhone): fall back to a fixed overlay
    }
  };
  const exit = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    setFull(false);
  };

  // Keys while full screen: arrows/space step colours, Esc leaves.
  useEffect(() => {
    if (!full) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === " ") go(1);
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") go(-1);
      else if (e.key === "Escape") exit();
      else return;
      e.preventDefault();
      setHideHint(true);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);

  // Auto-cycle every 2 s.
  useEffect(() => {
    if (!auto || mode !== "solid") return;
    const id = setInterval(() => go(1), 2000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, mode]);

  // Stuck-pixel flasher: fast random RGB noise in a small draggable square.
  useEffect(() => {
    if (mode !== "flash" || !flashOk) return;
    let raf = 0;
    const cv = flashBox.current?.querySelector("canvas");
    if (!cv) return;
    const s = 32;
    cv.width = cv.height = s;
    const g = cv.getContext("2d")!;
    const img = g.createImageData(s, s);
    const rnd = new Uint8Array(s * s);
    const tick = () => {
      crypto.getRandomValues(rnd);
      for (let i = 0; i < s * s; i++) {
        const v = rnd[i] % 3;
        img.data[i * 4] = v === 0 ? 255 : 0;
        img.data[i * 4 + 1] = v === 1 ? 255 : 0;
        img.data[i * 4 + 2] = v === 2 ? 255 : 0;
        img.data[i * 4 + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mode, flashOk, full]);

  // Drag the flasher square over the stuck pixel.
  const drag = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = stage.current?.getBoundingClientRect();
    if (!box || e.buttons !== 1) return;
    setPos({ x: ((e.clientX - box.left) / box.width) * 100, y: ((e.clientY - box.top) / box.height) * 100 });
  };
  const nudge = (e: React.KeyboardEvent) => {
    const d = e.shiftKey ? 5 : 1;
    const m: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] };
    const v = m[e.key];
    if (!v) return;
    e.preventDefault();
    e.stopPropagation();
    setPos((p) => ({ x: Math.max(0, Math.min(100, p.x + v[0])), y: Math.max(0, Math.min(100, p.y + v[1])) }));
  };

  const flashing = mode === "flash" && flashOk;
  return (
    <div className="space-y-4">
      <Panel className="space-y-4">
        <Segmented
          showLabel
          label={t.mode}
          value={mode}
          onChange={setMode}
          options={[
            { value: "solid", label: t.m_solid },
            { value: "flash", label: t.m_flash },
          ]}
        />
        {mode === "solid" ? (
          <>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t.color}>
              {COLORS.map((c, i) => (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={i === idx}
                  aria-label={t[`c_${c.id}`]}
                  title={t[`c_${c.id}`]}
                  onClick={() => setIdx(i)}
                  className={cn("size-10 rounded-lg border-2 focus-visible:shadow-focus focus-visible:outline-none", i === idx ? "border-brand-primary ring-2 ring-brand-primary/40" : "border-border")}
                  style={{ background: c.hex }}
                />
              ))}
            </div>
            <Check label={t.autoCycle} v={auto} set={setAuto} />
          </>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-text-secondary">{t.flashHint}</p>
            <div className="rounded-xl border border-semantic-warning/50 bg-semantic-warning/10 p-3 text-sm text-text-primary">{t.photosensitive}</div>
            <Check label={t.flashConfirm} v={flashOk} set={setFlashOk} />
            <Segmented
              showLabel
              label={t.flashSize}
              value={size}
              onChange={setSize}
              options={["50", "100", "200"].map((s) => ({ value: s, label: `${s} px` }))}
            />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" className="gap-1.5" onClick={enter} disabled={mode === "flash" && !flashOk}>
            <Maximize size={15} aria-hidden="true" />
            {t.fullscreen}
          </Button>
          {mode === "solid" && (
            <Button variant="secondary" className="gap-1.5" onClick={() => go(1)}>
              <Play size={15} aria-hidden="true" />
              {t.next}
            </Button>
          )}
          {screen && <span className="text-xs text-text-tertiary">{fmt(t.screenInfo, { res: screen })}</span>}
        </div>
      </Panel>

      {/* The stage: a preview inline, and the same element goes full screen. */}
      <div
        ref={stage}
        onClick={() => mode === "solid" && (setHideHint(true), go(1))}
        onPointerMove={flashing ? drag : undefined}
        onPointerDown={flashing ? drag : undefined}
        className={cn("relative overflow-hidden", full ? "fixed inset-0 z-[100] cursor-none" : "aspect-video w-full cursor-pointer rounded-2xl border border-border")}
        style={{ background: mode === "solid" ? col.hex : "#000" }}
        aria-label={mode === "solid" ? fmt(t.stageLabel, { color: t[`c_${col.id}`] }) : t.flashStage}
        role="img"
      >
        {flashing && (
          <div
            ref={flashBox}
            tabIndex={0}
            role="slider"
            aria-label={t.flashMove}
            aria-valuetext={`${Math.round(pos.x)}%, ${Math.round(pos.y)}%`}
            onKeyDown={nudge}
            className="absolute -translate-x-1/2 -translate-y-1/2 cursor-move focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            style={{ left: `${pos.x}%`, top: `${pos.y}%`, width: +size, height: +size }}
          >
            <canvas className="block size-full [image-rendering:pixelated]" />
          </div>
        )}
        {full && !hideHint && (
          <div className="pointer-events-none absolute inset-x-0 bottom-6 mx-auto w-fit max-w-[90%] rounded-xl bg-black/70 px-4 py-2 text-center text-sm text-white">{mode === "solid" ? t.fsHint : t.fsHintFlash}</div>
        )}
        {full && !document.fullscreenElement && (
          <button type="button" onClick={(e) => (e.stopPropagation(), exit())} className="absolute end-3 top-3 rounded-lg bg-black/60 px-3 py-1.5 text-sm text-white">
            {t.exit}
          </button>
        )}
      </div>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
