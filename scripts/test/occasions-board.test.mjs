// Vision board layouts. Run: node --test scripts/test/occasions-board.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ts = createRequire(import.meta.url)("typescript");
const src = readFileSync(fileURLToPath(new URL("../../src/tools/_occasions/board.ts", import.meta.url)), "utf8").replace(/^import .*$/m, "");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { arrange, boardH, SIZES, LAYOUTS } = await import(`data:text/javascript,${encodeURIComponent(js)}`);

test("every layout keeps every item on the board, and tidy layouts never overlap", () => {
  const ratios = [1.5, 0.67, 1, 1.78, 0.56, 1.33, 0.8, 3, 0.2, 1, 1.5, 0.75];
  for (const size of Object.keys(SIZES))
    for (const id of LAYOUTS)
      for (let n = 1; n <= 24; n++) {
        const items = Array.from({ length: n }, (_, i) => ({ id: `${i}`, kind: i % 4 === 3 ? "text" : "photo", ratio: ratios[i % ratios.length], x: 0, y: 0, w: 1, h: 1, rot: 0 }));
        const out = arrange(items, size, id, 14, n);
        const H = boardH(size);
        for (const r of out) assert.ok(r.w > 0 && r.h > 0 && r.x >= -0.01 && r.y >= -0.01 && r.x + r.w <= 1000.01 && r.y + r.h <= H + 0.01, `${size} ${id} ${n} ${JSON.stringify(r)}`);
        if (id !== "scatter")
          for (let a = 0; a < n; a++)
            for (let b = a + 1; b < n; b++) {
              const p = out[a], q = out[b];
              assert.ok(p.x + p.w <= q.x + 0.01 || q.x + q.w <= p.x + 0.01 || p.y + p.h <= q.y + 0.01 || q.y + q.h <= p.y + 0.01, `${size} ${id} ${n}: ${a} and ${b} overlap`);
            }
      }
});

test("scrapbook: tilted items stay on the board and word cards never cover each other", () => {
  const ratios = [1.5, 0.67, 1, 1.78, 0.56, 1.33];
  const box = (r) => {
    const t = (Math.abs(r.rot) * Math.PI) / 180;
    const bw = r.w * Math.cos(t) + r.h * Math.sin(t);
    const bh = r.w * Math.sin(t) + r.h * Math.cos(t);
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    return [cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2];
  };
  for (const size of Object.keys(SIZES))
    for (let n = 1; n <= 24; n++)
      for (let seed = 1; seed <= 10; seed++) {
        const items = Array.from({ length: n }, (_, i) => ({ id: `${i}`, kind: i % 3 ? "text" : "photo", ratio: ratios[i % 6], x: 0, y: 0, w: 1, h: 1, rot: 0 }));
        const out = arrange(items, size, "scatter", 14, seed);
        const b = out.map(box);
        for (const q of b) assert.ok(q[0] >= -0.01 && q[1] >= -0.01 && q[2] <= 1000.01 && q[3] <= boardH(size) + 0.01, `${size} ${n} off the board`);
        const words = b.filter((_, i) => out[i].kind === "text");
        words.forEach((p, i) => words.slice(i + 1).forEach((q) => assert.ok(p[2] <= q[0] + 0.01 || q[2] <= p[0] + 0.01 || p[3] <= q[1] + 0.01 || q[3] <= p[1] + 0.01, `${size} ${n} ${seed}: words covered`)));
      }
});
