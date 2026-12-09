// Live-captions engine pieces: resampler, speech segmenter, phantom-phrase filter, SRT/VTT/TXT writers.
// Run: node --test scripts/test/captions.test.mjs (the TypeScript module is transpiled with the project's TypeScript).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ts = createRequire(import.meta.url)("typescript");
const src = readFileSync(fileURLToPath(new URL("../../src/tools/_kit-audio/captions.ts", import.meta.url)), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const C = await import(`data:text/javascript,${encodeURIComponent(js)}`);
const { Resampler, Segmenter, FRAME, RATE, cleanCaption, stamp, toSrt, toVtt, toTxt, CAPTION_MODELS } = C;

test("resampler: 48 kHz to 16 kHz keeps length and a smooth ramp across blocks", () => {
  const r = new Resampler(48000);
  const all = [];
  for (let b = 0; b < 10; b++) {
    const x = new Float32Array(480);
    for (let i = 0; i < x.length; i++) x[i] = (b * 480 + i) / 4800;
    all.push(...r.push(x));
  }
  assert.ok(Math.abs(all.length - 1600) <= 1, `length ${all.length}`);
  for (let i = 1; i < all.length; i++) assert.ok(Math.abs(all[i] - all[i - 1] - 3 / 4800) < 1e-5, `step at ${i}`);
});
test("resampler: 44.1 kHz gives about 16000 samples per second", () => {
  const r = new Resampler(44100);
  let n = 0;
  for (let b = 0; b < 44; b++) n += r.push(new Float32Array(1024)).length;
  assert.ok(Math.abs(n - (44 * 1024 * 16000) / 44100) <= 2);
});

const frames = (probs) => {
  const s = new Segmenter();
  const ev = [];
  probs.forEach((p, i) => ev.push(...s.push(new Float32Array(FRAME).fill(i / 1e4), p)));
  return { s, ev };
};
const sec = (x) => Math.round((x * RATE) / FRAME); // frames in x seconds

test("segmenter: one utterance with padding, ended by half a second of quiet", () => {
  const { ev } = frames([...Array(sec(1)).fill(0), ...Array(sec(2)).fill(0.9), ...Array(sec(1)).fill(0)]);
  const start = ev.filter((e) => e.kind === "start");
  const end = ev.filter((e) => e.kind === "end");
  assert.equal(start.length, 1);
  assert.equal(end.length, 1);
  assert.ok(Math.abs(end[0].start - 0.75) < 0.05, `start ${end[0].start}`);
  assert.ok(end[0].end > 2.9 && end[0].end < 3.4, `end ${end[0].end}`);
  assert.equal(end[0].audio.length, Math.round((end[0].end - end[0].start) * RATE));
});
test("segmenter: clicks shorter than the minimum are dropped", () => {
  const { ev } = frames([...Array(10).fill(0), 0.9, 0.9, ...Array(sec(1)).fill(0)]);
  assert.equal(ev.filter((e) => e.kind === "end").length, 0);
});
test("segmenter: long speech is cut and continues", () => {
  const { ev } = frames(Array(sec(40)).fill(0.9));
  const ends = ev.filter((e) => e.kind === "end");
  assert.equal(ends.length, 2);
  assert.ok(ends.every((e) => e.cut));
  assert.ok(Math.abs(ends[1].start - ends[0].end) < 0.05);
});
test("segmenter: hysteresis keeps speech through small dips", () => {
  const { ev } = frames([...Array(sec(1)).fill(0.9), ...Array(sec(1)).fill(0.4), ...Array(sec(1)).fill(0.9), ...Array(sec(1)).fill(0)]);
  assert.equal(ev.filter((e) => e.kind === "end").length, 1);
});
test("segmenter: flush ends the current utterance", () => {
  const { s } = frames(Array(sec(1)).fill(0.9));
  assert.ok(s.current());
  const e = s.flush();
  assert.equal(e.kind, "end");
  assert.equal(s.current(), null);
});

test("phantom phrases are dropped only on short audio", () => {
  assert.equal(cleanCaption(" Thank you. ", 1), "");
  assert.equal(cleanCaption("Thank you.", 4), "Thank you.");
  assert.equal(cleanCaption("[Music]", 8), "");
  assert.equal(cleanCaption("  hello   world ", 1), "hello world");
});
test("writers", () => {
  assert.equal(stamp(3725.5), "01:02:05,500");
  assert.equal(stamp(3725.5, "."), "01:02:05.500");
  const caps = [
    { start: 0.2, end: 1.9, text: "Hello there.", at: new Date(2026, 0, 1, 9, 5, 7).getTime() },
    { start: 2.5, end: 2.6, text: "Hi.", at: new Date(2026, 0, 1, 9, 5, 9).getTime() },
  ];
  assert.equal(toSrt(caps), "1\n00:00:00,200 --> 00:00:01,900\nHello there.\n\n2\n00:00:02,500 --> 00:00:03,000\nHi.\n");
  assert.ok(toVtt(caps).startsWith("WEBVTT\n\n00:00:00.200 --> 00:00:01.900\nHello there.\n"));
  assert.equal(toTxt(caps, true), "[09:05:07] Hello there.\n[09:05:09] Hi.\n");
  assert.equal(toTxt(caps, false), "Hello there.\nHi.\n");
  assert.equal(toTxt([], true), "");
});
test("models: pinned revisions, permissive licences", () => {
  for (const m of CAPTION_MODELS) {
    assert.match(m.rev, /^[0-9a-f]{40}$/);
    assert.ok(["MIT", "Apache-2.0"].includes(m.licence));
  }
});
