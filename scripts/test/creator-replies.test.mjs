// Replies under a post mockup. Run: node --test scripts/test/creator-replies.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ts = createRequire(import.meta.url)("typescript");
const src = readFileSync(fileURLToPath(new URL("../../src/tools/_creator/replies.ts", import.meta.url)), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { threadLinks, moveItem, isRtl, textRuns, safeScale } = await import(`data:text/javascript,${encodeURIComponent(js)}`);

test("thread links join a reply to the one above, never the first one", () => {
  assert.deepEqual(threadLinks([]), []);
  assert.deepEqual(threadLinks([true]), [{ up: false, down: false }]);
  assert.deepEqual(threadLinks([true, true, false]), [
    { up: false, down: true },
    { up: true, down: false },
    { up: false, down: false },
  ]);
});

test("moving stays inside the list and does not change the original", () => {
  const l = ["a", "b", "c"];
  assert.deepEqual(moveItem(l, 0, 1), ["b", "a", "c"]);
  assert.deepEqual(moveItem(l, 2, -1), ["a", "c", "b"]);
  assert.equal(moveItem(l, 0, -1), l);
  assert.equal(moveItem(l, 2, 1), l);
  assert.deepEqual(l, ["a", "b", "c"]);
});

test("direction follows the first letter", () => {
  assert.equal(isRtl("مرحبا hello"), true);
  assert.equal(isRtl("12: שלום"), true);
  assert.equal(isRtl("Cảm ơn bạn"), false);
  assert.equal(isRtl("hello مرحبا"), false);
  assert.equal(isRtl("123 !"), false);
});

test("runs keep every character and colour only tags, mentions and links", () => {
  const line = "Cảm ơn @lan nhiều, xem www.example.com #việt_nam nhé";
  const runs = textRuns(line);
  assert.equal(runs.map((r) => r.text).join(""), line);
  assert.deepEqual(runs.filter((r) => r.accent).map((r) => r.text), ["@lan", "www.example.com", "#việt_nam"]);
  assert.deepEqual(textRuns("5 # 6 @ 7"), [{ text: "5 # 6 @ 7", accent: false }]);
  assert.deepEqual(textRuns(""), []);
});

test("very tall cards lower the scale instead of passing the canvas limit", () => {
  assert.equal(safeScale(672, 900, 2), 2);
  const s = safeScale(1012, 9000, 2);
  assert.ok(s < 2 && 1012 * s * 9000 * s <= 16_000_001 && 9000 * s <= 16384);
});
