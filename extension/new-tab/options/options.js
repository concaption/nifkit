import { DEFAULTS, LOCALES, getSettings, setSettings, toolUrl } from "../lib/settings.js";
import { CONTEXT_LABELS } from "../lib/context.js";

const $ = (s) => document.querySelector(s);
const ALL = { origins: ["<all_urls>"] };
const LANG = { en: "English", ar: "العربية", bho: "भोजपुरी", de: "Deutsch", es: "Español", fr: "Français", hi: "हिन्दी", ja: "日本語", kn: "ಕನ್ನಡ", ko: "한국어", mai: "मैथिली", pl: "Polski", pt: "Português", skr: "سرائیکی", ta: "தமிழ்", te: "తెలుగు", ur: "اردو", vi: "Tiếng Việt", zh: "中文" };
let S;

function flash() {
  const el = $("#saved");
  el.classList.add("show");
  clearTimeout(flash.t);
  flash.t = setTimeout(() => el.classList.remove("show"), 1200);
}
async function save(patch) {
  Object.assign(S, patch);
  await setSettings(patch);
  flash();
  sync();
}

function sync() {
  document.querySelectorAll("input[type=checkbox][data-k]").forEach((el) => (el.checked = !!S[el.dataset.k]));
  document.querySelectorAll(".seg[data-k]").forEach((seg) => seg.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.value === S[seg.dataset.k])));
  const range = $("input[type=range][data-k]");
  range.value = S.floatingY;
  $("#yval").textContent = S.floatingY;
  $("#locale").value = S.locale;
  $("#startLink").href = toolUrl(S, "settings", "#s-start");
  for (const el of document.querySelectorAll(".sub-opt")) {
    const parent = el.closest("section").id === "page" ? "floating" : "suggest";
    el.classList.toggle("dim", !S[parent]);
  }
  document.documentElement.dataset.theme = S.theme === "auto" ? "" : S.theme;
  if (S.theme === "auto") delete document.documentElement.dataset.theme;
  renderBlocked();
  renderContexts();
}

function renderBlocked() {
  const box = $("#blocked");
  box.innerHTML = S.blockedSites.length ? "" : `<span class="none">None</span>`;
  for (const h of S.blockedSites) {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.textContent = h;
    const x = document.createElement("button");
    x.textContent = "×";
    x.title = `Show Nifkit on ${h} again`;
    x.onclick = () => save({ blockedSites: S.blockedSites.filter((s) => s !== h) });
    chip.append(x);
    box.append(chip);
  }
}

function renderContexts() {
  const box = $("#contexts");
  if (!box.childElementCount) {
    for (const [k, label] of Object.entries(CONTEXT_LABELS)) {
      const l = document.createElement("label");
      l.innerHTML = `<input type="checkbox" data-ctx="${k}"><span></span>`;
      l.querySelector("span").textContent = label;
      l.querySelector("input").onchange = (e) => save({ contexts: { ...S.contexts, [k]: e.target.checked } });
      box.append(l);
    }
  }
  box.querySelectorAll("input").forEach((el) => (el.checked = S.contexts[el.dataset.ctx] !== false));
}

async function renderAccess() {
  const on = await chrome.permissions.contains(ALL);
  $("#grant").hidden = on;
  $("#revoke").hidden = !on;
  $("#accessText").textContent = on
    ? "On. The floating button, the buttons on images and videos and the page suggestions work on every site. Nifkit only reads a page when you open a tool with it."
    : "Off. Needed for the floating button, the buttons on images and videos, and suggestions while you browse. Without it, the toolbar popup, right-click menus and Alt+Shift+N still work on the tab you use them in.";
  const file = await chrome.extension.isAllowedFileSchemeAccess();
  $("#fileText").textContent = file
    ? "Allowed. Nifkit can hand PDFs and images you open from your computer to a tool."
    : "To hand PDFs you open from your computer to a tool, turn on “Allow access to file URLs” in the extension details.";
  $("#fileBtn").hidden = file;
}

async function renderShortcuts() {
  const cmds = await chrome.commands.getAll();
  const label = { _execute_action: "Open the Nifkit popup", "toggle-panel": "Search tools on the page" };
  $("#shortcuts").innerHTML = "";
  for (const c of cmds) {
    const d = document.createElement("div");
    const keys = c.shortcut ? c.shortcut.split("+").map((k) => `<kbd>${k}</kbd>`).join("+") : `<span style="color:var(--mut)">Not set</span>`;
    d.innerHTML = `<span></span><span>${keys}</span>`;
    d.firstChild.textContent = label[c.name] || c.description;
    $("#shortcuts").append(d);
  }
}

async function renderLists() {
  const { favs = [], recents = [] } = await chrome.storage.local.get({ favs: [], recents: [] });
  $("#listInfo").textContent = `${favs.length} favourite${favs.length === 1 ? "" : "s"}, ${recents.length} recent.`;
}

async function init() {
  S = await getSettings();
  $("#ver").textContent = chrome.runtime.getManifest().version;
  if (new URLSearchParams(location.search).has("welcome")) $("#welcome").hidden = false;
  $("#locale").innerHTML = `<option value="auto">Same as the browser</option>` + LOCALES.map((l) => `<option value="${l}">${LANG[l] || l}</option>`).join("");

  document.querySelectorAll("input[type=checkbox][data-k]").forEach((el) => (el.onchange = () => save({ [el.dataset.k]: el.checked })));
  document.querySelectorAll(".seg[data-k]").forEach((seg) => seg.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b) save({ [seg.dataset.k]: b.value });
  }));
  const range = $("input[type=range][data-k]");
  range.oninput = () => ($("#yval").textContent = range.value);
  range.onchange = () => save({ floatingY: Number(range.value) });
  $("#locale").onchange = (e) => save({ locale: e.target.value });

  $("#blockForm").onsubmit = (e) => {
    e.preventDefault();
    let h = $("#blockInput").value.trim().toLowerCase();
    try { h = new URL(h.includes("://") ? h : `https://${h}`).hostname; } catch { return; }
    if (h && !S.blockedSites.includes(h)) save({ blockedSites: [...S.blockedSites, h] });
    $("#blockInput").value = "";
  };

  $("#grant").onclick = async () => { await chrome.permissions.request(ALL); renderAccess(); };
  $("#revoke").onclick = async () => { await chrome.permissions.remove(ALL); renderAccess(); };
  $("#fileBtn").onclick = () => chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
  $("#shortcutLink").onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: "chrome://extensions/shortcuts" }); };
  $("#clearLists").onclick = async () => { await chrome.storage.local.set({ favs: [], recents: [] }); renderLists(); flash(); };
  $("#reset").onclick = async () => {
    await chrome.storage.sync.clear();
    S = structuredClone(DEFAULTS);
    await setSettings(S);
    sync();
    flash();
  };

  chrome.permissions.onAdded.addListener(renderAccess);
  chrome.permissions.onRemoved.addListener(renderAccess);
  chrome.storage.onChanged.addListener(async (c, area) => {
    if (area === "sync") { S = await getSettings(); sync(); }
    if (area === "local") renderLists();
  });
  sync();
  renderAccess();
  renderShortcuts();
  renderLists();
}
init();
