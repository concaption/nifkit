// Unit tests for src/tools/_kit-ai-image/segment/mask.ts. Run: node --test scripts/test/segment-mask.test.mjs
// The helper is TypeScript, so it is transpiled in memory with the project's own typescript package.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const src = readFileSync(fileURLToPath(new URL("../../src/tools/_kit-ai-image/segment/mask.ts", import.meta.url)), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText;
const { upsampleLogits, signedDistance, alphaFromDistance, union, clipToBox, bounds, area, best } = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

/** A w x h mask with a filled axis-aligned rectangle. */
function rect(w, h, x0, y0, x1, y1) {
  const m = new Uint8Array(w * h);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) m[y * w + x] = 1;
  return m;
}

test("upsampleLogits keeps the sign pattern when scaling up", () => {
  // 4x4 logits: left half positive.
  const l = new Float32Array(16).map((_, i) => (i % 4 < 2 ? 5 : -5));
  const m = upsampleLogits(l, 0, 4, 4, 1, 1, 8, 8);
  for (let y = 0; y < 8; y++) {
    assert.equal(m[y * 8 + 0], 1);
    assert.equal(m[y * 8 + 3], 1);
    assert.equal(m[y * 8 + 4], 0);
    assert.equal(m[y * 8 + 7], 0);
  }
});

test("upsampleLogits only reads the valid (unpadded) part of the map and honours the offset", () => {
  // Two 4x4 maps back to back; the second is positive only in its top-left 2x2 quarter.
  const l = new Float32Array(32).fill(-1);
  for (const i of [0, 1, 4, 5]) l[16 + i] = 1;
  // Valid fraction 0.5 x 0.5: the image is exactly that quarter, so everything is selected.
  const m = upsampleLogits(l, 16, 4, 4, 0.5, 0.5, 6, 6);
  assert.equal(area(m), 36);
});

test("signedDistance is positive inside, negative outside and exact on a straight edge", () => {
  const w = 20, h = 10;
  const m = rect(w, h, 0, 0, 10, 10); // left half
  const sd = signedDistance(m, w, h);
  assert.equal(sd[5 * w + 9], 0.5); // last inside column
  assert.equal(sd[5 * w + 10], -0.5); // first outside column
  assert.equal(sd[5 * w + 5], 4.5);
  assert.equal(sd[5 * w + 15], -5.5);
});

test("signedDistance handles empty and full masks", () => {
  assert.ok(signedDistance(new Uint8Array(4), 2, 2).every((v) => v < -1000));
  assert.ok(signedDistance(new Uint8Array(4).fill(1), 2, 2).every((v) => v > 1000));
});

test("alphaFromDistance grows, shrinks, feathers and inverts", () => {
  const w = 40, h = 1;
  const m = rect(w, h, 0, 0, 20, 1);
  const sd = signedDistance(m, w, h);
  const hard = alphaFromDistance(sd, 0, 0);
  assert.equal(hard[19], 255);
  assert.equal(hard[20], 0);
  const grown = alphaFromDistance(sd, 3, 0);
  assert.equal(grown[22], 255);
  assert.equal(grown[23], 0);
  const shrunk = alphaFromDistance(sd, -3, 0);
  assert.equal(shrunk[16], 255);
  assert.equal(shrunk[17], 0);
  const soft = alphaFromDistance(sd, 0, 8);
  assert.ok(soft[19] > 128 && soft[19] < 255);
  assert.ok(soft[20] < 128 && soft[20] > 0);
  assert.equal(soft[0], 255);
  assert.equal(soft[39], 0);
  const inv = alphaFromDistance(sd, 0, 0, true);
  assert.equal(inv[0], 0);
  assert.equal(inv[39], 255);
});

test("union, clipToBox, bounds and best", () => {
  const w = 10, h = 10;
  const a = rect(w, h, 0, 0, 3, 3);
  const b = rect(w, h, 5, 5, 8, 8);
  const u = union([a, b], w * h);
  assert.equal(area(u), 18);
  assert.deepEqual(bounds(u, w, h), { x: 0, y: 0, w: 8, h: 8 });
  const c = clipToBox(u, w, h, [8, 8, 4, 4]); // reversed corners are fine
  assert.equal(area(c), 9);
  assert.deepEqual(bounds(c, w, h), { x: 5, y: 5, w: 3, h: 3 });
  assert.equal(bounds(new Uint8Array(4), 2, 2), null);
  assert.equal(best([0.2, 0.9, 0.5], 3), 1);
});
