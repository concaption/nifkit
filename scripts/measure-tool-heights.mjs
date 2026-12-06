// Measures each tool's first-screen height (the tool panel right after it loads, before any input) on a phone
// (390 px) and on desktop (1440 px), and writes src/lib/tool-heights.json. [tool]/page.tsx turns those numbers into
// the loading skeleton's height, so the content under a tool does not jump when the tool replaces its skeleton (CLS).
//
// Not part of the build. Re-run after big layout changes to tools, against a deployed site or a local `next start`:
//   node scripts/measure-tool-heights.mjs https://example.com [workers] [slug ...]
// Needs Playwright with Chromium. If `playwright` is not installed in this project, point PLAYWRIGHT_MODULE at its
// index.mjs. Resumes from nifkit-tool-heights.jsonl in the OS temp folder if a run was interrupted; delete it to start fresh.
import { readFileSync, writeFileSync, appendFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const root = new URL("..", import.meta.url).pathname;
const [base, workers = "2", ...only] = process.argv.slice(2);
if (!base) {
  console.error("usage: node scripts/measure-tool-heights.mjs <site url> [workers] [slug ...]");
  process.exit(1);
}
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");

// Heights past this only move content that is below the fold anyway, so a longer reservation buys nothing.
const CAP = 1000;
const regDir = join(root, "src/lib/registry");
const slugs = only.length
  ? only
  : readdirSync(regDir)
      .filter((f) => f.endsWith(".ts"))
      .sort()
      .flatMap((f) => [...readFileSync(join(regDir, f), "utf8").matchAll(/^\s*"([a-z0-9-]+)",/gm)].map((m) => m[1]));

const log = join(tmpdir(), "nifkit-tool-heights.jsonl");
const done = new Map(
  existsSync(log)
    ? readFileSync(log, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l))
        .map((r) => [r.s, r])
    : [],
);
const queue = slugs.filter((s) => !done.has(s));

const browser = await chromium.launch();
async function measure(slug, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await ctx.newPage();
  await page.route(/\.(png|jpe?g|webp|avif|gif|mp3|mp4|wasm)(\?|$)/, (r) => r.abort());
  try {
    await page.goto(`${base.replace(/\/$/, "")}/en/${slug}/`, { waitUntil: "load", timeout: 45000 });
    await page.waitForFunction(
      () => {
        const p = document.querySelector("[data-tool-panel]");
        return p && p.firstElementChild && !p.querySelector("[aria-busy=true]");
      },
      null,
      { timeout: 20000 },
    );
    await page.waitForTimeout(500);
    return await page.evaluate(() => Math.round(document.querySelector("[data-tool-panel]").firstElementChild.getBoundingClientRect().height));
  } catch {
    return null;
  } finally {
    await ctx.close().catch(() => {});
  }
}
let n = 0;
await Promise.all(
  Array.from({ length: Math.max(1, +workers) }, async () => {
    while (queue.length) {
      const s = queue.shift();
      const r = { s, d: await measure(s, 1440), p: await measure(s, 390) };
      done.set(s, r);
      appendFileSync(log, JSON.stringify(r) + "\n");
      if (++n % 50 === 0) console.log(`${n} measured`);
    }
  }),
);
await browser.close();

const out = {};
for (const s of slugs) {
  const r = done.get(s);
  // Both widths are needed; a tool that failed to load keeps the plain skeleton.
  if (r && r.p > 0 && r.d > 0) out[s] = [Math.min(CAP, r.p), Math.min(CAP, r.d)];
}
writeFileSync(join(root, "src/lib/tool-heights.json"), JSON.stringify(out) + "\n");
console.log(`tool-heights: ${Object.keys(out).length} of ${slugs.length} tools`);
