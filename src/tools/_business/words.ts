// English number words for amounts: international (thousand, million) or Indian (lakh, crore) grouping.
const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const SCALES = ["", "thousand", "million", "billion", "trillion", "quadrillion", "quintillion", "sextillion", "septillion", "octillion", "nonillion", "decillion"];
export const MAX_DIGITS = SCALES.length * 3;

function under100(n: number) {
  return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
}

function under1000(n: number, and: boolean): string {
  const h = Math.floor(n / 100),
    r = n % 100;
  const parts: string[] = [];
  if (h) parts.push(`${ONES[h]} hundred`);
  if (r) parts.push(h && and ? `and ${under100(r)}` : under100(r));
  return parts.join(" ");
}

export function intWords(n: bigint, and = false, indian = false): string {
  if (n === 0n) return "zero";
  if (indian) return indianWords(n, and);
  const groups: number[] = [];
  while (n > 0n) {
    groups.push(Number(n % 1000n));
    n /= 1000n;
  }
  const out: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (!g) continue;
    const needAnd = and && i === 0 && g < 100 && groups.length > 1;
    out.push((needAnd ? "and " : "") + under1000(g, and) + (SCALES[i] ? ` ${SCALES[i]}` : ""));
  }
  return out.join(" ");
}

/** Indian grouping: last three digits, then pairs: thousand, lakh, crore; above that, crores of crores. */
function indianWords(n: bigint, and: boolean): string {
  const crore = 10_000_000n;
  if (n >= crore) {
    const hi = n / crore,
      lo = n % crore;
    return `${indianWords(hi, and)} crore` + (lo ? ` ${indianWords(lo, and)}` : "");
  }
  const x = Number(n);
  const lakh = Math.floor(x / 100000),
    thousand = Math.floor((x % 100000) / 1000),
    rest = x % 1000;
  const out: string[] = [];
  if (lakh) out.push(`${under100(lakh)} lakh`);
  if (thousand) out.push(`${under100(thousand)} thousand`);
  if (rest) out.push((and && rest < 100 && out.length ? "and " : "") + under1000(rest, and));
  return out.join(" ");
}
