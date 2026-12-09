// Nifkit in-page script: the floating button and search panel, the "for this page" pill, and hover buttons on
// large images and YouTube players. Everything lives in one closed shadow root so page CSS cannot touch it and
// it cannot touch the page. Search, suggestions and opening tools are done by the service worker.
(() => {
  if (window.__nifkit) return;
  window.__nifkit = true;
  if (window.top !== window) return;

  const DEFAULTS = {
    theme: "auto", floating: true, floatingSide: "right", floatingY: 70, floatingCompact: false,
    suggest: true, suggestPill: true, imageButtons: true, videoButtons: true, blockedSites: [],
  };
  let S = { ...DEFAULTS };
  let forced = false; // opened by the shortcut on a blocked site or without site access
  let ctxData = null;
  const send = (msg) => chrome.runtime.sendMessage(msg).catch(() => null);

  const MARK = `<svg viewBox="3 3 42 42" aria-hidden="true"><path class="ink" d="M9 7h5a4 4 0 0 1 4 4v26a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V11a4 4 0 0 1 4-4Z"/><path class="brand" d="M20.5 7H29A14 14 0 0 1 43 21H20.5Z"/><path class="ink" d="M34 23.5h5a4 4 0 0 1 4 4v9.5a4 4 0 0 1-4 4h-5a4 4 0 0 1-4-4v-9.5a4 4 0 0 1 4-4Z"/></svg>`;
  const STAR = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>`;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  // ------------------------------------------------------------------ DOM
  const host = document.createElement("nifkit-root");
  host.style.cssText = "all:initial;position:fixed;inset:0 auto auto 0;width:0;height:0;z-index:2147483647;";
  const root = host.attachShadow({ mode: "closed" });
  root.innerHTML = `<style>
    :host{--bg:#fff;--fg:#0a0a0a;--mut:#6b6b6b;--line:rgba(0,0,0,.1);--hov:rgba(0,0,0,.05);--brand:#ea580c;--brand-ink:#9a3412;--brand-soft:#fde4d3;--shadow:0 12px 40px -8px rgba(0,0,0,.28),0 0 0 1px rgba(0,0,0,.08)}
    .dark{--bg:#161616;--fg:#f4f4f4;--mut:#9a9a9a;--line:rgba(255,255,255,.12);--hov:rgba(255,255,255,.07);--brand-ink:#fdba8c;--brand-soft:rgba(234,88,12,.18);--shadow:0 12px 40px -8px rgba(0,0,0,.7),0 0 0 1px rgba(255,255,255,.1)}
    *{box-sizing:border-box;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:normal;line-height:1.35}
    svg .ink{fill:var(--fg)} svg .brand{fill:var(--brand)}
    button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;margin:0;padding:0}
    .fab{position:fixed;width:44px;height:44px;border-radius:14px;background:var(--bg);box-shadow:var(--shadow);display:grid;place-items:center;transition:transform .18s cubic-bezier(.2,.8,.2,1),opacity .18s;touch-action:none;user-select:none}
    .fab svg{width:24px;height:24px}
    .fab:hover{transform:scale(1.06)} .fab:active{transform:scale(.96)}
    .fab.compact.right:not(:hover):not(.open){transform:translateX(26px);opacity:.75}
    .fab.compact.left:not(:hover):not(.open){transform:translateX(-26px);opacity:.75}
    .fab .dot{position:absolute;top:-3px;right:-3px;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:var(--brand);color:#fff;font-size:10px;font-weight:700;display:none;place-items:center;border:2px solid var(--bg)}
    .fab.has-ctx .dot{display:grid}
    .fab .x{position:absolute;top:-7px;left:-7px;width:18px;height:18px;border-radius:9px;background:var(--bg);box-shadow:0 0 0 1px var(--line);font-size:12px;color:var(--mut);display:none;place-items:center}
    .fab:hover .x{display:grid}
    .pill{position:fixed;height:36px;padding:0 14px 0 12px;border-radius:18px;background:var(--brand);color:#fff;font-size:13px;font-weight:600;display:flex;align-items:center;gap:8px;box-shadow:0 8px 24px -6px rgba(234,88,12,.55);opacity:0;pointer-events:none;transition:opacity .25s,transform .25s cubic-bezier(.2,.8,.2,1);white-space:nowrap}
    .pill.show{opacity:1;pointer-events:auto}
    .pill.right{transform:translateX(8px)} .pill.left{transform:translateX(-8px)} .pill.show{transform:none}
    .pill .close{opacity:.8;font-size:15px;padding-left:4px}
    .panel{position:fixed;width:380px;max-width:calc(100vw - 24px);height:min(560px,calc(100vh - 24px));background:var(--bg);color:var(--fg);border-radius:16px;box-shadow:var(--shadow);display:none;flex-direction:column;overflow:hidden;font-size:14px}
    .panel.open{display:flex;animation:pop .16s cubic-bezier(.2,.8,.2,1)}
    @keyframes pop{from{opacity:0;transform:translateY(6px) scale(.98)}}
    .head{display:flex;align-items:center;gap:8px;padding:10px 10px 8px 14px;border-bottom:1px solid var(--line)}
    .head svg{width:20px;height:20px;flex:none}
    .head input{flex:1;border:0;outline:0;background:none;color:var(--fg);font-size:15px;padding:6px 0;min-width:0}
    .head input::placeholder{color:var(--mut)}
    .iconbtn{width:30px;height:30px;border-radius:8px;display:grid;place-items:center;color:var(--mut);font-size:16px}
    .iconbtn:hover{background:var(--hov);color:var(--fg)}
    .body{flex:1;overflow:auto;padding:6px 6px 10px;overscroll-behavior:contain}
    .sec{font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;color:var(--mut);padding:10px 8px 4px;display:flex;justify-content:space-between}
    .sec em{font-style:normal;text-transform:none;letter-spacing:0;color:var(--brand-ink);background:var(--brand-soft);padding:1px 7px;border-radius:6px}
    .row{display:flex;align-items:center;gap:10px;padding:8px;border-radius:10px;cursor:pointer;position:relative}
    .row:hover,.row.sel{background:var(--hov)}
    .row .t{flex:1;min-width:0}
    .row .n{font-weight:600;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .row .d{font-size:12px;color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .row .tag{font-size:10.5px;font-weight:600;color:var(--brand-ink);background:var(--brand-soft);padding:2px 6px;border-radius:6px;flex:none}
    .row .fav{width:26px;height:26px;border-radius:7px;display:grid;place-items:center;opacity:0;flex:none}
    .row:hover .fav,.row .fav.on{opacity:1}
    .row .fav svg{width:15px;height:15px;fill:none;stroke:var(--mut);stroke-width:1.8}
    .row .fav.on svg{fill:var(--brand);stroke:var(--brand)}
    .row .fav:hover{background:var(--line)}
    .ico{width:30px;height:30px;border-radius:9px;background:var(--brand-soft);color:var(--brand-ink);display:grid;place-items:center;font-size:11px;font-weight:700;flex:none;text-transform:uppercase}
    .empty{padding:24px 12px;text-align:center;color:var(--mut);font-size:13px}
    .foot{display:flex;justify-content:space-between;align-items:center;padding:8px 12px;border-top:1px solid var(--line);font-size:12px;color:var(--mut)}
    .foot a{color:var(--mut);text-decoration:none;cursor:pointer} .foot a:hover{color:var(--fg)}
    kbd{font:inherit;font-size:11px;border:1px solid var(--line);border-radius:4px;padding:0 4px}
    .toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:var(--fg);color:var(--bg);padding:10px 14px;border-radius:10px;font-size:13px;max-width:420px;box-shadow:var(--shadow);display:none}
    .toast.show{display:block}
    .hover{position:fixed;height:30px;padding:0 10px 0 6px;border-radius:9px;background:var(--bg);color:var(--fg);box-shadow:var(--shadow);display:none;align-items:center;gap:6px;font-size:12.5px;font-weight:600}
    .hover svg{width:18px;height:18px}
    .hover.show{display:flex}
    .menu{position:fixed;width:240px;background:var(--bg);color:var(--fg);border-radius:12px;box-shadow:var(--shadow);padding:5px;display:none;font-size:13px}
    .menu.show{display:block}
    .menu .row{padding:7px 8px}
  </style>
  <button class="fab" part="fab" title="Nifkit tools (Alt+Shift+N)" aria-label="Nifkit tools">${MARK}<span class="dot"></span><span class="x" title="Hide on this site">×</span></button>
  <button class="pill"><span class="pl"></span><span class="close" aria-label="Dismiss">×</span></button>
  <div class="panel" role="dialog" aria-label="Nifkit tools">
    <div class="head">${MARK}<input type="text" placeholder="Search 1,600+ tools" autocomplete="off" spellcheck="false"><button class="iconbtn set" title="Settings">⚙</button><button class="iconbtn cls" title="Close (Esc)">×</button></div>
    <div class="body"></div>
    <div class="foot"><span><kbd>↑</kbd> <kbd>↓</kbd> <kbd>Enter</kbd></span><a class="site">nifkit.com ↗</a></div>
  </div>
  <button class="hover">${MARK}<span class="hl">Nifkit</span></button>
  <div class="menu"></div>
  <div class="toast"></div>`;

  const $ = (s) => root.querySelector(s);
  const fab = $(".fab"), pill = $(".pill"), panel = $(".panel"), input = $(".head input"), body = $(".body");
  const hoverBtn = $(".hover"), menu = $(".menu"), toast = $(".toast");

  function applyTheme() {
    const dark = S.theme === "dark" || (S.theme === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
    for (const el of [fab, pill, panel, hoverBtn, menu, toast]) el.classList.toggle("dark", dark);
  }
  // The shadow-root style uses :host variables; put them on each top-level element instead.
  root.querySelector("style").textContent = root.querySelector("style").textContent.replace(":host{", ".fab,.pill,.panel,.hover,.menu,.toast{");

  // ------------------------------------------------------------------ position
  function place() {
    const side = S.floatingSide === "left" ? "left" : "right";
    const y = Math.round(Math.min(Math.max(S.floatingY, 5), 92) / 100 * innerHeight);
    fab.classList.toggle("left", side === "left");
    fab.classList.toggle("right", side === "right");
    fab.classList.toggle("compact", !!S.floatingCompact);
    fab.style.top = `${y - 22}px`;
    fab.style[side] = "14px";
    fab.style[side === "left" ? "right" : "left"] = "auto";
    pill.className = `pill ${side}${pill.classList.contains("show") ? " show" : ""}`;
    applyTheme();
    pill.style.top = `${y - 18}px`;
    pill.style[side] = "68px";
    pill.style[side === "left" ? "right" : "left"] = "auto";
    const ph = Math.min(560, innerHeight - 24);
    panel.style.top = `${Math.min(Math.max(12, y - ph / 2), innerHeight - ph - 12)}px`;
    panel.style[side] = "68px";
    panel.style[side === "left" ? "right" : "left"] = "auto";
    if (innerWidth < 520) { panel.style.left = panel.style.right = "12px"; panel.style.width = "auto"; }
  }

  const blocked = () => S.blockedSites.includes(location.hostname);
  function render() {
    const showFab = (S.floating && !blocked()) || forced;
    fab.style.display = showFab ? "grid" : "none";
    if (!showFab) { pill.classList.remove("show"); }
    place();
  }

  // Drag the button up and down its edge (or across to the other side).
  let drag = null;
  fab.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest(".x")) return;
    drag = { y0: e.clientY, x0: e.clientX, moved: false };
    fab.setPointerCapture(e.pointerId);
  });
  fab.addEventListener("pointermove", (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) return;
    drag.moved = true;
    S.floatingY = Math.min(92, Math.max(5, (e.clientY / innerHeight) * 100));
    S.floatingSide = e.clientX < innerWidth / 2 ? "left" : "right";
    place();
  });
  fab.addEventListener("pointerup", () => {
    if (drag?.moved) chrome.storage.sync.set({ floatingY: Math.round(S.floatingY), floatingSide: S.floatingSide });
    else togglePanel();
    drag = null;
  });
  fab.querySelector(".x").addEventListener("click", async (e) => {
    e.stopPropagation();
    const list = [...new Set([...S.blockedSites, location.hostname])];
    await chrome.storage.sync.set({ blockedSites: list });
    showToast(`Hidden on ${location.hostname}. Alt+Shift+N still opens it; undo in Nifkit settings.`);
  });

  // ------------------------------------------------------------------ "for this page"
  async function loadContext() {
    const page = { url: location.href, contentType: document.contentType, title: document.title };
    const data = await send({ type: "nk:context", page });
    if (!data) return;
    ctxData = data;
    const ctx = data.ctx;
    const dot = fab.querySelector(".dot");
    fab.classList.toggle("has-ctx", !!(ctx && !ctx.quiet));
    dot.textContent = ctx && !ctx.quiet ? String(Math.min(ctx.tools.length, 99)) : "";
    fab.title = ctx && !ctx.quiet ? `Nifkit: ${ctx.tools.length} tools for this ${ctx.label}` : "Nifkit tools (Alt+Shift+N)";
    if (ctx && ctx.short && S.suggestPill && !blocked() && S.floating && !panel.classList.contains("open")) {
      const key = `nk-pill:${ctx.kind}:${location.href}`;
      if (!sessionStorage.getItem(key)) {
        try { sessionStorage.setItem(key, "1"); } catch {}
        pill.querySelector(".pl").textContent = ctx.short;
        pill.classList.add("show");
        clearTimeout(pill._t);
        pill._t = setTimeout(() => pill.classList.remove("show"), 7000);
      }
    }
    if (panel.classList.contains("open") && !input.value) renderHome();
  }
  pill.addEventListener("click", (e) => {
    pill.classList.remove("show");
    if (e.target.closest(".close")) return;
    openPanel();
  });

  // ------------------------------------------------------------------ panel
  let rows = [];
  let selIdx = 0;
  const label2 = (t) => (t.cat || "").slice(0, 3);

  function rowHtml(t, i, tag) {
    const fav = ctxData?.favs?.some((f) => f.slug === t.slug);
    return `<div class="row" data-i="${i}"><span class="ico">${esc(label2(t))}</span><span class="t"><div class="n">${esc(t.name)}</div><div class="d">${esc(t.desc)}</div></span>${tag ? `<span class="tag">${esc(tag)}</span>` : ""}<button class="fav${fav ? " on" : ""}" title="${fav ? "Remove from favourites" : "Add to favourites"}">${STAR}</button></div>`;
  }

  function renderList(sections) {
    rows = [];
    let html = "";
    for (const sec of sections) {
      if (!sec.items.length) continue;
      html += `<div class="sec"><span>${esc(sec.title)}</span>${sec.badge ? `<em>${esc(sec.badge)}</em>` : ""}</div>`;
      for (const it of sec.items) {
        html += rowHtml(it.tool, rows.length, it.tag);
        rows.push(it);
      }
    }
    body.innerHTML = html || `<div class="empty">No tools match. Try other words, like “compress pdf” or “json”.</div>`;
    selIdx = 0;
    highlight();
  }
  function highlight() {
    body.querySelectorAll(".row").forEach((r) => r.classList.toggle("sel", Number(r.dataset.i) === selIdx));
    body.querySelector(".row.sel")?.scrollIntoView({ block: "nearest" });
  }

  function renderHome() {
    const ctx = ctxData?.ctx;
    const sections = [];
    if (ctx) {
      const tag = { url: "uses this page", file: `uses this ${ctx.label}`, text: `uses this ${ctx.label}` };
      sections.push({ title: ctx.quiet ? "For this page" : `For this ${ctx.label}`, badge: ctx.quiet ? "" : "suggested", items: ctx.tools.map((t) => ({ tool: t.tool, input: t.input, tag: t.input ? tag[t.input] : "" })) });
    }
    const sel = String(getSelection() || "").trim();
    if (sel && sel.length < 100000) sections.unshift({ title: "For the selected text", items: [], sel });
    sections.push({ title: "Favourites", items: (ctxData?.favs || []).map((t) => ({ tool: t })) });
    sections.push({ title: "Recent", items: (ctxData?.recents || []).filter((t) => !ctxData.favs.some((f) => f.slug === t.slug)).map((t) => ({ tool: t })) });
    const selSec = sections.find((s) => s.sel);
    if (selSec) {
      send({ type: "nk:text-tools", text: selSec.sel }).then((tools) => {
        if (input.value) return;
        selSec.items = (tools || []).slice(0, 5).map((t) => ({ tool: t, text: selSec.sel, tag: "uses selection" }));
        renderList(sections);
      });
    }
    renderList(sections);
    if (!sections.some((s) => s.items.length)) body.innerHTML = `<div class="empty">Search 1,600+ tools: PDF, images, video, text, developer, finance and more. Everything runs in your browser.</div>`;
  }

  let qTimer = 0;
  input.addEventListener("input", () => {
    clearTimeout(qTimer);
    qTimer = setTimeout(async () => {
      const q = input.value.trim();
      if (!q) return renderHome();
      const res = await send({ type: "nk:search", q, limit: 50 });
      if (q !== input.value.trim()) return;
      renderList([{ title: `${res?.length || 0} tools`, items: (res || []).map((t) => ({ tool: t })) }]);
    }, 60);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { selIdx = Math.min(rows.length - 1, selIdx + 1); highlight(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { selIdx = Math.max(0, selIdx - 1); highlight(); e.preventDefault(); }
    else if (e.key === "Enter" && rows[selIdx]) { run(rows[selIdx]); e.preventDefault(); }
    else if (e.key === "Escape") closePanel();
    e.stopPropagation();
  });
  // Keep page shortcuts (YouTube's "k", "f", ...) from firing while typing in the panel.
  for (const ev of ["keyup", "keypress"]) input.addEventListener(ev, (e) => e.stopPropagation());

  body.addEventListener("click", async (e) => {
    const row = e.target.closest(".row");
    if (!row) return;
    const it = rows[Number(row.dataset.i)];
    if (e.target.closest(".fav")) {
      const favs = (await chrome.storage.local.get({ favs: [] })).favs;
      const next = favs.includes(it.tool.slug) ? favs.filter((s) => s !== it.tool.slug) : [it.tool.slug, ...favs];
      await chrome.storage.local.set({ favs: next });
      await loadContext();
      if (input.value) input.dispatchEvent(new Event("input"));
      return;
    }
    run(it);
  });

  async function run(it, opts = {}) {
    const msg = { type: "nk:open", slug: it.tool.slug };
    if (it.text != null) msg.text = it.text;
    else if (it.input === "url") msg.text = location.href;
    else if (it.input === "text") msg.text = (document.body?.innerText || "").slice(0, 20_000_000);
    else if (it.input === "file") Object.assign(msg, await fileMsg(opts.src || location.href));
    if (opts.src && !msg.fileUrl && !msg.fileData) Object.assign(msg, await fileMsg(opts.src));
    closePanel();
    hideMenu();
    const res = await send(msg);
    if (res && res.error === "access") showToast("Nifkit could not read this file. Give Nifkit access to all sites in its settings, then try again.");
    else if (res && res.error === "fetch") showToast("This site did not let Nifkit read the file. Download it and drop it into the tool.");
    else if (res && res.error === "too-large") showToast("This file is too large to hand over. Download it and drop it into the tool.");
  }

  // data: and blob: URLs only exist in this page: read them here and send the bytes.
  async function fileMsg(src) {
    if (!/^(blob:|data:)/.test(src)) return { fileUrl: src };
    try {
      const blob = await (await fetch(src)).blob();
      const b64 = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = no; r.readAsDataURL(blob); });
      const ext = (blob.type.split("/")[1] || "bin").replace("jpeg", "jpg").replace("svg+xml", "svg");
      return { fileData: { name: `image.${ext}`, type: blob.type, size: blob.size, b64 } };
    } catch {
      return { fileUrl: src };
    }
  }

  function openPanel() {
    pill.classList.remove("show");
    hideMenu();
    fab.classList.add("open");
    panel.classList.add("open");
    place();
    input.value = "";
    renderHome();
    loadContext();
    setTimeout(() => input.focus(), 0);
  }
  function closePanel() {
    panel.classList.remove("open");
    fab.classList.remove("open");
    if (forced && !S.floating) { forced = false; render(); }
  }
  function togglePanel() { panel.classList.contains("open") ? closePanel() : openPanel(); }
  $(".cls").addEventListener("click", closePanel);
  $(".set").addEventListener("click", () => send({ type: "nk:options" }));
  $(".site").addEventListener("click", () => window.open("https://nifkit.com/", "_blank", "noopener"));
  document.addEventListener("pointerdown", (e) => {
    if (!e.composedPath().includes(host)) { closePanel(); hideMenu(); }
  }, true);

  function showToast(text) {
    toast.textContent = text;
    toast.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => toast.classList.remove("show"), 6000);
  }

  // ------------------------------------------------------------------ hover buttons on images and YouTube
  const IMAGE_MENU = ["image-compressor", "image-resizer", "image-converter", "image-crop", "image-to-text", "image-palette", "image-upscaler", "image-redact"];
  const VIDEO_MENU = ["youtube-thumbnail-grabber", "youtube-timestamp-link", "youtube-embed-code", "qr-code-generator"];
  let hoverTarget = null;
  let menuItems = [];
  const isYouTube = /(^|\.)youtube\.com$/.test(location.hostname);

  function targetFor(el) {
    if (!el || el === host) return null;
    if (S.videoButtons && isYouTube) {
      const player = el.closest?.("#movie_player, .html5-video-player");
      if (player && /^\/(watch|shorts\/|live\/)/.test(location.pathname)) return { kind: "video", el: player };
    }
    if (S.imageButtons && el.tagName === "IMG") {
      const r = el.getBoundingClientRect();
      const src = el.currentSrc || el.src;
      if (r.width >= 180 && r.height >= 140 && src && !/\.svg(\?|$)/i.test(src)) return { kind: "image", el, src };
    }
    return null;
  }

  function showHover(t) {
    hoverTarget = t;
    const r = t.el.getBoundingClientRect();
    hoverBtn.querySelector(".hl").textContent = t.kind === "video" ? "Video tools" : "Image tools";
    hoverBtn.style.top = `${Math.max(4, r.top + 10)}px`;
    hoverBtn.style.left = `${Math.min(innerWidth - 130, r.right - (t.kind === "video" ? 130 : 124))}px`;
    hoverBtn.classList.add("show");
  }
  const hideHover = () => { if (!menu.classList.contains("show")) { hoverBtn.classList.remove("show"); hoverTarget = null; } };

  let lastMove = 0;
  document.addEventListener("mouseover", (e) => {
    if (blocked() && !forced) return;
    const now = performance.now();
    if (now - lastMove < 40) return;
    lastMove = now;
    const path = e.composedPath();
    if (path.includes(host)) {
      if (!path.includes(hoverBtn) && !path.includes(menu)) hideHover();
      return;
    }
    if (panel.classList.contains("open")) return;
    const t = targetFor(e.target);
    if (t) showHover(t);
    else if (hoverTarget && !path.includes(hoverTarget.el)) hideHover();
  }, true);
  addEventListener("scroll", () => { if (hoverTarget && !menu.classList.contains("show")) hideHover(); }, { passive: true, capture: true });

  hoverBtn.addEventListener("click", async (e) => {
    e.stopPropagation();
    if (!hoverTarget) return;
    const slugs = hoverTarget.kind === "video" ? VIDEO_MENU : IMAGE_MENU;
    const tools = (await send({ type: "nk:tools", slugs })) || [];
    menuItems = tools.map((tool) => ({ tool, input: hoverTarget.kind === "video" ? "url" : "file", src: hoverTarget.src }));
    menu.innerHTML = menuItems.map((it, i) => `<div class="row" data-i="${i}"><span class="t"><div class="n">${esc(it.tool.name)}</div></span></div>`).join("") +
      `<div class="row" data-i="all"><span class="t"><div class="n" style="color:var(--mut)">Search all tools…</div></span></div>`;
    const r = hoverBtn.getBoundingClientRect();
    menu.style.top = `${Math.min(r.bottom + 6, innerHeight - 340)}px`;
    menu.style.left = `${Math.max(8, Math.min(r.right - 240, innerWidth - 248))}px`;
    menu.classList.add("show");
    applyTheme();
  });
  menu.addEventListener("click", (e) => {
    const row = e.target.closest(".row");
    if (!row) return;
    if (row.dataset.i === "all") { hideMenu(); openPanel(); return; }
    const it = menuItems[Number(row.dataset.i)];
    run(it, it.input === "file" ? { src: it.src } : {});
  });
  function hideMenu() { menu.classList.remove("show"); hoverBtn.classList.remove("show"); hoverTarget = null; }

  // ------------------------------------------------------------------ wiring
  chrome.runtime.onMessage.addListener((msg, _s, reply) => {
    if (msg?.type === "nk:toggle-panel") {
      if (msg.force || blocked() || !S.floating) forced = true;
      render();
      togglePanel();
      reply(true);
    }
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    for (const [k, v] of Object.entries(changes)) if (k in DEFAULTS) S[k] = v.newValue ?? DEFAULTS[k];
    render();
    if ("suggest" in changes || "contexts" in changes) loadContext();
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
  addEventListener("resize", place);

  // Single-page sites (YouTube, GitHub, X) change the address without a page load.
  let lastUrl = location.href;
  setInterval(() => {
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    loadContext();
  }, 1000);

  chrome.storage.sync.get(DEFAULTS).then((got) => {
    S = { ...DEFAULTS, ...got };
    (document.body || document.documentElement).appendChild(host);
    render();
    loadContext();
  });
})();
