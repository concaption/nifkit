// Interface sounds. On by default (quiet, and only after the first click, as browsers require); the speaker
// button in the header, the theme popover and Settings turn them off. Stored as nifkit:sound = "off".
// Every sound is synthesized with Web Audio (no files to download), kept short and quiet,
// and throttled so fast clicking never stacks into noise.
import { useSyncExternalStore } from "react";

export type UiSound = "tap" | "toggle-on" | "toggle-off" | "copy" | "done" | "drop" | "error";

export const SOUND_KEY = "nifkit:sound";
const EVENT = "nifkit:sound";

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let last = 0;

export function soundOn(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundOn(on: boolean) {
  try {
    if (on) localStorage.removeItem(SOUND_KEY);
    else localStorage.setItem(SOUND_KEY, "off");
  } catch {}
  window.dispatchEvent(new Event(EVENT));
  if (on) play("toggle-on", true);
}

export function subscribeSound(cb: () => void) {
  const onStorage = (e: StorageEvent) => e.key === SOUND_KEY && cb();
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}

function audio(): { c: AudioContext; g: GainNode } | null {
  if (!ctx || ctx.state === "closed") {
    const A = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!A) return null;
    ctx = new A({ latencyHint: "interactive" });
    out = ctx.createGain();
    out.gain.value = 0.5;
    out.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  return { c: ctx, g: out! };
}

/** One enveloped tone: optional pitch glide, fast attack, exponential tail. */
function tone(c: AudioContext, g: GainNode, f: number, { to, type = "sine", vol = 0.15, len = 0.07, at = 0 }: { to?: number; type?: OscillatorType; vol?: number; len?: number; at?: number }) {
  const t = c.currentTime + at;
  const o = c.createOscillator();
  const e = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
  e.gain.setValueAtTime(0.0001, t);
  e.gain.exponentialRampToValueAtTime(vol, t + 0.003);
  e.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(e).connect(g);
  o.start(t);
  o.stop(t + len + 0.02);
}

/** A soft filtered tick, like a key press. */
function tick(c: AudioContext, g: GainNode, freq: number, vol: number) {
  const n = Math.floor(c.sampleRate * 0.025);
  const buf = c.createBuffer(1, n, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
  const s = c.createBufferSource();
  const f = c.createBiquadFilter();
  const e = c.createGain();
  s.buffer = buf;
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = 1.2;
  e.gain.value = vol;
  s.connect(f).connect(e).connect(g);
  s.start();
}

/** Play a sound if the user turned sounds on. `force` skips the setting check (the preview on enable). */
export function play(kind: UiSound, force = false) {
  if (!force && !soundOn()) return;
  const now = performance.now();
  if (kind === "tap" && now - last < 40) return;
  last = now;
  const a = audio();
  if (!a) return;
  const { c, g } = a;
  switch (kind) {
    case "tap":
      tick(c, g, 2400, 0.35);
      break;
    case "toggle-on":
      tone(c, g, 660, { to: 990, len: 0.08, vol: 0.12 });
      break;
    case "toggle-off":
      tone(c, g, 880, { to: 560, len: 0.08, vol: 0.1 });
      break;
    case "copy":
      tone(c, g, 1320, { len: 0.06, vol: 0.1 });
      tone(c, g, 1760, { len: 0.09, vol: 0.09, at: 0.05 });
      break;
    case "done":
      tone(c, g, 784, { len: 0.1, vol: 0.11, type: "triangle" });
      tone(c, g, 1047, { len: 0.12, vol: 0.1, type: "triangle", at: 0.07 });
      tone(c, g, 1568, { len: 0.18, vol: 0.07, type: "triangle", at: 0.14 });
      break;
    case "drop":
      tone(c, g, 420, { to: 260, len: 0.12, vol: 0.14 });
      break;
    case "error":
      tone(c, g, 300, { to: 220, len: 0.16, vol: 0.1, type: "triangle" });
      break;
  }
}

let wired = false;
/** One delegated listener: a quiet tick for buttons, links, tabs and switches. Installed once by SoundSync. */
export function wireClickSounds() {
  if (wired) return;
  wired = true;
  document.addEventListener(
    "click",
    (e) => {
      if (!soundOn()) return;
      const el = (e.target as Element | null)?.closest?.('button, a[href], [role="button"], [role="tab"], [role="radio"], [role="switch"], [role="option"], [role="menuitem"], summary');
      if (!el || el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true" || el.closest("[data-no-sound]")) return;
      if (el.getAttribute("role") === "switch") return play(el.getAttribute("aria-checked") === "true" ? "toggle-off" : "toggle-on");
      play("tap");
    },
    { capture: true, passive: true },
  );
}

/** Live on/off state for a settings switch. */
export const useSoundOn = () => useSyncExternalStore(subscribeSound, soundOn, () => true);
