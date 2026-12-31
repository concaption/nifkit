// Prime checker: reading one number or a list, and checking entries. Run: node --test scripts/test/prime-list.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ts = createRequire(import.meta.url)("typescript");
const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const src = read("../../src/tools/_utilities/prime.ts") + read("../../src/tools/_utilities/prime-list.ts").replace(/^import .*$/m, "");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const P = await import(`data:text/javascript,${encodeURIComponent(js)}`);

const nums = (s, prefer) => P.parseNumbers(s, prefer).items.map((x) => (x.n === null ? x.kind : x.n.toString()));
const status = (s) => P.checkEntry(P.parseNumbers(s).items[0], 1000);

test("one number, with or without grouped digits", () => {
  for (const s of ["1000003", "1,000,003", "1 000 003", "1.000.003", "1'000'003", "1_000_003", " +1,000,003, ", "10,00,003"]) {
    const r = P.parseNumbers(s);
    assert.deepEqual(r.items.map((x) => x.n), [1000003n], s);
    assert.equal(r.unclear, null, s);
  }
  assert.deepEqual(nums("-7"), ["-7"]);
  assert.deepEqual(nums(String.fromCodePoint(0x669, 0x667)), ["97"]);
  assert.deepEqual(nums(String.fromCodePoint(0x967, 0x96f)), ["19"]);
});

test("lists with every separator, mixed with grouped numbers", () => {
  assert.deepEqual(nums("2,3,5"), ["2", "3", "5"]);
  assert.deepEqual(nums("2 3 5"), ["2", "3", "5"]);
  assert.deepEqual(nums("[2, 3, 5]"), ["2", "3", "5"]);
  assert.deepEqual(nums("2\n97; 91, 1 0 -7\t1,000,003\r\n3.5 abc"), ["2", "97", "91", "1", "0", "-7", "1000003", "decimal", "bad"]);
  assert.deepEqual(nums("1,000,003, 97, 1,000"), ["1000003", "97", "1000"]);
});

test("text that can be read two ways gets a likely reading and can be switched", () => {
  const r = P.parseNumbers("101,103,107");
  assert.deepEqual(r.unclear, { text: "101,103,107", as: "one" });
  assert.deepEqual(nums("101,103,107"), ["101103107"]);
  assert.deepEqual(nums("101,103,107", "many"), ["101", "103", "107"]);
  assert.equal(P.parseNumbers("101 103 107").unclear.as, "many");
  assert.deepEqual(nums("101 103 107"), ["101", "103", "107"]);
  assert.deepEqual(nums("101 103 107", "one"), ["101103107"]);
  assert.deepEqual(nums("11,13,101"), ["11", "13", "101"]);
});

test("empty, wrong and oversized input", () => {
  assert.deepEqual(nums(""), []);
  assert.deepEqual(nums(" ,; \n"), []);
  assert.deepEqual(nums("hello big world"), ["bad"]);
  assert.deepEqual(nums("3.5"), ["decimal"]);
  assert.deepEqual(nums("1,000.5"), ["decimal"]);
  assert.deepEqual(nums("9".repeat(60)), ["9".repeat(60)]);
  assert.deepEqual(nums("9".repeat(61)), ["long"]);
  const big = P.parseNumbers("7\n".repeat(P.MAX_LIST + 5));
  assert.equal(big.items.length, P.MAX_LIST);
  assert.ok(big.cut);
});

test("results and smallest factors", () => {
  for (const s of ["2", "97", "1,000,003", "100000000000000000039"]) assert.equal(status(s).status, "prime", s);
  for (const s of ["1", "0", "-7"]) assert.deepEqual([status(s).status, status(s).factor], ["no", null], s);
  assert.equal(status("91").factor, 7n);
  assert.equal(status("999998000001").factor, 3n);
  assert.equal(status(String(999983n * 999983n)).factor, 999983n);
  assert.equal(status(String(2n ** 67n - 1n)).factor, 193707721n);
  assert.equal(status(String(2n ** 89n - 1n)).status, "probable");
  // Too hard without a search: still "not prime", with no factor claimed.
  const hard = P.checkEntry({ text: "", kind: "ok", n: (2n ** 61n - 1n) * (2n ** 89n - 1n) }, 0);
  assert.deepEqual([hard.status, hard.factor], ["no", null]);
});

test("the quick check agrees with the sieve", () => {
  const primes = new Set(P.primesBetween(1, 5000));
  assert.equal(P.primesBetween(1, 100).length, 25);
  for (let i = 0; i <= 5000; i++) {
    const r = P.checkEntry({ text: "", kind: "ok", n: BigInt(i) }, 0);
    assert.equal(r.status === "prime", primes.has(i), String(i));
    if (i > 1 && !primes.has(i)) assert.equal(i % Number(r.factor), 0, String(i));
  }
});
