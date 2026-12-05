"use client";
// Bridge between the mixer settings store (sounds.ts) and the synth engine (ambient.ts, loaded on demand).
import { useSyncExternalStore } from "react";
import { getCtx } from "./audio";
import { getMix } from "./sounds";
import type { AmbientState } from "./ambient";

type Engine = (typeof import("./ambient"))["ambient"];
let engine: Engine | null = null;
let loading: Promise<Engine> | null = null;
const subs = new Set<() => void>();
const IDLE: AmbientState = { playing: false, sleepEnd: null, loading: [], failed: [] };

function push() {
  if (!engine) return;
  const m = getMix();
  engine.setLevels(m.levels);
  engine.setMaster(m.master);
  engine.setAnimate(m.animate);
  engine.setBand(m.band);
}

export function loadAmbient(): Promise<Engine> {
  return (loading ??= import("./ambient").then((mod) => {
    engine = mod.ambient;
    push();
    window.addEventListener("nifkit:focus-mix", push);
    window.addEventListener("storage", (e) => e.key === "nifkit:focus-mix" && push());
    engine.subscribe(() => subs.forEach((f) => f()));
    subs.forEach((f) => f());
    return engine;
  }));
}
export const loadedAmbient = () => engine;

/** Start or stop from a click. Unlocks audio synchronously, then plays once the engine is loaded. */
export function toggleAmbient(title?: string) {
  if (engine?.state.playing) return engine.pause();
  getCtx();
  void loadAmbient().then((e) => {
    if (title) e.setTitle(title);
    e.play();
  });
}
export function stopAmbient() {
  engine?.pause();
}

function subscribe(cb: () => void) {
  subs.add(cb);
  return () => void subs.delete(cb);
}
export function useAmbient(): AmbientState {
  return useSyncExternalStore(subscribe, () => (engine ? engine.state : IDLE), () => IDLE);
}
