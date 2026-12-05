// VADER (Hutto and Gilbert, 2014) sentence scoring via the official JavaScript port (vader-sentiment 1.1.3).
// compound is the normalised sum of valence scores, x / sqrt(x^2 + 15), in [-1, 1]; pos/neu/neg are proportions.

export type Scores = { neg: number; neu: number; pos: number; compound: number };
type Vader = { polarity_scores: (s: string) => Scores };

let vader: Promise<Vader> | null = null;
export function loadVader(): Promise<Vader> {
  if (!vader) vader = import("vader-sentiment").then((m) => (m as unknown as { SentimentIntensityAnalyzer: Vader }).SentimentIntensityAnalyzer ?? (m as unknown as { default: { SentimentIntensityAnalyzer: Vader } }).default.SentimentIntensityAnalyzer);
  return vader;
}

/** Split into sentences (Intl.Segmenter when available, a punctuation rule otherwise). Keeps line breaks as boundaries. */
export function sentences(text: string): string[] {
  const out: string[] = [];
  for (const para of text.split(/\n+/)) {
    const p = para.trim();
    if (!p) continue;
    const Seg = (Intl as unknown as { Segmenter?: new (l: string, o: { granularity: string }) => { segment: (s: string) => Iterable<{ segment: string }> } }).Segmenter;
    if (Seg) {
      for (const s of new Seg("en", { granularity: "sentence" }).segment(p)) if (s.segment.trim()) out.push(s.segment.trim());
    } else out.push(...(p.match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) ?? [p]).map((s) => s.trim()).filter(Boolean));
  }
  return out;
}

export type Label = "positive" | "neutral" | "negative";
/** Standard VADER cut-offs. */
export const label = (compound: number, cut = 0.05): Label => (compound >= cut ? "positive" : compound <= -cut ? "negative" : "neutral");
