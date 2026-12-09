// Voice-follow matching for the teleprompter: find where in the script the speaker is,
// from a noisy speech-recognition transcript. Pure functions, unit-tested.

/** Lowercased word tokens, accents and punctuation removed. Numbers stay. Works for any script with spaces. */
export function tokenize(text: string): string[] {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}']+/u)
    .map((w) => w.replace(/^'+|'+$/g, ""))
    .filter(Boolean);
}

const close = (a: string, b: string) => {
  if (a === b) return true;
  if (a.length < 4 || b.length < 4) return false;
  // Same stem: recognisers often change endings ("running" / "run", "colour" / "color").
  const n = Math.min(a.length, b.length);
  let p = 0;
  while (p < n && a[p] === b[p]) p++;
  return p >= Math.max(4, n - 2);
};

/**
 * Index of the script word that matches the end of what was heard, searching forward from `from`
 * (a small window behind it too, for repeats). Returns -1 when nothing fits well enough.
 * Uses the last few heard words so one misheard word does not jump the scroll.
 */
export function matchSpoken(script: string[], heard: string, from: number, ahead = 60): number {
  const said = tokenize(heard).slice(-6);
  if (!said.length || !script.length) return -1;
  const lo = Math.max(0, from - 8);
  const hi = Math.min(script.length - 1, from + ahead);
  let best = -1;
  let bestScore = 0;
  for (let end = lo; end <= hi; end++) {
    // Align the heard words backwards from `end`, allowing one skipped script word per gap.
    let score = 0;
    let si = end;
    for (let h = said.length - 1; h >= 0 && si >= 0; h--) {
      if (close(said[h], script[si])) {
        score += 1 + (h === said.length - 1 ? 0.5 : 0);
        si--;
      } else if (si > 0 && close(said[h], script[si - 1])) {
        score += 0.7;
        si -= 2;
      } else si--;
    }
    // Prefer positions near the current place.
    score -= Math.abs(end - from) * 0.004;
    if (score > bestScore) {
      bestScore = score;
      best = end;
    }
  }
  // At least two heard words must line up: a lone common word ("the") would make the scroll jump.
  return bestScore >= 2 ? best : -1;
}
