// Nifkit extension service worker: context menus, keyboard shortcuts, the in-page script registration,
// the toolbar badge and the hand-over of a page, file or text to a tool on nifkit.com.
//
// Hand-over: the input waits here under a one-time token; the tool page opens at
// nifkit.com/<locale>/<slug>/#nk=<token>&nkx=<extension id> and asks for it with chrome.runtime.sendMessage
// (allowed by "externally_connectable" for https://nifkit.com only). Nothing goes through a server and the
// input never lands in the address bar or history.
import { loadIndex, search } from "./lib/search.js";
import { pageContext, resolveContext, textKinds } from "./lib/context.js";
import { getSettings, toolUrl, pushRecent, getLists } from "./lib/settings.js";

const ALL_SITES = { origins: ["<all_urls>"] };
const SCRIPT_ID = "nifkit-page";

// ---------------------------------------------------------------- in-page script registration
async function syncContentScript() {
  const s = await getSettings();
  const granted = await chrome.permissions.contains(ALL_SITES);
  const want = granted && (s.floating || s.imageButtons || s.videoButtons || s.suggest);
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
  if (want && !existing.length) {
    await chrome.scripting.registerContentScripts([{
      id: SCRIPT_ID, js: ["content/content.js"], matches: ["<all_urls>"],
      excludeMatches: ["https://nifkit.com/*", "https://*.nifkit.com/*"], runAt: "document_idle", allFrames: false,
    }]);
  } else if (!want && existing.length) {
    await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
  }
}

// ---------------------------------------------------------------- context menus
const IMAGE_TOOLS = [["image-compressor", "Compress image"], ["image-resizer", "Resize image"], ["image-converter", "Convert image format"],
  ["image-crop", "Crop image"], ["image-to-text", "Extract text (OCR)"], ["image-palette", "Get colour palette"], ["image-upscaler", "Upscale image"], ["image-metadata", "View image metadata"]];
const TEXT_TOOLS = [["word-counter", "Count words"], ["case-converter", "Change case"], ["text-summarizer", "Summarize"], ["ai-translator", "Translate"],
  ["qr-code-generator", "Make a QR code"], ["json-formatter", "Format as JSON"], ["text-cleaner", "Clean up text"]];
const PDF_LINK_TOOLS = [["pdf-editor", "Edit this PDF"], ["pdf-compress", "Compress this PDF"], ["pdf-to-word", "Convert this PDF to Word"], ["pdf-to-text", "Get text from this PDF"]];

async function buildMenus() {
  await chrome.contextMenus.removeAll();
  const s = await getSettings();
  chrome.contextMenus.create({ id: "nk:action:options", title: "Nifkit settings", contexts: ["action"] });
  chrome.contextMenus.create({ id: "nk:action:site", title: "Open nifkit.com", contexts: ["action"] });
  if (!s.contextMenus) return;
  const idx = await loadIndex();
  const has = (slug) => idx.bySlug.has(slug);
  const root = (id, title, contexts, extra = {}) => chrome.contextMenus.create({ id, title, contexts, ...extra });
  const item = (parentId, id, title, contexts, extra = {}) => chrome.contextMenus.create({ parentId, id, title, contexts, ...extra });

  root("nk:sel", "Nifkit: “%s”", ["selection"]);
  for (const [slug, t] of TEXT_TOOLS) if (has(slug)) item("nk:sel", `nk:sel:${slug}`, t, ["selection"]);
  item("nk:sel", "nk:sel-sep", "", ["selection"], { type: "separator" });
  item("nk:sel", "nk:sel:*", "All tools for this text…", ["selection"]);

  root("nk:img", "Nifkit image tools", ["image"]);
  for (const [slug, t] of IMAGE_TOOLS) if (has(slug)) item("nk:img", `nk:img:${slug}`, t, ["image"]);
  item("nk:img", "nk:img-sep", "", ["image"], { type: "separator" });
  item("nk:img", "nk:img:*", "All image tools…", ["image"]);

  const pdfLinks = ["*://*/*.pdf", "*://*/*.pdf?*", "*://*/*.PDF", "file:///*.pdf"];
  root("nk:pdf", "Nifkit PDF tools", ["link"], { targetUrlPatterns: pdfLinks });
  for (const [slug, t] of PDF_LINK_TOOLS) if (has(slug)) item("nk:pdf", `nk:pdf:${slug}`, t, ["link"], { targetUrlPatterns: pdfLinks });

  root("nk:link", "Nifkit: this link", ["link"]);
  for (const [slug, t] of [["qr-code-generator", "QR code for this link"], ["url-cleaner", "Remove tracking from this link"], ["url-parser", "Break down this link"]])
    if (has(slug)) item("nk:link", `nk:link:${slug}`, t, ["link"]);

  root("nk:page", "Nifkit", ["page", "frame"]);
  item("nk:page", "nk:page:panel", "Search all tools…", ["page", "frame"]);
  if (has("qr-code-generator")) item("nk:page", "nk:page:qr-code-generator", "QR code for this page", ["page", "frame"]);
  item("nk:page", "nk:page:hide", "Hide the Nifkit button on this site", ["page", "frame"]);
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const [, group, slug] = String(info.menuItemId).split(":");
  if (group === "action") return slug === "options" ? chrome.runtime.openOptionsPage() : chrome.tabs.create({ url: toolUrl(await getSettings(), "") });
  if (group === "sel") {
    if (slug === "*") return openPicker({ text: info.selectionText });
    return openTool({ slug, text: info.selectionText, tab });
  }
  if (group === "img" && slug === "*") return openPicker({ image: info.srcUrl });
  if (group === "img") return openTool({ slug, fileUrl: info.srcUrl, tab, fallbackText: info.srcUrl });
  if (group === "pdf") return openTool({ slug, fileUrl: info.linkUrl, tab });
  if (group === "link") return openTool({ slug, text: info.linkUrl, tab });
  if (group === "page") {
    if (slug === "panel") return togglePanel(tab);
    if (slug === "hide") {
      const host = hostOf(info.pageUrl);
      const s = await getSettings();
      if (host && !s.blockedSites.includes(host)) await chrome.storage.sync.set({ blockedSites: [...s.blockedSites, host] });
      return;
    }
    return openTool({ slug, text: info.pageUrl, tab });
  }
});

const hostOf = (u) => { try { return new URL(u).hostname; } catch { return ""; } };

/** Small window with the popup UI, primed with a selection or an image. */
async function openPicker(prime) {
  await chrome.storage.session.set({ prime: { ...prime, at: Date.now() } });
  chrome.windows.create({ url: chrome.runtime.getURL("popup/popup.html?window=1"), type: "popup", width: 420, height: 640 });
}

// ---------------------------------------------------------------- panel toggle (shortcut / menu)
async function togglePanel(tab) {
  if (!tab?.id) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type: "nk:toggle-panel" });
  } catch {
    // No in-page script (site access not granted, or a page that loaded before it was): inject it now. The
    // shortcut and the menu click grant activeTab, so this works without the all-sites permission.
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content/content.js"] });
      await chrome.tabs.sendMessage(tab.id, { type: "nk:toggle-panel", force: true });
    } catch {
      chrome.action.openPopup?.().catch(() => {});
    }
  }
}

chrome.commands.onCommand.addListener(async (cmd, tab) => {
  tab = tab || (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (cmd === "toggle-panel") togglePanel(tab);
});

// ---------------------------------------------------------------- hand-over
const PENDING = new Map(); // token -> { text } | { name, type, size, parts: string[] }
const PART = 4 * 1024 * 1024; // base64 characters per message
const MAX_BYTES = 200 * 1024 * 1024;

const token = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function nameFor(url, type) {
  let name = "";
  try { name = decodeURIComponent(new URL(url).pathname.split("/").pop() || ""); } catch {}
  name = name.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 120);
  const ext = { "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "image/svg+xml": "svg", "image/avif": "avif", "application/json": "json" }[type];
  if (!name) name = `file.${ext || "bin"}`;
  else if (ext && !/\.[a-z0-9]{2,5}$/i.test(name)) name += `.${ext}`;
  return name;
}

async function fetchFile(url) {
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  if (buf.byteLength > MAX_BYTES) throw new Error("too-large");
  const type = (res.headers.get("content-type") || "").split(";")[0].trim();
  if (type === "text/html" && !/\.html?($|[?#])/i.test(url)) throw new Error("HTTP html");
  return { buf, type };
}

async function fetchInTab(tabId, url) {
  try {
    const [r] = await chrome.scripting.executeScript({
      target: { tabId },
      args: [url, MAX_BYTES],
      func: async (u, max) => {
        const res = await fetch(u, { credentials: "include" });
        if (!res.ok) return null;
        const blob = await res.blob();
        if (blob.size > max) return null;
        const b64 = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(",")[1] || ""); fr.readAsDataURL(blob); });
        return { type: blob.type, size: blob.size, b64 };
      },
    });
    return r?.result || null;
  } catch {
    return null;
  }
}

function stash(entry) {
  const t = token();
  PENDING.set(t, { ...entry, at: Date.now() });
  setTimeout(() => PENDING.delete(t), 5 * 60_000);
  return t;
}

/**
 * Open a tool with an input. One of:
 *  text      — handed over as text (selection, page address, JSON body)
 *  fileUrl   — fetched here and handed over as a file (a PDF, an image)
 *  fileData  — { name, type, b64 } already read by the page (data: / blob: images)
 * Returns { ok, error? }. If a file cannot be fetched the tool still opens, empty.
 */
async function openTool({ slug, text, fileUrl, fileData, tab, fallbackText }) {
  const s = await getSettings();
  let t = null;
  let error = null;
  if (fileData) t = stash({ name: fileData.name, type: fileData.type, size: fileData.size, parts: chunk(fileData.b64) });
  else if (fileUrl) {
    if (fileUrl.startsWith("data:")) {
      const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(fileUrl);
      if (m) {
        const type = m[1] || "application/octet-stream";
        const b64 = m[2] ? m[3] : btoa(unescape(encodeURIComponent(decodeURIComponent(m[3]))));
        t = stash({ name: nameFor("", type), type, size: Math.floor(b64.length * 0.75), parts: chunk(b64) });
      }
    } else {
      try {
        const { buf, type } = await fetchFile(fileUrl);
        t = stash({ name: nameFor(fileUrl, type), type, size: buf.byteLength, parts: chunk(toBase64(buf)) });
      } catch (e) {
        // Bot protection or cookies can block our own request; the tab itself can usually read it (same origin).
        const viaTab = e.message !== "too-large" && tab?.id ? await fetchInTab(tab.id, fileUrl) : null;
        if (viaTab) {
          t = stash({ name: nameFor(fileUrl, viaTab.type), type: viaTab.type, size: viaTab.size, parts: chunk(viaTab.b64) });
        } else {
        error = e.message === "too-large" ? "too-large" : (await chrome.permissions.contains(ALL_SITES)) ? "fetch" : "access";
        if (fallbackText) t = stash({ text: fallbackText });
        }
      }
    }
  } else if (text != null) t = stash({ text: String(text).slice(0, 20_000_000) });

  const url = toolUrl(s, slug, t ? `#nk=${t}&nkx=${chrome.runtime.id}` : "");
  if (s.openIn === "current" && tab?.id) await chrome.tabs.update(tab.id, { url });
  else if (s.openIn === "window") await chrome.windows.create({ url });
  else await chrome.tabs.create({ url, ...(tab?.id ? { index: tab.index + 1, openerTabId: tab.id, windowId: tab.windowId } : {}) });
  pushRecent(slug);
  return { ok: !error, error };
}

function chunk(b64) {
  const parts = [];
  for (let i = 0; i < b64.length; i += PART) parts.push(b64.slice(i, i + PART));
  return parts.length ? parts : [""];
}

chrome.runtime.onMessageExternal.addListener((msg, sender, reply) => {
  const origin = sender.origin || (sender.url ? new URL(sender.url).origin : "");
  if (origin !== "https://nifkit.com" || msg?.type !== "nifkit:take") return;
  const p = PENDING.get(msg.token);
  if (!p) return reply({ ok: false });
  if (p.text != null) {
    PENDING.delete(msg.token);
    return reply({ ok: true, text: p.text });
  }
  const part = Number(msg.part) || 0;
  reply({ ok: true, name: p.name, type: p.type, size: p.size, parts: p.parts.length, part, data: p.parts[part] });
  if (part >= p.parts.length - 1) PENDING.delete(msg.token);
});

// ---------------------------------------------------------------- messages from the popup and the page
async function contextFor(page) {
  const [s, idx, lists] = await Promise.all([getSettings(), loadIndex(), getLists()]);
  const ctx = s.suggest ? resolveContext(pageContext(page, s), idx) : null;
  const pick = (arr) => arr.map((slug) => idx.bySlug.get(slug)).filter(Boolean);
  return { ctx, favs: pick(lists.favs), recents: pick(lists.recents) };
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    switch (msg?.type) {
      case "nk:search": {
        const idx = await loadIndex();
        return search(idx, msg.q, msg.limit || 40);
      }
      case "nk:tools": {
        const idx = await loadIndex();
        return (msg.slugs || []).map((x) => idx.bySlug.get(x)).filter(Boolean);
      }
      case "nk:categories": {
        const idx = await loadIndex();
        const count = {};
        for (const t of idx.tools) count[t.cat] = (count[t.cat] || 0) + 1;
        return Object.entries(idx.categories).map(([id, name]) => ({ id, name, count: count[id] || 0 })).filter((c) => c.count);
      }
      case "nk:category": {
        const idx = await loadIndex();
        return idx.tools.filter((t) => t.cat === msg.cat);
      }
      case "nk:popular": {
        const idx = await loadIndex();
        return idx.tools.slice(0, msg.limit || 12);
      }
      case "nk:text-tools": {
        const idx = await loadIndex();
        return textKinds(msg.text || "").map((x) => idx.bySlug.get(x)).filter(Boolean);
      }
      case "nk:context": {
        const out = await contextFor(msg.page);
        if (sender.tab?.id) setBadge(sender.tab.id, out.ctx);
        return out;
      }
      case "nk:open":
        return openTool({ ...msg, tab: msg.tabId ? await chrome.tabs.get(msg.tabId).catch(() => sender.tab) : sender.tab });
      case "nk:options":
        return chrome.runtime.openOptionsPage();
      case "nk:has-access":
        return chrome.permissions.contains(ALL_SITES);
      default:
        return undefined;
    }
  })().then(reply, (e) => reply({ ok: false, error: String(e?.message || e) }));
  return true;
});

// ---------------------------------------------------------------- toolbar badge
async function setBadge(tabId, ctx) {
  const s = await getSettings();
  const show = s.badge && ctx && !ctx.quiet;
  await chrome.action.setBadgeText({ tabId, text: show ? ({ pdf: "PDF", youtube: "YT", image: "IMG", json: "{}" }[ctx.kind] || String(ctx.tools.length)) : "" }).catch(() => {});
  if (show) await chrome.action.setBadgeBackgroundColor({ tabId, color: "#ea580c" }).catch(() => {});
  await chrome.action.setTitle({ tabId, title: show ? `Nifkit: ${ctx.tools.length} tools for this ${ctx.label}` : "Nifkit tools" }).catch(() => {});
}

// Badge from the URL alone, for tabs we can see (all-sites access) even before the page script reports.
chrome.tabs.onUpdated.addListener(async (tabId, change, tab) => {
  if (change.status !== "complete" || !tab.url) return;
  const { ctx } = await contextFor({ url: tab.url });
  setBadge(tabId, ctx);
});

// ---------------------------------------------------------------- lifecycle
chrome.runtime.onInstalled.addListener(async (d) => {
  await buildMenus();
  await syncContentScript();
  if (d.reason === "install" || (d.reason === "update" && Number((d.previousVersion || "1").split(".")[0]) < 2))
    chrome.tabs.create({ url: chrome.runtime.getURL("options/options.html?welcome=1") });
});
chrome.runtime.onStartup.addListener(() => { buildMenus(); syncContentScript(); });
chrome.permissions.onAdded.addListener(syncContentScript);
chrome.permissions.onRemoved.addListener(syncContentScript);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync") return;
  if ("contextMenus" in changes) buildMenus();
  if (["floating", "imageButtons", "videoButtons", "suggest"].some((k) => k in changes)) syncContentScript();
});
