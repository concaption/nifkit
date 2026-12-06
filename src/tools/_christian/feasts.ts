// Movable feasts counted from Easter, for the Western (Gregorian computus) and Orthodox (Julian computus)
// churches. Offsets are days from Easter Sunday. Names live in each tool's strings under `ev_<id>`.
//
//   westernFeasts(2026)   // [{ id: "ash", day, offset: -46 }, ...] sorted by date
import { easterOrthodox, easterWestern } from "../_faith/computus";
import { DAY } from "../_faith/zone";

export type Feast = { id: string; offset: number; /** Shown only when the user asks for more. */ minor?: boolean };
export type FeastDay = Feast & { day: number };

export const WESTERN: Feast[] = [
  { id: "septuagesima", offset: -63, minor: true },
  { id: "shrove", offset: -47 },
  { id: "ash", offset: -46 },
  { id: "lent1", offset: -42, minor: true },
  { id: "laetare", offset: -21, minor: true },
  { id: "palm", offset: -7 },
  { id: "maundy", offset: -3 },
  { id: "goodFriday", offset: -2 },
  { id: "holySaturday", offset: -1 },
  { id: "easter", offset: 0 },
  { id: "easterMonday", offset: 1 },
  { id: "divineMercy", offset: 7, minor: true },
  { id: "ascension", offset: 39 },
  { id: "pentecost", offset: 49 },
  { id: "whitMonday", offset: 50 },
  { id: "trinity", offset: 56 },
  { id: "corpus", offset: 60 },
  { id: "sacredHeart", offset: 68, minor: true },
];

export const ORTHODOX: Feast[] = [
  { id: "publican", offset: -70, minor: true },
  { id: "meatfare", offset: -56, minor: true },
  { id: "cheesefare", offset: -49 },
  { id: "cleanMonday", offset: -48 },
  { id: "lazarus", offset: -8 },
  { id: "palm", offset: -7 },
  { id: "holyThursday", offset: -3 },
  { id: "holyFriday", offset: -2 },
  { id: "holySaturday", offset: -1 },
  { id: "pascha", offset: 0 },
  { id: "brightMonday", offset: 1, minor: true },
  { id: "thomas", offset: 7 },
  { id: "midPentecost", offset: 24, minor: true },
  { id: "ascension", offset: 39 },
  { id: "pentecost", offset: 49 },
  { id: "holySpirit", offset: 50 },
  { id: "allSaints", offset: 56 },
];

export const westernFeasts = (y: number, all = false): FeastDay[] => WESTERN.filter((f) => all || !f.minor).map((f) => ({ ...f, day: easterWestern(y) + f.offset * DAY }));
export const orthodoxFeasts = (y: number, all = false): FeastDay[] => ORTHODOX.filter((f) => all || !f.minor).map((f) => ({ ...f, day: easterOrthodox(y) + f.offset * DAY }));

/** Days between two day numbers. */
export const daysBetween = (a: number, b: number) => Math.round((b - a) / DAY);
