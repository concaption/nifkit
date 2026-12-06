// Names used by the Hindu calendar tools: English spellings as Drik-style panchangs print them, plus
// Devanagari. Regional month names live in ./regions. These are traditional names (facts), written here.

export const TITHI_EN = ["Pratipada", "Dwitiya", "Tritiya", "Chaturthi", "Panchami", "Shashthi", "Saptami", "Ashtami", "Navami", "Dashami", "Ekadashi", "Dwadashi", "Trayodashi", "Chaturdashi", "Purnima"];
export const TITHI_HI = ["प्रतिपदा", "द्वितीया", "तृतीया", "चतुर्थी", "पंचमी", "षष्ठी", "सप्तमी", "अष्टमी", "नवमी", "दशमी", "एकादशी", "द्वादशी", "त्रयोदशी", "चतुर्दशी", "पूर्णिमा"];
export const AMAVASYA_EN = "Amavasya";
export const AMAVASYA_HI = "अमावस्या";

/** Tithi 0-29 (0-14 Shukla, 15-29 Krishna): name without the paksha. */
export const tithiName = (i: number, hi = false) => (i === 29 ? (hi ? AMAVASYA_HI : AMAVASYA_EN) : (hi ? TITHI_HI : TITHI_EN)[i % 15]);
/** Day of the paksha, 1-15. */
export const tithiNumber = (i: number) => (i % 15) + 1;
export const isShukla = (i: number) => i < 15;

export const NAKSHATRA_EN = ["Ashwini", "Bharani", "Krittika", "Rohini", "Mrigashira", "Ardra", "Punarvasu", "Pushya", "Ashlesha", "Magha", "Purva Phalguni", "Uttara Phalguni", "Hasta", "Chitra", "Swati", "Vishakha", "Anuradha", "Jyeshtha", "Mula", "Purva Ashadha", "Uttara Ashadha", "Shravana", "Dhanishta", "Shatabhisha", "Purva Bhadrapada", "Uttara Bhadrapada", "Revati"];
export const NAKSHATRA_HI = ["अश्विनी", "भरणी", "कृत्तिका", "रोहिणी", "मृगशिरा", "आर्द्रा", "पुनर्वसु", "पुष्य", "आश्लेषा", "मघा", "पूर्वाफाल्गुनी", "उत्तराफाल्गुनी", "हस्त", "चित्रा", "स्वाती", "विशाखा", "अनुराधा", "ज्येष्ठा", "मूल", "पूर्वाषाढ़ा", "उत्तराषाढ़ा", "श्रवण", "धनिष्ठा", "शतभिषा", "पूर्वाभाद्रपद", "उत्तराभाद्रपद", "रेवती"];
/** Traditional (Vimshottari) lord of each nakshatra, repeating every 9. */
export const NAKSHATRA_LORD = ["Ketu", "Venus", "Sun", "Moon", "Mars", "Rahu", "Jupiter", "Saturn", "Mercury"];

export const YOGA_EN = ["Vishkambha", "Priti", "Ayushman", "Saubhagya", "Shobhana", "Atiganda", "Sukarma", "Dhriti", "Shula", "Ganda", "Vriddhi", "Dhruva", "Vyaghata", "Harshana", "Vajra", "Siddhi", "Vyatipata", "Variyana", "Parigha", "Shiva", "Siddha", "Sadhya", "Shubha", "Shukla", "Brahma", "Indra", "Vaidhriti"];
export const YOGA_HI = ["विष्कम्भ", "प्रीति", "आयुष्मान", "सौभाग्य", "शोभन", "अतिगण्ड", "सुकर्मा", "धृति", "शूल", "गण्ड", "वृद्धि", "ध्रुव", "व्याघात", "हर्षण", "वज्र", "सिद्धि", "व्यतीपात", "वरीयान", "परिघ", "शिव", "सिद्ध", "साध्य", "शुभ", "शुक्ल", "ब्रह्म", "इन्द्र", "वैधृति"];

const KARANA_MOVING_EN = ["Bava", "Balava", "Kaulava", "Taitila", "Gara", "Vanija", "Vishti"];
const KARANA_MOVING_HI = ["बव", "बालव", "कौलव", "तैतिल", "गर", "वणिज", "विष्टि"];
/** Karana 0-59 (half-tithis from the new moon): 0 Kimstughna, 1-56 the seven moving ones, 57-59 fixed. */
export function karanaName(k: number, hi = false) {
  if (k === 0) return hi ? "किंस्तुघ्न" : "Kimstughna";
  if (k >= 57) return (hi ? ["शकुनि", "चतुष्पाद", "नाग"] : ["Shakuni", "Chatushpada", "Naga"])[k - 57];
  return (hi ? KARANA_MOVING_HI : KARANA_MOVING_EN)[(k - 1) % 7];
}
/** Vishti (Bhadra) karana, avoided for many rites. */
export const isVishti = (k: number) => k >= 1 && k <= 56 && (k - 1) % 7 === 6;

export const RASHI_EN = ["Mesha", "Vrishabha", "Mithuna", "Karka", "Simha", "Kanya", "Tula", "Vrishchika", "Dhanu", "Makara", "Kumbha", "Meena"];
export const RASHI_HI = ["मेष", "वृषभ", "मिथुन", "कर्क", "सिंह", "कन्या", "तुला", "वृश्चिक", "धनु", "मकर", "कुम्भ", "मीन"];
/** Western sign with the same 30-degree slot (for orientation only; the systems are not the same). */
export const RASHI_WEST = ["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces"];

export const VARA_EN = ["Ravivara", "Somavara", "Mangalavara", "Budhavara", "Guruvara", "Shukravara", "Shanivara"];
export const VARA_HI = ["रविवार", "सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार"];

/** Lunar month names (index 0 = Chaitra) in plain English spelling and Hindi. */
export const MASA_EN = ["Chaitra", "Vaishakha", "Jyeshtha", "Ashadha", "Shravana", "Bhadrapada", "Ashvin", "Kartika", "Margashirsha", "Pausha", "Magha", "Phalguna"];
export const MASA_HI = ["चैत्र", "वैशाख", "ज्येष्ठ", "आषाढ़", "श्रावण", "भाद्रपद", "आश्विन", "कार्तिक", "मार्गशीर्ष", "पौष", "माघ", "फाल्गुन"];

/** The 60-year cycle (samvatsara), index 0 = Prabhava. */
export const SAMVATSARA = ["Prabhava", "Vibhava", "Shukla", "Pramoda", "Prajapati", "Angirasa", "Shrimukha", "Bhava", "Yuva", "Dhatri", "Ishvara", "Bahudhanya", "Pramathi", "Vikrama", "Vrisha", "Chitrabhanu", "Subhanu", "Tarana", "Parthiva", "Vyaya", "Sarvajit", "Sarvadhari", "Virodhi", "Vikriti", "Khara", "Nandana", "Vijaya", "Jaya", "Manmatha", "Durmukhi", "Hevilambi", "Vilambi", "Vikari", "Sharvari", "Plava", "Shubhakrit", "Shobhakrit", "Krodhi", "Vishvavasu", "Parabhava", "Plavanga", "Kilaka", "Saumya", "Sadharana", "Virodhikrit", "Paridhavi", "Pramadi", "Ananda", "Rakshasa", "Nala", "Pingala", "Kalayukta", "Siddharthi", "Raudra", "Durmati", "Dundubhi", "Rudhirodgari", "Raktakshi", "Krodhana", "Akshaya"];
/** South Indian (and Tamil) reckoning: the cycle year attached to a Shaka year. */
export const samvatsaraSouth = (shaka: number) => SAMVATSARA[(((shaka + 11) % 60) + 60) % 60];
/** North Indian reckoning as printed next to a Vikram Samvat year. */
export const samvatsaraNorth = (vs: number) => SAMVATSARA[(((vs + 9) % 60) + 60) % 60];

/** Choghadiya names in the order the sequence runs (each next period is the next name, cyclic). */
export const CHOGHADIYA = ["udveg", "char", "labh", "amrit", "kaal", "shubh", "rog"] as const;
export type ChoghadiyaName = (typeof CHOGHADIYA)[number];
export const CHOGHADIYA_HI: Record<ChoghadiyaName, string> = { udveg: "उद्वेग", char: "चर", labh: "लाभ", amrit: "अमृत", kaal: "काल", shubh: "शुभ", rog: "रोग" };
/** Traditionally favourable (good), neutral or unfavourable. */
export const CHOGHADIYA_KIND: Record<ChoghadiyaName, "good" | "neutral" | "bad"> = { udveg: "bad", char: "neutral", labh: "good", amrit: "good", kaal: "bad", shubh: "good", rog: "bad" };

/** Traditional name syllables (Avakahada chakra), 4 per nakshatra pada, Latin and Devanagari. */
export const NAME_SYLLABLES: [string, string][][] = [
  [["Chu", "चु"], ["Che", "चे"], ["Cho", "चो"], ["La", "ला"]],
  [["Li", "ली"], ["Lu", "लू"], ["Le", "ले"], ["Lo", "लो"]],
  [["A", "अ"], ["I", "इ"], ["U", "उ"], ["E", "ए"]],
  [["O", "ओ"], ["Va", "वा"], ["Vi", "वी"], ["Vu", "वू"]],
  [["Ve", "वे"], ["Vo", "वो"], ["Ka", "का"], ["Ki", "की"]],
  [["Ku", "कू"], ["Gha", "घ"], ["Na", "ङ"], ["Chha", "छ"]],
  [["Ke", "के"], ["Ko", "को"], ["Ha", "हा"], ["Hi", "ही"]],
  [["Hu", "हू"], ["He", "हे"], ["Ho", "हो"], ["Da", "डा"]],
  [["Di", "डी"], ["Du", "डू"], ["De", "डे"], ["Do", "डो"]],
  [["Ma", "मा"], ["Mi", "मी"], ["Mu", "मू"], ["Me", "मे"]],
  [["Mo", "मो"], ["Ta", "टा"], ["Ti", "टी"], ["Tu", "टू"]],
  [["Te", "टे"], ["To", "टो"], ["Pa", "पा"], ["Pi", "पी"]],
  [["Pu", "पू"], ["Sha", "ष"], ["Na", "ण"], ["Tha", "ठ"]],
  [["Pe", "पे"], ["Po", "पो"], ["Ra", "रा"], ["Ri", "री"]],
  [["Ru", "रू"], ["Re", "रे"], ["Ro", "रो"], ["Ta", "ता"]],
  [["Ti", "ती"], ["Tu", "तू"], ["Te", "ते"], ["To", "तो"]],
  [["Na", "ना"], ["Ni", "नी"], ["Nu", "नू"], ["Ne", "ने"]],
  [["No", "नो"], ["Ya", "या"], ["Yi", "यी"], ["Yu", "यू"]],
  [["Ye", "ये"], ["Yo", "यो"], ["Bha", "भा"], ["Bhi", "भी"]],
  [["Bhu", "भू"], ["Dha", "धा"], ["Pha", "फा"], ["Dha", "ढा"]],
  [["Bhe", "भे"], ["Bho", "भो"], ["Ja", "जा"], ["Ji", "जी"]],
  [["Ju", "जू"], ["Je", "जे"], ["Jo", "जो"], ["Gha", "घा"]],
  [["Ga", "गा"], ["Gi", "गी"], ["Gu", "गू"], ["Ge", "गे"]],
  [["Go", "गो"], ["Sa", "सा"], ["Si", "सी"], ["Su", "सू"]],
  [["Se", "से"], ["So", "सो"], ["Da", "दा"], ["Di", "दी"]],
  [["Du", "दू"], ["Tha", "थ"], ["Jha", "झ"], ["Na", "ञ"]],
  [["De", "दे"], ["Do", "दो"], ["Cha", "चा"], ["Chi", "ची"]],
];

/** Ekadashi names by amanta month (0 = Chaitra): [Shukla, Krishna as named in purnimanta reckoning of the NEXT month]. */
export const EKADASHI_SHUKLA = ["Kamada", "Mohini", "Nirjala", "Devshayani", "Shravana Putrada", "Parsva", "Papankusha", "Devutthana", "Mokshada", "Pausha Putrada", "Jaya", "Amalaki"];
/** Krishna-paksha ekadashi by PURNIMANTA month (0 = Chaitra). Amanta month m's Krishna ekadashi = index (m + 1) % 12. */
export const EKADASHI_KRISHNA = ["Papmochani", "Varuthini", "Apara", "Yogini", "Kamika", "Aja", "Indira", "Rama", "Utpanna", "Saphala", "Shattila", "Vijaya"];
export const EKADASHI_ADHIKA = ["Padmini", "Parama"];
