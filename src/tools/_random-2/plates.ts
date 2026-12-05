// Fictional licence plates in the current public format of each country or region.
// Pattern tokens: L = letter from the format's alphabet, D = digit 0-9, N = digit 1-9, {key} = a picker below.
// Everything else is copied literally. The result may coincide with a real plate; it is for mockups and test data.

export type Rand = (n: number) => number;
export type PlateStyle = "eu" | "uk" | "us" | "ca" | "au" | "in" | "br";

export type PlateFormat = {
  id: string;
  /** Band text (EU country code) or header text printed on the plate. */
  band?: string;
  header?: string;
  style: PlateStyle;
  letters: string;
  patterns: string[];
  /** Background, text and accent colours of the plate. */
  bg: string;
  fg: string;
  accent?: string;
  /** Width / height of the physical plate. */
  ratio: number;
};

const AZ = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const without = (drop: string) => [...AZ].filter((c) => !drop.includes(c)).join("");

export const FORMATS: PlateFormat[] = [
  { id: "us-ca", header: "California", style: "us", letters: without("IOQ"), patterns: ["NLLLDDD"], bg: "#f8f8f4", fg: "#1d2a6b", accent: "#c8102e", ratio: 2 },
  { id: "us-tx", header: "TEXAS", style: "us", letters: without("IOQ"), patterns: ["LLL-DDDD"], bg: "#f6f6f2", fg: "#111111", accent: "#1d2a6b", ratio: 2 },
  { id: "us-ny", header: "NEW YORK", style: "us", letters: without("IOQ"), patterns: ["LLL-DDDD"], bg: "#f4efe2", fg: "#0c2340", accent: "#0c2340", ratio: 2 },
  { id: "uk", band: "UK", style: "uk", letters: without("IQ"), patterns: ["{ukArea}{ukAge} LLL"], bg: "#f5d400", fg: "#111111", accent: "#003399", ratio: 520 / 111 },
  { id: "de", band: "D", style: "eu", letters: without("ÄÖÜ"), patterns: ["{deCity} {deLetters} {deDigits}"], bg: "#ffffff", fg: "#111111", accent: "#003399", ratio: 520 / 110 },
  { id: "fr", band: "F", style: "eu", letters: without("IOU"), patterns: ["{frLead}-{frNum}-LL"], bg: "#ffffff", fg: "#111111", accent: "#003399", ratio: 520 / 110 },
  { id: "it", band: "I", style: "eu", letters: without("IOQU"), patterns: ["LL DDD LL"], bg: "#ffffff", fg: "#111111", accent: "#003399", ratio: 520 / 110 },
  { id: "es", band: "E", style: "eu", letters: "BCDFGHJKLMNPRSTVWXYZ", patterns: ["DDDD LLL"], bg: "#ffffff", fg: "#111111", accent: "#003399", ratio: 520 / 110 },
  { id: "nl", band: "NL", style: "eu", letters: "BDFGHJKLNPRSTVXZ", patterns: ["DD-LLL-D", "D-LLL-DD", "LL-DDD-L", "L-DDD-LL", "DDD-LL-D"], bg: "#f6c700", fg: "#111111", accent: "#003399", ratio: 520 / 110 },
  { id: "ca-on", header: "ONTARIO", style: "ca", letters: without("IOQU"), patterns: ["LLLL DDD"], bg: "#ffffff", fg: "#1d3b8b", accent: "#1d3b8b", ratio: 2 },
  { id: "au-nsw", header: "NSW", style: "au", letters: without("IOQ"), patterns: ["LL DD LL"], bg: "#f6d300", fg: "#111111", accent: "#111111", ratio: 372 / 134 },
  { id: "in", band: "IND", style: "in", letters: without("IO"), patterns: ["{inState} {inRto} LL {inNum}"], bg: "#ffffff", fg: "#111111", accent: "#1c3f94", ratio: 500 / 120 },
  { id: "br", header: "BRASIL", style: "br", letters: AZ, patterns: ["LLLDLDD"], bg: "#ffffff", fg: "#111111", accent: "#1d4fa0", ratio: 400 / 130 },
];

const DE_CITIES = "B M HH K F S D HB DO E DU KA FR H N L DD MZ WI BN A AC BI OS MS KI HL RO".split(" ");
const IN_STATES = "MH DL KA TN UP GJ RJ WB KL TS AP PB HR MP BR OD".split(" ");
// UK DVLA area letters: first letter is the region, second the office (I, Q, Z are not used here).
const UK_FIRST = "ABCDEFGHKLMNOPRSVWY";
const UK_SECOND = without("IQZ");

const letter = (abc: string, rand: Rand) => abc[rand(abc.length)];

const PICK: Record<string, (rand: Rand) => string> = {
  ukArea: (r) => letter(UK_FIRST, r) + letter(UK_SECOND, r),
  // March plates carry the year (02-26), September plates the year + 50 (51-75).
  ukAge: (r) => {
    const y = 2 + r(24);
    return String(r(2) ? y : y + 50).padStart(2, "0");
  },
  deCity: (r) => DE_CITIES[r(DE_CITIES.length)],
  deLetters: (r) => Array.from({ length: 1 + r(2) }, () => letter(without("ÄÖÜ"), r)).join(""),
  deDigits: (r) => String(1 + r(9999)),
  // SS and WW are never issued as the leading pair.
  frLead: (r) => {
    const abc = without("IOU");
    for (;;) {
      const s = letter(abc, r) + letter(abc, r);
      if (s !== "SS" && s !== "WW") return s;
    }
  },
  frNum: (r) => String(1 + r(999)).padStart(3, "0"),
  inState: (r) => IN_STATES[r(IN_STATES.length)],
  inRto: (r) => String(1 + r(50)).padStart(2, "0"),
  inNum: (r) => String(1 + r(9999)).padStart(4, "0"),
};

export function makePlate(f: PlateFormat, rand: Rand): string {
  const pat = f.patterns[rand(f.patterns.length)];
  // One pass, so letters produced by a picker (such as "DL") are not read as pattern tokens again.
  let out = pat.replace(/\{(\w+)\}|[LDN]/g, (m, k) => (k ? PICK[k](rand) : m === "L" ? letter(f.letters, rand) : m === "D" ? String(rand(10)) : String(1 + rand(9))));
  // German plates: at most 8 characters besides spaces; trim the number if the city and letters are long.
  if (f.id === "de") {
    const [city, let_, num] = out.split(" ");
    const room = 8 - city.length - let_.length;
    out = `${city} ${let_} ${num.slice(0, Math.max(1, room))}`;
  }
  return out;
}
