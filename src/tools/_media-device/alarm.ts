// Alarm sounds synthesised with Web Audio, so no audio files are downloaded.

export const SOUNDS = ["beep", "chime", "digital", "rise", "bell"] as const;
export type SoundId = (typeof SOUNDS)[number];

function note(c: AudioContext, freq: number, at: number, len: number, vol: number, type: OscillatorType = "sine") {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0005, at + len);
  o.connect(g).connect(c.destination);
  o.start(at);
  o.stop(at + len + 0.02);
}

/** Play one bar of a sound (about 1.5 s). vol is 0..1. */
export function playSound(c: AudioContext, id: SoundId, vol: number) {
  const t = c.currentTime + 0.03;
  const v = Math.max(0.02, Math.min(1, vol)) * 0.5;
  switch (id) {
    case "beep":
      for (let i = 0; i < 4; i++) note(c, 880, t + i * 0.25, 0.15, v, "square");
      break;
    case "digital":
      for (let k = 0; k < 2; k++) for (let i = 0; i < 3; i++) note(c, 2000, t + k * 0.6 + i * 0.1, 0.06, v * 0.7, "square");
      break;
    case "chime":
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => note(c, f, t + i * 0.18, 1.0, v));
      break;
    case "rise":
      [392, 440, 494, 523.25, 587.33].forEach((f, i) => note(c, f, t + i * 0.22, 0.5, v * (0.4 + i * 0.15), "triangle"));
      break;
    case "bell":
      // Inharmonic partials give a struck-bell colour.
      [1, 2.76, 5.4].forEach((m, i) => note(c, 440 * m, t, 1.4 / (i + 1), v / (i + 1)));
      [1, 2.76, 5.4].forEach((m, i) => note(c, 440 * m, t + 0.7, 1.2 / (i + 1), v / (i + 1)));
      break;
  }
}

/** Minutes until the next ring of an alarm (days empty = every day). */
export function minutesUntil(a: { time: string; days: number[] }, now: Date) {
  const [h, m] = a.time.split(":").map(Number);
  for (let d = 0; d <= 7; d++) {
    const at = new Date(now);
    at.setDate(now.getDate() + d);
    at.setHours(h, m, 0, 0);
    if (at.getTime() <= now.getTime()) continue;
    if (a.days.length && !a.days.includes(at.getDay())) continue;
    return Math.round((at.getTime() - now.getTime()) / 60000);
  }
  return null;
}
