// Secret Santa logic. Run: node --test scripts/test/occasions-santa.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ts = createRequire(import.meta.url)("typescript");
const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const js = `let _n=0;const uid=()=>"id"+(++_n);\n` + ts.transpileModule(read("../../src/tools/_occasions/santa.ts").replace(/^import .*$/gm, ""), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const S = await import(`data:text/javascript,${encodeURIComponent(js)}`);
const make = (n, x = {}) => ({ ...S.newSanta(), people: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `N${i}`, wish: "" })), ...x });
const check = (d, draw) => {
  const ids = d.people.map((p) => p.id);
  assert.deepEqual(Object.keys(draw).sort(), [...ids].sort());
  assert.deepEqual(Object.values(draw).sort(), [...ids].sort());
  const may = S.options(d);
  for (const [a, b] of Object.entries(draw)) assert.ok(may.get(a).includes(b), `${a} -> ${b}`);
  if (d.noSwap) for (const [a, b] of Object.entries(draw)) assert.notEqual(draw[b], a);
};

test("everyone gives one gift and gets one, never to themselves", () => {
  for (const n of [2, 3, 4, 7, 30, 100]) for (let i = 0; i < 20; i++) { const d = make(n); check(d, S.drawNames(d).draw); }
});

test("rules hold: couples, no swaps, not the same as last time", () => {
  const couples = Array.from({ length: 5 }, (_, i) => ({ id: `g${i}`, ids: [`p${2 * i}`, `p${2 * i + 1}`] }));
  for (let i = 0; i < 40; i++) {
    const d = make(10, { groups: couples, noSwap: true });
    const a = S.drawNames(d).draw;
    check(d, a);
    const again = { ...d, last: a };
    const b = S.drawNames(again).draw;
    check(again, b);
    for (const k of Object.keys(a)) assert.notEqual(a[k], b[k]);
  }
});

test("all results are about equally likely", () => {
  const d = make(4);
  const seen = {};
  for (let i = 0; i < 9000; i++) { const k = JSON.stringify(Object.entries(S.drawNames(d).draw).sort()); seen[k] = (seen[k] ?? 0) + 1; }
  // Four people have 9 possible draws, so about 1000 each.
  assert.equal(Object.keys(seen).length, 9);
  for (const v of Object.values(seen)) assert.ok(v > 820 && v < 1180, String(v));
});

test("very strict rules still find the only answers", () => {
  // Two households of ten may only give to each other.
  const d = make(20, { groups: [0, 1].map((h) => ({ id: `h${h}`, ids: Array.from({ length: 10 }, (_, i) => `p${h * 10 + i}`) })), noSwap: true });
  for (let i = 0; i < 10; i++) check(d, S.drawNames(d).draw);
  const big = make(99, { groups: [0, 1, 2].map((h) => ({ id: `h${h}`, ids: Array.from({ length: 33 }, (_, i) => `p${h * 33 + i}`) })), noSwap: true });
  const t0 = Date.now();
  check(big, S.drawNames(big).draw);
  assert.ok(Date.now() - t0 < 3000);
});

test("impossible draws say why", () => {
  const why = (d) => S.drawNames(d).why;
  assert.equal(why(make(1)), "few");
  assert.equal(why(make(2, { noSwap: true })), "few");
  // Three of four people in one household: they only have the fourth to give to.
  const r = S.drawNames(make(4, { groups: [{ id: "g", ids: ["p0", "p1", "p2"] }] }));
  assert.equal(r.why, "rules");
  assert.deepEqual(r.who.filter((x) => x !== "N3").length >= 2, true);
  assert.ok(!r.who.includes("N3"));
  assert.equal(why(make(4, { groups: [{ id: "a", ids: ["p0", "p1"] }, { id: "b", ids: ["p2", "p3"] }], noSwap: true })), undefined);
  assert.equal(why(make(2, { last: { p0: "p1", p1: "p0" } })), "last");
  assert.equal(why({ ...make(3), people: [{ id: "a", name: "Ann" }, { id: "b", name: "ann " }, { id: "c", name: "Bo" }] }), "same");
  assert.equal(why({ ...make(3), people: [{ id: "a", name: "Ann" }, { id: "b", name: " " }] }), "blank");
});

test("links open again, do not show the name, and damage is noticed", () => {
  const s = { giver: "Zoë", receiver: "محمد 🎁", title: "Office party", budget: "20 €", date: "2026-12-24", note: "a\nb", wish: "tea" };
  const code = S.encodeSecret(s);
  assert.match(code, /^[\w-]+$/);
  assert.deepEqual(S.decodeSecret(code), s);
  assert.ok(!Buffer.from(code, "base64url").toString("latin1").includes("Office"));
  assert.notEqual(S.encodeSecret(s), code);
  let caught = 0;
  for (let i = 1; i < 40; i++) if (S.decodeSecret(code.slice(0, -i)) === null) caught++;
  assert.equal(caught, 39);
  for (const x of ["", "a", "%%%", "AAAAAAAAAA"]) assert.equal(S.decodeSecret(x), null);
});

test("names: pasted lists, repeats, limits", () => {
  assert.deepEqual(S.splitNames("1. Ann\n- Bo, Cy;  \n\nDee"), ["Ann", "Bo", "Cy", "Dee"]);
  const r = S.addPeople([{ id: "x", name: "Ann" }], ["ann", "Bo", "Bo"]);
  assert.deepEqual([r.people.length, r.skipped], [2, ["ann", "Bo"]]);
  assert.equal(S.addPeople([], Array.from({ length: 150 }, (_, i) => `N${i}`)).people.length, S.MAX_PEOPLE);
});

test("a changed list no longer fits the draw, and saved data is checked", () => {
  const d = make(4);
  d.draw = S.drawNames(d).draw;
  assert.equal(S.drawFits(d), true);
  assert.deepEqual(S.parseSanta(JSON.parse(JSON.stringify(d))), d);
  assert.equal(S.drawFits({ ...d, people: d.people.slice(1) }), false);
  assert.equal(S.drawFits({ ...d, people: [...d.people, { id: "z", name: "Z" }] }), false);
  assert.equal(S.parseSanta({ id: "x" }), null);
  const bad = S.parseSanta({ people: [{ id: "a", name: "A" }, { id: "a", name: "B" }, null], groups: [{ ids: ["a", "nope"] }], draw: { a: "nope" }, date: "x" });
  assert.deepEqual([bad.people.length, bad.groups[0].ids, bad.draw, bad.date], [1, ["a"], null, ""]);
});

test("a rule added after the draw is noticed; the picking order has everyone once", () => {
  const d = make(6);
  d.draw = S.drawNames(d).draw;
  assert.equal(S.followsRules(d), true);
  assert.equal(S.followsRules({ ...d, groups: [{ id: "g", ids: ["p0", d.draw.p0] }] }), false);
  d.order = S.pickOrder(d);
  assert.deepEqual([...d.order].sort(), d.people.map((p) => p.id));
  assert.equal(S.orderFits(d), true);
  assert.equal(S.orderFits({ ...d, people: d.people.slice(1) }), false);
});
