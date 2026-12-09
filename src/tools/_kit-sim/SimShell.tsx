"use client";
// Sim kit: the standard frame for every simulation tool. Canvas on the start side (sticky on phones), settings on the
// end side, a floating transport pill (play / pause / step / reset / speed / snapshot / record / share) and a
// backend badge so people can see whether WebGPU, WebGL2 or the CPU is doing the work.
//
// Strings: the shell reads the `sim*` keys from the tool's `t`. Copy them from ./strings.en.json into the tool's
// en.json entry (every sim tool carries its own copy so translators see them in context).
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Camera, Pause, Play, RotateCcw, Share2, SkipForward, StopCircle, Video } from "@/components/icons";
import { cn } from "@/lib/utils";
import { CanvasToolbar, EditorLayout, ToolbarButton, ToolbarDivider, copyText, download, fmt } from "../kit";
import type { BackendKind } from "./backend";
import { recordingSupported, snapshotPng, startRecording, type Recording } from "./capture";
import { SPEEDS, type SimLoop } from "./loop";
import { sceneLink } from "./scene-url";

export type SimBackend = { kind: BackendKind; why: "auto" | "forced" | "fallback" } | null;

export type SimShellProps = {
  t: Record<string, string>;
  loop: SimLoop;
  backend: SimBackend;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  /** Canvas size changed: CSS pixels and device pixel ratio (the shell already set canvas.width/height). */
  onResize?: (w: number, h: number, dpr: number) => void;
  /** Cap on device pixel ratio for the backing store (big grids look the same at 1). Default 2. */
  maxDpr?: number;
  inspector: ReactNode;
  /** Accessible name of the canvas, e.g. "Life grid. Draw with the pointer." */
  canvasLabel: string;
  /** Reset the scene (the transport's reset button). */
  onReset?: () => void;
  /** Serializable scene for the share link (`#s=`), sync or async. Omit to hide Share. */
  getScene?: () => unknown | Promise<unknown>;
  /** Redraw right before a snapshot (WebGL/WebGPU canvases clear after compositing). */
  redraw?: () => void;
  /** Base of downloaded file names, e.g. "game-of-life". */
  fileBase: string;
  /** Tool buttons (brush, eraser, pan, fit) in a vertical pill on the canvas end edge. */
  tools?: ReactNode;
  /** Small stats over the canvas (top-start, under the backend badge). */
  hud?: ReactNode;
  /** Over-canvas overlay (empty state, legend). */
  overlay?: ReactNode;
  /** Text under the canvas on wide screens (gesture hint). */
  footHint?: ReactNode;
  cursor?: string;
  speeds?: readonly number[];
  /** Hide the step button (continuous sims where one step is invisible). */
  noStep?: boolean;
  /** Extra keyboard shortcuts while the canvas has focus. Return true when handled. */
  onKey?: (e: React.KeyboardEvent) => boolean;
  /** Message to show in the live region (e.g. "Pattern loaded"). Changing it shows it for a few seconds. */
  notice?: string | null;
  height?: string;
};

const BACKEND_NAME: Record<BackendKind, string> = { webgpu: "WebGPU", webgl2: "WebGL2", cpu: "CPU" };

export function SimShell(p: SimShellProps) {
  const { t, loop, backend, canvasRef } = p;
  const hostRef = useRef<HTMLDivElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [rec, setRec] = useState<Recording | null>(null);
  const [recSec, setRecSec] = useState(0);
  const [canRec, setCanRec] = useState(false);
  const onResize = useRef(p.onResize);
  onResize.current = p.onResize;
  const invalidate = loop.invalidate;
  const maxDpr = p.maxDpr ?? 2;

  useEffect(() => setCanRec(recordingSupported()), []);

  const flash = useCallback((m: string) => {
    setMsg(m);
    window.setTimeout(() => setMsg((cur) => (cur === m ? null : cur)), 2600);
  }, []);
  useEffect(() => {
    if (p.notice) flash(p.notice);
  }, [p.notice, flash]);

  // Backing store follows the host size and device pixel ratio.
  useEffect(() => {
    const host = hostRef.current,
      cv = canvasRef.current;
    if (!host || !cv) return;
    let last = "";
    const apply = () => {
      const r = host.getBoundingClientRect();
      const w = Math.max(1, Math.floor(r.width)),
        h = Math.max(1, Math.floor(r.height));
      const dpr = Math.min(maxDpr, window.devicePixelRatio || 1);
      const key = `${w}x${h}@${dpr}`;
      if (key === last) return;
      last = key;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      cv.style.width = w + "px";
      cv.style.height = h + "px";
      onResize.current?.(w, h, dpr);
      invalidate();
    };
    const ro = new ResizeObserver(apply);
    ro.observe(host);
    apply();
    return () => ro.disconnect();
  }, [canvasRef, maxDpr, invalidate]);

  // Recording clock.
  useEffect(() => {
    if (!rec) return;
    const id = window.setInterval(() => setRecSec(Math.floor((performance.now() - rec.startedAt) / 1000)), 250);
    return () => window.clearInterval(id);
  }, [rec]);

  const snapshot = async () => {
    const cv = canvasRef.current;
    if (!cv) return;
    const blob = await snapshotPng(cv, p.redraw);
    if (blob) download(blob, `${p.fileBase}.png`);
  };

  const toggleRec = async () => {
    const cv = canvasRef.current;
    if (!cv) return;
    if (rec) {
      const r = await rec.stop();
      setRec(null);
      download(r.blob, `${p.fileBase}.${r.ext}`);
      return;
    }
    if (!loop.playing) loop.setPlaying(true);
    setRecSec(0);
    const r = startRecording(cv, {
      onAutoStop: (out) => {
        setRec(null);
        download(out.blob, `${p.fileBase}.${out.ext}`);
      },
    });
    setRec(r);
  };

  const share = async () => {
    if (!p.getScene) return;
    try {
      const scene = await p.getScene();
      if (scene == null) throw new Error("no scene");
      const link = await sceneLink(scene);
      window.history.replaceState(window.history.state, "", link);
      await copyText(link);
      flash(link.length > 8000 ? t.simLinkLong : t.simLinkCopied);
    } catch {
      flash(t.simLinkFailed);
    }
  };

  const speeds = p.speeds ?? SPEEDS;
  const nextSpeed = () => {
    const i = speeds.indexOf(loop.speed);
    loop.setSpeed(speeds[(i + 1) % speeds.length]);
  };
  const speedText = loop.speed < 1 ? `${loop.speed}x`.replace(/^0/, "") : `${loop.speed}x`;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget && (e.target as HTMLElement).tagName !== "CANVAS") return;
    if (p.onKey?.(e)) return;
    if (e.key === " " || e.key === "k") {
      e.preventDefault();
      loop.toggle();
    } else if (e.key === "." && !p.noStep) {
      e.preventDefault();
      loop.stepOnce();
    }
  };

  const reducedHint = loop.reducedMotion && !loop.playing && loop.steps === 0;

  const canvas = (
    <div ref={hostRef} className="absolute inset-0 overflow-hidden" onKeyDown={onKeyDown}>
      <canvas
        ref={canvasRef}
        tabIndex={0}
        role="img"
        aria-label={p.canvasLabel}
        className={cn("block h-full w-full touch-none select-none outline-none focus-visible:shadow-focus", p.cursor ?? "cursor-crosshair")}
      />
      <div className="pointer-events-none absolute start-3 top-3 flex max-w-[70%] flex-col items-start gap-1.5">
        {backend && (
          <span
            className="pointer-events-auto rounded-full border border-border bg-surface-card/90 px-2.5 py-0.5 text-[11px] font-semibold text-text-secondary shadow-xs backdrop-blur"
            title={backend.why === "fallback" ? t.simBackendFallback : backend.why === "forced" ? t.simBackendForced : t.simBackendAuto}
            dir="ltr"
          >
            {BACKEND_NAME[backend.kind]}
          </span>
        )}
        {p.hud}
      </div>
      {loop.playing && loop.fps > 0 && (
        <span className="pointer-events-none absolute end-3 top-3 rounded-full bg-surface-card/80 px-2 py-0.5 text-[11px] tabular-nums text-text-tertiary" dir="ltr">
          {fmt(t.simFps, { n: loop.fps })}
        </span>
      )}
      {rec && (
        <span className="pointer-events-none absolute end-3 top-9 flex items-center gap-1.5 rounded-full bg-semantic-error px-2 py-0.5 text-[11px] font-semibold text-semantic-error-foreground" dir="ltr">
          <span className="h-1.5 w-1.5 rounded-full bg-semantic-error-foreground" />
          {fmt(t.simRecording, { s: recSec })}
        </span>
      )}
      {p.overlay}
      {p.tools && (
        <div className="absolute end-3 top-1/2 -translate-y-1/2">
          <CanvasToolbar label={t.simTools} className="flex-col">
            {p.tools}
          </CanvasToolbar>
        </div>
      )}
      {reducedHint && (
        <div className="pointer-events-none absolute inset-x-3 top-12 mx-auto max-w-sm rounded-xl border border-border bg-surface-card/95 px-3 py-2 text-center text-xs text-text-secondary shadow-card">{t.simReducedMotion}</div>
      )}
      <div aria-live="polite" className="pointer-events-none absolute inset-x-3 bottom-20 flex justify-center">
        {msg && <span className="max-w-full rounded-full bg-text-primary px-3 py-1 text-xs text-surface-card shadow-elevated">{msg}</span>}
      </div>
    </div>
  );

  const toolbar = (
    <CanvasToolbar label={t.simTransport}>
      <ToolbarButton label={loop.playing ? t.simPause : t.simPlay} shortcut="Space" onClick={loop.toggle}>
        {loop.playing ? <Pause /> : <Play />}
      </ToolbarButton>
      {!p.noStep && (
        <ToolbarButton label={t.simStep} shortcut="." onClick={loop.stepOnce}>
          <SkipForward />
        </ToolbarButton>
      )}
      {p.onReset && (
        <ToolbarButton label={t.simReset} onClick={p.onReset}>
          <RotateCcw />
        </ToolbarButton>
      )}
      <ToolbarButton label={fmt(t.simSpeed, { x: speedText })} onClick={nextSpeed}>
        <span className="text-[11px] font-semibold tabular-nums" dir="ltr">
          {speedText}
        </span>
      </ToolbarButton>
      <ToolbarDivider />
      <ToolbarButton label={t.simSnapshot} onClick={snapshot}>
        <Camera />
      </ToolbarButton>
      {canRec && (
        <ToolbarButton label={rec ? t.simStopRec : t.simRecord} active={!!rec} onClick={toggleRec}>
          {rec ? <StopCircle /> : <Video />}
        </ToolbarButton>
      )}
      {p.getScene && (
        <ToolbarButton label={t.simShare} onClick={share}>
          <Share2 />
        </ToolbarButton>
      )}
    </CanvasToolbar>
  );

  return <EditorLayout canvas={canvas} inspector={p.inspector} inspectorLabel={t.simSettings} toolbar={toolbar} footHint={p.footHint} height={p.height} canvasClassName="max-md:h-[56vh]" />;
}
