// Nifkit feedback endpoint: POST /api/feedback (JSON) -> a message in a Slack channel.
// Runs behind the site's web server, bound to 127.0.0.1. No dependencies.
// Env: SLACK_BOT_TOKEN, SLACK_CHANNEL, PORT (default 8787), TURNSTILE_SECRET (optional).
// With TURNSTILE_SECRET set, every request must carry a Cloudflare Turnstile token (`turnstile` in the body) that
// passes siteverify, otherwise 403 {error:"turnstile"}. Unset: no check (forks, local dev).
// DRY_RUN=1 skips only the Slack post; the Turnstile check still runs, so Cloudflare's test secrets can be used.
import { createServer } from "node:http";

const PORT = Number(process.env.PORT || 8787);
const TOKEN = process.env.SLACK_BOT_TOKEN || "";
const CHANNEL = process.env.SLACK_CHANNEL || "";
const DRY = process.env.DRY_RUN === "1";
const TS_SECRET = process.env.TURNSTILE_SECRET || "";
const ORIGINS = new Set(["https://nifkit.com", "https://www.nifkit.com", "http://localhost:4400", "http://localhost:3000"]);
const KINDS = new Set(["idea", "bug", "praise", "other"]);
const LOCALE = /^[a-z]{2,3}$/;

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
  if (fb.email) ctx.push(esc(fb.email));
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
  if (req.method !== "POST" || !req.url?.startsWith("/api/feedback")) return send(res, 404, { ok: false });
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
    // Honeypot: real people never fill the hidden "website" field. Pretend it worked.
    if (b.website) return send(res, 200, { ok: true }, origin);
    const message = clean(b.message, 2000);
    if (message.length < 3) return send(res, 400, { ok: false, error: "message" }, origin);
    const email = clean(b.email, 200);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { ok: false, error: "email" }, origin);
    // Client IP: the first X-Forwarded-For entry, as set by the web server in front of this service. Behind a CDN
    // (Cloudflare) the web server must be configured to trust only the CDN's published IP ranges and rewrite this
    // header from them, so the first entry is the real visitor. CF-Connecting-IP is deliberately not read here:
    // anyone can send that header if a request reaches the origin without going through the CDN.
    const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
    if (limited(ip)) return send(res, 429, { ok: false, error: "rate" }, origin);
    if (TS_SECRET && !(await turnstileOk(b.turnstile, ip))) return send(res, 403, { ok: false, error: "turnstile" }, origin);
    let path = clean(b.path, 300);
    if (!path.startsWith("/")) path = "/";
    const fb = {
      message,
      email,
      path,
      kind: KINDS.has(b.kind) ? b.kind : "other",
      locale: LOCALE.test(String(b.locale ?? "")) ? b.locale : "en",
      tool: clean(b.tool, 120),
      slug: /^[a-z0-9-]{1,80}$/.test(String(b.slug ?? "")) ? b.slug : "",
      ua: clean(req.headers["user-agent"], 160),
    };
    try {
      const ok = await post(fb);
      send(res, ok ? 200 : 502, { ok }, origin);
    } catch (e) {
      console.error("post failed:", e.message);
      send(res, 502, { ok: false }, origin);
    }
  });
}).listen(PORT, "127.0.0.1", () =>
  console.log(`nifkit-feedback on 127.0.0.1:${PORT}${DRY ? " (dry run)" : ""}${TS_SECRET ? " (turnstile on)" : ""}`),
);
