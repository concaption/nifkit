// Greeting card logic. Run: node --test scripts/test/occasions-card.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ts = createRequire(import.meta.url)("typescript");
const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");
const strip = (p) => read(p).replace(/^import .*$/gm, "");
const src = ["text", "cardart", "card"].map((f) => strip(`../../src/tools/_occasions/${f}.ts`)).join("\n").replace(/^type (G|R) = .*$/gm, "");
const js = `const rng=(s)=>()=>((s=(s*16807)%2147483647)/2147483647);\n` + ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const C = await import(`data:text/javascript,${encodeURIComponent(js)}`);
const t = JSON.parse(read("../../src/messages/tools/occasions/en.json"))["greeting-card-maker"].t;

test("every choice has a label and every occasion has words", () => {
  for (const o of C.OCCASIONS) {
    assert.ok(t[`occ_${o}`], o);
    if (o === "blank") continue;
    assert.ok(t[`title_${o}`] && t[`sub_${o}`], o);
    assert.equal(C.messagesFor(o, t).length, 3, o);
  }
  for (const a of C.ARTS) assert.ok(t[`art_${a}`], a);
  for (const p of C.PALETTES) assert.ok(t[`pal_${p.id}`], p.id);
  for (const l of C.LAYOUTS) assert.ok(t[`layout_${l}`], l);
  for (const s of C.SIZES) assert.ok(t[`size_${s}`], s);
  for (const s of C.PHOTO_SHAPES) assert.ok(t[`shape_${s}`], s);
});

test("every palette is easy to read", () => {
  const lin = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const L = (h) => [16, 8, 0].map((s) => lin(((parseInt(h.slice(1), 16) >> s) & 255) / 255)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  for (const p of C.PALETTES) {
    const [a, b] = [L(p.bg), L(p.ink)].sort((x, y) => y - x);
    assert.ok((a + 0.05) / (b + 0.05) >= 5, `${p.id} ${((a + 0.05) / (b + 0.05)).toFixed(1)}`);
  }
});

test("every size fits its paper, without overlaps", () => {
  for (const paper of ["a4", "letter"])
    for (const size of C.SIZES) {
      const [w, h] = C.cardSize(size, paper);
      for (const s of C.sheets(size, paper)) {
        for (const q of s.spots) assert.ok(q.x >= -0.01 && q.y >= -0.01 && q.x + w <= s.w + 0.01 && q.y + h <= s.h + 0.01, `${size} ${paper} ${q.panel}`);
        s.spots.forEach((a, i) => s.spots.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.x - b.x) >= w - 0.01 || Math.abs(a.y - b.y) >= h - 0.01)));
      }
    }
});

test("printed on both sides, the left page is behind the front and the right page behind the back", () => {
  for (const size of ["half", "5x7", "a6", "square", "wide"]) {
    const [w, h] = C.cardSize(size, "a4");
    const [out, inn] = C.sheets(size, "a4");
    const at = (s, p) => s.spots.find((q) => q.panel === p);
    // Flipping on the short edge mirrors a landscape sheet sideways and a portrait sheet top to bottom.
    const mirror = (q) => (out.w > out.h ? { x: out.w - q.x - w, y: q.y } : { x: q.x, y: out.h - q.y - h });
    for (const [a, b] of [["front", "left"], ["back", "right"]]) {
      const m = mirror(at(out, a));
      const n = at(inn, b);
      assert.ok(Math.abs(m.x - n.x) < 0.01 && Math.abs(m.y - n.y) < 0.01, `${size} ${a}`);
    }
  }
});

test("quarter fold: folding the top half back puts the left page behind the front, the right way up", () => {
  const [s] = C.sheets("quarter", "letter");
  const at = Object.fromEntries(s.spots.map((q) => [q.panel, q]));
  assert.equal(at.left.x, at.front.x);
  assert.equal(at.right.x, at.back.x);
  assert.ok(at.left.turned && at.right.turned && !at.front.turned && !at.back.turned);
  assert.ok(at.front.y > at.left.y && at.front.x > at.back.x);
});

test("changing the occasion keeps typed words and replaces untouched ones", () => {
  const d = C.newCard(t, "birthday");
  const e = C.switchOccasion({ ...d, title: "Happy 40th, Sam" }, "eid", t);
  assert.equal(e.title, "Happy 40th, Sam");
  assert.equal(e.sub, t.sub_eid);
  assert.equal(e.message, C.messagesFor("eid", t)[0]);
  assert.equal(e.art, "crescent");
  const second = C.switchOccasion({ ...d, message: C.messagesFor("birthday", t)[1] }, "thanks", t);
  assert.equal(second.message, C.messagesFor("thanks", t)[0]);
  assert.equal(C.switchOccasion({ ...d, message: "Mine" }, "thanks", t).message, "Mine");
});

test("names fill the placeholder, and it disappears without a name", () => {
  assert.deepEqual(C.nameList("Anna, Ben\n\nBen\nGrandma "), ["Anna", "Ben", "Grandma"]);
  assert.equal(C.nameList(Array.from({ length: 99 }, (_, i) => `N${i}`).join("\n")).length, C.MAX_NAMES);
  const d = C.newCard(t);
  assert.equal(C.withName(d, "$& Anna").dear, "Dear $& Anna,");
  assert.equal(C.withName(d, "").dear, "");
  assert.equal(C.withName({ ...d, dear: "Dear friend," }, "").dear, "Dear friend,");
  assert.equal(C.withName({ ...d, title: "Congrats {name}!" }, "").title, "Congrats!");
});

test("a saved card survives a round trip and bad data is made safe", () => {
  const d = { ...C.newCard(t, "wedding"), bg: "#112233", photo: "gc-abc12", size: "wide" };
  assert.deepEqual(C.parseCard(JSON.parse(JSON.stringify(d))), d);
  assert.equal(C.parseCard({ v: 2 }), null);
  assert.equal(C.parseCard(null), null);
  const bad = C.parseCard({ v: 1, occasion: "eid", bg: "red;}", photo: "../x", scale: 9999, zoom: NaN, art: "nope", names: 5 });
  assert.equal(bad.bg, "");
  assert.equal(bad.photo, "");
  assert.equal(bad.scale, 150);
  assert.equal(bad.zoom, 1);
  assert.equal(bad.art, "none");
  assert.equal(bad.names, "");
});

test("one text is always written in one font", () => {
  assert.equal(C.faceFor("caveat", "Chúc bạn một ngày tuyệt vời"), "patrick-hand");
  assert.equal(C.faceFor("pacifico", "Chúc mừng"), "pacifico");
  assert.equal(C.faceFor("righteous", "Wszystkiego najlepszego, zażółć"), "righteous");
  assert.equal(C.faceFor("pacifico", "عيد مبارك!"), null);
  assert.equal(C.faceFor("pacifico", "Eid Mubarak عيد"), "pacifico");
  assert.equal(C.faceFor("pacifico", "2027!"), "pacifico");
});

test("every font file the card maker can ask for exists", () => {
  const has = (p) => assert.ok(readFileSync(fileURLToPath(new URL(`../../public/data/fonts/${p}`, import.meta.url))).length > 1000, p);
  for (const f of C.FONTS) {
    has(`logo/${f}-${C.FONT[f][0]}.woff`);
    has(`card/${f}-latin-ext-${C.FONT[f][0]}.woff`);
    const v = C.faceFor(f, "ơ");
    has(`card/${v}-vietnamese-${v === "patrick-hand" ? 400 : C.FONT[v][0]}.woff`);
  }
});
