// Phone audit: every tool page at 390x844 (touch). Reports page overflow, small tap targets, tiny text.
const fs0 = require('fs');
const { chromium } = require(process.env.PW_CORE || 'playwright-core');
const fs = fs0;
// Usage: serve a static build (cd out && python3 -m http.server 4500), then: node scripts/mobile-audit.cjs [slug ...]
// Needs playwright-core and a Chromium (PW_CORE and CHROME env vars). Results: mobile-audit.jsonl in the cwd (resumable).
const ROOT = require('path').join(__dirname, '..');
const BASE = process.env.BASE || 'http://localhost:4500';
const all = [];
const toolsTs = fs.readFileSync(ROOT + '/src/lib/tools.ts', 'utf8');
for (const [, pack] of toolsTs.matchAll(/\{ pack: "([^"]+)", category: "([^"]+)"/g))
  for (const [, slug] of fs.readFileSync(`${ROOT}/src/lib/registry/${pack}.ts`, 'utf8').split('=')[1].matchAll(/"([a-z0-9-]+)"/g)) all.push([slug, pack]);
const pick = process.argv.slice(2);
const slugs = pick.length ? all.filter(([s]) => pick.includes(s)) : all;
const OUT = process.cwd() + '/mobile-audit.jsonl';
const done = new Set(fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l).slug) : []);
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  let ctx, p;
  const fresh = async () => {
    if (ctx) await ctx.close().catch(() => {});
    ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
    await ctx.route(/googletagmanager|mixpanel/, r => r.abort());
    p = await ctx.newPage();
  };
  await fresh();
  let i = 0;
  for (const [slug, pack] of slugs) {
    i++;
    if (done.has(slug)) continue;
    let rec = { slug, pack };
    try {
      await p.goto(`${BASE}/en/${slug}/`, { waitUntil: 'load', timeout: 30000 });
      await p.waitForTimeout(1200);
      rec = { ...rec, ...(await p.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const root = document.querySelector('main') || document.body;
        // Only the tool area: skip header/footer chrome, which is shared and audited separately.
        const head = root.querySelector('section.zen-hide');
        const scopes = [];
        for (let n = head && head.nextElementSibling; n && !n.classList.contains('zen-hide'); n = n.nextElementSibling) scopes.push(n);
        if (!scopes.length) scopes.push(root);
        const all = (q) => scopes.flatMap((s) => [...s.querySelectorAll(q)]);
        const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0; };
        const label = (el) => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40);
        const overflow = document.documentElement.scrollWidth - vw;
        // Elements sticking out of the viewport (not inside a horizontal scroller).
        const wide = [];
        for (const el of all('*')) {
          if (!vis(el)) continue;
          const r = el.getBoundingClientRect();
          if (r.right > vw + 1 || r.left < -1) {
            let a = el.parentElement, clipped = false;
            while (a && a !== document.body) { const o = getComputedStyle(a).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') { clipped = true; break; } a = a.parentElement; }
            if (!clipped) wide.push(`${el.tagName.toLowerCase()}.${(el.className && el.className.baseVal === undefined ? el.className : '').toString().split(' ').slice(0, 3).join('.')} ${Math.round(r.width)}px`);
          }
        }
        // Tap targets under 32px (WCAG 2.2 minimum is 24; we aim for 32+, 44 ideal). Inline text links excluded.
        const small = [];
        const sel = 'button, [role=button], [role=tab], [role=switch], [role=checkbox], [role=radio], [role=combobox], input:not([type=hidden]), select, textarea, a[href]';
        for (const el of all(sel)) {
          if (!vis(el)) continue;
          if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') continue;
          if (el.matches('input[type=file]')) continue;
          const r = el.getBoundingClientRect();
          // A checkbox/radio input is fine if its label is the real target.
          if (el.matches('input[type=checkbox],input[type=radio],[role=switch],[role=checkbox]') && el.closest('label')) { const lr = el.closest('label').getBoundingClientRect(); if (lr.height >= 32) continue; }
          if (Math.min(r.width, r.height) < 32) small.push(`${label(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
        }
        // Text smaller than 12px.
        const tiny = new Set();
        for (const sc of scopes) { const w = document.createTreeWalker(sc, NodeFilter.SHOW_TEXT);
        while (w.nextNode()) {
          const t = w.currentNode; if (!t.textContent.trim()) continue;
          const el = t.parentElement; if (!el || !vis(el)) continue;
          const fs = parseFloat(getComputedStyle(el).fontSize); if (fs < 12) tiny.add(`${t.textContent.trim().slice(0, 24)} ${fs}px`);
        } }
        return { overflow, wide: wide.slice(0, 8), wideN: wide.length, small: small.slice(0, 12), smallN: small.length, tiny: [...tiny].slice(0, 6), tinyN: tiny.size };
      })) };
    } catch (e) {
      rec.error = String(e.message).slice(0, 120);
      await fresh();
    }
    fs.appendFileSync(OUT, JSON.stringify(rec) + '\n');
    if (i % 25 === 0) { console.log(i, slug); await fresh(); }
  }
  await b.close();
  console.log('done');
})();
