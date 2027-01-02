// Battery maths: capacity, runtime, charge time, packs and typed numbers. Run: node --test scripts/test/power-budget.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ts = createRequire(import.meta.url)("typescript");
const src = readFileSync(fileURLToPath(new URL("../../src/tools/_eng-electrical/power-budget.ts", import.meta.url)), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const P = await import(`data:text/javascript,${encodeURIComponent(js)}`);

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);

test("capacity converts in every direction", () => {
  for (const [n, unit] of [[20000, "mAh"], [20, "Ah"], [74, "Wh"]]) {
    const r = P.capacity(n, unit, 3.7);
    near(r.mah, 20000, 1e-6);
    near(r.ah, 20);
    near(r.wh, 74);
  }
  near(P.capacity(100, "Ah", 12).wh, 1200);
});

test("runtime of 12 V 100 Ah at 50% and 90% with 60 W is 9 hours", () => {
  const usable = P.usableWh(P.capacity(100, "Ah", 12).wh, 0.5, 0.9);
  near(usable, 540);
  near(P.runtimeHours(usable, 60), 9);
  assert.ok(Number.isNaN(P.runtimeHours(usable, 0)));
});

test("loads add up with quantity and duty", () => {
  const r = P.loadTotals([{ watts: 10, qty: 4, duty: 1 }, { watts: 150, qty: 1, duty: 0.4 }]);
  near(r.average, 100);
  near(r.peak, 190);
  near(r.whPerDay, 2400);
  assert.deepEqual(P.loadTotals([]), { average: 0, peak: 0, whPerDay: 0 });
  near(P.realWatts(500, "VA", 0.6), 300);
  near(P.realWatts(500, "W", 0.6), 500);
});

test("lead-acid runtime drops at high loads only", () => {
  assert.equal(P.leadAcidHours(20, 1200, 60), 20);
  assert.equal(P.leadAcidHours(40, 1200, 30), 40);
  // Ten times the 20 hour rate: 10^-0.2 of the simple runtime
  near(P.leadAcidHours(2, 1200, 600), 2 * 10 ** -0.2);
});

test("charge time", () => {
  const r = P.chargePlan(74, 18, 0, 1, 0.85);
  near(r.hours, 74 / 15.3);
  near(r.whAdded, 74);
  near(P.chargePlan(100, 50, 0.2, 0.8, 1).hours, 1.2);
  near(P.chargePlan(100, 50, 0.2, 0.8, 1).cRate, 0.5);
});

test("4S2P pack", () => {
  const r = P.buildPack({ volts: 3.6, ah: 3, amps: 10 }, 4, 2);
  near(r.volts, 14.4);
  near(r.ah, 6);
  near(r.wh, 86.4);
  assert.equal(r.cells, 8);
  near(r.amps, 20);
  near(r.watts, 288);
});

test("airline limits include 100 and 160 Wh", () => {
  const tiers = [74, 100, 100.0000000001, 100.1, 160, 160.1].map(P.flightTier);
  assert.deepEqual(tiers, ["ok", "ok", "ok", "approval", "approval", "no"]);
});

test("typed numbers", () => {
  const en = { "20,000": 20000, "20 000": 20000, "1,00,000": 100000, "1,234.5": 1234.5, "1.234,5": 1234.5, "3.7": 3.7, "3,7": 3.7, "3.700": 3.7, "0,500": 0.5, ".5": 0.5, "-4": -4, "0": 0 };
  for (const [s, n] of Object.entries(en)) assert.equal(P.readNumber(s), n, s);
  assert.equal(P.readNumber("20.000", ","), 20000);
  assert.equal(P.readNumber("3.7", ","), 3.7);
  assert.equal(P.readNumber("3,700", ","), 3.7);
  assert.equal(P.readNumber(String.fromCodePoint(0x661, 0x662)), 12);
  for (const s of ["", " ", "abc", "12V", "1,2,3", "1.2.3", "1e5", "-", "."]) assert.ok(Number.isNaN(P.readNumber(s)), s);
});

test("changing the unit keeps the same battery", () => {
  const go = P.changeCapacityUnit;
  assert.equal(go("225", "mAh", "Ah", 3), "0.225");
  assert.equal(go("0.225", "Ah", "mAh", 3), "225");
  assert.equal(go("4", "mAh", "Ah", 3.7), "0.004");
  assert.equal(go("0.004", "Ah", "mAh", 3.7), "4");
  assert.equal(go("0.0004", "mAh", "Ah", 3.7), "0.0000004");
  assert.equal(go("20,000", "mAh", "Wh", 3.7), "74");
  assert.equal(go("74", "Wh", "mAh", 3.7), "20000");
  // Over the limit of the box, still the same battery
  assert.equal(go("10,000,000", "Ah", "mAh", 12), "10000000000");
  // Uneven voltages come back to the typed number, through all three units
  for (const n of ["99", "10", "2.275", "123.45", "9999"]) {
    for (const v of [3.2, 3.7, 7.4, 11.1, 74]) {
      const mah = go(n, "Wh", "mAh", v);
      assert.equal(go(mah, "mAh", "Wh", v), n, `${n} Wh at ${v} V`);
      assert.equal(go(go(mah, "mAh", "Ah", v), "Ah", "Wh", v), n, `${n} Wh at ${v} V through Ah`);
    }
  }
});

test("changing the unit in a language with a decimal comma", () => {
  const go = (...a) => P.changeCapacityUnit(...a, ",");
  assert.equal(go("2275", "mAh", "Ah", 3.7), "2,275");
  assert.equal(P.readNumber("2,275", ","), 2.275);
  assert.equal(go("2,275", "Ah", "mAh", 3.7), "2275");
  assert.equal(go("225", "mAh", "Ah", 3), "0,225");
});

test("changing the unit never keeps an old number that would be wrong", () => {
  const go = P.changeCapacityUnit;
  assert.equal(go("20000", "mAh", "Wh", NaN), "");
  assert.equal(go("74", "Wh", "Ah", 0), "");
  assert.equal(go("20000", "mAh", "Ah", NaN), "20");
  assert.equal(go("0", "mAh", "Ah", 3.7), "0");
  for (const s of ["", "abc"]) assert.equal(go(s, "mAh", "Ah", 3.7), s);
  assert.equal(go("20,000", "mAh", "mAh", 3.7), "20,000");
});

test("durations", () => {
  assert.deepEqual(P.splitHours(9), { d: 0, h: 9, m: 0 });
  assert.deepEqual(P.splitHours(1.9999), { d: 0, h: 2, m: 0 });
  assert.deepEqual(P.splitHours(0.001), { d: 0, h: 0, m: 0 });
  assert.deepEqual(P.splitHours(53.2), { d: 2, h: 5, m: 0 });
});
