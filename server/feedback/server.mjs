// Nifkit feedback endpoint: POST /api/feedback (JSON) -> a row in SQLite and a message in a Slack channel.
// Tool visit counter: POST /api/feedback/use {slug, locale} adds one and answers {total}; GET /api/feedback/use?tool=slug only reads.
// The counter keeps a number per tool, language and day. It never stores who visited.
// Runs behind the site's web server, bound to 127.0.0.1. No dependencies.
// Env: DATA_DIR or systemd's STATE_DIRECTORY (folder of nifkit.db; unset = in memory only), SITE_DIR (the published
// site, used to accept only real tools; unset = any well-formed slug), SLACK_BOT_TOKEN, SLACK_CHANNEL, PORT (default 8787), TURNSTILE_SECRET (optional).
// With TURNSTILE_SECRET set, every request must carry a Cloudflare Turnstile token (`turnstile` in the body) that
// passes siteverify, otherwise 403 {error:"turnstile"}. Unset: no check (forks, local dev).
// DRY_RUN=1 skips only the Slack post; the Turnstile check still runs, so Cloudflare's test secrets can be used.
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const PORT = Number(process.env.PORT || 8787);
const TOKEN = process.env.SLACK_BOT_TOKEN || "";
const CHANNEL = process.env.SLACK_CHANNEL || "";
const DRY = process.env.DRY_RUN === "1";
const TS_SECRET = process.env.TURNSTILE_SECRET || "";
const ORIGINS = new Set(["https://nifkit.com", "https://www.nifkit.com", "http://localhost:4400", "http://localhost:3000"]);
const KINDS = new Set(["idea", "bug", "praise", "other"]);
const LOCALE = /^[a-z]{2,3}$/;

const SLUG = /^[a-z0-9-]{1,80}$/;
const DATA = process.env.DATA_DIR || process.env.STATE_DIRECTORY || "";
const SITE_DIR = process.env.SITE_DIR || "";

const db = new DatabaseSync(DATA ? join(DATA, "nifkit.db") : ":memory:");
db.exec(`PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;
CREATE TABLE IF NOT EXISTS feedback (id INTEGER PRIMARY KEY, created TEXT NOT NULL, kind TEXT NOT NULL, slug TEXT NOT NULL,
  path TEXT NOT NULL, locale TEXT NOT NULL, message TEXT NOT NULL, ua TEXT NOT NULL, slack INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS visits (day TEXT NOT NULL, slug TEXT NOT NULL, locale TEXT NOT NULL, n INTEGER NOT NULL,
  PRIMARY KEY (slug, day, locale)) WITHOUT ROWID;`);
const addFeedback = db.prepare("INSERT INTO feedback (created, kind, slug, path, locale, message, ua) VALUES (?, ?, ?, ?, ?, ?, ?)");
const markSlack = db.prepare("UPDATE feedback SET slack = 1 WHERE id = ?");
const addVisit = db.prepare("INSERT INTO visits VALUES (?, ?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1");
const sumVisits = db.prepare("SELECT COALESCE(SUM(n), 0) AS n FROM visits WHERE slug = ?");

// Only real tools can be counted, so nobody can fill the table with made-up names.
const known = new Set();
function isTool(slug) {
  if (!SLUG.test(slug)) return false;
  if (!SITE_DIR || known.has(slug)) return true;
  if (!existsSync(join(SITE_DIR, "en", slug, "index.html"))) return false;
  known.add(slug);
  return true;
}
// The same address counts once per tool in 30 minutes, and at most 120 tools an hour. Memory only, never written down.
const seen = new Map();
const perIp = new Map();
function countable(ip, slug) {
  const now = Date.now();
  const key = `${ip} ${slug}`;
  if (now - (seen.get(key) ?? 0) < 1_800_000 || (perIp.get(ip) ?? 0) >= 120 || seen.size > 200_000) return false;
  seen.set(key, now);
  perIp.set(ip, (perIp.get(ip) ?? 0) + 1);
  return true;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, t] of seen) if (now - t > 1_800_000) seen.delete(k);
}, 300_000).unref();
setInterval(() => perIp.clear(), 3_600_000).unref();

const clientIp = (req) => String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();

// Rate limits: 5 per IP per 10 minutes, 300 a day overall.
const hits = new Map();
let day = { start: Date.now(), n: 0 };
function limited(ip) {
  const now = Date.now();
  if (now - day.start > 86_400_000) day = { start: now, n: 0 };
  if (day.n >= 300) return true;
  const list = (hits.get(ip) || []).filter((t) => now - t < 600_000);
  if (list.length >= 5) return true;
  list.push(now);
  hits.set(ip, list);
  day.n++;
  return false;
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, list] of hits) if (!list.some((t) => now - t < 600_000)) hits.delete(ip);
}, 600_000).unref();

const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, n);
// Stop Slack from turning user text into pings or links.
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function send(res, status, body, origin) {
  const h = { "Content-Type": "application/json", "Cache-Control": "no-store" };
  if (origin && ORIGINS.has(origin)) Object.assign(h, { "Access-Control-Allow-Origin": origin, Vary: "Origin" });
  res.writeHead(status, h);
  res.end(JSON.stringify(body));
}

async function post(fb) {
  const kindLabel = { idea: "Idea", bug: "Bug", praise: "Praise", other: "Feedback" }[fb.kind];
  // The tool name arrives translated, so the slug keeps it identifiable: "Merge PDF [merge-pdf] (ur)".
  const where = fb.slug ? `${fb.tool || fb.slug} [${fb.slug}] (${fb.locale})` : `${fb.path} (${fb.locale})`;
  const quoted = esc(fb.message).split("\n").map((l) => "> " + l).join("\n");
  const ctx = [`<https://nifkit.com${encodeURI(fb.path)}|${esc(where)}>`];
  if (fb.ua) ctx.push(esc(fb.ua));
  const payload = {
    channel: CHANNEL,
    text: `${kindLabel} on Nifkit: ${esc(fb.message.slice(0, 140))}`,
    unfurl_links: false,
    unfurl_media: false,
    blocks: [
      { type: "section", text: { type: "mrkdwn", text: `*${kindLabel}* on ${esc(where)}\n${quoted}` } },
      { type: "context", elements: [{ type: "mrkdwn", text: ctx.join("  ·  ") }] },
    ],
  };
  if (DRY) return console.log("[dry run]", JSON.stringify(payload)), true;
  const r = await fetch("https://slack.com/api/chat.postMessage", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8", Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify(payload),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) console.error("slack error:", j.error);
  return !!j.ok;
}

// Cloudflare Turnstile server-side check. Fails closed: network errors and timeouts count as a failed check.
async function turnstileOk(token, ip) {
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  const form = new URLSearchParams({ secret: TS_SECRET, response: token });
  if (ip) form.set("remoteip", ip);
  try {
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(8000),
    });
    const j = await r.json();
    if (!j.success) console.error("turnstile failed:", (j["error-codes"] || []).join(",") || "unknown");
    return j.success === true;
  } catch (e) {
    console.error("turnstile error:", e.message);
    return false;
  }
}

createServer((req, res) => {
  const origin = req.headers.origin;
  if (req.method === "OPTIONS") {
    res.writeHead(204, ORIGINS.has(origin) ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" } : {});
    return res.end();
  }
  if (req.method === "GET" && req.url === "/api/feedback/health") return send(res, 200, { ok: true });
  const url = new URL(req.url || "/", "http://x");
  const use = url.pathname === "/api/feedback/use";
  if (req.method === "GET" && use) {
    const slug = url.searchParams.get("tool") || "";
    return isTool(slug) ? send(res, 200, { total: sumVisits.get(slug).n }, origin) : send(res, 404, { ok: false }, origin);
  }
  if (req.method !== "POST" || !(use || url.pathname === "/api/feedback" || url.pathname === "/api/feedback/")) return send(res, 404, { ok: false });
  if (origin && !ORIGINS.has(origin)) return send(res, 403, { ok: false, error: "origin" });
  // A request with no Origin header (curl, scripts) is let through to the checks below. When Turnstile is on it
  // must still pass the Turnstile check like every other request, so it cannot skip the spam check.

  let raw = "";
  let tooBig = false;
  req.on("data", (c) => {
    raw += c;
    if (raw.length > 8192) {
      tooBig = true;
      req.destroy();
    }
  });
  req.on("end", async () => {
    if (tooBig) return;
    let b;
    try {
      b = JSON.parse(raw);
    } catch {
      return send(res, 400, { ok: false, error: "json" }, origin);
    }
    if (!b || typeof b !== "object") return send(res, 400, { ok: false, error: "json" }, origin);
    if (use) {
      const slug = String(b.slug ?? "");
      if (!origin || !isTool(slug)) return send(res, 400, { ok: false }, origin);
      const bot = /bot|crawl|spider|slurp|headless|preview/i.test(String(req.headers["user-agent"] || ""));
      if (!bot && countable(clientIp(req), slug)) addVisit.run(new Date().toISOString().slice(0, 10), slug, LOCALE.test(String(b.locale ?? "")) ? b.locale : "en");
      return send(res, 200, { total: sumVisits.get(slug).n }, origin);
    }
    // Honeypot: real people never fill the hidden "website" field. Pretend it worked.
    if (b.website) return send(res, 200, { ok: true }, origin);
    const message = clean(b.message, 2000);
    if (message.length < 3) return send(res, 400, { ok: false, error: "message" }, origin);
    // Client IP: the first X-Forwarded-For entry, as set by the web server in front of this service. Behind a CDN
    // (Cloudflare) the web server must be configured to trust only the CDN's published IP ranges and rewrite this
    // header from them, so the first entry is the real visitor. CF-Connecting-IP is deliberately not read here:
    // anyone can send that header if a request reaches the origin without going through the CDN.
    const ip = clientIp(req);
    if (limited(ip)) return send(res, 429, { ok: false, error: "rate" }, origin);
    if (TS_SECRET && !(await turnstileOk(b.turnstile, ip))) return send(res, 403, { ok: false, error: "turnstile" }, origin);
    let path = clean(b.path, 300);
    if (!path.startsWith("/")) path = "/";
    const fb = {
      message,
      path,
      kind: KINDS.has(b.kind) ? b.kind : "other",
      locale: LOCALE.test(String(b.locale ?? "")) ? b.locale : "en",
      tool: clean(b.tool, 120),
      slug: SLUG.test(String(b.slug ?? "")) ? b.slug : "",
      ua: clean(req.headers["user-agent"], 160),
    };
    // Saved first: a message counts as received even when Slack is down.
    let id = 0;
    try {
      id = Number(addFeedback.run(new Date().toISOString(), fb.kind, fb.slug, fb.path, fb.locale, fb.message, fb.ua).lastInsertRowid);
    } catch (e) {
      console.error("save failed:", e.message);
    }
    const posted = await post(fb).catch((e) => (console.error("post failed:", e.message), false));
    if (posted && id) markSlack.run(id);
    const ok = posted || id > 0;
    send(res, ok ? 200 : 502, { ok }, origin);
  });
}).listen(PORT, "127.0.0.1", () =>
  console.log(`nifkit-feedback on 127.0.0.1:${PORT}${DRY ? " (dry run)" : ""}${TS_SECRET ? " (turnstile on)" : ""}`),
);
