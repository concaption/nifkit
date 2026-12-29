// Booklet page order. Run: node --test scripts/test/booklet.test.mjs
// The TypeScript module is transpiled with the project's own TypeScript and imported as a data: URL.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ts = createRequire(import.meta.url)("typescript");
const src = readFileSync(fileURLToPath(new URL("../../src/tools/_pdf-2/booklet.ts", import.meta.url)), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { bookletPlan, bookletOrder, bookletSides, bookletSpreads, sheetLayout } = await import(`data:text/javascript,${encodeURIComponent(js)}`);

test("10 pages: blanks at the end, or before the last page", () => {
  assert.deepEqual(bookletOrder(10), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, -1, -1]);
  assert.deepEqual(bookletOrder(10, "beforeLast"), [0, 1, 2, 3, 4, 5, 6, 7, 8, -1, -1, 9]);
});

test("10 pages keep page 10 beside page 1 on the front of sheet 1", () => {
  const s = bookletSides(bookletOrder(10, "beforeLast"), 0, false);
  assert.equal(s.length, 6);
  assert.deepEqual(s[0], [9, 0]);
  assert.deepEqual(bookletSides(bookletOrder(10), 0, false)[0], [-1, 0]);
  assert.deepEqual(bookletSides(bookletOrder(10, "beforeLast"), 0, true)[0], [0, 9]);
});

test("multiples of four are the same either way; one page stays the front cover", () => {
  assert.deepEqual(bookletOrder(8), bookletOrder(8, "beforeLast"));
  assert.deepEqual(bookletOrder(1, "beforeLast"), [0, -1, -1, -1]);
});

test("spreads read in order; the cover view matches sheet 1", () => {
  const o = bookletOrder(10, "beforeLast");
  assert.deepEqual(bookletSpreads(o, false), [[9, 0], [1, 2], [3, 4], [5, 6], [7, 8], [-1, -1]]);
  assert.deepEqual(bookletSpreads(o, true)[1], [2, 1]);
});

test("every page prints exactly once, for any count, signature size and place", () => {
  for (let n = 1; n <= 41; n++)
    for (const sig of [0, 1, 2, 5])
      for (const place of ["end", "beforeLast"]) {
        const flat = bookletSides(bookletOrder(n, place), sig, false).flat();
        assert.equal(flat.length % 4, 0);
        assert.deepEqual(flat.filter((x) => x >= 0).sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i));
        // The outside back cover of the last signature holds the last page.
        if (place === "beforeLast" && n > 1) assert.equal(bookletOrder(n, place).at(-1), n - 1);
      }
});

const plan = (n, o) => bookletPlan(n, o).order;
test("blanks after the cover, split, or after a chosen page", () => {
  assert.deepEqual(plan(10, { place: "afterFirst" }).slice(0, 4), [0, -1, -1, 1]);
  assert.deepEqual(plan(10, { place: "split" }), [0, -1, 1, 2, 3, 4, 5, 6, 7, 8, -1, 9]);
  assert.deepEqual(plan(10, { place: "custom", after: 4 }).slice(3, 7), [3, -1, -1, 4]);
  assert.deepEqual(plan(5, { place: "custom", after: 99 }), [0, 1, 2, 3, 4, -1, -1, -1]);
});

test("cover images wrap the PDF; a back image is always last", () => {
  assert.deepEqual(plan(6, { front: true, back: true }), [-2, 0, 1, 2, 3, 4, 5, -3]);
  for (let n = 1; n < 20; n++) for (const place of ["end", "beforeLast", "afterFirst", "split"]) assert.equal(plan(n, { back: true, place }).at(-1), -3);
});

test("every option: multiple of four, each page once and in order, inside covers blank", () => {
  for (let n = 1; n <= 24; n++)
    for (const place of ["end", "beforeLast", "afterFirst", "split", "custom"])
      for (const insideBlank of [false, true])
        for (const front of [false, true])
          for (const back of [false, true]) {
            const o = plan(n, { place, insideBlank, front, back, after: 3 });
            assert.equal(o.length % 4, 0);
            assert.deepEqual(o.filter((x) => x >= 0), Array.from({ length: n }, (_, i) => i));
            assert.equal(o[0], front ? -2 : 0);
            if (insideBlank && n + front + back > 1) assert.deepEqual([o[1], o.at(-2)], [-1, -1]);
          }
});

test("sheet layout: paper is landscape, margins outside, the gap is centred on the fold", () => {
  const a4 = { w: 595, h: 842 };
  assert.deepEqual(sheetLayout(null, a4, 0, 0), { W: 1190, H: 842, boxes: [{ x: 0, y: 0, w: 595, h: 842 }, { x: 595, y: 0, w: 595, h: 842 }] });
  const s = sheetLayout({ w: 612, h: 792 }, a4, 20, 30);
  assert.deepEqual([s.W, s.H], [792, 612]);
  const [l, r] = s.boxes;
  assert.equal(l.x, 20);
  assert.equal(r.x - (l.x + l.w), 30);
  assert.equal(s.W - (r.x + r.w), 20);
  assert.equal(l.h, 612 - 40);
});
