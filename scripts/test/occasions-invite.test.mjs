// Invitation logic. Run: node --test scripts/test/occasions-invite.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ts = createRequire(import.meta.url)("typescript");
const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const js = (f) => ts.transpileModule(read(`../../src/tools/_occasions/${f}.ts`).replace(/^import .*$/gm, "").replace(/^export /gm, ""), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText.replace(/^export \{\};?$/gm, "");
// Each file in its own scope, handing on only the names the next one imports.
const party = read("../../src/tools/_occasions/party.ts");
const cut = party.slice(party.indexOf("export const icsText"), party.indexOf("/** The party and its open tasks"));
const src = `const rng=(s)=>()=>((s=(s*16807)%2147483647)/2147483647);
const {isRtl,wrapLines,fitText}=(()=>{${js("text")};return {isRtl,wrapLines,fitText}})();
const {drawMotif,drawPattern,drawScene,ARTS}=(()=>{${js("cardart")};return {drawMotif,drawPattern,drawScene,ARTS}})();
const {icsText,fold}=(()=>{${ts.transpileModule(cut.replace(/export /g, ""), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText};return {icsText,fold}})();
const {FONTS,PALETTES,PAPER,PHOTO_SHAPES,clamp,drawPhoto,drawPicture,fontStack,hex,inkOf,lead,luma,nameList,pick,text,NAME}=(()=>{${js("card")};return {FONTS,PALETTES,PAPER,PHOTO_SHAPES,clamp,drawPhoto,drawPicture,fontStack,hex,inkOf,lead,luma,nameList,pick,text,NAME}})();
${js("invite")}
export {KINDS,LAYOUTS,SIZE_IDS,SIZES,newInvite,switchKind,parseInvite,linesFor,message,cleanLink,inviteIcs,onSheet,timeText,dateText};`;
const I = await import(`data:text/javascript,${encodeURIComponent(src)}`);
const t = JSON.parse(read("../../src/messages/tools/occasions/en.json"))["invitation-maker"].t;
const base = { ...I.newInvite(t, "2027-01-16"), place: "Garden Cafe" };

test("every kind, layout and size has its words", () => {
  for (const k of I.KINDS) assert.ok(t[`kind_${k}`] && t[`title_${k}`] && t[`intro_${k}`], k);
  for (const l of I.LAYOUTS) assert.ok(t[`layout_${l}`], l);
  for (const s of I.SIZE_IDS) assert.ok(t[`size_${s}`], s);
});

test("the date never moves and the times are written the local way", () => {
  assert.equal(I.dateText("2027-01-16", "en-US"), "Saturday, January 16, 2027");
  assert.match(I.timeText("2027-01-16", "18:00", "", "en-US"), /^6:00\sPM$/);
  assert.equal(I.timeText("2027-01-16", "18:00", "22:30", "de"), "18:00 – 22:30");
  assert.equal(I.timeText("", "", "22:00", "de"), "");
});

test("the reply line fits what is filled in", () => {
  const r = (x) => I.linesFor({ ...base, ...x }, "", t, "en-US").rsvp;
  assert.equal(r({}), "");
  assert.equal(r({ rsvp: "Anna" }), "Please reply to Anna");
  assert.equal(r({ rsvpBy: "2027-01-10" }), "Please reply by January 10");
  assert.equal(r({ rsvpBy: "2027-01-10", rsvp: "Anna" }), "Please reply by January 10 to Anna");
});

test("names go in, and without one the greeting is left out", () => {
  assert.equal(I.linesFor(base, "Ben", t, "en-US").dear, "Dear Ben,");
  assert.equal(I.linesFor(base, "", t, "en-US").dear, "");
  // A name in braces or with replacement signs is plain text.
  assert.equal(I.linesFor({ ...base, host: "$& {who}" }, "$1", t, "en-US").host, "Hosted by $& {who}");
});

test("the message has no empty gaps", () => {
  const m = I.message(I.linesFor(base, "", t, "en-US"), "example.com/rsvp");
  assert.ok(!/\n{3}/.test(m) && !m.startsWith("\n"));
  assert.ok(m.endsWith("https://example.com/rsvp"));
});

test("links open even without https, other schemes stay", () => {
  assert.equal(I.cleanLink(" forms.gle/x "), "https://forms.gle/x");
  assert.equal(I.cleanLink("mailto:a@b.co"), "mailto:a@b.co");
  assert.equal(I.cleanLink("Table 4"), "Table 4");
  assert.equal(I.cleanLink(""), "");
});

test("calendar file: same day, past midnight, no end, no time", () => {
  const f = (x) => { const d = { ...base, ...x }; return I.inviteIcs(d, I.linesFor(d, "", t, "en-US"), "20261230T000000Z", "a"); };
  assert.match(f({ end: "22:00" }), /DTSTART:20270116T180000\r\nDTEND:20270116T220000/);
  assert.match(f({ end: "02:00" }), /DTEND:20270117T020000/);
  assert.match(f({ time: "22:30" }), /DTEND:20270117T013000/);
  assert.match(f({ time: "" }), /DTSTART;VALUE=DATE:20270116\r\nDTEND;VALUE=DATE:20270117/);
  assert.match(f({ address: "1 Main St; Floor 2" }), /LOCATION:Garden Cafe\\, 1 Main St\\; Floor 2/);
  for (const line of f({ note: "ü".repeat(200) }).split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75);
});

test("copies on a sheet: the most that fit, inside the paper, no overlaps", () => {
  const n = (s, p) => I.onSheet(s, p).spots.length;
  assert.deepEqual([n("a6", "a4"), n("a5", "a4"), n("5x7", "a4"), n("5x7", "letter")], [4, 2, 2, 2]);
  for (const p of ["a4", "letter"])
    for (const s of ["a6", "a5", "5x7"]) {
      const [w, h] = I.SIZES[s];
      const q = I.onSheet(s, p);
      assert.ok(q.spots.length >= 1);
      for (const a of q.spots) assert.ok(a.x >= -0.01 && a.y >= -0.01 && a.x + w <= q.w + 0.01 && a.y + h <= q.h + 0.01, `${s} ${p}`);
      q.spots.forEach((a, i) => q.spots.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.x - b.x) >= w - 0.01 || Math.abs(a.y - b.y) >= h - 0.01)));
    }
});

test("changing the kind keeps typed words, and saved data is checked", () => {
  const e = I.switchKind({ ...base, title: "Sam turns 40" }, "wedding", t);
  assert.equal(e.title, "Sam turns 40");
  assert.equal(e.intro, t.intro_wedding);
  assert.deepEqual(I.parseInvite(JSON.parse(JSON.stringify(e))), e);
  assert.equal(I.parseInvite({ v: 1, kind: "nope" }), null);
  const bad = I.parseInvite({ v: 1, kind: "eid", date: "2027-99-01", time: "25:00", size: "constructor", photo: "gc-x" });
  assert.deepEqual([bad.date, bad.time, bad.size, bad.photo], ["", "", "story", ""]);
});
