// Local image generation: samplers, float16, packing, CLIP tokenizer, Gemma 4-bit rows, device gating.
// Run: node --test scripts/test/local-imagegen.test.mjs
// The TypeScript modules are transpiled with the project's own TypeScript and imported as data: URLs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ts = createRequire(import.meta.url)("typescript");
async function load(path, swap = {}) {
  let src = readFileSync(fileURLToPath(new URL(`../../src/tools/_local-imagegen/${path}`, import.meta.url)), "utf8");
  for (const [a, b] of Object.entries(swap)) src = src.replace(a, b);
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript,${encodeURIComponent(js)}`);
}
const M = await load("math.ts");
const X = await load("text.ts");
const models = await load("models.ts");
// gate.ts only imports a type from models.ts, which transpiles away.
const G = await load("gate.ts");

const close = (a, b, eps = 1e-3) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);

test("seeded noise is repeatable and roughly standard normal", () => {
  const a = M.gaussian(20000, 42);
  const b = M.gaussian(20000, 42);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, M.gaussian(20000, 43));
  const mean = a.reduce((s, v) => s + v, 0) / a.length;
  const v = a.reduce((s, x) => s + (x - mean) ** 2, 0) / a.length;
  close(mean, 0, 0.03);
  close(v, 1, 0.05);
  close(M.gaussian(20000, 1, 0.5).reduce((s, x) => s + x * x, 0) / 20000, 0.25, 0.02);
});

test("FLUX sigmas match the model card (1024 tokens, 4 steps)", () => {
  close(M.fluxMu(1024), 0.63, 0.001);
  const s = M.fluxSigmas(4, 1024);
  [1, 0.849, 0.652, 0.385, 0].forEach((x, i) => close(s[i], x, 0.001));
  assert.equal(M.fluxSigmas(1, 256).length, 2);
  close(M.fluxSigmas(1, 256)[0], 1);
});

test("Euler and image-to-image start", () => {
  const l = new Float32Array([1, 2]);
  M.eulerStep(l, new Float32Array([1, -1]), 1, 0.75);
  assert.deepEqual([...l], [0.75, 2.25]);
  const sig = M.fluxSigmas(4, 1024);
  assert.equal(M.flowStart(sig, 1), 0);
  assert.equal(M.flowStart(sig, 0.5), 2);
  assert.equal(M.flowStart(sig, 0), 3);
  assert.deepEqual([...M.flowNoised(new Float32Array([2]), 0.25, new Float32Array([-2]))], [1]);
});

test("SANA sCM timesteps and steps", () => {
  assert.deepEqual(M.scmTimesteps(1), [1.5708, 0]);
  assert.deepEqual(M.scmTimesteps(2), [1.5708, 1.3, 0]);
  const t4 = M.scmTimesteps(4);
  assert.equal(t4.length, 5);
  close(t4[2], 0.7854);
  close(M.scmTime(Math.PI / 4), 0.5);
  close(M.scmTime(0), 0);
  close(M.scmNorm(0.5), Math.SQRT1_2);
  // At t = pi/2 (pure noise) x0 = -pred; a model output equal to -x0 / sigmaData recovers x0 exactly.
  const t = Math.PI / 2;
  const lat = new Float32Array([0.3, -0.2]);
  const inp = M.scmInput(lat, t);
  const s = M.scmTime(t);
  const n = M.scmNorm(s);
  const want = new Float32Array([0.1, 0.4]);
  // pred = ((1-2s)/n * inp + (1-2s+2s^2)/n * out) * 0.5 and x0 = cos t * lat - sin t * pred
  const a = (1 - 2 * s) / n;
  const b = (1 - 2 * s + 2 * s * s) / n;
  const out = want.map((x, i) => ((-x - 0) / 0.5 - a * inp[i]) / b);
  const [x0, next] = M.scmStep(lat, inp, out, t, 0, null);
  close(x0[0], 0.1);
  close(x0[1], 0.4);
  assert.equal(next, x0);
  const [, nx] = M.scmStep(lat, inp, out, t, 1.3, new Float32Array([0, 0]));
  close(nx[0], Math.cos(1.3) * 0.1);
});

test("SDXS one-step formula", () => {
  const x = new Float32Array([14.614646911621094]);
  close(M.sdxsInput(x)[0], 14.6146 / Math.sqrt(14.6146 ** 2 + 1), 1e-3);
  close(M.sdxsDenoise(x, new Float32Array([1]))[0], 0, 1e-5);
});

test("float16 round trip", () => {
  for (const v of [0, 1, -2.5, 0.1, 65504, 6.1e-5, 1e-7, -0]) close(M.fromHalf(M.toHalf(v)), v, Math.max(1e-7, Math.abs(v) * 1e-3));
  assert.equal(M.toHalf(1), 0x3c00);
  assert.equal(M.toHalf(-2), 0xc000);
  assert.equal(M.toHalf(1e9), 0x7c00);
  assert.ok(Number.isNaN(M.fromHalf(M.toHalf(NaN))));
  assert.equal(M.toHalf(1 + 2 ** -11), 0x3c00); // tie rounds to even
  assert.deepEqual([...M.fromHalfArray(M.toHalfArray([0.5, 2]))], [0.5, 2]);
});

test("token packing, ids and pixels", () => {
  const chw = Float32Array.from({ length: 2 * 2 * 3 }, (_, i) => i);
  const tok = M.packTokens(chw, 2, 2, 3);
  assert.deepEqual([...tok.slice(0, 3)], [0, 4, 8]);
  assert.deepEqual(M.unpackTokens(tok, 2, 2, 3), chw);
  const ids = M.fluxImageIds(2, 3);
  assert.deepEqual([...ids.slice(5 * 4, 6 * 4)].map(Number), [0, 1, 2, 0]);
  assert.deepEqual([...M.fluxTextIds(3).slice(8)].map(Number), [0, 0, 0, 2]);
  const rgba = M.chwToRgba(new Float32Array([-1, 1, 0]), 1, 1);
  assert.deepEqual([...rgba], [0, 255, 128, 255]);
  const back = M.rgbaToChw([0, 255, 128, 255], 1, 1);
  close(back[0], -1);
  close(back[1], 1);
  assert.deepEqual(M.coverRect(200, 100, 100, 100), [50, 0, 100, 100]);
  assert.ok(M.fluxPrompt("a cat").includes("<|im_start|>assistant\n<think>\n\n</think>\n\n"));
});

test("CLIP BPE tokenizer", () => {
  const vocab = { "a</w>": 320, "c": 66, "a": 64, "t</w>": 83, "ca": 700, "cat</w>": 2368, "!</w>": 256 };
  const tok = X.clipTokenizer(vocab, "#version: 0.2\nc a\nca t</w>\n");
  assert.deepEqual(tok.encode("A   Cat!"), [320, 2368, 256]);
  const ids = X.clipIds(tok, "cat");
  assert.equal(ids.length, 77);
  assert.deepEqual(ids.slice(0, 3), [49406, 2368, 49407]);
  assert.equal(ids[76], 49407);
  assert.equal(X.clipIds({ encode: () => Array(100).fill(5) }, "x").filter((x) => x === 5).length, 75);
  const b2u = X.bytesToUnicode();
  assert.equal(b2u[32], "Ġ");
  assert.equal(new Set(b2u).size, 256);
});

test("Gemma 4-bit rows and SANA caption positions", () => {
  // One row of dim 64 (block 32): bytes 0x98 -> low nibble 8 (0), high 9 (+1); scales 2 and 0.5.
  const q = new Uint8Array(32).fill(0x98);
  const scales = new Uint16Array([M.toHalf(2), M.toHalf(0.5)]);
  const r = X.dequantRows(q, scales, 1, 64, 32, M.fromHalf);
  assert.deepEqual([...r.slice(0, 4)], [0, 2, 0, 2]);
  assert.deepEqual([...r.slice(32, 34)], [0, 0.5]);
  assert.deepEqual(X.sanaSelect(5, 9), [0, 4, 5, 6, 7, 8]);
  assert.equal(X.sanaSelect(5, 5 + 298).length, 300);
  assert.equal(X.sanaMaxLen(10), 308);
  assert.deepEqual([...X.gatherRows(new Float32Array([1, 2, 3, 4, 5, 6]), 2, [2, 0])], [5, 6, 1, 2]);
  assert.ok(X.SANA_INSTRUCTION.endsWith("User Prompt: "));
});

const desktop = { webgpu: true, f16: true, maxBuffer: 4 * 2 ** 30, maxBinding: 2 * 2 ** 30, deviceMemory: 8, mobile: false, opfs: true };
const byId = (id) => models.LOCAL_MODELS.find((m) => m.id === id);

test("device gating", () => {
  for (const m of models.LOCAL_MODELS) assert.deepEqual(G.gate(m, desktop), { ok: true, warn: null });
  assert.deepEqual(G.gate(byId("sana"), { ...desktop, webgpu: false }), { ok: false, reason: "noWebgpu" });
  assert.deepEqual(G.gate(byId("sana"), { ...desktop, opfs: false }), { ok: false, reason: "noStorage" });
  assert.deepEqual(G.gate(byId("flux"), { ...desktop, mobile: true }), { ok: false, reason: "mobile" });
  assert.deepEqual(G.gate(byId("sdxs"), { ...desktop, mobile: true, deviceMemory: 4 }), { ok: true, warn: "slowDevice" });
  assert.deepEqual(G.gate(byId("sdxs"), { ...desktop, f16: false }), { ok: false, reason: "noF16" });
  assert.deepEqual(G.gate(byId("flux"), { ...desktop, maxBinding: 256 * 2 ** 20 }), { ok: false, reason: "limits" });
  assert.deepEqual(G.gate(byId("sana"), { ...desktop, deviceMemory: 4 }), { ok: false, reason: "memory" });
  assert.deepEqual(G.gate(byId("flux"), { ...desktop, deviceMemory: null }), { ok: true, warn: "memoryUnknown" });
  assert.equal(G.isMobile("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)", undefined, 5), true);
  assert.equal(G.isMobile("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", undefined, 5), true);
  assert.equal(G.isMobile("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", undefined, 0), false);
  assert.equal(G.isMobile("Mozilla/5.0 (X11; Linux x86_64)", true, 0), true);
});

test("pinned files and sizes", () => {
  for (const m of models.LOCAL_MODELS) {
    for (const r of [...m.repos, ...(m.refRepos ?? [])]) assert.match(r.rev, /^[0-9a-f]{40}$/);
    for (const [u, s] of models.modelFiles(m, true)) {
      assert.match(u, /^https:\/\/huggingface\.co\/[^/]+\/[^/]+\/resolve\/[0-9a-f]{40}\//);
      assert.ok(s > 0);
    }
  }
  const gb = (id) => models.modelBytes(byId(id)) / 1e9;
  close(gb("sana"), 3.17, 0.02);
  close(gb("flux"), 6.55, 0.02);
  close(gb("sdxs"), 0.88, 0.01);
  close(gb("janus"), 1.52, 0.01);
  assert.equal(models.urlOf(byId("flux"), "vae_encoder.onnx.data").endsWith("/vae_encoder.onnx.data"), true);
});
