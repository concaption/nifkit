// Number to words: reading digits or English words, and writing them back. Run: node --test scripts/test/number-words.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ts = createRequire(import.meta.url)("typescript");
const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const src = read("../../src/tools/_utilities-2/words.ts") + read("../../src/tools/_utilities-2/read-number.ts").replace(/^import .*$/m, "");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const N = await import(`data:text/javascript,${encodeURIComponent(js)}`);

/** The answer as digits, or what went wrong. */
const num = (s) => {
  const r = N.readNumber(s);
  return r.kind === "bad" ? `bad:${r.word}` : r.kind === "big" || r.kind === "empty" ? r.kind : N.digits(r);
};
const words = (s, and) => N.spell(N.readNumber(s), and);
const LONG = "one million two hundred thirty-four thousand five hundred sixty-seven point eight";

test("the example works in both directions", () => {
  assert.equal(num(LONG), "1,234,567.8");
  assert.equal(words("1234567.8"), LONG);
  assert.equal(N.readNumber(LONG).kind, "words");
  assert.equal(N.readNumber("1234567.8").kind, "digits");
  assert.equal(N.digits(N.readNumber(LONG), ""), "1234567.8");
});

test("digits: grouping, signs, decimals", () => {
  for (const s of ["1234567.8", "1,234,567.8", "1 234 567.8", "1_234_567.8", ' "1,234,567.8" ', "+1234567.8", "0001234567.8"]) assert.equal(num(s), "1,234,567.8", s);
  assert.equal(num("-0.5"), "-0.5");
  assert.equal(words("-0.5"), "minus zero point five");
  assert.equal(num("\u22125"), "-5");
  assert.equal(num(".5"), "0.5");
  assert.equal(num("5."), "5");
  assert.equal(num("1.50"), "1.50");
  assert.equal(num("-0"), "0");
  assert.equal(words("0"), "zero");
});

test("words: case, quotes, commas, hyphens and \"and\"", () => {
  const same = [
    `"${LONG}"`,
    `\u201c${LONG}\u201d`,
    LONG.toUpperCase(),
    LONG.replace(/-/g, " "),
    LONG.replace(/-/g, "\u2011"),
    "One million, two hundred and thirty-four thousand, five hundred and sixty-seven point eight.",
    "one million\ntwo hundred thirty-four thousand\nfive hundred sixty-seven point 8",
  ];
  for (const s of same) assert.equal(num(s), "1,234,567.8", s);
});

test("words: zero, negatives and decimals", () => {
  const cases = {
    zero: "0",
    "minus zero": "0",
    "zero point zero five": "0.05",
    "point five": "0.5",
    "minus seven point two five": "-7.25",
    "negative forty-two": "-42",
    "-five": "-5",
    "one point five zero": "1.50",
    "one point": "1",
  };
  for (const [s, want] of Object.entries(cases)) assert.equal(num(s), want, s);
});

test("words: other common ways to say a number", () => {
  const cases = {
    "a hundred": "100",
    "a hundred and one": "101",
    "hundred thousand": "100,000",
    "two thousand and five": "2,005",
    "nineteen hundred": "1,900",
    "nineteen eighty-four": "1,984",
    "twenty twenty-seven": "2,027",
    "twenty-first": "21",
    "one hundredth": "100",
    "21st": "21",
    "nine one one": "911",
    "one two point three": "12.3",
    "1.5 million": "1,500,000",
    "1.2345 thousand": "1,234.5",
    "one point two million": "1,200,000",
    "5 million 300 thousand 20": "5,300,020",
    "1,234 thousand": "1,234,000",
    "five thousand million": "5,000,000,000",
    "five lakh": "500,000",
    "two crore fifty lakh": "25,000,000",
    "two millions": "2,000,000",
  };
  for (const [s, want] of Object.entries(cases)) assert.equal(num(s), want, s);
});

test("a word that does not fit is named, not guessed", () => {
  const cases = {
    "one milion": "milion",
    "two hundred bananas": "bananas",
    "one hundred hundred": "hundred",
    "one thousand two thousand": "thousand",
    "one thousand two million": "million",
    "twenty thirteen five": "five",
    "twelve three": "three",
    "one twenty": "twenty",
    "five zero million": "zero",
    "one point two point three": "point",
    "one point twenty": "twenty",
    "a banana": "banana",
    "1,5 million": "1,5",
    "1e6": "1e6",
    "one million constructor": "constructor",
    minus: "minus",
    "minus minus five": "minus",
    and: "and",
    point: "point",
  };
  for (const [s, want] of Object.entries(cases)) assert.equal(num(s), `bad:${want}`, s);
  for (const s of ["1.2.3", "-", ".", "12/5", '""']) assert.equal(num(s), "bad:", s);
  for (const s of ["", "  \n "]) assert.equal(num(s), "empty");
});

test("very large numbers are exact and have a limit", () => {
  const big = "9".repeat(N.MAX_DIGITS);
  assert.equal(N.digits(N.readNumber(words(big)), ""), big);
  assert.equal(num(big + "9"), "big");
  assert.equal(num("one thousand vigintillion"), "big");
  assert.equal(num("million ".repeat(5000)), "big");
  assert.equal(num("9".repeat(5000) + " million"), "big");
  const exact = "12345678901234567890.12345678901234567890";
  assert.equal(N.digits(N.readNumber(words(exact)), ""), exact);
});

test("round trips", () => {
  const list = [];
  for (let i = 0; i <= 2100; i++) list.push(String(i));
  for (let i = 0; i < 64; i++) list.push("1" + "0".repeat(i), "-7" + "0".repeat(i) + "5", "9".repeat(i + 1) + ".01");
  for (const s of list)
    for (const and of [false, true]) {
      const w = words(s, and);
      assert.equal(N.digits(N.readNumber(w), ""), s, w);
      assert.equal(words(N.digits(N.readNumber(w)), and), w);
    }
  // Ordinals and digit by digit, as the tool writes them.
  for (let i = 1; i <= 1200; i++) assert.equal(N.digits(N.readNumber(N.ordinal(N.intWords(BigInt(i)))), ""), String(i));
  assert.equal(num(N.digitsWords("1234567")), "1,234,567");
});

test("cents are rounded on the digits", () => {
  const cents = (s) => {
    const { whole, cents } = N.toCents(N.readNumber(s));
    return `${whole} ${cents}`;
  };
  assert.equal(cents("1234567.89"), "1234567 89");
  assert.equal(cents("0.285"), "0 29");
  assert.equal(cents("1.004"), "1 0");
  assert.equal(cents("1.999"), "2 0");
  assert.equal(cents("2.5"), "2 50");
  assert.equal(cents("7"), "7 0");
});
