// Money amounts in words in local languages, for cheques, invoices, receipts and contracts.
// English (international or lakh/crore), Hindi, Urdu, Bangla (lakh/crore), Arabic tafqeet (gender
// polarity 3-10, dual, tamyeez 11-99, "فقط ... لا غير"), Spanish (Mexican invoice format
// "PESOS 75/100 M.N.", apocope un/veintiún, "de pesos" after millón), Brazilian Portuguese (the "e"
// rules, cem/cento, "de reais") and Indonesian terbilang (seratus, seribu, kuitansi style).
import { intWords } from "./words";

export type LangId = "en" | "hi" | "ur" | "bn" | "ar" | "es" | "pt" | "id";

/** Arabic noun forms: one (also after 100, 1000...), two (dual), plural (3-10), acc (11-99), gender. */
export type ArNoun = { one: string; two: string; plural: string; acc: string; g: "m" | "f" };
export type Cur = { code: string; major: [string, string]; minor: [string, string]; digits: number; arMajor?: ArNoun; arMinor?: ArNoun };

export type Opts = {
  /** "words": minor unit in words; "fraction": 75/100. */
  style: "words" | "fraction";
  only: boolean;
  /** English: British "and" after hundred. */
  and: boolean;
  /** English: lakh and crore. */
  indian: boolean;
  /** Arabic spelling of 100: مائة (traditional) or مئة (modern). */
  mia: "مائة" | "مئة";
  /** Spanish: "M.N." (moneda nacional) after a peso fraction. */
  mn: boolean;
};

export type Lang = {
  id: LangId;
  dir: "ltr" | "rtl";
  /** Latin script (letter case options apply). */
  latin: boolean;
  /** Example of the "only" wording, shown in the toggle; empty when the language has none. */
  onlyPhrase: string;
  curs: Cur[];
  words: (n: bigint, o: Opts) => string;
  amount: (neg: boolean, major: bigint, minor: number, cur: Cur, o: Opts) => string;
};

const frac = (minor: number, digits: number) => `${String(minor).padStart(digits, "0")}/${10 ** digits}`;

// ---------- English ----------
const EN_CURS: Cur[] = [
  ["USD", "dollar", "dollars", "cent", "cents", 2],
  ["EUR", "euro", "euros", "cent", "cents", 2],
  ["GBP", "pound", "pounds", "penny", "pence", 2],
  ["INR", "rupee", "rupees", "paisa", "paise", 2],
  ["PKR", "rupee", "rupees", "paisa", "paisa", 2],
  ["BDT", "taka", "taka", "poisha", "poisha", 2],
  ["NGN", "naira", "naira", "kobo", "kobo", 2],
  ["PHP", "peso", "pesos", "centavo", "centavos", 2],
  ["CAD", "dollar", "dollars", "cent", "cents", 2],
  ["AUD", "dollar", "dollars", "cent", "cents", 2],
  ["NZD", "dollar", "dollars", "cent", "cents", 2],
  ["SGD", "dollar", "dollars", "cent", "cents", 2],
  ["AED", "dirham", "dirhams", "fils", "fils", 2],
  ["SAR", "riyal", "riyals", "halala", "halalas", 2],
  ["KWD", "dinar", "dinars", "fils", "fils", 3],
  ["ZAR", "rand", "rand", "cent", "cents", 2],
  ["KES", "shilling", "shillings", "cent", "cents", 2],
  ["GHS", "cedi", "cedis", "pesewa", "pesewas", 2],
  ["MYR", "ringgit", "ringgit", "sen", "sen", 2],
  ["CHF", "franc", "francs", "centime", "centimes", 2],
  ["MXN", "peso", "pesos", "centavo", "centavos", 2],
  ["JPY", "yen", "yen", "", "", 0],
].map(([code, a, b, c, d, digits]) => ({ code: code as string, major: [a as string, b as string], minor: [c as string, d as string], digits: digits as number }));

const en: Lang = {
  id: "en",
  dir: "ltr",
  latin: true,
  onlyPhrase: "only",
  curs: EN_CURS,
  words: (n, o) => intWords(n, o.and, o.indian),
  amount(neg, major, minor, cur, o) {
    let s = `${intWords(major, o.and, o.indian)} ${major === 1n ? cur.major[0] : cur.major[1]}`;
    if (cur.digits && o.style === "fraction") s += ` and ${frac(minor, cur.digits)}`;
    else if (cur.digits && minor > 0) s += ` and ${intWords(BigInt(minor), o.and)} ${minor === 1 ? cur.minor[0] : cur.minor[1]}`;
    if (neg) s = `minus ${s}`;
    if (o.only) s += " only";
    return s;
  },
};

// ---------- Hindi / Urdu / Bangla (lakh, crore) ----------
const HI = "शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरेपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरेसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे".split(" ");
const UR = "صفر ایک دو تین چار پانچ چھ سات آٹھ نو دس گیارہ بارہ تیرہ چودہ پندرہ سولہ سترہ اٹھارہ انیس بیس اکیس بائیس تئیس چوبیس پچیس چھبیس ستائیس اٹھائیس انتیس تیس اکتیس بتیس تینتیس چونتیس پینتیس چھتیس سینتیس اڑتیس انتالیس چالیس اکتالیس بیالیس تینتالیس چوالیس پینتالیس چھیالیس سینتالیس اڑتالیس انچاس پچاس اکاون باون ترپن چون پچپن چھپن ستاون اٹھاون انسٹھ ساٹھ اکسٹھ باسٹھ تریسٹھ چونسٹھ پینسٹھ چھیاسٹھ سڑسٹھ اڑسٹھ انہتر ستر اکہتر بہتر تہتر چوہتر پچہتر چھہتر ستتر اٹھتر اناسی اسی اکیاسی بیاسی تراسی چوراسی پچاسی چھیاسی ستاسی اٹھاسی نواسی نوے اکیانوے بانوے ترانوے چورانوے پچانوے چھیانوے ستانوے اٹھانوے ننانوے".split(" ");
const BN = "শূন্য এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ এগারো বারো তেরো চৌদ্দ পনেরো ষোলো সতেরো আঠারো উনিশ বিশ একুশ বাইশ তেইশ চব্বিশ পঁচিশ ছাব্বিশ সাতাশ আটাশ উনত্রিশ ত্রিশ একত্রিশ বত্রিশ তেত্রিশ চৌত্রিশ পঁয়ত্রিশ ছত্রিশ সাঁইত্রিশ আটত্রিশ উনচল্লিশ চল্লিশ একচল্লিশ বিয়াল্লিশ তেতাল্লিশ চুয়াল্লিশ পঁয়তাল্লিশ ছেচল্লিশ সাতচল্লিশ আটচল্লিশ উনপঞ্চাশ পঞ্চাশ একান্ন বাহান্ন তিপ্পান্ন চুয়ান্ন পঞ্চান্ন ছাপ্পান্ন সাতান্ন আটান্ন উনষাট ষাট একষট্টি বাষট্টি তেষট্টি চৌষট্টি পঁয়ষট্টি ছেষট্টি সাতষট্টি আটষট্টি উনসত্তর সত্তর একাত্তর বাহাত্তর তিয়াত্তর চুয়াত্তর পঁচাত্তর ছিয়াত্তর সাতাত্তর আটাত্তর উনআশি আশি একাশি বিরাশি তিরাশি চুরাশি পঁচাশি ছিয়াশি সাতাশি আটাশি উননব্বই নব্বই একানব্বই বিরানব্বই তিরানব্বই চুরানব্বই পঁচানব্বই ছিয়ানব্বই সাতানব্বই আটানব্বই নিরানব্বই".split(" ");

type South = { n: string[]; hundred: (h: string) => string; thousand: string; lakh: string; crore: string };
const SOUTH: Record<"hi" | "ur" | "bn", South> = {
  hi: { n: HI, hundred: (h) => `${h} सौ`, thousand: "हज़ार", lakh: "लाख", crore: "करोड़" },
  ur: { n: UR, hundred: (h) => `${h} سو`, thousand: "ہزار", lakh: "لاکھ", crore: "کروڑ" },
  bn: { n: BN, hundred: (h) => `${h}শত`, thousand: "হাজার", lakh: "লক্ষ", crore: "কোটি" },
};

/** Lakh/crore words; above 99 crore the crore count is itself written out ("एक हज़ार करोड़"). */
function southWords(L: South, n: bigint): string {
  if (n === 0n) return L.n[0];
  const crore = 10_000_000n;
  if (n >= crore) {
    const hi = n / crore,
      lo = n % crore;
    return `${southWords(L, hi)} ${L.crore}` + (lo ? ` ${southWords(L, lo)}` : "");
  }
  const x = Number(n);
  const parts: string[] = [];
  const lakh = Math.floor(x / 100000),
    th = Math.floor((x % 100000) / 1000),
    h = Math.floor((x % 1000) / 100),
    r = x % 100;
  if (lakh) parts.push(`${L.n[lakh]} ${L.lakh}`);
  if (th) parts.push(`${L.n[th]} ${L.thousand}`);
  if (h) parts.push(L.hundred(L.n[h]));
  if (r) parts.push(L.n[r]);
  return parts.join(" ");
}

function south(id: "hi" | "ur" | "bn", dir: "ltr" | "rtl", curs: Cur[], w: { and: string; minus: string; only: string; onlyFirst?: boolean }): Lang {
  const L = SOUTH[id];
  return {
    id,
    dir,
    latin: false,
    onlyPhrase: w.only,
    curs,
    words: (n) => southWords(L, n),
    amount(neg, major, minor, cur, o) {
      let s = `${southWords(L, major)} ${major === 1n ? cur.major[0] : cur.major[1]}`;
      if (cur.digits && o.style === "fraction") s += ` ${w.and} ${frac(minor, cur.digits)}`;
      else if (cur.digits && minor > 0) s += ` ${w.and} ${southWords(L, BigInt(minor))} ${minor === 1 ? cur.minor[0] : cur.minor[1]}`;
      if (neg) s = `${w.minus} ${s}`;
      if (o.only) s = w.onlyFirst ? `${w.only} ${s}` : `${s} ${w.only}`;
      return s;
    },
  };
}
const c = (code: string, major: [string, string], minor: [string, string], digits = 2): Cur => ({ code, major, minor, digits });

const hi = south("hi", "ltr", [c("INR", ["रुपया", "रुपये"], ["पैसा", "पैसे"]), c("NPR", ["रुपया", "रुपये"], ["पैसा", "पैसे"]), c("USD", ["डॉलर", "डॉलर"], ["सेंट", "सेंट"])], { and: "और", minus: "ऋण", only: "मात्र" });
const ur = south("ur", "rtl", [c("PKR", ["روپیہ", "روپے"], ["پیسہ", "پیسے"]), c("INR", ["روپیہ", "روپے"], ["پیسہ", "پیسے"]), c("SAR", ["ریال", "ریال"], ["ہللہ", "ہللے"]), c("AED", ["درہم", "درہم"], ["فلس", "فلس"]), c("USD", ["ڈالر", "ڈالر"], ["سینٹ", "سینٹ"])], { and: "اور", minus: "منفی", only: "صرف", onlyFirst: true });
const bn = south("bn", "ltr", [c("BDT", ["টাকা", "টাকা"], ["পয়সা", "পয়সা"]), c("INR", ["রুপি", "রুপি"], ["পয়সা", "পয়সা"]), c("USD", ["ডলার", "ডলার"], ["সেন্ট", "সেন্ট"])], { and: "ও", minus: "ঋণাত্মক", only: "মাত্র" });

// ---------- Arabic (tafqeet) ----------
const ar_ = (one: string, two: string, plural: string, acc: string, g: "m" | "f" = "m"): ArNoun => ({ one, two, plural, acc, g });
const RIYAL = ar_("ريال", "ريالان", "ريالات", "ريالاً");
const DIRHAM = ar_("درهم", "درهمان", "دراهم", "درهماً");
const DINAR = ar_("دينار", "ديناران", "دنانير", "ديناراً");
const FILS = ar_("فلس", "فلسان", "فلوس", "فلساً");
const arCur = (code: string, maj: ArNoun, min: ArNoun, digits = 2): Cur => ({ code, major: [maj.one, maj.plural], minor: [min.one, min.plural], digits, arMajor: maj, arMinor: min });
const AR_CURS: Cur[] = [
  arCur("SAR", RIYAL, ar_("هللة", "هللتان", "هللات", "هللة", "f")),
  arCur("AED", DIRHAM, FILS),
  arCur("EGP", ar_("جنيه", "جنيهان", "جنيهات", "جنيهاً"), ar_("قرش", "قرشان", "قروش", "قرشاً")),
  arCur("KWD", DINAR, FILS, 3),
  arCur("QAR", RIYAL, DIRHAM),
  arCur("OMR", RIYAL, ar_("بيسة", "بيستان", "بيسات", "بيسة", "f"), 3),
  arCur("BHD", DINAR, FILS, 3),
  arCur("JOD", DINAR, FILS, 3),
  arCur("USD", ar_("دولار", "دولاران", "دولارات", "دولاراً"), ar_("سنت", "سنتان", "سنتات", "سنتاً")),
];
const AR_M = ["", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة", "عشرة"];
const AR_F = ["", "واحدة", "اثنتان", "ثلاث", "أربع", "خمس", "ست", "سبع", "ثماني", "تسع", "عشر"];
const AR_T = ["", "", "عشرون", "ثلاثون", "أربعون", "خمسون", "ستون", "سبعون", "ثمانون", "تسعون"];
const AR_SCALE: ArNoun[] = [ar_("", "", "", ""), ar_("ألف", "ألفان", "آلاف", "ألفاً"), ar_("مليون", "مليونان", "ملايين", "مليوناً"), ar_("مليار", "ملياران", "مليارات", "ملياراً"), ar_("تريليون", "تريليونان", "تريليونات", "تريليوناً")];

/** 1-99 for a counted noun of gender g (3-10 take the opposite form: ثلاثة ريالات, ثلاث هللات). */
function ar99(r: number, g: "m" | "f"): string {
  // The counted noun's gender picks the table; the tables already hold the "opposite" forms for 3-10.
  const U = g === "m" ? AR_M : AR_F;
  if (r <= 10) return U[r];
  if (r === 11) return g === "m" ? "أحد عشر" : "إحدى عشرة";
  if (r === 12) return g === "m" ? "اثنا عشر" : "اثنتا عشرة";
  if (r < 20) return `${U[r - 10]} ${g === "m" ? "عشر" : "عشرة"}`;
  const u = r % 10,
    t = AR_T[Math.floor(r / 10)];
  if (!u) return t;
  const uw = u === 1 ? (g === "m" ? "واحد" : "إحدى") : U[u];
  return `${uw} و${t}`;
}
function ar999(n: number, g: "m" | "f", mia: string): string {
  const h = Math.floor(n / 100),
    r = n % 100;
  const H = ["", mia, mia === "مئة" ? "مئتان" : "مائتان", ...["ثلاث", "أربع", "خمس", "ست", "سبع", "ثمان", "تسع"].map((x) => x + mia)];
  const parts: string[] = [];
  if (h) parts.push(H[h]);
  if (r) parts.push(ar99(r, g));
  return parts.join(" و");
}
/** The noun form after a count: tamyeez by the last two digits. */
function arNounFor(n: bigint, noun: ArNoun) {
  const r = Number(n % 100n);
  if (r >= 3 && r <= 10) return noun.plural;
  if (r >= 11) return noun.acc;
  return noun.one;
}
/** `noun`: a currency noun follows, so a scale word right before it is in idafa (ألفا ريال, أحد عشر ألف ريال). */
function arWords(n: bigint, g: "m" | "f", mia: string, noun = false): string {
  if (n === 0n) return "صفر";
  const groups: number[] = [];
  while (n > 0n) {
    groups.push(Number(n % 1000n));
    n /= 1000n;
  }
  const out: string[] = [];
  const lastNonZero = groups.findIndex((k) => k > 0);
  for (let i = groups.length - 1; i >= 0; i--) {
    const k = groups[i];
    if (!k) continue;
    if (i === 0) out.push(ar999(k, g, mia));
    else {
      const S = AR_SCALE[Math.min(i, AR_SCALE.length - 1)];
      const idafa = noun && i === lastNonZero;
      const form = arNounFor(BigInt(k), S);
      out.push(k === 1 ? S.one : k === 2 ? (idafa ? S.two.replace(/ن$/, "") : S.two) : `${ar999(k, "m", mia)} ${idafa && form === S.acc ? S.one : form}`);
    }
  }
  return out.join(" و");
}
function arCount(n: bigint, noun: ArNoun, mia: string) {
  if (n === 1n) return `${noun.one} ${noun.g === "m" ? "واحد" : "واحدة"}`;
  if (n === 2n) return noun.two;
  if (n === 0n) return `صفر ${noun.one}`;
  return `${arWords(n, noun.g, mia, true)} ${arNounFor(n, noun)}`;
}
const arPlain = (one: string, many: string): ArNoun => ar_(one, one, many, one);
const ar: Lang = {
  id: "ar",
  dir: "rtl",
  latin: false,
  onlyPhrase: "فقط ... لا غير",
  curs: AR_CURS,
  words: (n, o) => arWords(n, "m", o.mia),
  amount(neg, major, minor, cur, o) {
    const M = cur.arMajor ?? arPlain(cur.major[0], cur.major[1]);
    const m = cur.arMinor ?? arPlain(cur.minor[0], cur.minor[1]);
    let s = arCount(major, M, o.mia);
    if (cur.digits && o.style === "fraction") s += ` و${frac(minor, cur.digits)}`;
    else if (cur.digits && minor > 0) s += ` و${arCount(BigInt(minor), m, o.mia)}`;
    if (neg) s = `سالب ${s}`;
    if (o.only) s = `فقط ${s} لا غير`;
    return s;
  },
};

// ---------- Spanish ----------
const ES29 = "cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve".split(" ");
const ES_T = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const ES_H = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];
function es99(r: number, ap: boolean) {
  if (r === 1) return ap ? "un" : "uno";
  if (r === 21) return ap ? "veintiún" : "veintiuno";
  if (r < 30) return ES29[r];
  const u = r % 10;
  return ES_T[Math.floor(r / 10)] + (u ? ` y ${u === 1 ? (ap ? "un" : "uno") : ES29[u]}` : "");
}
function es999(n: number, ap: boolean) {
  if (n === 100) return "cien";
  const h = Math.floor(n / 100),
    r = n % 100;
  return [h ? ES_H[h] : "", r ? es99(r, ap) : ""].filter(Boolean).join(" ");
}
/** Up to 999 999: "mil", never "un mil". */
function es6(n: number, ap: boolean) {
  const th = Math.floor(n / 1000),
    r = n % 1000;
  return [th ? (th === 1 ? "mil" : `${es999(th, true)} mil`) : "", r ? es999(r, ap) : ""].filter(Boolean).join(" ");
}
/** Long scale: millón (10^6), billón (10^12). `ap`: "un"/"veintiún" before a noun. */
function esWords(n: bigint, ap = false): string {
  if (n === 0n) return "cero";
  const M = 1_000_000n;
  const lo = Number(n % M),
    mid = Number((n / M) % M),
    hi = n / M / M;
  const parts: string[] = [];
  if (hi) parts.push(hi === 1n ? "un billón" : `${esWords(hi, true)} billones`);
  if (mid) parts.push(mid === 1 ? "un millón" : `${es6(mid, true)} millones`);
  if (lo) parts.push(es6(lo, ap));
  return parts.join(" ");
}
const es: Lang = {
  id: "es",
  dir: "ltr",
  latin: true,
  onlyPhrase: "(SON: ...)",
  curs: [
    c("MXN", ["peso", "pesos"], ["centavo", "centavos"]),
    c("USD", ["dólar", "dólares"], ["centavo", "centavos"]),
    c("EUR", ["euro", "euros"], ["céntimo", "céntimos"]),
    c("COP", ["peso", "pesos"], ["centavo", "centavos"]),
    c("ARS", ["peso", "pesos"], ["centavo", "centavos"]),
    c("CLP", ["peso", "pesos"], ["", ""], 0),
    c("PEN", ["sol", "soles"], ["céntimo", "céntimos"]),
  ],
  words: (n) => esWords(n),
  amount(neg, major, minor, cur, o) {
    const de = major >= 1_000_000n && major % 1_000_000n === 0n ? " de" : "";
    let s = `${esWords(major, true)}${de} ${major === 1n ? cur.major[0] : cur.major[1]}`;
    if (cur.digits && o.style === "fraction") s += ` ${frac(minor, cur.digits)}${o.mn ? (cur.code === "MXN" ? " M.N." : ` ${cur.code}`) : ""}`;
    else if (cur.digits && minor > 0) s += ` con ${esWords(BigInt(minor), true)} ${minor === 1 ? cur.minor[0] : cur.minor[1]}`;
    if (neg) s = `menos ${s}`;
    if (o.only) s = `(son: ${s})`;
    return s;
  },
};

// ---------- Portuguese (Brazil) ----------
const PT19 = "zero um dois três quatro cinco seis sete oito nove dez onze doze treze catorze quinze dezesseis dezessete dezoito dezenove".split(" ");
const PT_T = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
const PT_H = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];
function pt999(n: number) {
  if (n === 100) return "cem";
  const h = Math.floor(n / 100),
    r = n % 100;
  const parts: string[] = [];
  if (h) parts.push(PT_H[h]);
  if (r) parts.push(r < 20 ? PT19[r] : PT_T[Math.floor(r / 10)] + (r % 10 ? ` e ${PT19[r % 10]}` : ""));
  return parts.join(" e ");
}
const PT_SCALE: [string, string][] = [["", ""], ["mil", "mil"], ["milhão", "milhões"], ["bilhão", "bilhões"], ["trilhão", "trilhões"], ["quatrilhão", "quatrilhões"]];
function ptWords(n: bigint): string {
  if (n === 0n) return "zero";
  const groups: number[] = [];
  while (n > 0n) {
    groups.push(Number(n % 1000n));
    n /= 1000n;
  }
  const parts: { k: number; s: string }[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const k = groups[i];
    if (!k) continue;
    const sc = PT_SCALE[Math.min(i, PT_SCALE.length - 1)];
    parts.push({ k, s: i === 0 ? pt999(k) : i === 1 ? (k === 1 ? "mil" : `${pt999(k)} mil`) : `${pt999(k)} ${k === 1 ? sc[0] : sc[1]}` });
  }
  // "e" before the last group when it is below 100 or a round hundred: mil e duzentos, mil duzentos e trinta.
  return parts.map((p, i) => (i && i === parts.length - 1 && (p.k < 100 || p.k % 100 === 0) ? `e ${p.s}` : p.s)).join(" ");
}
const pt: Lang = {
  id: "pt",
  dir: "ltr",
  latin: true,
  onlyPhrase: "",
  curs: [c("BRL", ["real", "reais"], ["centavo", "centavos"]), c("EUR", ["euro", "euros"], ["cêntimo", "cêntimos"]), c("USD", ["dólar", "dólares"], ["centavo", "centavos"]), c("AOA", ["kwanza", "kwanzas"], ["cêntimo", "cêntimos"])],
  words: (n) => ptWords(n),
  amount(neg, major, minor, cur, o) {
    const de = major >= 1_000_000n && major % 1_000_000n === 0n ? " de" : "";
    let s = major === 0n && minor > 0 && o.style === "words" ? "" : `${ptWords(major)}${de} ${major === 1n ? cur.major[0] : cur.major[1]}`;
    if (cur.digits && o.style === "fraction") s += ` e ${frac(minor, cur.digits)}`;
    else if (cur.digits && minor > 0) s += `${s ? " e " : ""}${ptWords(BigInt(minor))} ${minor === 1 ? cur.minor[0] : cur.minor[1]}${s ? "" : ` de ${cur.major[0]}`}`;
    if (neg) s = `menos ${s}`;
    return s;
  },
};

// ---------- Indonesian (terbilang) ----------
const ID9 = "nol satu dua tiga empat lima enam tujuh delapan sembilan".split(" ");
function id999(n: number) {
  const h = Math.floor(n / 100),
    r = n % 100;
  const parts: string[] = [];
  if (h) parts.push(h === 1 ? "seratus" : `${ID9[h]} ratus`);
  if (r) parts.push(r < 10 ? ID9[r] : r === 10 ? "sepuluh" : r === 11 ? "sebelas" : r < 20 ? `${ID9[r - 10]} belas` : `${ID9[Math.floor(r / 10)]} puluh` + (r % 10 ? ` ${ID9[r % 10]}` : ""));
  return parts.join(" ");
}
const ID_SCALE = ["", "ribu", "juta", "miliar", "triliun", "kuadriliun"];
function idWords(n: bigint): string {
  if (n === 0n) return "nol";
  const groups: number[] = [];
  while (n > 0n) {
    groups.push(Number(n % 1000n));
    n /= 1000n;
  }
  const out: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const k = groups[i];
    if (!k) continue;
    out.push(i === 1 && k === 1 ? "seribu" : `${id999(k)}${i ? ` ${ID_SCALE[Math.min(i, ID_SCALE.length - 1)]}` : ""}`);
  }
  return out.join(" ");
}
const id: Lang = {
  id: "id",
  dir: "ltr",
  latin: true,
  onlyPhrase: "",
  curs: [c("IDR", ["rupiah", "rupiah"], ["sen", "sen"]), c("USD", ["dolar", "dolar"], ["sen", "sen"]), c("MYR", ["ringgit", "ringgit"], ["sen", "sen"])],
  words: (n) => idWords(n),
  amount(neg, major, minor, cur, o) {
    let s = `${idWords(major)} ${cur.major[0]}`;
    if (cur.digits && o.style === "fraction") s += ` ${frac(minor, cur.digits)}`;
    else if (cur.digits && minor > 0) s += ` ${idWords(BigInt(minor))} ${cur.minor[0]}`;
    if (neg) s = `minus ${s}`;
    return s;
  },
};

export const LANGS: Lang[] = [en, hi, ur, bn, ar, es, pt, id];
export const langById = (x: string) => LANGS.find((l) => l.id === x) ?? en;

/** Language for a page locale. */
export function langForLocale(locale: string): LangId {
  const b = locale.split("-")[0];
  return (["hi", "ur", "bn", "ar", "es", "pt", "id"] as string[]).includes(b) ? (b as LangId) : "en";
}

const TZ_CUR: Record<string, string> = {
  "Asia/Karachi": "PKR", "Asia/Kolkata": "INR", "Asia/Calcutta": "INR", "Asia/Dhaka": "BDT", "Asia/Kathmandu": "NPR", "Africa/Lagos": "NGN", "Asia/Manila": "PHP",
  "Europe/London": "GBP", "Asia/Riyadh": "SAR", "Asia/Dubai": "AED", "Africa/Cairo": "EGP", "Asia/Kuwait": "KWD", "Asia/Qatar": "QAR", "Asia/Muscat": "OMR", "Asia/Bahrain": "BHD", "Asia/Amman": "JOD",
  "America/Mexico_City": "MXN", "America/Monterrey": "MXN", "America/Tijuana": "MXN", "America/Bogota": "COP", "America/Argentina/Buenos_Aires": "ARS", "America/Buenos_Aires": "ARS", "America/Santiago": "CLP", "America/Lima": "PEN",
  "America/Sao_Paulo": "BRL", "Africa/Luanda": "AOA", "Asia/Jakarta": "IDR", "Asia/Kuala_Lumpur": "MYR", "Asia/Singapore": "SGD", "Africa/Nairobi": "KES", "Africa/Accra": "GHS", "Africa/Johannesburg": "ZAR",
  "America/Toronto": "CAD", "America/Vancouver": "CAD", "Australia/Sydney": "AUD", "Australia/Melbourne": "AUD", "Pacific/Auckland": "NZD", "Asia/Tokyo": "JPY", "Europe/Zurich": "CHF",
};
/** Best currency for a language: the timezone's currency if the language has it, else the language's first. */
export function defaultCur(l: Lang, tz: string): string {
  const byTz = TZ_CUR[tz] ?? (tz.startsWith("Europe/") ? "EUR" : "");
  return l.curs.some((x) => x.code === byTz) ? byTz : l.curs[0].code;
}
