// English number words (short scale) on BigInt.
export const ONES =["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
export const TENS =["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
export const SCALES =["", "thousand", "million", "billion", "trillion", "quadrillion", "quintillion", "sextillion", "septillion", "octillion", "nonillion", "decillion", "undecillion", "duodecillion", "tredecillion", "quattuordecillion", "quindecillion", "sexdecillion", "septendecillion", "octodecillion", "novemdecillion", "vigintillion"];
export const MAX_DIGITS = SCALES.length * 3;

function under1000(n: number, and: boolean): string {
  const h = Math.floor(n / 100), r = n % 100;
  const parts: string[] = [];
  if (h) parts.push(`${ONES[h]} hundred`);
  if (r) {
    const w = r < 20 ? ONES[r] : TENS[Math.floor(r / 10)] + (r % 10 ? `-${ONES[r % 10]}` : "");
    parts.push(h && and ? `and ${w}` : w);
  }
  return parts.join(" ");
}

export function intWords(n: bigint, and = false): string {
  if (n === 0n) return "zero";
  if (n < 0n) return `minus ${intWords(-n, and)}`;
  const groups: number[] = [];
  while (n > 0n) {
    groups.push(Number(n % 1000n));
    n /= 1000n;
  }
  const out: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (!g) continue;
    // British style: "one thousand and five".
    const needAnd = and && i === 0 && g < 100 && groups.length > 1;
    out.push((needAnd ? "and " : "") + under1000(g, and) + (SCALES[i] ? ` ${SCALES[i]}` : ""));
  }
  return out.join(" ");
}

const ORD: Record<string, string> = { one: "first", two: "second", three: "third", five: "fifth", eight: "eighth", nine: "ninth", twelve: "twelfth" };

export function ordinal(words: string): string {
  return words.replace(/(\w+)$/, (w) => ORD[w] ?? (w.endsWith("y") ? w.slice(0, -1) + "ieth" : w + "th"));
}

export function ordinalSuffix(n: bigint): string {
  const a = n < 0n ? -n : n;
  const t = Number(a % 100n), o = Number(a % 10n);
  return String(n) + (t >= 11 && t <= 13 ? "th" : o === 1 ? "st" : o === 2 ? "nd" : o === 3 ? "rd" : "th");
}

export function digitsWords(s: string): string {
  return [...s].map((d) => ONES[Number(d)]).join(" ");
}
