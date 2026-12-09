// Toolbar popup (also the small "all tools for this text / image" window opened from the right-click menu).
// Works without site access: clicking the toolbar icon grants activeTab, which is enough to read this tab's
// address, type and selection and to fetch the open PDF or image for a hand-over.
const $ = (s) => document.querySelector(s);
const send = (msg) => chrome.runtime.sendMessage(msg);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const STAR = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>`;

const params = new URLSearchParams(location.search);
const isWindow = params.has("window");
if (isWindow) document.body.classList.add("window");

let tab = null;
let page = null; // { url, contentType, title, sel }
let prime = null; // { text } or { image } from the right-click menu
let data = { ctx: null, favs: [], recents: [] };
let rows = [];
let sel = 0;
let cat = null;

async function init() {
  if (isWindow) {
    const got = await chrome.storage.session.get("prime");
    prime = got.prime && Date.now() - got.prime.at < 60_000 ? got.prime : null;
    await chrome.storage.session.remove("prime");
  } else {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    page = { url: tab?.url || "" };
    try {
      const [r] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => ({ url: location.href, contentType: document.contentType, title: document.title, sel: String(getSelection() || "").slice(0, 100000) }),
      });
      if (r?.result) page = r.result;
    } catch {} // chrome:// pages, the Web Store, other extensions: no access, address only
  }
  data = (await send({ type: "nk:context", page: page || { url: "" } })) || data;
  renderCats();
  renderHome();
  footer();
}

// ---------------------------------------------------------------- lists
function rowHtml(t, i, tag) {
  const fav = data.favs.some((f) => f.slug === t.slug);
  return `<div class="row" data-i="${i}"><span class="ico">${esc((t.cat || "").slice(0, 3))}</span><span class="t"><div class="n">${esc(t.name)}</div><div class="d">${esc(t.desc)}</div></span>${tag ? `<span class="tag">${esc(tag)}</span>` : ""}<button class="fav${fav ? " on" : ""}" title="${fav ? "Remove from favourites" : "Add to favourites"}">${STAR}</button></div>`;
}

function renderList(sections, emptyHtml) {
  rows = [];
  let html = "";
  for (const s of sections) {
    if (!s.items.length) continue;
    html += `<div class="sec"><span>${esc(s.title)}</span>${s.badge ? `<em>${esc(s.badge)}</em>` : ""}</div>`;
    for (const it of s.items) {
      html += rowHtml(it.tool, rows.length, it.tag);
      rows.push(it);
    }
  }
  $("#list").innerHTML = html || emptyHtml || `<div class="empty"><b>No tools match</b>Try other words, like “compress pdf”, “json” or “qr”.</div>`;
  sel = 0;
  highlight();
}

function highlight() {
  document.querySelectorAll("#list .row").forEach((r) => r.classList.toggle("sel", Number(r.dataset.i) === sel));
  document.querySelector("#list .row.sel")?.scrollIntoView({ block: "nearest" });
}

async function renderHome() {
  const sections = [];
  const text = prime?.text ?? (page?.sel?.trim() || "");
  if (prime?.image) {
    const tools = await send({ type: "nk:category", cat: "image" });
    sections.push({ title: "For this image", badge: "from the page", items: tools.slice(0, 30).map((t) => ({ tool: t, fileUrl: prime.image, tag: "uses image" })) });
  }
  if (text) {
    const tools = await send({ type: "nk:text-tools", text });
    sections.push({ title: "For the selected text", badge: `${text.length.toLocaleString()} characters`, items: tools.map((t) => ({ tool: t, text, tag: "uses selection" })) });
  }
  const ctx = data.ctx;
  if (ctx) {
    const tag = { url: "uses this page", file: `uses this ${ctx.label}`, text: `uses this ${ctx.label}` };
    sections.push({ title: ctx.quiet ? "For this page" : `For this ${ctx.label}`, badge: ctx.quiet ? "" : "suggested", items: ctx.tools.map((t) => ({ tool: t.tool, input: t.input, tag: t.input ? tag[t.input] : "" })) });
  }
  sections.push({ title: "Favourites", items: data.favs.map((t) => ({ tool: t })) });
  sections.push({ title: "Recent", items: data.recents.filter((t) => !data.favs.some((f) => f.slug === t.slug)).map((t) => ({ tool: t })) });
  if (!data.favs.length && !data.recents.length) {
    const pop = await send({ type: "nk:popular", limit: 12 });
    sections.push({ title: "Popular", items: pop.map((t) => ({ tool: t })) });
  }
  renderList(sections);
}

async function renderCats() {
  const cats = await send({ type: "nk:categories" });
  $("#cats").innerHTML = cats.map((c) => `<button data-cat="${esc(c.id)}" title="${c.count} tools">${esc(c.name)}</button>`).join("");
  $("#cats").hidden = false;
}

$("#cats").addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  cat = cat === b.dataset.cat ? null : b.dataset.cat;
  document.querySelectorAll("#cats button").forEach((x) => x.classList.toggle("on", x.dataset.cat === cat));
  $("#q").value = "";
  if (!cat) return renderHome();
  const tools = await send({ type: "nk:category", cat });
  renderList([{ title: `${b.textContent} · ${tools.length} tools`, items: tools.map((t) => ({ tool: t })) }]);
});

let timer = 0;
$("#q").addEventListener("input", () => {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const q = $("#q").value.trim();
    if (cat) { cat = null; document.querySelectorAll("#cats button.on").forEach((x) => x.classList.remove("on")); }
    if (!q) return renderHome();
    const res = await send({ type: "nk:search", q, limit: 60 });
    if (q !== $("#q").value.trim()) return;
    renderList([{ title: `${res.length}${res.length === 60 ? "+" : ""} tools`, items: res.map((t) => ({ tool: t })) }]);
  }, 50);
});

$("#q").addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") { sel = Math.min(rows.length - 1, sel + 1); highlight(); e.preventDefault(); }
  else if (e.key === "ArrowUp") { sel = Math.max(0, sel - 1); highlight(); e.preventDefault(); }
  else if (e.key === "Enter" && rows[sel]) { run(rows[sel]); e.preventDefault(); }
});

$("#list").addEventListener("click", async (e) => {
  const row = e.target.closest(".row");
  if (!row) return;
  const it = rows[Number(row.dataset.i)];
  if (e.target.closest(".fav")) {
    const { favs = [] } = await chrome.storage.local.get({ favs: [] });
    const next = favs.includes(it.tool.slug) ? favs.filter((s) => s !== it.tool.slug) : [it.tool.slug, ...favs].slice(0, 60);
    await chrome.storage.local.set({ favs: next });
    data = (await send({ type: "nk:context", page: page || { url: "" } })) || data;
    const btn = row.querySelector(".fav");
    btn.classList.toggle("on", next.includes(it.tool.slug));
    return;
  }
  run(it);
});

// ---------------------------------------------------------------- open a tool
async function run(it) {
  const msg = { type: "nk:open", slug: it.tool.slug, tabId: tab?.id };
  if (it.text != null) msg.text = it.text;
  else if (it.fileUrl) msg.fileUrl = it.fileUrl;
  else if (it.input === "url") msg.text = page.url;
  else if (it.input === "file") msg.fileUrl = page.url;
  else if (it.input === "text") {
    try {
      const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => (document.body?.innerText || "").slice(0, 20_000_000) });
      msg.text = r?.result ?? "";
    } catch {
      msg.fileUrl = page.url;
    }
  }
  $("#list").style.opacity = ".5";
  const res = await send(msg);
  $("#list").style.opacity = "";
  if (res?.error) {
    note(res.error === "access"
      ? "Nifkit could not read this file. Allow Nifkit on all sites, then try again."
      : res.error === "too-large" ? "This file is too large to hand over. Download it and drop it into the tool."
      : "This site did not let Nifkit read the file. Download it and drop it into the tool.", res.error === "access");
    return;
  }
  window.close();
}

function note(text, withGrant) {
  const n = $("#note");
  n.innerHTML = `<span>${esc(text)}</span>${withGrant ? `<button class="btn primary" id="grant">Allow</button>` : ""}`;
  n.hidden = false;
  $("#grant")?.addEventListener("click", grant);
}

async function grant() {
  const ok = await chrome.permissions.request({ origins: ["<all_urls>"] });
  if (ok) { $("#note").hidden = true; footer(); }
}

// ---------------------------------------------------------------- footer
async function footer() {
  const s = await chrome.storage.sync.get({ floating: true, blockedSites: [] });
  const access = await send({ type: "nk:has-access" });
  let hostName = "";
  try { hostName = /^https?:/.test(page?.url) ? new URL(page.url).hostname : ""; } catch {}
  if (!access && !isWindow) {
    note("Show the Nifkit button and suggestions on PDFs, YouTube and images as you browse.", true);
  }
  if (access && s.floating && hostName) {
    $("#siteSwitch").hidden = false;
    $("#siteName").textContent = hostName.replace(/^www\./, "");
    $("#siteToggle").checked = !s.blockedSites.includes(hostName);
    $("#siteToggle").onchange = async (e) => {
      const list = new Set(s.blockedSites);
      e.target.checked ? list.delete(hostName) : list.add(hostName);
      s.blockedSites = [...list];
      await chrome.storage.sync.set({ blockedSites: s.blockedSites });
    };
  }
}

$("#settings").addEventListener("click", () => { chrome.runtime.openOptionsPage(); window.close(); });
init();
