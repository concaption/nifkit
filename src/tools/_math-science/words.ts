// English number words to digits (short scale), the inverse of number-to-words. BigInt for the whole part.

const SMALL: Record<string, number> = {
  zero: 0, oh: 0, nought: 0, naught: 0, nil: 0, none: 0,
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const ORD: Record<string, string> = {
  first: "one", second: "two", third: "three", fourth: "four", fifth: "five", sixth: "six", seventh: "seven", eighth: "eight", ninth: "nine", tenth: "ten",
  eleventh: "eleven", twelfth: "twelve", thirteenth: "thirteen", fourteenth: "fourteen", fifteenth: "fifteen", sixteenth: "sixteen", seventeenth: "seventeen",
  eighteenth: "eighteen", nineteenth: "nineteen", twentieth: "twenty", thirtieth: "thirty", fortieth: "forty", fiftieth: "fifty", sixtieth: "sixty",
  seventieth: "seventy", eightieth: "eighty", ninetieth: "ninety", hundredth: "hundred", thousandth: "thousand", millionth: "million", billionth: "billion", trillionth: "trillion",
};
const SCALES = ["thousand", "million", "billion", "trillion", "quadrillion", "quintillion", "sextillion", "septillion", "octillion", "nonillion", "decillion"];
const SCALE: Record<string, bigint> = Object.fromEntries(SCALES.map((w, i) => [w, 10n ** BigInt(3 * (i + 1))]));
SCALE.lakh = 100000n;
SCALE.lac = 100000n;
SCALE.crore = 10000000n;
SCALE.grand = 1000n;
const MULT: Record<string, bigint> = { dozen: 12n, score: 20n, gross: 144n };

export type Parsed = { value: bigint; frac: string; neg: boolean; ordinal: boolean };
export type WordError = { word: string };

/** Parse one phrase like "minus two thousand and five point seven five", "twenty-first", "1.5 million", "a dozen". */
export function parseWords(raw: string): Parsed {
  const tokens = raw
    .toLowerCase()
    .replace(/[,]/g, " ")
    .replace(/-/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (!tokens.length) throw { word: "" } as WordError;
  let neg = false, ordinal = false;
  let total = 0n, group = 0n, seen = false;
  let frac = "";
  let inFrac = false;
  // A leading decimal number such as "1.5 million".
  let decimalHead: string | null = null;
  for (let i = 0; i < tokens.length; i++) {
    let w = tokens[i];
    if (i === tokens.length - 1) {
      if (ORD[w]) {
        w = ORD[w];
        ordinal = true;
      } else if (/^\d+(st|nd|rd|th)$/.test(w)) {
        ordinal = true;
        w = w.replace(/(st|nd|rd|th)$/, "");
      }
    }
    if ((w === "minus" || w === "negative") && !seen) {
      neg = true;
      continue;
    }
    if (w === "and" || w === "plus") continue;
    if (w === "point" || w === "dot" || w === "decimal") {
      if (inFrac) throw { word: w } as WordError;
      inFrac = true;
      continue;
    }
    if (inFrac) {
      if (w in SMALL && SMALL[w] < 10 && w !== "a" && w !== "an") frac += String(SMALL[w]);
      else if (/^\d+$/.test(w)) frac += w;
      else throw { word: tokens[i] } as WordError;
      continue;
    }
    if (/^\d+(\.\d+)?$/.test(w)) {
      if (w.includes(".")) decimalHead = w;
      else group += BigInt(w);
      seen = true;
      continue;
    }
    if (w in SMALL) {
      const v = BigInt(SMALL[w]);
      // Year style "nineteen eighty-four": a 10+ word after a number that already has units shifts it up.
      group = v >= 10n && group % 100n !== 0n ? group * 100n + v : group + v;
      seen = true;
      continue;
    }
    if (w === "hundred") {
      group = (group || 1n) * 100n;
      seen = true;
      continue;
    }
    if (w in MULT) {
      group = (group || 1n) * MULT[w];
      seen = true;
      continue;
    }
    if (w in SCALE) {
      if (decimalHead) {
        // "1.5 million": scale the decimal exactly.
        const [ip, fp = ""] = decimalHead.split(".");
        const zeros = SCALE[w].toString().length - 1;
        const digits = ip + fp.padEnd(zeros, "0");
        const whole = BigInt(digits.slice(0, ip.length + zeros) || "0");
        frac = digits.slice(ip.length + zeros).replace(/0+$/, "");
        total += whole;
        decimalHead = null;
      } else {
        total += (group || 1n) * SCALE[w];
      }
      group = 0n;
      seen = true;
      continue;
    }
    throw { word: tokens[i] } as WordError;
  }
  if (decimalHead) {
    const [ip, fp = ""] = decimalHead.split(".");
    group += BigInt(ip);
    frac = fp + frac;
  }
  if (!seen && !frac) throw { word: tokens[0] } as WordError;
  return { value: total + group, frac: frac.replace(/0+$/, ""), neg, ordinal };
}

export function formatParsed(p: Parsed, sep: string): string {
  const s = p.value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  const isZero = p.value === 0n && !p.frac;
  return (p.neg && !isZero ? "-" : "") + s + (p.frac ? "." + p.frac : "");
}
