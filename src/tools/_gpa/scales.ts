// Grade scales for the GPA calculator. `min` is the lowest percentage for the grade (used when marks
// are typed instead of letters). Universities differ; every preset can be copied into a custom scale.

export type Grade = { g: string; p: number; min: number };
export type Scale = {
  id: string;
  max: number;
  /** Philippines: 1.0 is best, 5.0 is a fail. */
  lowerBetter?: boolean;
  /** Bangladesh SSC/HSC: no credits, optional (4th) subject adds the points above 2. */
  ssc?: boolean;
  /** US high school weighting: Honors +0.5, AP/IB +1.0. */
  weighted?: boolean;
  decimals: number;
  grades: Grade[];
};

export const SCALES: Scale[] = [
  {
    id: "us",
    max: 4,
    weighted: true,
    decimals: 2,
    grades: [
      { g: "A+", p: 4, min: 97 },
      { g: "A", p: 4, min: 93 },
      { g: "A-", p: 3.7, min: 90 },
      { g: "B+", p: 3.3, min: 87 },
      { g: "B", p: 3, min: 83 },
      { g: "B-", p: 2.7, min: 80 },
      { g: "C+", p: 2.3, min: 77 },
      { g: "C", p: 2, min: 73 },
      { g: "C-", p: 1.7, min: 70 },
      { g: "D+", p: 1.3, min: 67 },
      { g: "D", p: 1, min: 63 },
      { g: "D-", p: 0.7, min: 60 },
      { g: "F", p: 0, min: 0 },
    ],
  },
  {
    id: "in10",
    max: 10,
    decimals: 2,
    grades: [
      { g: "O", p: 10, min: 90 },
      { g: "A+", p: 9, min: 80 },
      { g: "A", p: 8, min: 70 },
      { g: "B+", p: 7, min: 60 },
      { g: "B", p: 6, min: 50 },
      { g: "C", p: 5, min: 45 },
      { g: "P", p: 4, min: 40 },
      { g: "F", p: 0, min: 0 },
    ],
  },
  {
    id: "pk",
    max: 4,
    decimals: 2,
    grades: [
      { g: "A", p: 4, min: 85 },
      { g: "A-", p: 3.67, min: 80 },
      { g: "B+", p: 3.33, min: 75 },
      { g: "B", p: 3, min: 71 },
      { g: "B-", p: 2.67, min: 68 },
      { g: "C+", p: 2.33, min: 64 },
      { g: "C", p: 2, min: 61 },
      { g: "C-", p: 1.67, min: 58 },
      { g: "D+", p: 1.33, min: 54 },
      { g: "D", p: 1, min: 50 },
      { g: "F", p: 0, min: 0 },
    ],
  },
  {
    id: "bd",
    max: 4,
    decimals: 2,
    grades: [
      { g: "A+", p: 4, min: 80 },
      { g: "A", p: 3.75, min: 75 },
      { g: "A-", p: 3.5, min: 70 },
      { g: "B+", p: 3.25, min: 65 },
      { g: "B", p: 3, min: 60 },
      { g: "B-", p: 2.75, min: 55 },
      { g: "C+", p: 2.5, min: 50 },
      { g: "C", p: 2.25, min: 45 },
      { g: "D", p: 2, min: 40 },
      { g: "F", p: 0, min: 0 },
    ],
  },
  {
    id: "bdssc",
    max: 5,
    ssc: true,
    decimals: 2,
    grades: [
      { g: "A+", p: 5, min: 80 },
      { g: "A", p: 4, min: 70 },
      { g: "A-", p: 3.5, min: 60 },
      { g: "B", p: 3, min: 50 },
      { g: "C", p: 2, min: 40 },
      { g: "D", p: 1, min: 33 },
      { g: "F", p: 0, min: 0 },
    ],
  },
  {
    id: "ng",
    max: 5,
    decimals: 2,
    grades: [
      { g: "A", p: 5, min: 70 },
      { g: "B", p: 4, min: 60 },
      { g: "C", p: 3, min: 50 },
      { g: "D", p: 2, min: 45 },
      { g: "E", p: 1, min: 40 },
      { g: "F", p: 0, min: 0 },
    ],
  },
  {
    id: "ph",
    max: 5,
    lowerBetter: true,
    decimals: 2,
    grades: [
      { g: "1.00", p: 1, min: 97 },
      { g: "1.25", p: 1.25, min: 94 },
      { g: "1.50", p: 1.5, min: 91 },
      { g: "1.75", p: 1.75, min: 88 },
      { g: "2.00", p: 2, min: 85 },
      { g: "2.25", p: 2.25, min: 82 },
      { g: "2.50", p: 2.5, min: 79 },
      { g: "2.75", p: 2.75, min: 76 },
      { g: "3.00", p: 3, min: 75 },
      { g: "5.00", p: 5, min: 0 },
    ],
  },
];
export const scaleOf = (id: string, custom?: Scale) => (id === "custom" && custom ? custom : (SCALES.find((s) => s.id === id) ?? SCALES[0]));

/** Default scale for a country code (from the browser). */
export function defaultScale(cc: string) {
  return ({ IN: "in10", PK: "pk", BD: "bd", NG: "ng", PH: "ph" } as Record<string, string>)[cc] ?? "us";
}

export const gradeFromMarks = (s: Scale, pct: number) => s.grades.find((g) => pct >= g.min) ?? s.grades[s.grades.length - 1];
export const gradeByLetter = (s: Scale, g: string) => s.grades.find((x) => x.g === g);

/** The letter whose points are closest to a GPA (for "3.42 is about a B+"). */
export function letterFor(s: Scale, gpa: number) {
  let best = s.grades[0];
  for (const g of s.grades) if (Math.abs(g.p - gpa) < Math.abs(best.p - gpa)) best = g;
  return best.g;
}
