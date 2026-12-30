// Party planner logic. Run: node --test scripts/test/occasions-party.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ts = createRequire(import.meta.url)("typescript");
const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const src = read("../../src/tools/_occasions/party.ts").replace(/^import .*$/m, "");
// The date and text helpers of the shared store, which itself needs React.
const stubs = `let _n=0;const uid=()=>"id"+(++_n);const num=(v,d=0)=>typeof v==="number"&&Number.isFinite(v)?v:d;const str=(v,m=2000)=>typeof v==="string"?v.slice(0,m):"";const isoDay=(v)=>typeof v==="string"&&/^\\d{4}-\\d{2}-\\d{2}$/.test(v)?v:undefined;const _u=(s)=>Date.UTC(...s.split("-").map((x,i)=>+x-(i===1?1:0)));const addDays=(s,n)=>new Date(_u(s)+n*864e5).toISOString().slice(0,10);const dayDiff=(a,b)=>Math.round((_u(b)-_u(a))/864e5);\n`;
const js = stubs + ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const P = await import(`data:text/javascript,${encodeURIComponent(js)}`);
const words = JSON.parse(read("../../src/messages/tools/occasions/en.json"))["party-planner"].t;

test("every suggested task, type, category and schedule line has a text", () => {
  for (const [k] of P.TEMPLATE) assert.ok(words[`task_${k}`], k);
  for (const x of P.TYPES) assert.ok(words[`type_${x}`], x);
  for (const x of P.CATS) assert.ok(words[`cat_${x}`], x);
  for (const x of P.RSVPS) assert.ok(words[`rsvp_${x}`], x);
  for (const x of P.TYPES) for (const s of P.suggestSlots("20:00", 6, x, {})) assert.ok(words[`slot_${s.text}`], s.text);
});

test("every party type gets a real checklist, squeezed into the time that is left", () => {
  for (const type of P.TYPES) {
    const full = P.suggest([], type, words, null);
    assert.ok(full.length >= 12, `${type} ${full.length}`);
    for (const lead of [0, 1, 3, 10, 400]) {
      const l = P.suggest([], type, words, lead);
      assert.equal(l.length, full.length);
      assert.ok(l.every((t) => t.off <= Math.max(lead, 0)), `${type} ${lead}`);
      assert.ok(!l.some((t) => P.groupOf(t, P.ics && "2027-06-20", new Date(Date.UTC(2027, 5, 20 - lead)).toISOString().slice(0, 10)) === "overdue"));
    }
  }
});

test("changing the type or date keeps what the person did", () => {
  const p = P.newParty("birthday", words);
  p.tasks[0].done = true;
  p.tasks[1].text = "My own words";
  p.tasks[2].off = 3;
  p.tasks[2].pin = true;
  p.tasks.push({ id: "mine", text: "Rent a boat", off: 5, done: false });
  const keep = [p.tasks[0], p.tasks[1], p.tasks[2], p.tasks.at(-1)];
  const next = P.suggest(p.tasks, "wedding", words, null);
  for (const t of keep) assert.deepEqual(next.find((x) => x.id === t.id), t);
  assert.ok(next.some((t) => t.key === "rings") && !next.some((t) => t.key === "cake" && !keep.includes(t)));
  assert.equal(new Set(next.filter((t) => t.key).map((t) => t.key)).size, next.filter((t) => t.key).length);
  // Moving the date closer and back again restores the usual spacing, and hand-picked days do not move.
  const near = P.retime(p.tasks, 5);
  assert.equal(near[2].off, 3);
  assert.ok(near.filter((t) => t.key && !t.pin && !t.done).every((t) => t.off <= 5));
  assert.deepEqual(P.retime(near, 100), P.retime(p.tasks, 100));
  assert.ok(P.respread([{ id: "a", text: "", off: 40, done: false }], 6)[0].off <= 6);
});

test("groups: overdue, this week, later, the day, after", () => {
  const g = (off, today, date = "2027-06-20", done = false) => P.groupOf({ id: "x", text: "", off, done }, date, today);
  assert.equal(g(10, "2027-06-11"), "overdue");
  assert.equal(g(10, "2027-06-10"), "week");
  assert.equal(g(10, "2027-06-01"), "later");
  assert.equal(g(0, "2027-06-01"), "day");
  assert.equal(g(-5, "2027-06-21"), "after");
  assert.equal(g(-5, "2027-06-26"), "overdue");
  assert.equal(g(10, "2027-06-11", ""), "later");
  assert.equal(g(10, "2027-06-11", "2027-06-20", true), "done");
});

test("guests: names with extras, and people are counted, not rows", () => {
  assert.deepEqual(P.parseNames("1. Sara +2\n- Omar\n\nLi، Ana; Bo"), [{ name: "Sara", adults: 3 }, { name: "Omar", adults: 1 }, { name: "Li", adults: 1 }, { name: "Ana", adults: 1 }, { name: "Bo", adults: 1 }]);
  const g = (rsvp, adults, kids) => ({ id: "", name: "", diet: "", rsvp, adults, kids });
  const h = P.headcount([g("yes", 2, 1), g("maybe", 1, 0), g("no", 4, 4), g("none", 1, 2)]);
  assert.deepEqual([h.yes, h.maybe, h.no, h.none, h.adults, h.kids, h.allAdults, h.allKids], [3, 1, 8, 3, 2, 1, 4, 3]);
});

test("budget split adds up exactly; totals use the real price once known", () => {
  for (const type of ["wedding", "birthday"]) for (const n of [1, 7, 99.5, 500, 1234.56, 20000]) {
    const s = P.splitBudget(n, type);
    assert.ok(Math.abs(s.reduce((a, x) => a + x.est, 0) - n) < 1e-6, `${type} ${n}`);
    assert.ok(s.every((x) => x.est >= 0));
  }
  const c = (est, act, paid) => ({ id: "", cat: "food", label: "", est, act, paid });
  assert.deepEqual(P.totals([c(100, 0, false), c(50, 60, true), c(10, 12, false)]), { est: 160, act: 72, due: 112, likely: 172 });
});

test("food amounts", () => {
  assert.deepEqual(P.foodFor(0, 0, 4, true, true), { drinks: 0, alcohol: 0, ice: 0, snacks: 0, mains: 0, pizzas: 0, cake: 0, cups: 0 });
  const f = P.foodFor(20, 5, 4, true, true);
  assert.equal(f.drinks + f.alcohol, 20 * 5 + 5 * 4);
  assert.equal(f.pizzas, Math.ceil(70 / 8));
  assert.ok(P.foodFor(20, 5, 4, false, false).snacks > f.snacks);
});

test("the schedule is in order, also past midnight", () => {
  for (const type of P.TYPES) for (const [time, h] of [["09:00", 3], ["18:00", 4], ["21:30", 6]]) {
    const s = P.suggestSlots(time, h, type, words);
    assert.ok(s.length >= 5);
    assert.ok(s.every((x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x.time)));
    const o = s.map((x) => P.slotOrder(x.time));
    assert.deepEqual(o, [...o].sort((a, b) => a - b));
  }
  assert.ok(P.suggestSlots("20:00", 6, "newyear", words).some((x) => x.time === "00:00"));
});

test("calendar file: end after midnight, escaped text, folded lines, finished tasks left out", () => {
  const p = { ...P.newParty("birthday", words), date: "2027-12-31", time: "21:00", hours: 5, place: "Long Hall; Room 2, " + "é".repeat(90) };
  p.tasks[0].done = true;
  const s = P.ics(p, "Party, big", "20270101T000000Z");
  assert.match(s, /DTSTART:20271231T210000\r\nDTEND:20280101T020000/);
  assert.match(s, /SUMMARY:Party\\, big/);
  assert.equal(s.match(/BEGIN:VEVENT/g).length, p.tasks.length);
  assert.ok(s.split("\r\n").every((l) => Buffer.byteLength(l) <= 75));
  assert.ok(s.replace(/\r\n /g, "").includes("é".repeat(90)));
});

test("CSV cells cannot run as formulas", () => {
  assert.equal(P.csv([["=1+1", 'a "b", c', -5]]), '\ufeff\'=1+1,"a ""b"", c",-5\r\n');
});

test("damaged data is refused or repaired; good data survives a round trip", () => {
  for (const bad of [null, 5, {}, { tasks: [] }, { tasks: 1, guests: 1 }]) assert.equal(P.parseParty(bad), null);
  const p = P.parseParty({ tasks: [{ id: "a", text: 5, off: "x" }, null, { id: "a" }], guests: [{ name: "A", adults: -4, kids: 1e9, rsvp: "evil" }], date: "x", time: "99:99", currency: "<b>", budget: Infinity, type: "zz" });
  assert.notEqual(p.tasks[0].id, p.tasks[1].id);
  assert.deepEqual([p.guests[0].adults, p.guests[0].kids, p.guests[0].rsvp, p.date, p.time, p.currency, p.budget, p.type], [0, 99, "none", "", "", "USD", 0, "other"]);
  const full = { ...P.newParty("wedding", words), date: "2027-06-20", costs: [{ id: "c", cat: "food", label: "x", est: 5.5, act: 0, paid: true }], slots: P.suggestSlots("18:00", 4, "wedding", words) };
  assert.deepEqual(P.parseParty(JSON.parse(JSON.stringify(full))), full);
});
