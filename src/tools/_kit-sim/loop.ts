"use client";
// Sim kit: fixed-timestep loop with play / pause / single step / speed.
//
//   const loop = useSimLoop({ dt: 1 / 60, onStep: (dt) => world.step(dt), onRender: () => draw() });
//
// - The simulation advances in fixed `dt` steps (deterministic, frame-rate independent); `speed` scales sim time.
// - While paused nothing is stepped and frames are drawn only after `invalidate()` (no idle GPU work, no battery drain).
// - Starts paused when the user prefers reduced motion (`reducedMotion` tells the UI to say why).
// - rAF stops in background tabs, and a long gap (tab switch, breakpoint) never triggers a catch-up burst.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export const SPEEDS = [0.25, 0.5, 1, 2, 4, 8] as const;

export type SimLoopOptions = {
  /** Fixed step in seconds of sim time. */
  dt: number;
  /** Advance the simulation by one fixed step. */
  onStep: (dt: number) => void;
  /** Draw a frame. `info.steps` = steps taken since the previous frame. */
  onRender: (info: { steps: number; playing: boolean }) => void;
  /** Cap on steps per frame (protects slow devices). Default 8. */
  maxSteps?: number;
  /** Start playing (ignored when reduced motion is preferred). Default true. */
  autoplay?: boolean;
  /** Starting speed multiplier. Default 1. */
  speed?: number;
};

export type SimLoop = {
  playing: boolean;
  setPlaying: (p: boolean) => void;
  toggle: () => void;
  /** Advance exactly one step (pauses first). */
  stepOnce: () => void;
  speed: number;
  setSpeed: (s: number) => void;
  /** Ask for a redraw while paused (after painting, a setting change, a resize). */
  invalidate: () => void;
  /** Smoothed frames and steps per second while playing. */
  fps: number;
  sps: number;
  /** Total steps since the last `resetCount`. */
  steps: number;
  resetCount: () => void;
  reducedMotion: boolean;
};

export function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export function useSimLoop({ dt, onStep, onRender, maxSteps = 8, autoplay = true, speed: speed0 = 1 }: SimLoopOptions): SimLoop {
  const [playing, setPlayingState] = useState(false);
  const [speed, setSpeedState] = useState(speed0);
  const [reducedMotion, setReduced] = useState(false);
  const [stats, setStats] = useState({ fps: 0, sps: 0, steps: 0 });

  const r = useRef({ onStep, onRender, dt, speed: speed0, playing: false, dirty: true, acc: 0, last: 0, steps: 0, frames: 0, stepWin: 0, frameWin: 0, winStart: 0, pendingStep: 0, maxSteps });
  r.current.onStep = onStep;
  r.current.onRender = onRender;
  r.current.dt = dt;
  r.current.maxSteps = maxSteps;

  const setPlaying = useCallback((p: boolean) => {
    r.current.playing = p;
    r.current.acc = 0;
    r.current.last = 0;
    r.current.dirty = true;
    setPlayingState(p);
  }, []);

  useEffect(() => {
    const rm = prefersReducedMotion();
    setReduced(rm);
    if (autoplay && !rm) setPlaying(true);
    // Once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let raf = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const s = r.current;
      let steps = 0;
      if (s.playing) {
        const gap = s.last ? Math.min((now - s.last) / 1000, 0.1) : 0;
        s.last = now;
        s.acc += gap * s.speed;
        const cap = Math.max(1, Math.ceil(s.maxSteps * Math.max(1, s.speed)));
        while (s.acc >= s.dt && steps < cap) {
          s.onStep(s.dt);
          s.acc -= s.dt;
          steps++;
        }
        if (steps >= cap) s.acc = 0; // fell behind: drop the backlog instead of spiralling
      }
      while (s.pendingStep > 0) {
        s.onStep(s.dt);
        s.pendingStep--;
        steps++;
      }
      s.steps += steps;
      if (s.playing || s.dirty || steps) {
        s.dirty = false;
        s.onRender({ steps, playing: s.playing });
        s.frames++;
      }
      if (!s.winStart) s.winStart = now;
      s.stepWin += steps;
      if (s.playing) s.frameWin++;
      if (now - s.winStart > 500) {
        const sec = (now - s.winStart) / 1000;
        const fps = s.playing ? Math.round(s.frameWin / sec) : 0;
        const sps = s.playing ? Math.round(s.stepWin / sec) : 0;
        s.winStart = now;
        s.frameWin = 0;
        s.stepWin = 0;
        const total = s.steps;
        setStats((o) => (o.fps === fps && o.sps === sps && o.steps === total ? o : { fps, sps, steps: total }));
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  const toggle = useCallback(() => setPlaying(!r.current.playing), [setPlaying]);
  const stepOnce = useCallback(() => {
    if (r.current.playing) setPlaying(false);
    r.current.pendingStep++;
  }, [setPlaying]);
  const setSpeed = useCallback((v: number) => {
    r.current.speed = v;
    setSpeedState(v);
  }, []);
  const invalidate = useCallback(() => {
    r.current.dirty = true;
  }, []);
  const resetCount = useCallback(() => {
    r.current.steps = 0;
    setStats((o) => ({ ...o, steps: 0 }));
  }, []);

  return useMemo(
    () => ({ playing, setPlaying, toggle, stepOnce, speed, setSpeed, invalidate, fps: stats.fps, sps: stats.sps, steps: stats.steps, resetCount, reducedMotion }),
    [playing, setPlaying, toggle, stepOnce, speed, setSpeed, invalidate, stats, resetCount, reducedMotion],
  );
}
