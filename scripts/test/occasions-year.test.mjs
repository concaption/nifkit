// Year planner data and pages. Run: node --test scripts/test/occasions-year.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ts = createRequire(import.meta.url)("typescript");
const src = readFileSync(fileURLToPath(new URL("../../src/tools/_occasions/year.ts", import.meta.url)), "utf8").replace(/^import .*$/m, "");
// Small stand-ins for the shared text helpers, which need a browser canvas.
const stubs = `const escXml=(s)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");const measure=(s,z)=>s.length*z*0.55;const num=(v,d=0)=>typeof v==="number"&&Number.isFinite(v)?v:d;const str=(v,m=2000)=>typeof v==="string"?v.slice(0,m):"";const wrap=(s,w,z,n=99)=>{const k=Math.max(1,Math.floor(w/(z*0.55)));return (s.match(new RegExp(".{1,"+k+"}","g"))??[]).slice(0,n)};\n`;
const js = stubs + ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { AREAS, PAGES, PAPER, monthGrid, newYear, parseYear, yearPage } = await import(`data:text/javascript,${encodeURIComponent(js)}`);
const words = { title: "T", goals: "Goals", months: "Months", habits: "Habits", review: "Review", dates: "Dates", wordLabel: "Word", areas: Object.fromEntries(AREAS.map((a) => [a, a])), questions: ["1", "2", "3", "4", "5"] };

test("month grids hold every day once, on the right weekday", () => {
  for (const y of [2024, 2027, 2100])
    for (let m = 0; m < 12; m++)
      for (const ws of [0, 1, 6]) {
        const g = monthGrid(y, m, ws);
        const days = g.flat().filter(Boolean);
        assert.deepEqual(days, Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => i + 1));
        g.forEach((r) => r.forEach((d, i) => d && assert.equal(new Date(y, m, d).getDay(), (ws + i) % 7)));
      }
});

test("damaged or foreign data never gets in", () => {
  for (const bad of [null, 5, {}, { year: "x" }, { year: 5 }]) assert.equal(parseYear(bad), null);
  const d = parseYear({ year: 2027, goals: { health: [{ text: 5 }, null], nope: [] }, months: ["a"], days: [{ d: "x" }, { d: "02-03", label: "ok" }], pages: ["zzz"], color: "url(x)", face: "evil" });
  assert.equal(d.months.length, 12);
  assert.deepEqual(d.days, [{ d: "02-03", label: "ok" }]);
  assert.deepEqual(d.pages, [...PAGES]);
  assert.equal(d.color, "clay");
  assert.deepEqual(parseYear(JSON.parse(JSON.stringify(d))), d);
});

test("full pages stay on the paper, both directions, and escape typed text", () => {
  const long = '<b>&"long words that go on and on" '.repeat(8);
  const d = parseYear({ year: 2027, word: long, goals: Object.fromEntries(AREAS.map((a) => [a, Array(9).fill({ text: long, done: true })])), months: Array(12).fill(long), habits: Array(9).fill(long), days: Array.from({ length: 30 }, (_, i) => ({ d: `05-${String(i + 1).padStart(2, "0")}`, label: long })) });
  for (const paper of ["a4", "letter"])
    for (const rtl of [false, true])
      for (const id of PAGES) {
        const { svg, w, h } = yearPage(id, { ...d, paper }, words, "en", rtl, false);
        assert.ok(!svg.includes("<b>") && !/NaN|undefined|Infinity/.test(svg), id);
        assert.equal(w, PAPER[paper].w);
        for (const m of svg.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)"/g)) assert.ok(+m[1] >= 0 && +m[1] <= w && +m[2] > 0 && +m[2] < h - 10, `${paper} ${id} text at ${m[1]},${m[2]}`);
        for (const m of svg.matchAll(/<rect x="([\d.-]+)" y="([\d.-]+)" width="([\d.-]+)" height="([\d.-]+)"/g)) assert.ok(+m[3] > 0 && +m[4] > 0 && +m[1] >= -0.01 && +m[1] + +m[3] <= w + 0.01 && +m[2] + +m[4] <= h + 0.01, `${paper} ${id} box`);
      }
});

test("the blank version shows nothing that was typed", () => {
  const d = parseYear({ year: 2027, word: "SECRET", goals: { health: [{ text: "SECRET" }] }, months: ["SECRET"], habits: ["SECRET"], days: [{ d: "01-02", label: "SECRET" }] });
  for (const id of PAGES) assert.ok(!yearPage(id, d, words, "en", false, true).svg.includes("SECRET"));
  assert.ok(yearPage("goals", newYear(2027), words, "en", false, false).svg.length > 500);
});
