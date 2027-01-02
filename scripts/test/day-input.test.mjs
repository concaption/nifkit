// Days from today: reading a number or a date, and the day maths behind both answers. Run: node --test scripts/test/day-input.test.mjs
// A zone with clock changes, set before any Date is made.
process.env.TZ = "America/New_York";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ts = createRequire(import.meta.url)("typescript");
const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const src = read("../../src/tools/_tk-dates/calc.ts") + read("../../src/tools/_tk-dates/day-input.ts").replace(/^import .*$/m, "");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const D = await import(`data:text/javascript,${encodeURIComponent(js)}`);

/** What the box was read as: "90", "-17", "2027-03-01", "empty" or "bad:why". */
const say = (s, dmy = false) => {
  const r = D.readDayInput(s, dmy);
  if (r.kind === "days") return (r.neg ? "-" : "") + r.n;
  if (r.kind === "date") return D.isoDay(r.day);
  return r.kind === "bad" ? `bad:${r.why}` : r.kind;
};
const day = (iso) => D.readDayInput(iso, false).day;
const plus = (iso, n) => D.isoDay(day(iso) + n);
const until = (from, to) => day(to) - day(from);

test("numbers, with signs, grouping and other digits", () => {
  const cases = {
    90: "90",
    "-17": "-17",
    "+5": "5",
    " 30 ": "30",
    "- 7": "-7",
    "\u221217": "-17",
    0: "0",
    "-0": "-0",
    "007": "7",
    "1,000": "1000",
    "1.000": "1000",
    "1 000": "1000",
    "1,00,000": "100000",
    "1,000,000": "1000000",
    "\uff19\uff10": "90",
    "\u096f\u0966": "90",
    "\u0669\u0660": "90",
    "\u06f9\u06f0": "90",
  };
  for (const [s, want] of Object.entries(cases)) assert.equal(say(s), want, s);
});

test("dates in the usual ways to write them", () => {
  for (const s of ["2027-03-01", "2027/3/1", "2027.03.01", "2027. 3. 1.", "20270301", "2027\u5e743\u67081\u65e5", "\uff12\uff10\uff12\uff17\uff0f\uff13\uff0f\uff11", "3/1/2027", "03-01-2027"]) assert.equal(say(s), "2027-03-01", s);
  assert.equal(say("1/3/2027", true), "2027-03-01");
  assert.equal(say("01.03.2027", true), "2027-03-01");
  // Only one reading is possible, whatever the language.
  for (const dmy of [true, false]) {
    assert.equal(say("25/12/2027", dmy), "2027-12-25");
    assert.equal(say("12/25/2027", dmy), "2027-12-25");
  }
});

test("day and month order follows the language", () => {
  assert.equal(D.dayFirst("en-US"), false);
  for (const l of ["en-GB", "es", "hi", "de"]) assert.equal(D.dayFirst(l), true, l);
  assert.equal(D.dayFirst("ja"), false);
  assert.equal(D.dayFirst("not a locale"), false);
});

test("anything else is refused with a reason", () => {
  for (const s of ["", "  ", "-", "+"]) assert.equal(say(s), "empty", s);
  for (const s of ["1.5", "0,5", "1000001", "-1000001", "9".repeat(400), "20270230"]) assert.equal(say(s), "bad:number", s);
  for (const s of ["2027-02-29", "2027-13-01", "2027-04-31", "0000-01-01", "31/31/2027"]) assert.equal(say(s), "bad:date", s);
  for (const s of ["soon", "2027-", "2027-03", "1/3/27", "--5", "5-", "90 or so", "1e3"]) assert.equal(say(s), "bad:text", s);
});

test("the direction switch adds or removes the minus", () => {
  assert.equal(D.withSign("17", true), "-17");
  assert.equal(D.withSign("-17", true), "-17");
  assert.equal(D.withSign("\u221217", false), "17");
  assert.equal(D.withSign("+17", true), "-17");
  assert.equal(D.withSign("", true), "-");
  assert.equal(D.isNegative("\u22125"), true);
  assert.equal(D.isNegative("2027-03-01"), false);
});

test("number to date: month ends, year ends and leap years", () => {
  assert.equal(plus("2027-01-31", 1), "2027-02-01");
  assert.equal(plus("2027-12-31", 1), "2028-01-01");
  assert.equal(plus("2027-01-01", -1), "2026-12-31");
  assert.equal(plus("2028-02-28", 1), "2028-02-29");
  assert.equal(plus("2027-02-28", 1), "2027-03-01");
  assert.equal(plus("2028-03-01", -1), "2028-02-29");
  assert.equal(plus("2100-02-28", 1), "2100-03-01");
  assert.equal(plus("2027-01-02", 90), "2027-04-02");
  assert.equal(plus("2027-01-02", 0), "2027-01-02");
});

test("date to number: future, today and past", () => {
  assert.equal(until("2027-01-01", "2028-01-01"), 365);
  assert.equal(until("2028-01-01", "2029-01-01"), 366);
  assert.equal(until("2028-02-28", "2028-03-01"), 2);
  assert.equal(until("2027-12-31", "2028-01-01"), 1);
  assert.equal(until("2027-01-02", "2027-01-02"), 0);
  assert.equal(until("2027-01-02", "2026-12-16"), -17);
});

test("both directions agree", () => {
  const from = day("2027-01-02");
  for (let n = -1500; n <= 1500; n++) assert.equal(day(D.isoDay(from + n)) - from, n);
});

test("clock changes do not move a day", () => {
  // New York: 23-hour day on 14 March 2027, 25-hour day on 7 November 2027.
  assert.equal(new Date(2027, 2, 15) - new Date(2027, 2, 14), 23 * 3600e3);
  assert.equal(new Date(2027, 10, 8) - new Date(2027, 10, 7), 25 * 3600e3);
  for (const [h, min] of [[0, 0], [3, 30], [23, 59]]) {
    assert.equal(D.isoDay(D.localDay(new Date(2027, 2, 13, h, min)) + 2), "2027-03-15");
    assert.equal(day("2027-03-15") - D.localDay(new Date(2027, 2, 13, h, min)), 2);
    assert.equal(D.isoDay(D.localDay(new Date(2027, 10, 6, h, min)) + 2), "2027-11-08");
    assert.equal(day("2027-11-06") - D.localDay(new Date(2027, 10, 8, h, min)), -2);
  }
});

test("years far back keep four digits", () => {
  assert.equal(D.isoDay(D.epochDay(987, 6, 5)), "0987-06-05");
  assert.equal(D.isoDay(D.epochDay(-711, 1, 2)), "-0711-01-02");
});
