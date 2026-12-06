// Unit tests for src/tools/_storage/prune.ts. Run: node --test scripts/test/storage-prune.test.mjs
// The helper is TypeScript, so it is transpiled in memory with the project's own typescript package.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const src = readFileSync(fileURLToPath(new URL("../../src/tools/_storage/prune.ts", import.meta.url)), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText;
const { fitBudget, staleKeys } = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

const strip = (x) => ({ ...x, body: null, n: 0 });
const size = (x) => x.n;

test("fitBudget keeps everything that fits and returns the same array", () => {
  const a = [{ n: 3 }, { n: 4 }, { n: 0 }];
  assert.equal(fitBudget(a, size, 10, strip), a);
});

test("fitBudget strips the older entries that go over the budget, newest first", () => {
  const a = [{ n: 6, body: "a" }, { n: 5, body: "b" }, { n: 3, body: "c" }, { n: 9, body: "d" }];
  const out = fitBudget(a, size, 10, strip);
  assert.notEqual(out, a);
  assert.deepEqual(out.map((x) => x.body), ["a", null, "c", null]);
  assert.equal(out[0], a[0]);
  assert.equal(out[2], a[2]);
  assert.deepEqual(a.map((x) => x.body), ["a", "b", "c", "d"], "input untouched");
});

test("fitBudget treats bad sizes as zero", () => {
  const a = [{ n: NaN }, { n: -5 }];
  assert.equal(fitBudget(a, size, 0, strip), a);
});

test("staleKeys lists what is not kept", () => {
  assert.deepEqual(staleKeys(["a", "b", "c"], ["b"]), ["a", "c"]);
  assert.deepEqual(staleKeys([], ["x"]), []);
  assert.deepEqual(staleKeys(new Set(["x"]), new Set(["x"])), []);
});
