// Runs a regex off the main thread so a catastrophic pattern cannot freeze the page.
export type RegexJob = { id: number; pattern: string; flags: string; text: string; replace?: string | null; max: number };
export type RegexMatch = { index: number; end: number; text: string; groups: (string | undefined)[]; named: Record<string, string | undefined> | null };
export type RegexResult = { id: number; matches: RegexMatch[]; total: number; replaced: string | null; error: string | null };

self.onmessage = (e: MessageEvent<RegexJob>) => {
  const { id, pattern, flags, text, replace, max } = e.data;
  try {
    const re = new RegExp(pattern, flags.includes("g") ? flags : flags + "g");
    const matches: RegexMatch[] = [];
    let total = 0;
    const single = !flags.includes("g");
    for (const m of text.matchAll(re)) {
      total++;
      if (matches.length < max) matches.push({ index: m.index ?? 0, end: (m.index ?? 0) + m[0].length, text: m[0], groups: m.slice(1), named: m.groups ? { ...m.groups } : null });
      if (single) break;
    }
    let replaced: string | null = null;
    if (replace != null) replaced = text.replace(new RegExp(pattern, flags), replace);
    (self as unknown as Worker).postMessage({ id, matches, total, replaced, error: null } satisfies RegexResult);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, matches: [], total: 0, replaced: null, error: err instanceof Error ? err.message : String(err) } satisfies RegexResult);
  }
};
