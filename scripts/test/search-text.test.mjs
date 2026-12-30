// Rules for src/messages/search/<locale>.json: text that search results show and answers people read.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const DIR = "src/messages/search";
const wide = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/;
const width = (s) => [...s].reduce((n, c) => n + (wide.test(c) ? 2 : 1), 0);

for (const file of readdirSync(DIR)) {
  const locale = file.replace(".json", "");
  test(`search text: ${locale}`, () => {
    assert.ok(existsSync(`src/messages/${locale}.json`), "unknown language");
    const entries = Object.entries(JSON.parse(readFileSync(`${DIR}/${file}`, "utf8")));
    for (const [slug, e] of entries) {
      const at = `${locale}/${slug}`;
      assert.ok(existsSync(`src/tools/${slug}.tsx`), `${at}: no such tool`);
      assert.deepEqual(Object.keys(e).sort(), ["desc", "faq", "title"], at);
      assert.ok(width(e.title) >= 20 && width(e.title) <= 60, `${at}: title is ${width(e.title)} wide, keep it 20 to 60`);
      assert.ok(width(e.desc) >= 100 && width(e.desc) <= 165, `${at}: description is ${width(e.desc)} wide, keep it 100 to 165`);
      assert.ok(e.faq.length >= 2 && e.faq.length <= 5, `${at}: 2 to 5 questions`);
      assert.equal(new Set(e.faq.map((x) => x.q)).size, e.faq.length, `${at}: repeated question`);
      for (const { q, a } of e.faq) {
        assert.match(q, /[?\uff1f\u061f]\)?$/, `${at}: not a question: ${q}`);
        assert.ok(width(a) >= 40 && width(a) <= 420, `${at}: answer is ${width(a)} wide: ${q}`);
      }
      assert.doesNotMatch(JSON.stringify(e), /[\u2013\u2014<>]|https?:/, `${at}: no long dashes, HTML or links`);
    }
    const titles = entries.map(([, e]) => e.title);
    assert.equal(new Set(titles).size, titles.length, `${locale}: two tools share a title`);
  });
}
