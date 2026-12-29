// Pure helpers for the replies under a post (social-post-mockup). No imports, so the tests can load it alone.

/** For each reply: does it hang on the one above, and does the next one hang on it? The first never hangs on anything. */
export function threadLinks(nested: boolean[]): { up: boolean; down: boolean }[] {
  return nested.map((n, i) => ({ up: i > 0 && n, down: !!nested[i + 1] }));
}

/** Move an item one or more places; returns the same list when the target is outside it. */
export function moveItem<T>(list: T[], from: number, by: number): T[] {
  const to = from + by;
  if (from < 0 || from >= list.length || to < 0 || to >= list.length) return list;
  const next = [...list];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
}

/** True when the first letter belongs to a right-to-left script (what dir="auto" does). */
export function isRtl(s: string) {
  const first = s.match(/\p{L}/u)?.[0];
  return !!first && /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u.test(first);
}

/** Split a line into plain runs and coloured ones (#tags, @mentions, links). Spaces always stay in plain runs. */
export function textRuns(line: string): { text: string; accent: boolean }[] {
  const out: { text: string; accent: boolean }[] = [];
  for (const part of line.split(/(\s+)/)) {
    if (!part) continue;
    const accent = /^([#@][\p{L}\p{N}_]|https?:\/\/|www\.)/u.test(part);
    const last = out[out.length - 1];
    if (!accent && last && !last.accent) last.text += part;
    else out.push({ text: part, accent });
  }
  return out;
}

/** Largest scale up to `want` whose canvas every browser can still draw (iOS Safari stops at 16.7 million pixels). */
export function safeScale(w: number, h: number, want: number) {
  return Math.min(want, 16384 / Math.max(w, h), Math.sqrt(16_000_000 / (w * h)));
}
