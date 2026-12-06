// Festival, ekadashi, purnima and amavasya dates on the panchang core. Each festival is a rule ("this tithi of
// this lunar month, prevailing at this time of day") as panchangs apply them; the rule is shown to the user. Dates
// are for a place: the same rule can land on different civil days in Delhi, Chennai and London.
//
//   festivalsInYear(A, 2026, spot, opts)   // [{ def, day, span }]
//   ekadashisInYear(A, 2026, spot, opts)   // smarta and vaishnava days with the parana window
//   moonTithisInYear(A, 2026, spot, opts)  // purnimas and amavasyas with start, end and the sunrise day
import type { Astro, Spot } from "../_faith/astro";
import { DAY, dayFromYmd, dayOf, ymdFromDay } from "../_faith/zone";
import { EKADASHI_ADHIKA, EKADASHI_KRISHNA, EKADASHI_SHUKLA } from "./names";
import { DEFAULT_OPTS, hinduDayOf, monthsInYear, moonRiseSetIn, muhurtas, overlap, riseSet, spanAt, type PanchangOpts, type Span } from "./panchang";
import { sankrantiDay, type SolarRule } from "./solar";

export type At = "sunrise" | "arunodaya" | "purvahna" | "pradosh" | "nishita" | "madhyahna" | "aparahna" | "moonrise";
export type Tie = "first" | "second" | "secondIfGhati" | "max" | "udayaLong";
export type Rule =
  | { kind: "tithi"; month: number; tithi: number; at: At; tie?: Tie }
  | { kind: "sankranti"; rashi: number; rule: SolarRule }
  | { kind: "offset"; of: string; days: number }
  | { kind: "holika" }
  | { kind: "rakhi" }
  | { kind: "onam" }
  | { kind: "janmashtami" }
  | { kind: "ekadashi"; month: number; krishna: boolean };

export type FestivalDef = {
  id: string;
  en: string;
  hi: string;
  rule: Rule;
  /** "major" pan-Indian festivals, "vrat" fasts and observances, "regional" ones tied to one region. */
  group: "major" | "vrat" | "regional";
  /** Translation key of a short regional or method note (optional). */
  note?: string;
};

// Months are amanta (0 = Chaitra). Tithi 0-14 Shukla (14 Purnima), 15-29 Krishna (29 Amavasya). The Krishna
// paksha of amanta month m is called month m + 1 in North Indian (purnimanta) usage.
export const FESTIVALS: FestivalDef[] = [
  { id: "lohri", en: "Lohri", hi: "लोहड़ी", rule: { kind: "offset", of: "makar", days: -1 }, group: "regional", note: "noteLohri" },
  { id: "makar", en: "Makar Sankranti", hi: "मकर संक्रांति", rule: { kind: "sankranti", rashi: 9, rule: "drik" }, group: "major" },
  { id: "pongal", en: "Thai Pongal", hi: "पोंगल", rule: { kind: "sankranti", rashi: 9, rule: "tamil" }, group: "regional", note: "noteTamil" },
  { id: "vasant", en: "Vasant Panchami", hi: "वसंत पंचमी", rule: { kind: "tithi", month: 10, tithi: 4, at: "purvahna" }, group: "major" },
  { id: "shivaratri", en: "Maha Shivaratri", hi: "महाशिवरात्रि", rule: { kind: "tithi", month: 10, tithi: 28, at: "nishita" }, group: "major" },
  { id: "holika", en: "Holika Dahan", hi: "होलिका दहन", rule: { kind: "holika" }, group: "major", note: "noteHolika" },
  { id: "holi", en: "Holi", hi: "होली", rule: { kind: "offset", of: "holika", days: 1 }, group: "major" },
  { id: "ugadi", en: "Ugadi, Gudi Padwa, Chaitra Navratri begins", hi: "उगादि, गुड़ी पड़वा, चैत्र नवरात्रि", rule: { kind: "tithi", month: 0, tithi: 0, at: "sunrise" }, group: "major", note: "noteNewYear" },
  { id: "ramnavami", en: "Rama Navami", hi: "राम नवमी", rule: { kind: "tithi", month: 0, tithi: 8, at: "madhyahna", tie: "secondIfGhati" }, group: "major" },
  { id: "hanuman", en: "Hanuman Jayanti", hi: "हनुमान जयंती", rule: { kind: "tithi", month: 0, tithi: 14, at: "sunrise" }, group: "major", note: "noteHanuman" },
  { id: "baisakhi", en: "Baisakhi", hi: "बैसाखी", rule: { kind: "sankranti", rashi: 0, rule: "hinduDay" }, group: "regional" },
  { id: "mesha", en: "Mesha Sankranti (solar new year)", hi: "मेष संक्रांति", rule: { kind: "sankranti", rashi: 0, rule: "odia" }, group: "regional" },
  { id: "puthandu", en: "Puthandu (Tamil New Year)", hi: "पुथांडु", rule: { kind: "sankranti", rashi: 0, rule: "tamil" }, group: "regional", note: "noteTamil" },
  { id: "vishu", en: "Vishu", hi: "विशु", rule: { kind: "sankranti", rashi: 0, rule: "malayalam" }, group: "regional", note: "noteKerala" },
  { id: "boishakh", en: "Pohela Boishakh (West Bengal)", hi: "पोहेला बोइशाख", rule: { kind: "sankranti", rashi: 0, rule: "bengal" }, group: "regional", note: "noteBengal" },
  { id: "akshaya", en: "Akshaya Tritiya", hi: "अक्षय तृतीया", rule: { kind: "tithi", month: 1, tithi: 2, at: "purvahna" }, group: "major" },
  { id: "rathyatra", en: "Jagannath Rath Yatra", hi: "जगन्नाथ रथ यात्रा", rule: { kind: "tithi", month: 3, tithi: 1, at: "sunrise" }, group: "regional" },
  { id: "gurupurnima", en: "Guru Purnima", hi: "गुरु पूर्णिमा", rule: { kind: "tithi", month: 3, tithi: 14, at: "sunrise" }, group: "major" },
  { id: "nagpanchami", en: "Nag Panchami", hi: "नाग पंचमी", rule: { kind: "tithi", month: 4, tithi: 4, at: "sunrise" }, group: "vrat" },
  { id: "rakhi", en: "Raksha Bandhan", hi: "रक्षा बंधन", rule: { kind: "rakhi" }, group: "major", note: "noteRakhi" },
  { id: "janmashtami", en: "Krishna Janmashtami (Smarta)", hi: "कृष्ण जन्माष्टमी (स्मार्त)", rule: { kind: "janmashtami" }, group: "major", note: "noteJanmashtami" },
  { id: "janmashtamiV", en: "Krishna Janmashtami (Vaishnava)", hi: "कृष्ण जन्माष्टमी (वैष्णव)", rule: { kind: "tithi", month: 4, tithi: 22, at: "sunrise", tie: "second" }, group: "major", note: "noteJanmashtami" },
  { id: "hartalika", en: "Hartalika Teej", hi: "हरतालिका तीज", rule: { kind: "tithi", month: 5, tithi: 2, at: "sunrise" }, group: "vrat" },
  { id: "ganesh", en: "Ganesh Chaturthi", hi: "गणेश चतुर्थी", rule: { kind: "tithi", month: 5, tithi: 3, at: "madhyahna", tie: "secondIfGhati" }, group: "major" },
  { id: "onam", en: "Onam (Thiruvonam)", hi: "ओणम", rule: { kind: "onam" }, group: "regional", note: "noteOnam" },
  { id: "anant", en: "Anant Chaturdashi", hi: "अनंत चतुर्दशी", rule: { kind: "tithi", month: 5, tithi: 13, at: "sunrise" }, group: "vrat" },
  { id: "navratri", en: "Sharad Navratri begins", hi: "शारदीय नवरात्रि", rule: { kind: "tithi", month: 6, tithi: 0, at: "sunrise" }, group: "major" },
  { id: "durgaashtami", en: "Durga Ashtami", hi: "दुर्गा अष्टमी", rule: { kind: "tithi", month: 6, tithi: 7, at: "sunrise" }, group: "major" },
  { id: "dussehra", en: "Dussehra (Vijayadashami)", hi: "दशहरा (विजयादशमी)", rule: { kind: "tithi", month: 6, tithi: 9, at: "aparahna" }, group: "major" },
  { id: "sharadpurnima", en: "Sharad Purnima", hi: "शरद पूर्णिमा", rule: { kind: "tithi", month: 6, tithi: 14, at: "nishita" }, group: "vrat" },
  { id: "karwachauth", en: "Karwa Chauth", hi: "करवा चौथ", rule: { kind: "tithi", month: 6, tithi: 18, at: "moonrise" }, group: "vrat" },
  { id: "dhanteras", en: "Dhanteras", hi: "धनतेरस", rule: { kind: "tithi", month: 6, tithi: 27, at: "pradosh", tie: "secondIfGhati" }, group: "major" },
  { id: "narak", en: "Narak Chaturdashi", hi: "नरक चतुर्दशी", rule: { kind: "tithi", month: 6, tithi: 28, at: "arunodaya", tie: "second" }, group: "major" },
  { id: "diwali", en: "Diwali (Lakshmi Puja)", hi: "दीवाली (लक्ष्मी पूजा)", rule: { kind: "tithi", month: 6, tithi: 29, at: "pradosh", tie: "secondIfGhati" }, group: "major", note: "noteDiwali" },
  { id: "govardhan", en: "Govardhan Puja", hi: "गोवर्धन पूजा", rule: { kind: "tithi", month: 7, tithi: 0, at: "sunrise" }, group: "major" },
  { id: "bhaidooj", en: "Bhai Dooj", hi: "भाई दूज", rule: { kind: "tithi", month: 7, tithi: 1, at: "aparahna" }, group: "major" },
  { id: "chhath", en: "Chhath Puja", hi: "छठ पूजा", rule: { kind: "tithi", month: 7, tithi: 5, at: "sunrise" }, group: "regional" },
  { id: "kartikpurnima", en: "Kartika Purnima, Dev Deepawali", hi: "कार्तिक पूर्णिमा", rule: { kind: "tithi", month: 7, tithi: 14, at: "sunrise" }, group: "major" },
  { id: "gitajayanti", en: "Gita Jayanti", hi: "गीता जयंती", rule: { kind: "ekadashi", month: 8, krishna: false }, group: "vrat" },
];

export const AT_KEYS: Record<At, string> = { sunrise: "atSunrise", arunodaya: "atArunodaya", purvahna: "atPurvahna", pradosh: "atPradosh", nishita: "atNishita", madhyahna: "atMadhyahna", aparahna: "atAparahna", moonrise: "atMoonrise" };

type Ctx = { A: Astro; spot: Spot; o: PanchangOpts };

function dayWindow(c: Ctx, d: number, at: At): [number, number] {
  const r = riseSet(c.A, d, c.spot, c.o.sunrise);
  if (at === "sunrise") return [r.rise, r.rise];
  if (at === "arunodaya") return [r.rise - 96 * 60000, r.rise];
  if (at === "purvahna") return [r.rise, (r.rise + r.set) / 2];
  const nx = riseSet(c.A, d + DAY, c.spot, c.o.sunrise);
  if (at === "moonrise") {
    const m = moonRiseSetIn(c.A, c.spot, r.rise, nx.rise).rise;
    return [m, m];
  }
  const pv = riseSet(c.A, d - DAY, c.spot, c.o.sunrise);
  const mu = muhurtas(r.rise, r.set, pv.set, nx.rise, ymdFromDay(d).wd);
  return at === "pradosh" ? mu.pradosh : at === "nishita" ? mu.nishita : at === "madhyahna" ? mu.madhyahna : mu.aparahna;
}

/** Days whose window touches the span, with the overlap length (points count when inside). */
function qualifying(c: Ctx, s: Span, at: At) {
  const out: { day: number; len: number }[] = [];
  for (let d = dayOf(s.start, c.spot.tz) - DAY; d <= dayOf(s.end, c.spot.tz) + DAY; d += DAY) {
    const [a, b] = dayWindow(c, d, at);
    if (!Number.isFinite(a)) continue;
    if (a === b ? a >= s.start && a < s.end : overlap(a, b, s.start, s.end) > 0) out.push({ day: d, len: a === b ? 1 : overlap(a, b, s.start, s.end) });
  }
  return out;
}

/** The tithi span of (amanta month, tithi) that falls in a regular (not adhika) month starting in [from, to). */
function instances(c: Ctx, gy: number, month: number, tithi: number) {
  const out: Span[] = [];
  for (const y of [gy - 1, gy]) {
    for (const m of monthsInYear(c.A, y, c.o.ayanamsa)) {
      if (m.adhika || m.index !== month) continue;
      const s = tithiInMonth(c.A, m.start, tithi, c.o);
      if (s) out.push(s);
    }
  }
  return out;
}

/** The span of a tithi (0-29) in the lunar month that starts at new moon `start`. */
export function tithiInMonth(A: Astro, start: number, tithi: number, o: PanchangOpts): Span | null {
  let t = start + ((tithi * 12 + 6) / 12.19) * DAY;
  for (let i = 0; i < 5; i++) {
    const s = spanAt(A, "tithi", t, o.ayanamsa);
    if (s.index === tithi) return s;
    let d = tithi - s.index;
    if (d > 15) d -= 30;
    if (d < -15) d += 30;
    t = d > 0 ? s.end + 1000 : s.start - 1000;
  }
  return null;
}

function pickTithiDay(c: Ctx, s: Span, at: At, tie: Tie = "first"): number {
  const q = qualifying(c, s, at);
  if (!q.length) {
    if (at === "sunrise") return hinduDayOf(c.A, s.start, c.spot, c.o.sunrise);
    // A pre-dawn rite whose tithi touches no dawn: the next dawn after the tithi begins.
    if (at === "arunodaya") return hinduDayOf(c.A, s.start, c.spot, c.o.sunrise) + DAY;
    return pickTithiDay(c, s, "sunrise");
  }
  const last = q[q.length - 1];
  if (tie === "udayaLong") {
    const d2 = qualifying(c, s, "sunrise").pop();
    if (d2 && d2.day > q[0].day && s.end - riseSet(c.A, d2.day, c.spot, c.o.sunrise).rise >= 144 * 60000) return d2.day;
    return q[0].day;
  }
  if (q.length === 1 || tie === "first") return q[0].day;
  if (tie === "second") return last.day;
  if (tie === "max") return q.reduce((a, b) => (b.len > a.len + 60000 ? b : a)).day;
  return q[q.length - 1].len >= 24 * 60000 ? q[q.length - 1].day : q[0].day;
}

export type FestivalDate = { def: FestivalDef; day: number; span?: Span; instant?: number };

/** Every festival of a Gregorian year at a place, sorted by date. */
export function festivalsInYear(A: Astro, gy: number, spot: Spot, o: PanchangOpts = DEFAULT_OPTS, defs: FestivalDef[] = FESTIVALS): FestivalDate[] {
  const c: Ctx = { A, spot, o };
  const y0 = dayFromYmd(gy, 1, 1);
  const y1 = dayFromYmd(gy + 1, 1, 1);
  const got = new Map<string, FestivalDate[]>();
  const all = (d: FestivalDef): FestivalDate[] => {
    if (got.has(d.id)) return got.get(d.id)!;
    const r = d.rule;
    let out: FestivalDate[] = [];
    if (r.kind === "tithi") out = instances(c, gy, r.month, r.tithi).map((s) => ({ def: d, day: pickTithiDay(c, s, r.at, r.tie), span: s }));
    else if (r.kind === "sankranti") out = sankrantiDay(A, gy, r.rashi, spot, r.rule, o).map((x) => ({ def: d, day: x.day, instant: x.instant }));
    else if (r.kind === "offset") {
      const base = defs.find((x) => x.id === r.of) ?? FESTIVALS.find((x) => x.id === r.of);
      out = base ? all(base).map((x) => ({ def: d, day: x.day + r.days * DAY, span: x.span })) : [];
    } else if (r.kind === "holika") out = instances(c, gy, 11, 14).map((s) => ({ def: d, day: holikaDay(c, s), span: s }));
    else if (r.kind === "rakhi") out = instances(c, gy, 4, 14).map((s) => ({ def: d, day: rakhiDay(c, s), span: s }));
    else if (r.kind === "janmashtami") out = instances(c, gy, 4, 22).map((s) => ({ def: d, day: janmashtamiDay(c, s), span: s }));
    else if (r.kind === "ekadashi") out = ekadashisInYear(A, gy, spot, o).filter((e) => e.month === r.month && e.krishna === r.krishna && !e.adhika).map((e) => ({ def: d, day: e.smarta, span: e.span }));
    else if (r.kind === "onam") out = onamDays(c, gy).map((x) => ({ def: d, day: x.day, span: x.span }));
    got.set(d.id, out);
    return out;
  };
  const res: FestivalDate[] = [];
  for (const d of defs) for (const x of all(d)) if (x.day >= y0 && x.day < y1) res.push(x);
  return res.sort((a, b) => a.day - b.day || defs.indexOf(a.def) - defs.indexOf(b.def));
}

/**
 * Holika Dahan: Phalguna Purnima in pradosh (after Bhadra, or in Bhadra puchha when Bhadra runs past midnight),
 * the last evening Purnima covers, moved a day when Bhadra fills the evening and Purnima stays long the next day. HOLIKA_PUBLISHED holds years where the published date moves for a reason this
 * rule does not model (2026: the lunar eclipse of 3 March), and the tool says so.
 */
export const HOLIKA_PUBLISHED: Record<number, [number, number]> = { 2026: [dayFromYmd(2026, 3, 2), dayFromYmd(2026, 3, 3)] };
function holikaDay(c: Ctx, s: Span) {
  const q = qualifying(c, s, "pradosh");
  // When Purnima covers pradosh on both evenings, the second evening is used.
  let d = q.length ? q[q.length - 1].day : hinduDayOf(c.A, s.start, c.spot, c.o.sunrise);
  if (q.length === 1) {
    // Bhadra (first half of Purnima) over the whole first evening and Purnima lasting 3.5 prahars (7/8 of the
    // daytime) after the next sunrise: the next evening is used.
    const [p0, p1] = dayWindow(c, d, "pradosh");
    const vishtiEnd = s.start + (s.end - s.start) / 2;
    const r2 = riseSet(c.A, d + DAY, c.spot, c.o.sunrise);
    if (s.start <= p0 + 60000 && vishtiEnd >= p1 && s.end - r2.rise >= ((r2.set - r2.rise) * 7) / 8) d += DAY;
  }
  const o = HOLIKA_PUBLISHED[ymdFromDay(d).y];
  return o && o[0] === d ? o[1] : d;
}

/**
 * Smarta Janmashtami: Ashtami at nishita (midnight). If the next day has Ashtami at sunrise and Rohini nakshatra
 * at its nishita, that day is preferred (Ashtami with Rohini).
 */
function janmashtamiDay(c: Ctx, s: Span) {
  const d = pickTithiDay(c, s, "nishita");
  const d2 = d + DAY;
  const r2 = riseSet(c.A, d2, c.spot, c.o.sunrise).rise;
  if (r2 >= s.start && r2 < s.end) {
    const [n0, n1] = dayWindow(c, d2, "nishita");
    if (spanAt(c.A, "nakshatra", (n0 + n1) / 2, c.o.ayanamsa).index === 3) return d2;
  }
  return d;
}

/** Raksha Bandhan: Shravana Purnima; the next day if Purnima lasts 6 ghatis (144 min) after its sunrise, else the first day. */
function rakhiDay(c: Ctx, s: Span) {
  const q = qualifying(c, s, "sunrise");
  const last = q[q.length - 1];
  if (last && s.end - riseSet(c.A, last.day, c.spot, c.o.sunrise).rise >= 144 * 60000) return last.day;
  if (q.length > 1) return q[0].day;
  return hinduDayOf(c.A, s.start, c.spot, c.o.sunrise);
}

/** Thiruvonam in the solar month Chingam (Kerala rule): the day Shravana nakshatra prevails at sunrise, else the day it covers most of the daytime. */
const ONAM_SKIP = 3;
function onamDays(c: Ctx, gy: number) {
  const start = sankrantiDay(c.A, gy, 4, c.spot, "malayalam", c.o)[0]?.day;
  const end = sankrantiDay(c.A, gy, 5, c.spot, "malayalam", c.o)[0]?.day;
  if (start === undefined || end === undefined) return [];
  let best: { day: number; span: Span; score: number } | null = null;
  // A Thiruvonam in the first days of Chingam is passed over for the next one (Kerala calendar practice).
  for (let d = start + ONAM_SKIP * DAY; d < end; d += DAY) {
    const r = riseSet(c.A, d, c.spot, c.o.sunrise);
    const sp = spanAt(c.A, "nakshatra", r.rise, c.o.ayanamsa);
    if (sp.index === 21) return [{ day: d, span: sp }];
    const later = spanAt(c.A, "nakshatra", r.set - 60000, c.o.ayanamsa);
    if (later.index === 21) {
      const score = overlap(r.rise, r.set, later.start, later.end);
      if (!best || score > best.score) best = { day: d, span: later, score };
    }
  }
  return best ? [{ day: best.day, span: best.span }] : [];
}

// ---- Ekadashi ----

export type Ekadashi = {
  name: string;
  /** Amanta month and whether it is adhika; Krishna paksha flag. */
  month: number;
  adhika: boolean;
  krishna: boolean;
  span: Span;
  /** Fast day for householders (Smarta) and for Vaishnava tradition (ISKCON and others). */
  smarta: number;
  vaishnava: number;
  /** Parana (breaking the fast) window on the day after each fast day. */
  paranaSmarta: Parana;
  paranaVaishnava: Parana;
};
export type Parana = { day: number; from: number; to: number; dwadashiEnd: number; hariVasaraEnd: number; dwadashiOver: boolean };

function parana(c: Ctx, fast: number, dwadashi: Span): Parana {
  const d = fast + DAY;
  const r = riseSet(c.A, d, c.spot, c.o.sunrise);
  const hv = dwadashi.start + (dwadashi.end - dwadashi.start) / 4;
  const pratahEnd = r.rise + (r.set - r.rise) / 5;
  const from = Math.max(r.rise, hv);
  if (dwadashi.end <= r.rise) return { day: d, from: r.rise, to: pratahEnd, dwadashiEnd: dwadashi.end, hariVasaraEnd: hv, dwadashiOver: true };
  const to = Math.min(dwadashi.end, pratahEnd);
  if (to > from) return { day: d, from, to, dwadashiEnd: dwadashi.end, hariVasaraEnd: hv, dwadashiOver: false };
  // Hari Vasara runs past the morning: parana after madhyahna (avoided), within aparahna and dwadashi.
  const day = r.set - r.rise;
  const from2 = Math.max(hv, r.rise + (day * 3) / 5);
  const to2 = Math.min(dwadashi.end, r.rise + (day * 4) / 5);
  return { day: d, from: from2, to: to2 > from2 ? to2 : dwadashi.end, dwadashiEnd: dwadashi.end, hariVasaraEnd: hv, dwadashiOver: false };
}

/** All ekadashis whose Smarta fast falls in a Gregorian year. */
export function ekadashisInYear(A: Astro, gy: number, spot: Spot, o: PanchangOpts = DEFAULT_OPTS): Ekadashi[] {
  const c: Ctx = { A, spot, o };
  const y0 = dayFromYmd(gy, 1, 1);
  const y1 = dayFromYmd(gy + 1, 1, 1);
  const out: Ekadashi[] = [];
  for (const y of [gy - 1, gy]) {
    for (const m of monthsInYear(A, y, o.ayanamsa)) {
      for (const tithi of [10, 25]) {
        const s = tithiInMonth(A, m.start, tithi, o);
        if (!s) continue;
        const q = qualifying(c, s, "sunrise");
        const dw = spanAt(A, "tithi", s.end + 60000, o.ayanamsa);
        const dwAtRise = (d: number) => {
          const r = riseSet(A, d, spot, o.sunrise).rise;
          return r >= dw.start && r < dw.end;
        };
        let smarta = q.length ? q[0].day : hinduDayOf(A, s.start, spot, o.sunrise);
        // Ekadashi at two sunrises and dwadashi also at the next one: everyone fasts on the second day.
        if (q.length > 1 && dwAtRise(q[q.length - 1].day + DAY)) smarta = q[q.length - 1].day;
        // Dwadashi touches no sunrise (trisparsha: ekadashi, dwadashi and trayodashi in one day): householders
        // fast the day before, when ekadashi has begun.
        else if (q.length === 1 && !dwAtRise(smarta + DAY) && s.start < riseSet(A, smarta - DAY, spot, o.sunrise).set) smarta -= DAY;
        let vaishnava: number;
        const first = q.length ? q[0].day : smarta;
        if (q.length > 1) vaishnava = q[q.length - 1].day;
        else {
          const aru = riseSet(A, first, spot, o.sunrise).rise - 96 * 60000;
          vaishnava = aru < s.start ? first + DAY : first;
        }
        // Dwadashi at two sunrises (vyanjuli mahadwadashi): Vaishnavas fast on the first dwadashi day.
        if (vaishnava === first && dwAtRise(first + DAY) && dwAtRise(first + 2 * DAY)) vaishnava = first + DAY;
        if (smarta < y0 || smarta >= y1) continue;
        const krishna = tithi === 25;
        const name = m.adhika ? EKADASHI_ADHIKA[krishna ? 1 : 0] : krishna ? EKADASHI_KRISHNA[(m.index + 1) % 12] : EKADASHI_SHUKLA[m.index];
        out.push({ name, month: m.index, adhika: m.adhika, krishna, span: s, smarta, vaishnava, paranaSmarta: parana(c, smarta, dw), paranaVaishnava: parana(c, vaishnava, dw) });
      }
    }
  }
  return out.sort((a, b) => a.smarta - b.smarta);
}

// ---- Purnima and Amavasya ----

export type MoonTithi = { kind: "purnima" | "amavasya"; span: Span; /** Day with the tithi at sunrise (or the day it begins if it touches no sunrise). */ day: number; month: number; adhika: boolean };

/** Purnimas and amavasyas that begin in a Gregorian year (by the place's calendar). */
export function moonTithisInYear(A: Astro, gy: number, spot: Spot, o: PanchangOpts = DEFAULT_OPTS): MoonTithi[] {
  const c: Ctx = { A, spot, o };
  const y0 = dayFromYmd(gy, 1, 1);
  const y1 = dayFromYmd(gy + 1, 1, 1);
  const out: MoonTithi[] = [];
  for (const y of [gy - 1, gy, gy + 1]) {
    for (const m of monthsInYear(A, y, o.ayanamsa)) {
      for (const tithi of [14, 29]) {
        const s = tithiInMonth(A, m.start, tithi, o);
        if (!s) continue;
        const q = qualifying(c, s, "sunrise");
        const day = q.length ? q[0].day : hinduDayOf(A, s.start, spot, o.sunrise);
        if (day >= y0 && day < y1) out.push({ kind: tithi === 14 ? "purnima" : "amavasya", span: s, day, month: m.index, adhika: m.adhika });
      }
    }
  }
  const seen = new Set<number>();
  return out.filter((x) => (seen.has(x.span.start) ? false : (seen.add(x.span.start), true))).sort((a, b) => a.span.start - b.span.start);
}
