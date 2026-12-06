// General Roman Calendar (Ordinary Form, 1969 calendar with later additions up to 2021): seasons, liturgical
// colours, Sunday and weekday lectionary cycles, psalter week, and which celebration each day keeps, with
// the precedence and transfer rules of the Universal Norms (UNLY 49-60) and the Table of Liturgical Days.
// Pure functions, no strings: celebrations carry ids; names come from public/data/christian/roman-calendar.
//
//   const year = romanYear(2026, { epiphanySunday: false, ascensionSunday: false, corpusSunday: false, region: "" });
//   year.get(dayFromYmd(2026, 12, 8))   // { season: "advent", week: 2, principal: { id: "immaculate-conception", ... }, ... }
//
// Sources for the rules: Universal Norms on the Liturgical Year and the Calendar (1969), the Table of
// Liturgical Days, and the decrees adding celebrations (Mary Mother of the Church 2018, Paul VI 2019,
// Our Lady of Loreto 2019, Martha Mary and Lazarus 2021, Gregory of Narek, John of Avila, Hildegard 2021).
// National calendars differ; only a few national supplements are included and they are labelled as such.
import { easterWestern } from "../_faith/computus";
import { DAY, dayFromYmd, ymdFromDay } from "../_faith/zone";

export type Color = "white" | "red" | "green" | "violet" | "rose" | "black";
/** Precedence from the Table of Liturgical Days: lower number wins. */
export type Rank = number;
/** S solemnity, F feast, M obligatory memorial, m optional memorial, C commemoration, D a temporal day. */
export type Grade = "S" | "F" | "M" | "m" | "C" | "D";
export type Season = "advent" | "christmas" | "ordinary" | "lent" | "triduum" | "easter";
export type Celebration = { id: string; grade: Grade; rank: Rank; color: Color; /** Transferred from its usual date. */ moved?: boolean; /** From a national supplement. */ region?: string };
export type LitDay = {
  day: number;
  season: Season;
  /** Week of the season (Ordinary Time 1-34, Advent 1-4, Lent 0-6, Easter 1-7); 0 for days after Ash Wednesday. */
  week: number;
  /** Temporal day id: "advent-sunday", "lent-weekday", "ot-sunday", "christmas-weekday", or a movable feast id. */
  temporal: Celebration;
  /** The celebration kept (the temporal day or a saint / feast). */
  principal: Celebration;
  /** Optional memorials (or commemorations) that may be kept instead of the weekday. */
  optional: Celebration[];
  /** Celebrations of this date that are not kept this year (impeded and not transferred). */
  omitted: Celebration[];
  /** Colour of the day; Gaudete and Laetare give "rose" (violet is also allowed). */
  color: Color;
  /** Sunday lectionary cycle A, B or C and weekday cycle I or II (of the liturgical year this day belongs to). */
  sundayCycle: "A" | "B" | "C";
  weekdayCycle: "I" | "II";
  /** Week of the four-week psalter, 1-4 (null in the Christmas season and the Triduum). */
  psalter: number | null;
};

export type RomanOptions = {
  /** Epiphany on the Sunday between 2 and 8 January (as in the USA, Canada, England and others). */
  epiphanySunday: boolean;
  /** Ascension on the 7th Sunday of Easter instead of Thursday. */
  ascensionSunday: boolean;
  /** Corpus Christi on the Sunday after Trinity instead of Thursday. */
  corpusSunday: boolean;
  /** National supplement: "" (General Roman Calendar only), "us", "ie", "pl", "mx". */
  region: string;
};

export const DEFAULT_OPTIONS: RomanOptions = { epiphanySunday: false, ascensionSunday: false, corpusSunday: false, region: "" };
/** Usual options per region (the user can still change each one). */
export const REGION_DEFAULTS: Record<string, Partial<RomanOptions>> = {
  "": {},
  us: { epiphanySunday: true, ascensionSunday: true, corpusSunday: true },
  ie: { epiphanySunday: false, ascensionSunday: true, corpusSunday: true },
  pl: { epiphanySunday: false, ascensionSunday: true, corpusSunday: false },
  mx: { epiphanySunday: true, ascensionSunday: true, corpusSunday: true },
};
export const REGIONS = ["", "us", "ie", "pl", "mx"];

// Rank numbers (Table of Liturgical Days).
const R_TRIDUUM = 1;
const R_PRINCIPAL = 2; // Christmas, Epiphany, Ascension, Pentecost, Sundays of Advent/Lent/Easter, Ash Wednesday, Holy Week, Easter octave
const R_SOLEMNITY = 3;
const R_PROPER_SOLEMNITY = 4;
const R_LORD_FEAST = 5;
const R_SUNDAY = 6; // Sundays of Christmas time and Ordinary Time
const R_FEAST = 7;
const R_PROPER_FEAST = 8;
const R_PRIVILEGED_WEEKDAY = 9; // Advent 17-24 Dec, Christmas octave, Lent weekdays
const R_MEMORIAL = 10;
const R_PROPER_MEMORIAL = 11;
const R_OPTIONAL = 12;
const R_WEEKDAY = 13;

type Entry = [string, string, Grade, Color, string?]; // "MM-DD", id, grade, colour, region
const w: Color = "white";
const r: Color = "red";

/** The General Roman Calendar's fixed celebrations ("MM-DD"). Feasts of the Lord are marked by LORD_FEASTS. */
export const SANCTORALE: Entry[] = [
  ["01-02", "basil-gregory", "M", w], ["01-03", "holy-name-jesus", "m", w], ["01-07", "raymond-penyafort", "m", w], ["01-13", "hilary", "m", w],
  ["01-17", "anthony-abbot", "M", w], ["01-20", "fabian", "m", r], ["01-20", "sebastian", "m", r], ["01-21", "agnes", "M", r],
  ["01-22", "vincent-deacon", "m", r], ["01-24", "francis-de-sales", "M", w], ["01-25", "conversion-paul", "F", w], ["01-26", "timothy-titus", "M", w],
  ["01-27", "angela-merici", "m", w], ["01-28", "thomas-aquinas", "M", w], ["01-31", "john-bosco", "M", w],
  ["02-02", "presentation-lord", "F", w], ["02-03", "blaise", "m", r], ["02-03", "ansgar", "m", w], ["02-05", "agatha", "M", r],
  ["02-06", "paul-miki", "M", r], ["02-08", "jerome-emiliani", "m", w], ["02-08", "josephine-bakhita", "m", w], ["02-10", "scholastica", "M", w],
  ["02-11", "lourdes", "m", w], ["02-14", "cyril-methodius", "M", w], ["02-17", "servite-founders", "m", w], ["02-21", "peter-damian", "m", w],
  ["02-22", "chair-peter", "F", w], ["02-23", "polycarp", "M", r], ["02-27", "gregory-narek", "m", w],
  ["03-04", "casimir", "m", w], ["03-07", "perpetua-felicity", "M", r], ["03-08", "john-of-god", "m", w], ["03-09", "frances-rome", "m", w],
  ["03-17", "patrick", "m", w], ["03-18", "cyril-jerusalem", "m", w], ["03-19", "joseph", "S", w], ["03-23", "turibius", "m", w],
  ["03-25", "annunciation", "S", w],
  ["04-02", "francis-paola", "m", w], ["04-04", "isidore", "m", w], ["04-05", "vincent-ferrer", "m", w], ["04-07", "john-baptist-de-la-salle", "M", w],
  ["04-11", "stanislaus", "M", r], ["04-13", "martin-i", "m", r], ["04-21", "anselm", "m", w], ["04-23", "george", "m", r], ["04-23", "adalbert", "m", r],
  ["04-24", "fidelis", "m", r], ["04-25", "mark", "F", r], ["04-28", "peter-chanel", "m", r], ["04-28", "louis-de-montfort", "m", w],
  ["04-29", "catherine-siena", "M", w], ["04-30", "pius-v", "m", w],
  ["05-01", "joseph-worker", "m", w], ["05-02", "athanasius", "M", w], ["05-03", "philip-james", "F", r], ["05-10", "john-avila", "m", w],
  ["05-12", "nereus-achilleus", "m", r], ["05-12", "pancras", "m", r], ["05-13", "fatima", "m", w], ["05-14", "matthias", "F", r],
  ["05-18", "john-i", "m", r], ["05-20", "bernardine", "m", w], ["05-21", "christopher-magallanes", "m", r], ["05-22", "rita", "m", w],
  ["05-25", "bede", "m", w], ["05-25", "gregory-vii", "m", w], ["05-25", "mary-magdalene-pazzi", "m", w], ["05-26", "philip-neri", "M", w],
  ["05-27", "augustine-canterbury", "m", w], ["05-29", "paul-vi", "m", w], ["05-31", "visitation", "F", w],
  ["06-01", "justin", "M", r], ["06-02", "marcellinus-peter", "m", r], ["06-03", "charles-lwanga", "M", r], ["06-05", "boniface", "M", r],
  ["06-06", "norbert", "m", w], ["06-09", "ephrem", "m", w], ["06-11", "barnabas", "M", r], ["06-13", "anthony-padua", "M", w],
  ["06-19", "romuald", "m", w], ["06-21", "aloysius", "M", w], ["06-22", "paulinus-nola", "m", w], ["06-22", "fisher-more", "m", r],
  ["06-24", "birth-john-baptist", "S", w], ["06-27", "cyril-alexandria", "m", w], ["06-28", "irenaeus", "M", r], ["06-29", "peter-paul", "S", r],
  ["06-30", "first-martyrs-rome", "m", r],
  ["07-03", "thomas", "F", r], ["07-04", "elizabeth-portugal", "m", w], ["07-05", "anthony-zaccaria", "m", w], ["07-06", "maria-goretti", "m", r],
  ["07-09", "augustine-zhao", "m", r], ["07-11", "benedict", "M", w], ["07-13", "henry", "m", w], ["07-14", "camillus", "m", w],
  ["07-15", "bonaventure", "M", w], ["07-16", "mount-carmel", "m", w], ["07-20", "apollinaris", "m", r], ["07-21", "lawrence-brindisi", "m", w],
  ["07-22", "mary-magdalene", "F", w], ["07-23", "bridget", "m", w], ["07-24", "sharbel", "m", w], ["07-25", "james", "F", r],
  ["07-26", "joachim-anne", "M", w], ["07-29", "martha-mary-lazarus", "M", w], ["07-30", "peter-chrysologus", "m", w], ["07-31", "ignatius-loyola", "M", w],
  ["08-01", "alphonsus", "M", w], ["08-02", "eusebius", "m", w], ["08-02", "peter-julian-eymard", "m", w], ["08-04", "john-vianney", "M", w],
  ["08-05", "mary-major", "m", w], ["08-06", "transfiguration", "F", w], ["08-07", "sixtus-ii", "m", r], ["08-07", "cajetan", "m", w],
  ["08-08", "dominic", "M", w], ["08-09", "teresa-benedicta", "m", r], ["08-10", "lawrence", "F", r], ["08-11", "clare", "M", w],
  ["08-12", "jane-chantal", "m", w], ["08-13", "pontian-hippolytus", "m", r], ["08-14", "maximilian-kolbe", "M", r], ["08-15", "assumption", "S", w],
  ["08-16", "stephen-hungary", "m", w], ["08-19", "john-eudes", "m", w], ["08-20", "bernard", "M", w], ["08-21", "pius-x", "M", w],
  ["08-22", "queenship-mary", "M", w], ["08-23", "rose-lima", "m", w], ["08-24", "bartholomew", "F", r], ["08-25", "louis-france", "m", w],
  ["08-25", "joseph-calasanz", "m", w], ["08-27", "monica", "M", w], ["08-28", "augustine", "M", w], ["08-29", "passion-john-baptist", "M", r],
  ["09-03", "gregory-great", "M", w], ["09-08", "nativity-mary", "F", w], ["09-09", "peter-claver", "m", w], ["09-12", "name-mary", "m", w],
  ["09-13", "john-chrysostom", "M", w], ["09-14", "holy-cross", "F", r], ["09-15", "sorrows", "M", w], ["09-16", "cornelius-cyprian", "M", r],
  ["09-17", "robert-bellarmine", "m", w], ["09-17", "hildegard", "m", w], ["09-19", "januarius", "m", r], ["09-20", "korean-martyrs", "M", r],
  ["09-21", "matthew", "F", r], ["09-23", "padre-pio", "M", w], ["09-26", "cosmas-damian", "m", r], ["09-27", "vincent-de-paul", "M", w],
  ["09-28", "wenceslaus", "m", r], ["09-28", "lorenzo-ruiz", "m", r], ["09-29", "archangels", "F", w], ["09-30", "jerome", "M", w],
  ["10-01", "therese", "M", w], ["10-02", "guardian-angels", "M", w], ["10-04", "francis-assisi", "M", w], ["10-05", "faustina", "m", w],
  ["10-06", "bruno", "m", w], ["10-07", "rosary", "M", w], ["10-09", "denis", "m", r], ["10-09", "john-leonardi", "m", w],
  ["10-11", "john-xxiii", "m", w], ["10-14", "callistus", "m", r], ["10-15", "teresa-avila", "M", w], ["10-16", "hedwig", "m", w],
  ["10-16", "margaret-mary", "m", w], ["10-17", "ignatius-antioch", "M", r], ["10-18", "luke", "F", r], ["10-19", "north-american-martyrs", "m", r],
  ["10-19", "paul-cross", "m", w], ["10-22", "john-paul-ii", "m", w], ["10-23", "john-capistrano", "m", w], ["10-24", "anthony-claret", "m", w],
  ["10-28", "simon-jude", "F", r],
  ["11-01", "all-saints", "S", w], ["11-02", "all-souls", "S", "violet"], ["11-03", "martin-porres", "m", w], ["11-04", "charles-borromeo", "M", w],
  ["11-09", "lateran", "F", w], ["11-10", "leo-great", "M", w], ["11-11", "martin-tours", "M", w], ["11-12", "josaphat", "M", r],
  ["11-15", "albert-great", "m", w], ["11-16", "margaret-scotland", "m", w], ["11-16", "gertrude", "m", w], ["11-17", "elizabeth-hungary", "M", w],
  ["11-18", "peter-paul-basilicas", "m", w], ["11-21", "presentation-mary", "M", w], ["11-22", "cecilia", "M", r], ["11-23", "clement-i", "m", r],
  ["11-23", "columban", "m", w], ["11-24", "vietnamese-martyrs", "M", r], ["11-25", "catherine-alexandria", "m", r], ["11-30", "andrew", "F", r],
  ["12-03", "francis-xavier", "M", w], ["12-04", "john-damascene", "m", w], ["12-06", "nicholas", "m", w], ["12-07", "ambrose", "M", w],
  ["12-08", "immaculate-conception", "S", w], ["12-09", "juan-diego", "m", w], ["12-10", "loreto", "m", w], ["12-11", "damasus", "m", w],
  ["12-12", "guadalupe", "m", w], ["12-13", "lucy", "M", r], ["12-14", "john-cross", "M", w], ["12-21", "peter-canisius", "m", w],
  ["12-23", "john-kanty", "m", w], ["12-26", "stephen", "F", r], ["12-27", "john-apostle", "F", w], ["12-28", "holy-innocents", "F", r],
  ["12-29", "thomas-becket", "m", r], ["12-31", "sylvester", "m", w],
  // National supplements (a selection; diocesan and religious calendars add more).
  ["01-04", "elizabeth-seton", "M", w, "us"], ["01-05", "john-neumann", "M", w, "us"], ["01-06", "andre-bessette", "m", w, "us"],
  ["01-23", "vincent-deacon", "m", r, "us"], ["01-23", "marianne-cope", "m", w, "us"], ["03-03", "katharine-drexel", "m", w, "us"],
  ["05-10", "damien", "m", w, "us"], ["05-15", "isidore-farmer", "m", w, "us"], ["07-01", "junipero-serra", "m", w, "us"],
  ["07-14", "kateri", "M", w, "us"], ["07-18", "camillus", "m", w, "us"], ["09-09", "peter-claver", "M", w, "us"], ["10-19", "north-american-martyrs", "M", r, "us"],
  ["11-13", "frances-cabrini", "M", w, "us"], ["11-18", "rose-duchesne", "m", w, "us"], ["12-12", "guadalupe", "F", w, "us"],
  ["02-01", "brigid", "F", w, "ie"], ["03-17", "patrick", "S", w, "ie"], ["06-09", "columba", "F", w, "ie"], ["11-06", "saints-ireland", "F", w, "ie"],
  ["04-23", "adalbert", "S", r, "pl"], ["05-03", "queen-poland", "S", w, "pl"], ["05-08", "stanislaus", "S", r, "pl"], ["08-26", "czestochowa", "S", w, "pl"],
  ["10-22", "john-paul-ii", "M", w, "pl"],
  ["12-12", "guadalupe", "S", w, "mx"],
];
/** Feasts of the Lord rank above Sundays in Ordinary Time and replace them. */
const LORD_FEASTS = new Set(["presentation-lord", "transfiguration", "holy-cross", "lateran"]);
/** Region entries that replace a General Calendar date of the same id (the saint moves). */
const REGION_MOVES: Record<string, string[]> = { us: ["vincent-deacon", "camillus"], pl: ["stanislaus"] };
// In the USA 22 January is a day of prayer for the legal protection of unborn children; Vincent moves to the 23rd.

const wd = (day: number) => ymdFromDay(day).wd;
const sundayOnOrBefore = (day: number) => day - wd(day) * DAY;
/** First Sunday of Advent of Gregorian year y: the fourth Sunday before Christmas. */
export const advent1 = (y: number) => {
  const xmas = dayFromYmd(y, 12, 25);
  return xmas - ((wd(xmas) || 7) + 21) * DAY;
};

function rankOfGrade(g: Grade, id: string, region?: string): Rank {
  if (g === "S") return region ? R_PROPER_SOLEMNITY - 1 : R_SOLEMNITY; // national solemnities of patrons rank as solemnities
  if (g === "F") return LORD_FEASTS.has(id) ? R_LORD_FEAST : region ? R_PROPER_FEAST - 1 : R_FEAST;
  if (g === "M") return region ? R_PROPER_MEMORIAL - 1 : R_MEMORIAL;
  return R_OPTIONAL;
}

/** Key movable dates of a Gregorian year. */
export function movable(y: number, o: RomanOptions) {
  const E = easterWestern(y);
  const jan6 = dayFromYmd(y, 1, 6);
  // Epiphany: 6 January, or the Sunday between 2 and 8 January.
  const epiphany = o.epiphanySunday ? dayFromYmd(y, 1, 2) + ((7 - wd(dayFromYmd(y, 1, 2))) % 7) * DAY : jan6;
  // Baptism of the Lord: the Sunday after 6 January; when the transferred Epiphany falls on 7 or 8 January, the next Monday.
  const baptism = o.epiphanySunday && epiphany >= dayFromYmd(y, 1, 7) ? epiphany + DAY : jan6 + (7 - wd(jan6) || 7) * DAY;
  const xmas = dayFromYmd(y, 12, 25);
  // Holy Family: the Sunday within the octave of Christmas, or 30 December when Christmas is a Sunday.
  const holyFamily = wd(xmas) === 0 ? dayFromYmd(y, 12, 30) : xmas + (7 - wd(xmas)) * DAY;
  const a1 = advent1(y);
  return {
    easter: E,
    ash: E - 46 * DAY,
    palm: E - 7 * DAY,
    holyThursday: E - 3 * DAY,
    goodFriday: E - 2 * DAY,
    holySaturday: E - DAY,
    divineMercy: E + 7 * DAY,
    ascension: E + (o.ascensionSunday ? 42 : 39) * DAY,
    pentecost: E + 49 * DAY,
    maryMotherChurch: E + 50 * DAY,
    trinity: E + 56 * DAY,
    corpus: E + (o.corpusSunday ? 63 : 60) * DAY,
    sacredHeart: E + 68 * DAY,
    immaculateHeart: E + 69 * DAY,
    christKing: a1 - 7 * DAY,
    advent1: a1,
    epiphany,
    baptism,
    holyFamily,
    christmas: xmas,
  };
}

const cel = (id: string, grade: Grade, rank: Rank, color: Color): Celebration => ({ id, grade, rank, color });

/** All days of Gregorian year y, keyed by day number. */
export function romanYear(y: number, o: RomanOptions = DEFAULT_OPTIONS): Map<number, LitDay> {
  const M = movable(y, o);
  const out = new Map<number, LitDay>();
  const start = dayFromYmd(y, 1, 1);
  const end = dayFromYmd(y + 1, 1, 1);

  // 1. Temporal cycle.
  for (let d = start; d < end; d += DAY) {
    const { m, d: dd } = ymdFromDay(d);
    const sun = wd(d) === 0;
    const S = sundayOnOrBefore(d);
    let season: Season;
    let week = 0;
    let t: Celebration;
    let color: Color;
    if (d <= M.baptism) {
      season = "christmas";
      color = "white";
      t = sun ? cel("christmas-sunday", "D", R_SUNDAY, "white") : cel(d < M.epiphany ? "christmas-weekday-before-epiphany" : "christmas-weekday-after-epiphany", "D", R_WEEKDAY, "white");
    } else if (d < M.ash) {
      season = "ordinary";
      week = (S - sundayOnOrBefore(M.baptism)) / DAY / 7 + 1;
      color = "green";
      t = cel(sun ? "ot-sunday" : "ot-weekday", "D", sun ? R_SUNDAY : R_WEEKDAY, "green");
    } else if (d < M.holyThursday) {
      season = "lent";
      week = d < M.easter - 42 * DAY ? 0 : (S - (M.easter - 42 * DAY)) / DAY / 7 + 1;
      color = "violet";
      if (d === M.ash) t = cel("ash-wednesday", "D", R_PRINCIPAL, "violet");
      else if (d === M.palm) t = cel("palm-sunday", "D", R_PRINCIPAL, "red");
      else if (d > M.palm) t = cel("holy-week-weekday", "D", R_PRINCIPAL, "violet");
      else t = cel(sun ? "lent-sunday" : "lent-weekday", "D", sun ? R_PRINCIPAL : R_PRIVILEGED_WEEKDAY, sun && week === 4 ? "rose" : "violet");
    } else if (d < M.easter) {
      season = "triduum";
      week = 6;
      t = d === M.holyThursday ? cel("holy-thursday", "D", R_TRIDUUM, "white") : d === M.goodFriday ? cel("good-friday", "D", R_TRIDUUM, "red") : cel("holy-saturday", "D", R_TRIDUUM, "violet");
      color = t.color;
    } else if (d <= M.pentecost) {
      season = "easter";
      week = (S - M.easter) / DAY / 7 + 1;
      color = "white";
      if (d === M.easter) t = cel("easter", "S", R_TRIDUUM, "white");
      else if (d <= M.divineMercy) t = cel(d === M.divineMercy ? "divine-mercy" : "easter-octave", "S", R_PRINCIPAL, "white");
      else if (d === M.ascension) t = cel("ascension", "S", R_PRINCIPAL, "white");
      else if (d === M.pentecost) t = cel("pentecost", "S", R_PRINCIPAL, "red");
      else t = cel(sun ? "easter-sunday" : "easter-weekday", "D", sun ? R_PRINCIPAL : R_WEEKDAY, "white");
    } else if (d < M.advent1) {
      season = "ordinary";
      week = 34 - (M.christKing - (sun ? d : S)) / DAY / 7;
      color = "green";
      t = cel(sun ? "ot-sunday" : "ot-weekday", "D", sun ? R_SUNDAY : R_WEEKDAY, "green");
    } else if (d < M.christmas) {
      season = "advent";
      week = (S - M.advent1) / DAY / 7 + 1;
      color = "violet";
      t = cel(sun ? "advent-sunday" : m === 12 && dd >= 17 ? "advent-weekday-late" : "advent-weekday", "D", sun ? R_PRINCIPAL : m === 12 && dd >= 17 ? R_PRIVILEGED_WEEKDAY : R_WEEKDAY, sun && week === 3 ? "rose" : "violet");
    } else {
      season = "christmas";
      color = "white";
      t = cel(sun ? "christmas-sunday" : "christmas-octave", "D", sun ? R_SUNDAY : R_PRIVILEGED_WEEKDAY, "white");
    }
    // Movable celebrations of the temporal cycle.
    const fixed = (id: string, grade: Grade, rank: Rank, c: Color) => {
      t = cel(id, grade, rank, c);
    };
    if (m === 1 && dd === 1) fixed("mary-mother-god", "S", R_SOLEMNITY, "white");
    if (d === M.epiphany) fixed("epiphany", "S", R_PRINCIPAL, "white");
    if (d === M.baptism) fixed("baptism-lord", "F", R_LORD_FEAST, "white");
    if (d === M.christmas) fixed("christmas", "S", R_PRINCIPAL, "white");
    if (d === M.holyFamily) fixed("holy-family", "F", R_LORD_FEAST, "white");
    if (d === M.trinity) fixed("trinity", "S", R_SOLEMNITY, "white");
    if (d === M.corpus) fixed("corpus-christi", "S", R_SOLEMNITY, "white");
    if (d === M.sacredHeart) fixed("sacred-heart", "S", R_SOLEMNITY, "white");
    if (d === M.christKing) fixed("christ-king", "S", R_SOLEMNITY, "white");
    const ly = d >= M.advent1 ? y + 1 : y;
    const psalter = season === "christmas" || season === "triduum" ? null : season === "lent" && week === 0 ? 4 : season === "ordinary" || season === "easter" ? ((week - 1) % 4) + 1 : week;
    out.set(d, {
      day: d,
      season,
      week,
      temporal: t,
      principal: t,
      optional: [],
      omitted: [],
      color: t.color === "rose" ? "rose" : t.grade === "D" ? color : t.color,
      sundayCycle: (["C", "A", "B"] as const)[ly % 3],
      weekdayCycle: ly % 2 ? "I" : "II",
      psalter,
    });
  }

  // Movable memorials.
  const extra: [number, Celebration][] = [
    [M.maryMotherChurch, cel("mary-mother-church", "M", R_MEMORIAL, "white")],
    [M.immaculateHeart, cel("immaculate-heart", "M", R_MEMORIAL, "white")],
  ];

  // 2. Fixed celebrations, with the region's supplement.
  const moved = new Set(REGION_MOVES[o.region] ?? []);
  const list: [number, Celebration][] = [];
  for (const [md, id, grade, color, region] of SANCTORALE) {
    if (region && region !== o.region) continue;
    if (!region && moved.has(id)) continue;
    const [mm, dd] = md.split("-").map(Number);
    const day = dayFromYmd(y, mm, dd);
    // A regional entry that raises a General Calendar celebration on the same date replaces it.
    if (!region && SANCTORALE.some((e) => e[4] === o.region && e[1] === id && e[0] === md)) continue;
    list.push([day, { id, grade, rank: rankOfGrade(grade, id, region), color, ...(region ? { region } : {}) }]);
  }
  list.push(...extra);

  // Solemnities first (they may move), then the rest in rank order.
  list.sort((a, b) => a[1].rank - b[1].rank || a[0] - b[0]);
  const occupied = (d: number) => {
    const x = out.get(d);
    return !x || x.principal.rank <= R_PROPER_FEAST;
  };
  for (const [day0, c] of list) {
    let day = day0;
    const x = out.get(day);
    if (!x) continue;
    if (c.grade === "S") {
      if (x.principal.rank <= c.rank) {
        // Impeded solemnity: transfer.
        let to: number | null = null;
        if (c.id === "joseph" && day >= M.palm && day <= M.easter) to = M.palm - DAY;
        else if (c.id === "annunciation" && day >= M.palm && day <= M.divineMercy) to = M.divineMercy + DAY;
        else if (c.id === "birth-john-baptist" && x.principal.id === "sacred-heart") to = day - DAY;
        else for (let k = 1; k < 30 && to === null; k++) if (!occupied(day + k * DAY)) to = day + k * DAY;
        if (to === null) continue;
        day = to;
        const y2 = out.get(day);
        if (!y2) continue;
        y2.omitted.push(...y2.optional.filter((o2) => o2.grade !== "C"));
        y2.optional = [];
        if (y2.principal.grade !== "D") y2.omitted.push(y2.principal);
        y2.principal = { ...c, moved: true };
        y2.color = c.color;
        continue;
      }
      // The solemnity replaces whatever was there.
      if (x.principal.grade !== "D") x.omitted.push(x.principal);
      x.omitted.push(...x.optional.filter((o2) => o2.grade !== "C"));
      x.optional = [];
      x.principal = c;
      x.color = c.color;
      continue;
    }
    if (c.grade === "F") {
      if (x.principal.rank <= c.rank) {
        x.omitted.push(c);
        continue;
      }
      if (x.principal.grade !== "D") x.omitted.push(x.principal);
      x.omitted.push(...x.optional);
      x.optional = [];
      x.principal = c;
      x.color = c.color;
      continue;
    }
    // Memorials.
    const p = x.principal;
    if (p.grade !== "D" || p.rank <= R_PRINCIPAL || wd(day) === 0 || (p.rank < R_PRIVILEGED_WEEKDAY && p.grade === "D")) {
      x.omitted.push(c);
      continue;
    }
    if (p.rank === R_PRIVILEGED_WEEKDAY) {
      // Lent, 17-24 December and the Christmas octave: memorials become optional commemorations.
      x.optional.push({ ...c, grade: "C", rank: R_OPTIONAL });
      continue;
    }
    if (c.grade === "M") {
      // Mary, Mother of the Church prevails over another memorial (CDW, 2018).
      if (c.id === "mary-mother-church") {
        x.omitted.push(...x.optional.filter((o2) => o2.grade === "M"));
        x.optional = [...x.optional.filter((o2) => o2.grade !== "M"), c];
        continue;
      }
      if (x.optional.some((o2) => o2.id === "mary-mother-church")) {
        x.omitted.push(c);
        continue;
      }
      // Two other obligatory memorials on one day (Immaculate Heart and a saint): both become optional.
      if (x.optional.some((o2) => o2.grade === "M")) {
        x.optional = x.optional.map((o2) => (o2.grade === "M" ? { ...o2, grade: "m", rank: R_OPTIONAL } : o2));
        x.optional.push({ ...c, grade: "m", rank: R_OPTIONAL });
        continue;
      }
      x.optional.push(c);
      continue;
    }
    x.optional.push(c);
  }
  // Obligatory memorials become the day's principal celebration.
  for (const x of out.values()) {
    const ob = x.optional.find((o2) => o2.grade === "M");
    if (ob) {
      x.principal = ob;
      x.optional = x.optional.filter((o2) => o2 !== ob);
      x.color = ob.color;
    }
  }
  // Saturdays in Ordinary Time with no obligatory memorial: optional memorial of the Blessed Virgin Mary.
  for (const x of out.values()) {
    if (x.season === "ordinary" && wd(x.day) === 6 && x.principal.grade === "D") x.optional.push(cel("saturday-mary", "m", R_OPTIONAL, "white"));
  }
  return out;
}

const yearCache = new Map<string, Map<number, LitDay>>();
/** Cached romanYear. */
export function romanYearCached(y: number, o: RomanOptions) {
  const k = `${y}|${o.epiphanySunday}|${o.ascensionSunday}|${o.corpusSunday}|${o.region}`;
  let v = yearCache.get(k);
  if (!v) {
    v = romanYear(y, o);
    yearCache.set(k, v);
    if (yearCache.size > 12) yearCache.delete(yearCache.keys().next().value!);
  }
  return v;
}

/** One day. */
export const romanDay = (day: number, o: RomanOptions) => romanYearCached(ymdFromDay(day).y, o).get(day)!;
