// Tiny Web Audio beeps for the timers. No audio files.
let ctx: AudioContext | null = null;

function ac(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!C) return null;
  ctx ??= new C();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** Call from a click handler so Safari allows sound later. */
export function unlockAudio() {
  ac();
}

/** Play `times` short beeps. */
export function beep(times = 3, freq = 880, volume = 0.3) {
  const a = ac();
  if (!a) return;
  for (let i = 0; i < times; i++) {
    const t0 = a.currentTime + i * 0.35;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = "sine";
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(volume, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.25);
    o.connect(g).connect(a.destination);
    o.start(t0);
    o.stop(t0 + 0.27);
  }
}

/** Show a system notification if the user already granted permission. */
export function notify(title: string, body?: string) {
  try {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification(title, { body });
  } catch {
    /* some browsers only allow notifications from a service worker */
  }
}
