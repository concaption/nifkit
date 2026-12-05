// Text helpers for the speech tools.

export type Chunk = { text: string; start: number };

/**
 * Split text into speakable chunks of at most `max` characters, on sentence ends where possible (Intl.Segmenter
 * knows the rules for most languages), then on commas and spaces. `start` is the offset into the original text, so
 * word positions reported per chunk can be mapped back for highlighting.
 */
export function chunks(text: string, max = 280, lang?: string): Chunk[] {
  const sentences: Chunk[] = [];
  const Seg = (Intl as unknown as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  if (Seg) {
    for (const s of new Seg(lang, { granularity: "sentence" }).segment(text)) sentences.push({ text: s.segment, start: s.index });
  } else {
    const re = /[^.!?。！？\n]+[.!?。！？\n]*\s*/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) sentences.push({ text: m[0], start: m.index });
  }
  // Break overlong sentences.
  const parts: Chunk[] = [];
  for (const s of sentences) {
    let { text: rest, start } = s;
    while (rest.length > max) {
      const head = rest.slice(0, max);
      let cut = Math.max(head.lastIndexOf(", "), head.lastIndexOf("; "), head.lastIndexOf("、"));
      if (cut < max * 0.4) cut = head.lastIndexOf(" ");
      if (cut < max * 0.4) cut = max - 1;
      parts.push({ text: rest.slice(0, cut + 1), start });
      rest = rest.slice(cut + 1);
      start += cut + 1;
    }
    parts.push({ text: rest, start });
  }
  // Merge short neighbours so speech flows naturally and there are fewer round trips.
  const out: Chunk[] = [];
  for (const p of parts) {
    const last = out[out.length - 1];
    if (last && last.text.length + p.text.length <= max && last.text.length < max / 2 && !/\n\s*\n\s*$/.test(last.text)) last.text += p.text;
    else out.push({ ...p });
  }
  return out.filter((c) => c.text.trim());
}

/** End of the word starting at `i` (for engines that report a boundary without a length). */
export function wordEnd(text: string, i: number) {
  const m = /^[\p{L}\p{N}\p{M}'’-]+/u.exec(text.slice(i));
  return i + (m ? m[0].length : 1);
}
