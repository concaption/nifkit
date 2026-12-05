// Caption / line-break helpers. Invisible fillers are built from code points.

export const FILLERS: { value: string; key: string; ch: string }[] = [
  { value: "braille", key: "fillBraille", ch: String.fromCodePoint(0x2800) },
  { value: "hangul", key: "fillHangul", ch: String.fromCodePoint(0x3164) },
  { value: "dot", key: "fillDot", ch: "." },
  { value: "none", key: "fillNone", ch: "" },
];

export const fillerChar = (v: string) => FILLERS.find((f) => f.value === v)?.ch ?? "";

/** Trim trailing spaces and optionally collapse runs of blank lines. */
export function tidyLines(s: string, collapse: boolean) {
  let out = s.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "");
  if (collapse) out = out.replace(/\n{3,}/g, "\n\n");
  return out.replace(/^\n+|\n+$/g, "");
}

/** Put a filler character on every empty line so platforms keep the gap. */
export function fillBlankLines(s: string, filler: string) {
  if (!filler) return s;
  return s
    .split("\n")
    .map((l) => (l.trim() === "" ? filler : l))
    .join("\n");
}

/** Replace leading spaces with the filler so indentation survives (one filler per 2 spaces / tab). */
export function keepIndent(s: string, filler: string) {
  if (!filler) return s;
  return s.replace(/^[ \t]+/gm, (m) => filler.repeat(Math.max(1, Math.round(m.replace(/\t/g, "  ").length / 2))));
}
