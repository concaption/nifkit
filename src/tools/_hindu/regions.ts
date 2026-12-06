// Regional Hindu calendars: month names in each script, native digits and weekday names, which reckoning each
// region uses (lunar amanta or purnimanta, or sidereal solar months with its own start rule) and its era.
// Font stacks list each script's system fonts (Windows Nirmala UI, Apple Sangam and Kohinoor, Android and Linux
// Noto) so text renders without downloading anything.
import type { SolarRule } from "./solar";

export type Script = "deva" | "taml" | "telu" | "beng" | "gujr" | "mlym" | "knda";

export const FONT_STACK: Record<Script, string> = {
  deva: '"Noto Sans Devanagari", "Nirmala UI", "Kohinoor Devanagari", "Devanagari Sangam MN", "Mangal", "Lohit Devanagari", sans-serif',
  taml: '"Noto Sans Tamil", "Nirmala UI", "Tamil Sangam MN", "Latha", "Lohit Tamil", sans-serif',
  telu: '"Noto Sans Telugu", "Nirmala UI", "Kohinoor Telugu", "Telugu Sangam MN", "Gautami", "Lohit Telugu", sans-serif',
  beng: '"Noto Sans Bengali", "Nirmala UI", "Kohinoor Bangla", "Bangla Sangam MN", "Vrinda", "Lohit Bengali", sans-serif',
  gujr: '"Noto Sans Gujarati", "Nirmala UI", "Kohinoor Gujarati", "Gujarati Sangam MN", "Shruti", "Lohit Gujarati", sans-serif',
  mlym: '"Noto Sans Malayalam", "Nirmala UI", "Malayalam Sangam MN", "Kartika", "Lohit Malayalam", sans-serif',
  knda: '"Noto Sans Kannada", "Nirmala UI", "Kannada Sangam MN", "Tunga", "Lohit Kannada", sans-serif',
};
export const SCRIPT_LANG: Record<Script, string> = { deva: "hi", taml: "ta", telu: "te", beng: "bn", gujr: "gu", mlym: "ml", knda: "kn" };
const DIGITS: Record<Script, string> = { deva: "०१२३४५६७८९", taml: "௦௧௨௩௪௫௬௭௮௯", telu: "౦౧౨౩౪౫౬౭౮౯", beng: "০১২৩৪৫৬৭৮৯", gujr: "૦૧૨૩૪૫૬૭૮૯", mlym: "൦൧൨൩൪൫൬൭൮൯", knda: "೦೧೨೩೪೫೬೭೮೯" };
/** Western digits to a script's digits. */
export const nativeDigits = (s: string | number, sc: Script) => String(s).replace(/[0-9]/g, (c) => DIGITS[sc][Number(c)]);

export type Era = "shaka" | "vsKartikadi" | "vsChaitradi" | "kollam" | "bangla" | "tamil";
export type RegionId = "tamil" | "telugu" | "bengali" | "bengaliBd" | "gujarati" | "malayalam" | "marathi" | "kannada";

export type Region = {
  id: RegionId;
  script: Script;
  /** "lunar": amanta lunar months (index 0 = Chaitra); "solar": sidereal solar months (index 0 = Mesha). */
  kind: "lunar" | "solar" | "fixed";
  solarRule?: SolarRule;
  months: string[];
  monthsEn: string[];
  weekdays: string[];
  era: Era;
  /** Default city for this region (cityId "name|cc"). */
  city: string;
};

const LUNAR_EN = ["Chaitra", "Vaishakha", "Jyeshtha", "Ashadha", "Shravana", "Bhadrapada", "Ashvin", "Kartika", "Margashirsha", "Pausha", "Magha", "Phalguna"];

export const REGIONS: Record<RegionId, Region> = {
  tamil: {
    id: "tamil",
    script: "taml",
    kind: "solar",
    solarRule: "tamil",
    months: ["சித்திரை", "வைகாசி", "ஆனி", "ஆடி", "ஆவணி", "புரட்டாசி", "ஐப்பசி", "கார்த்திகை", "மார்கழி", "தை", "மாசி", "பங்குனி"],
    monthsEn: ["Chithirai", "Vaikasi", "Aani", "Aadi", "Aavani", "Purattasi", "Aippasi", "Karthigai", "Margazhi", "Thai", "Maasi", "Panguni"],
    weekdays: ["ஞாயிறு", "திங்கள்", "செவ்வாய்", "புதன்", "வியாழன்", "வெள்ளி", "சனி"],
    era: "tamil",
    city: "Chennai|IN",
  },
  malayalam: {
    id: "malayalam",
    script: "mlym",
    kind: "solar",
    solarRule: "malayalam",
    months: ["മേടം", "ഇടവം", "മിഥുനം", "കർക്കടകം", "ചിങ്ങം", "കന്നി", "തുലാം", "വൃശ്ചികം", "ധനു", "മകരം", "കുംഭം", "മീനം"],
    monthsEn: ["Medam", "Edavam", "Mithunam", "Karkidakam", "Chingam", "Kanni", "Thulam", "Vrischikam", "Dhanu", "Makaram", "Kumbham", "Meenam"],
    weekdays: ["ഞായർ", "തിങ്കൾ", "ചൊവ്വ", "ബുധൻ", "വ്യാഴം", "വെള്ളി", "ശനി"],
    era: "kollam",
    city: "Thiruvananthapuram|IN",
  },
  bengali: {
    id: "bengali",
    script: "beng",
    kind: "solar",
    solarRule: "bengal",
    months: ["বৈশাখ", "জ্যৈষ্ঠ", "আষাঢ়", "শ্রাবণ", "ভাদ্র", "আশ্বিন", "কার্তিক", "অগ্রহায়ণ", "পৌষ", "মাঘ", "ফাল্গুন", "চৈত্র"],
    monthsEn: ["Boishakh", "Joishtho", "Asharh", "Srabon", "Bhadro", "Ashshin", "Kartik", "Ogrohayon", "Poush", "Magh", "Falgun", "Choitro"],
    weekdays: ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার"],
    era: "bangla",
    city: "Kolkata|IN",
  },
  bengaliBd: {
    id: "bengaliBd",
    script: "beng",
    kind: "fixed",
    months: ["বৈশাখ", "জ্যৈষ্ঠ", "আষাঢ়", "শ্রাবণ", "ভাদ্র", "আশ্বিন", "কার্তিক", "অগ্রহায়ণ", "পৌষ", "মাঘ", "ফাল্গুন", "চৈত্র"],
    monthsEn: ["Boishakh", "Joishtho", "Asharh", "Srabon", "Bhadro", "Ashshin", "Kartik", "Ogrohayon", "Poush", "Magh", "Falgun", "Choitro"],
    weekdays: ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার"],
    era: "bangla",
    city: "Dhaka|BD",
  },
  telugu: {
    id: "telugu",
    script: "telu",
    kind: "lunar",
    months: ["చైత్రము", "వైశాఖము", "జ్యేష్ఠము", "ఆషాఢము", "శ్రావణము", "భాద్రపదము", "ఆశ్వయుజము", "కార్తీకము", "మార్గశిరము", "పుష్యము", "మాఘము", "ఫాల్గుణము"],
    monthsEn: ["Chaitramu", "Vaishakhamu", "Jyeshthamu", "Ashadhamu", "Shravanamu", "Bhadrapadamu", "Ashvayujamu", "Kartikamu", "Margashiramu", "Pushyamu", "Maghamu", "Phalgunamu"],
    weekdays: ["ఆదివారం", "సోమవారం", "మంగళవారం", "బుధవారం", "గురువారం", "శుక్రవారం", "శనివారం"],
    era: "shaka",
    city: "Hyderabad|IN",
  },
  kannada: {
    id: "kannada",
    script: "knda",
    kind: "lunar",
    months: ["ಚೈತ್ರ", "ವೈಶಾಖ", "ಜ್ಯೇಷ್ಠ", "ಆಷಾಢ", "ಶ್ರಾವಣ", "ಭಾದ್ರಪದ", "ಆಶ್ವಯುಜ", "ಕಾರ್ತೀಕ", "ಮಾರ್ಗಶಿರ", "ಪುಷ್ಯ", "ಮಾಘ", "ಫಾಲ್ಗುಣ"],
    monthsEn: ["Chaitra", "Vaishakha", "Jyeshtha", "Ashadha", "Shravana", "Bhadrapada", "Ashvayuja", "Kartika", "Margashira", "Pushya", "Magha", "Phalguna"],
    weekdays: ["ಭಾನುವಾರ", "ಸೋಮವಾರ", "ಮಂಗಳವಾರ", "ಬುಧವಾರ", "ಗುರುವಾರ", "ಶುಕ್ರವಾರ", "ಶನಿವಾರ"],
    era: "shaka",
    city: "Bengaluru|IN",
  },
  marathi: {
    id: "marathi",
    script: "deva",
    kind: "lunar",
    months: ["चैत्र", "वैशाख", "ज्येष्ठ", "आषाढ", "श्रावण", "भाद्रपद", "आश्विन", "कार्तिक", "मार्गशीर्ष", "पौष", "माघ", "फाल्गुन"],
    monthsEn: LUNAR_EN,
    weekdays: ["रविवार", "सोमवार", "मंगळवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार"],
    era: "shaka",
    city: "Mumbai|IN",
  },
  gujarati: {
    id: "gujarati",
    script: "gujr",
    kind: "lunar",
    months: ["ચૈત્ર", "વૈશાખ", "જેઠ", "અષાઢ", "શ્રાવણ", "ભાદરવો", "આસો", "કારતક", "માગશર", "પોષ", "મહા", "ફાગણ"],
    monthsEn: ["Chaitra", "Vaishakh", "Jeth", "Ashadh", "Shravan", "Bhadarvo", "Aso", "Kartak", "Magshar", "Posh", "Maha", "Fagan"],
    weekdays: ["રવિવાર", "સોમવાર", "મંગળવાર", "બુધવાર", "ગુરુવાર", "શુક્રવાર", "શનિવાર"],
    era: "vsKartikadi",
    city: "Ahmedabad|IN",
  },
};

/** Tamil 60-year cycle names (same cycle as the Shaka-based samvatsara, Tamil spelling). */
export const TAMIL_YEARS = ["பிரபவ", "விபவ", "சுக்ல", "பிரமோதூத", "பிரசோற்பத்தி", "ஆங்கீரச", "ஸ்ரீமுக", "பவ", "யுவ", "தாது", "ஈஸ்வர", "வெகுதானிய", "பிரமாதி", "விக்கிரம", "விஷு", "சித்திரபானு", "சுபானு", "தாரண", "பார்த்திப", "விய", "சர்வஜித்", "சர்வதாரி", "விரோதி", "விக்ருதி", "கர", "நந்தன", "விஜய", "ஜய", "மன்மத", "துன்முகி", "ஹேவிளம்பி", "விளம்பி", "விகாரி", "சார்வரி", "பிலவ", "சுபகிருது", "சோபகிருது", "குரோதி", "விசுவாவசு", "பராபவ", "பிலவங்க", "கீலக", "சௌமிய", "சாதாரண", "விரோதகிருது", "பரிதாபி", "பிரமாதீச", "ஆனந்த", "ராட்சச", "நள", "பிங்கள", "காளயுக்தி", "சித்தார்த்தி", "ரௌத்திரி", "துன்மதி", "துந்துபி", "ருத்ரோத்காரி", "ரக்தாட்சி", "குரோதன", "அட்சய"];
