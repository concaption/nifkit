// Reasoning-model helpers: split <think>…</think> from the answer, fold system prompts. Run: node --test scripts/test/think.test.mjs
// The TypeScript module is transpiled with the project's own TypeScript and imported as a data: URL.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ts = createRequire(import.meta.url)("typescript");
const src = readFileSync(fileURLToPath(new URL("../../src/tools/_open-model/think.ts", import.meta.url)), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { foldSystem, splitThink } = await import(`data:text/javascript,${encodeURIComponent(js)}`);

test("everything is thinking until </think>", () => {
  assert.deepEqual(splitThink("<think>\nLet me see"), { thinking: "Let me see", answer: "", done: false });
  assert.deepEqual(splitThink("Hmm, 2+2"), { thinking: "Hmm, 2+2", answer: "", done: false });
});
test("partial tags are hidden while streaming", () => {
  assert.equal(splitThink("<thi").thinking, "");
  assert.equal(splitThink("<think>ok so </thi").thinking, "ok so");
});
test("answer after </think>", () => {
  assert.deepEqual(splitThink("<think>\nreason\n</think>\n\nThe answer is 4."), { thinking: "reason", answer: "The answer is 4.", done: true });
  assert.deepEqual(splitThink("</think>Hi"), { thinking: "", answer: "Hi", done: true });
});
test("system prompts fold into the first user message", () => {
  assert.deepEqual(
    foldSystem([
      { role: "system", content: "Be brief." },
      { role: "user", content: "Hi" },
      { role: "assistant", content: "Hello" },
      { role: "user", content: "Bye" },
    ]),
    [
      { role: "user", content: "Be brief.\n\nHi" },
      { role: "assistant", content: "Hello" },
      { role: "user", content: "Bye" },
    ],
  );
  assert.deepEqual(foldSystem([{ role: "user", content: "x" }]), [{ role: "user", content: "x" }]);
  assert.deepEqual(foldSystem([{ role: "system", content: "s" }]), [{ role: "user", content: "s" }]);
});
