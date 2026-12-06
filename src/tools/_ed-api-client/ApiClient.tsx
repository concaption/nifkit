"use client";
// API client: a Postman-style workspace. Collections, environments, tabs and history live in IndexedDB;
// requests go straight from the browser with fetch(); scripts run in a throwaway Web Worker.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Code2, Eye, Import, Info, Maximize2, Minimize2, PanelLeft, Plus, Settings2, SplitView, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { copyText, download, fmt, type ToolProps } from "../kit";
import { Dialog, EditorFrame, isMac, matchKey, MenuBar, Notice, ShortcutsDialog, SidePanel, StatusBar, ToolSep, Toolbar, useWide, type Menu } from "../_ed-code-editor/shell";
import { generate, type LangId } from "./codegen";
import type { VarLookup } from "./cmx";
import { CodeDialog, ConfirmDialog, ContainerDialog, EnvDialog, ImportDialog, SaveDialog } from "./Dialogs";
import { importText } from "./importer";
import { exportCollection, exportEnv } from "./postman";
import { buildSpec, type Spec } from "./prepare";
import { BrowserLimits, RequestTabs, UrlBar, type ReqTab } from "./RequestPane";
import { ResponsePane, type ResTab } from "./ResponsePane";
import { runRequest, type RunVars } from "./run";
import { sampleCollection, sampleEnv } from "./sample";
import { SCRIPT_TIMEOUT_MS } from "./scripts";
import { Sidebar, type DropPos, type NodeAction } from "./Sidebar";
import { HISTORY_BODY_MAX, HISTORY_BYTES_MAX, HISTORY_CAP, load, save } from "./store";
import { fitBudget } from "../_storage/prune";
import { duplicateNode, findPath, findRequest, insertInto, locate, mapItems, moveBy, removeNode, updateNode, type Container } from "./tree";
import { cloneNode, cloneReq, methodColor, newCollection, newFolder, newRequest, normRequest, uid, type Collection, type Env, type HistoryEntry, type KV, type Request, type RunResult, type Tab, type Workspace } from "./types";
import { VarCtx } from "./VarInput";
import { buildScope, lookup } from "./vars";
import { parseCurl } from "./curl";

type Persisted = { tabs: Tab[]; active: string | null };

const emptyWs = (): Workspace => ({ collections: [], envs: [], globals: [], activeEnv: null });
/** Bytes a history entry's kept response costs (the body plus its decoded text). */
const keptBytes = (e: HistoryEntry) => (e.response && (e.response.body || e.response.text) ? (e.response.body?.size ?? 0) + e.response.text.length : 0);
/** Keep the newest responses within HISTORY_BYTES_MAX; older ones are kept like over-size ones (no body). */
const fitHistory = (h: HistoryEntry[]) => fitBudget(h, keptBytes, HISTORY_BYTES_MAX, (e) => (e.response ? { ...e, response: { ...e.response, body: null, text: "" } } : e));

export default function ApiClient({ t, c }: ToolProps) {
  const wide = useWide();
  const [loaded, setLoaded] = useState(false);
  const [ws, setWs] = useState<Workspace>(emptyWs);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, RunResult>>({});
  const [busy, setBusy] = useState<Record<string, AbortController>>({});
  const [reqTab, setReqTab] = useState<Record<string, ReqTab>>({});
  const [resTab, setResTab] = useState<ResTab>("body");
  const [full, setFull] = useState(false);
  const [side, setSide] = useState(true);
  const [sideView, setSideView] = useState<"collections" | "history">("collections");
  const [layout, setLayout] = useState<"stack" | "side">("stack");
  const [split, setSplit] = useState(0.5);
  const [renaming, setRenaming] = useState<{ col: string; id: string | null } | null>(null);
  const [dlg, setDlg] = useState<null | "import" | "code" | "env" | "save" | "shortcuts" | "limits" | "api">(null);
  const [codeLang, setCodeLang] = useState<LangId>("curl");
  const [settingsOf, setSettingsOf] = useState<{ col: string; id: string | null } | null>(null);
  const [confirmClose, setConfirmClose] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const [storage, setStorage] = useState<"ok" | "off">("ok");
  const [saveAfterTab, setSaveAfterTab] = useState<string | null>(null);

  const wsRef = useRef(ws);
  wsRef.current = ws;
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;

  useEffect(() => setSide(wide), [wide]);

  // ---------------------------------------------------------------- load + persist
  useEffect(() => {
    let live = true;
    (async () => {
      const [w, h, tb] = await Promise.all([load<Workspace>("workspace"), load<HistoryEntry[]>("history"), load<Persisted>("tabs")]);
      if (!live) return;
      if (w && Array.isArray(w.collections)) {
        setWs({ ...emptyWs(), ...w });
        setHistory(Array.isArray(h) ? fitHistory(h.slice(0, HISTORY_CAP)) : []);
        const ts = (tb?.tabs ?? []).map((x) => ({ ...x, req: normRequest(x.req) }));
        setTabs(ts);
        setActive(tb?.active && ts.some((x) => x.id === tb.active) ? tb.active : ts[0]?.id ?? null);
      } else {
        const col = sampleCollection();
        const env = sampleEnv();
        setWs({ collections: [col], envs: [env], globals: [], activeEnv: env.id });
        const first = (col.items[0] as Extract<Collection["items"][number], { kind: "folder" }>).items[0];
        if (first?.kind === "request") {
          const tab: Tab = { id: uid(), req: cloneReq(first), ref: { col: col.id, id: first.id }, dirty: false };
          setTabs([tab]);
          setActive(tab.id);
        }
      }
      setLoaded(true);
    })();
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const id = setTimeout(() => save("workspace", ws).then((ok) => setStorage(ok ? "ok" : "off")), 400);
    return () => clearTimeout(id);
  }, [ws, loaded]);
  useEffect(() => {
    if (!loaded) return;
    const id = setTimeout(() => save("tabs", { tabs, active } satisfies Persisted), 600);
    return () => clearTimeout(id);
  }, [tabs, active, loaded]);
  useEffect(() => {
    if (!loaded) return;
    const id = setTimeout(() => save("history", history), 800);
    return () => clearTimeout(id);
  }, [history, loaded]);

  // ---------------------------------------------------------------- derived
  const tab = tabs.find((x) => x.id === active) ?? null;
  const ctx = useMemo(() => {
    if (!tab?.ref) return { col: null as Collection | null, chain: [] as Container[] };
    const f = findRequest(ws.collections, tab.ref.col, tab.ref.id);
    if (f) return { col: f.col, chain: f.chain };
    const col = ws.collections.find((x) => x.id === tab.ref!.col) ?? null;
    return { col, chain: col ? [col as Container] : [] };
  }, [tab?.ref, ws.collections]); // eslint-disable-line react-hooks/exhaustive-deps
  const env = ws.envs.find((e) => e.id === ws.activeEnv) ?? null;
  const scope = useMemo(() => buildScope(ws.globals, ctx.col?.vars ?? [], env?.vars ?? []), [ws.globals, ctx.col?.vars, env?.vars]);
  const varsKey = useMemo(() => Object.keys(scope).join("|"), [scope]);
  const varLookup: VarLookup = useCallback((n: string) => lookup(scope, n), [scope]);
  const varCtx = useMemo(() => ({ scope, t }), [scope, t]);
  const tabBusy = !!(tab && busy[tab.id]);

  const flash = (text: string, tone: "info" | "error" = "info") => setNotice({ text, tone });

  // ---------------------------------------------------------------- tabs
  const updateReq = useCallback(
    (fn: (r: Request) => Request) => {
      setTabs((ts) => ts.map((x) => (x.id === active ? { ...x, req: fn(x.req), dirty: true } : x)));
    },
    [active],
  );

  const newTab = useCallback((req?: Request, ref: Tab["ref"] = null, dirty = false) => {
    const tb: Tab = { id: uid(), req: req ?? newRequest({ name: "" }), ref, dirty };
    setTabs((ts) => [...ts, tb]);
    setActive(tb.id);
    return tb.id;
  }, []);

  const openSaved = (colId: string, id: string, forceNew = false) => {
    const f = findRequest(wsRef.current.collections, colId, id);
    if (!f) return;
    const existing = tabsRef.current.find((x) => x.ref?.col === colId && x.ref.id === id);
    if (existing && !forceNew) {
      setActive(existing.id);
    } else if (forceNew) {
      newTab(cloneReq(f.req, true), null, true);
    } else {
      // Reuse the current tab when it is an untouched blank one.
      const cur = tabsRef.current.find((x) => x.id === active);
      if (cur && !cur.ref && !cur.dirty && !cur.req.url) {
        setTabs((ts) => ts.map((x) => (x.id === cur.id ? { ...x, req: cloneReq(f.req), ref: { col: colId, id }, dirty: false } : x)));
      } else newTab(cloneReq(f.req), { col: colId, id });
    }
    if (!wide) setSide(false);
  };

  const reallyClose = (id: string) => {
    busy[id]?.abort();
    setTabs((ts) => {
      const i = ts.findIndex((x) => x.id === id);
      const next = ts.filter((x) => x.id !== id);
      if (id === active) setActive(next[Math.min(i, next.length - 1)]?.id ?? null);
      return next;
    });
    setResults((r) => {
      const n = { ...r };
      delete n[id];
      return n;
    });
  };
  const closeTab = (id: string) => {
    const tb = tabsRef.current.find((x) => x.id === id);
    if (tb?.dirty && (tb.ref || tb.req.url)) setConfirmClose(id);
    else reallyClose(id);
  };

  // ---------------------------------------------------------------- collections
  const setCols = (fn: (cols: Collection[]) => Collection[]) => setWs((w) => ({ ...w, collections: fn(w.collections) }));
  const setCol = (id: string, fn: (c: Collection) => Collection) => setCols((cs) => cs.map((x) => (x.id === id ? fn(x) : x)));

  const saveTab = (tabId = active) => {
    const tb = tabsRef.current.find((x) => x.id === tabId);
    if (!tb) return;
    if (tb.ref && findRequest(wsRef.current.collections, tb.ref.col, tb.ref.id)) {
      const ref = tb.ref;
      setCol(ref.col, (col) => updateNode(col, ref.id, () => ({ kind: "request", ...cloneReq(tb.req), id: ref.id })));
      setTabs((ts) => ts.map((x) => (x.id === tb.id ? { ...x, dirty: false } : x)));
      return true;
    }
    setSaveAfterTab(tb.id);
    setDlg("save");
    return false;
  };

  const onSaveAs = (name: string, target: { col: string | null; folder: string | null; newCol: string }) => {
    const tb = tabsRef.current.find((x) => x.id === saveAfterTab);
    setDlg(null);
    if (!tb) return;
    const req = { ...cloneReq(tb.req, true), name };
    let colId = target.col;
    if (!colId) {
      const nc = newCollection(target.newCol);
      colId = nc.id;
      setCols((cs) => [...cs, nc]);
    }
    const cid = colId;
    setCol(cid, (col) => insertInto(col, target.folder ?? col.id, { kind: "request", ...cloneReq(req) }));
    setTabs((ts) => ts.map((x) => (x.id === tb.id ? { ...x, req, ref: { col: cid, id: req.id }, dirty: false } : x)));
    if (confirmCloseAfterSave.current === tb.id) {
      confirmCloseAfterSave.current = null;
      setTimeout(() => reallyClose(tb.id), 0);
    }
  };
  const confirmCloseAfterSave = useRef<string | null>(null);

  const onAction = (a: NodeAction, colId: string, id: string | null) => {
    const col = wsRef.current.collections.find((x) => x.id === colId);
    if (!col) return;
    switch (a) {
      case "open":
        if (id) openSaved(colId, id);
        break;
      case "openNew":
        if (id) openSaved(colId, id, true);
        break;
      case "addRequest": {
        const req = newRequest({ name: t.newRequest });
        setCol(colId, (c2) => insertInto(c2, id ?? c2.id, { kind: "request", ...req }));
        if (!id) setCol(colId, (c2) => ({ ...c2, open: true }));
        newTab(cloneReq(req), { col: colId, id: req.id });
        setReqTab((r) => r);
        break;
      }
      case "addFolder": {
        const f = newFolder(t.newFolder);
        setCol(colId, (c2) => ({ ...insertInto(c2, id ?? c2.id, f), open: true }));
        setRenaming({ col: colId, id: f.id });
        break;
      }
      case "duplicate":
        if (id) setCol(colId, (c2) => duplicateNode(c2, id, t.copySuffix));
        else {
          const copy: Collection = { ...structuredClone(col), id: uid(), name: `${col.name} ${t.copySuffix}`, items: col.items.map(cloneNode) };
          setCols((cs) => {
            const i = cs.findIndex((x) => x.id === colId);
            const n = [...cs];
            n.splice(i + 1, 0, copy);
            return n;
          });
        }
        break;
      case "delete": {
        const name = id ? findPath(col, id)?.node.name : col.name;
        if (!confirm(fmt(t.confirmDelete, { name: name ?? "" }))) return;
        if (id) setCol(colId, (c2) => removeNode(c2, id));
        else setCols((cs) => cs.filter((x) => x.id !== colId));
        // Open tabs of deleted requests become unsaved copies.
        setTabs((ts) =>
          ts.map((x) => {
            if (!x.ref || x.ref.col !== colId) return x;
            if (!id) return { ...x, ref: null, dirty: true };
            const n = findPath(col, id)?.node;
            const gone = n && (n.id === x.ref.id || (n.kind === "folder" && findPath({ ...col, items: [n] }, x.ref.id)));
            return gone ? { ...x, ref: null, dirty: true } : x;
          }),
        );
        break;
      }
      case "moveUp":
      case "moveDown": {
        const dir = a === "moveUp" ? -1 : 1;
        if (id) setCol(colId, (c2) => moveBy(c2, id, dir));
        else
          setCols((cs) => {
            const i = cs.findIndex((x) => x.id === colId);
            const j = i + dir;
            if (j < 0 || j >= cs.length) return cs;
            const n = [...cs];
            [n[i], n[j]] = [n[j], n[i]];
            return n;
          });
        break;
      }
      case "settings":
        setSettingsOf({ col: colId, id });
        break;
      case "export":
        download(exportCollection(col), `${col.name.replace(/[^\w.-]+/g, "-")}.postman_collection.json`, "application/json");
        break;
      case "rename":
        setRenaming({ col: colId, id });
        break;
    }
  };

  const onRename = (colId: string, id: string | null, name: string) => {
    if (!id) setCol(colId, (c2) => ({ ...c2, name }));
    else {
      setCol(colId, (c2) => updateNode(c2, id, (n) => ({ ...n, name })));
      setTabs((ts) => ts.map((x) => (x.ref?.col === colId && x.ref.id === id ? { ...x, req: { ...x.req, name } } : x)));
    }
  };

  const onToggle = (colId: string, id: string | null) => {
    if (!id) setCol(colId, (c2) => ({ ...c2, open: !c2.open }));
    else setCol(colId, (c2) => updateNode(c2, id, (n) => (n.kind === "folder" ? { ...n, open: !n.open } : n)));
  };

  const onDrop = (fromCol: string, id: string, toCol: string, target: string | null, pos: DropPos) => {
    const src = wsRef.current.collections.find((x) => x.id === fromCol);
    const node = src ? findPath(src, id)?.node : null;
    if (!src || !node || target === id) return;
    setCols((cs) => {
      let out = cs.map((x) => (x.id === fromCol ? removeNode(x, id) : x));
      out = out.map((x) => {
        if (x.id !== toCol) return x;
        if (!target || pos === "inside") return insertInto(x, target ?? x.id, node);
        const loc = locate(x, target);
        if (!loc) return insertInto(x, x.id, node);
        return insertInto(x, loc.parent, node, loc.index + (pos === "after" ? 1 : 0));
      });
      return out;
    });
    if (fromCol !== toCol) {
      const ids = new Set<string>();
      const walk = (n: typeof node) => (ids.add(n.id), n.kind === "folder" && n.items.forEach(walk));
      walk(node);
      setTabs((ts) => ts.map((x) => (x.ref && x.ref.col === fromCol && ids.has(x.ref.id) ? { ...x, ref: { col: toCol, id: x.ref.id } } : x)));
    }
  };

  // ---------------------------------------------------------------- send
  const send = useCallback(
    async (tabId = active) => {
      const tb = tabsRef.current.find((x) => x.id === tabId);
      if (!tb || busy[tb.id]) return;
      const w = wsRef.current;
      const f = tb.ref ? findRequest(w.collections, tb.ref.col, tb.ref.id) : null;
      const col = f?.col ?? (tb.ref ? w.collections.find((x) => x.id === tb.ref!.col) : null) ?? null;
      const chain: Container[] = f?.chain ?? (col ? [col] : []);
      const envNow = w.envs.find((e) => e.id === w.activeEnv) ?? null;
      const ac = new AbortController();
      setBusy((b) => ({ ...b, [tb.id]: ac }));
      const vars: RunVars = { globals: w.globals, collection: col?.vars ?? [], environment: envNow?.vars ?? null };
      const res = await runRequest({
        req: tb.req,
        chain,
        vars,
        signal: ac.signal,
        labels: { pre: t.preRequest, post: t.postResponse, collection: t.collection, folder: t.folder, request: t.request },
        onVars: (v) =>
          setWs((cur) => ({
            ...cur,
            globals: v.globals,
            envs: envNow && v.environment ? cur.envs.map((e) => (e.id === envNow.id ? { ...e, vars: v.environment! } : e)) : cur.envs,
            collections: col ? cur.collections.map((x) => (x.id === col.id ? { ...x, vars: v.collection } : x)) : cur.collections,
          })),
      });
      setBusy((b) => {
        const n = { ...b };
        delete n[tb.id];
        return n;
      });
      setResults((r) => ({ ...r, [tb.id]: res }));
      if (res.error?.kind === "script" && res.error.message.endsWith("timeout")) flash(fmt(t.scriptTimeout, { s: SCRIPT_TIMEOUT_MS / 1000 }), "error");
      if (res.error?.kind === "url" || res.error?.kind === "cancelled") return;
      const r = res.response;
      const keep = r && r.size <= HISTORY_BODY_MAX ? r : r ? { ...r, body: null, text: "" } : null;
      setHistory((h) => fitHistory([{ id: uid(), at: Date.now(), req: cloneReq(tb.req), status: r?.status ?? 0, ms: r?.ms ?? 0, size: r?.size ?? 0, response: keep }, ...h].slice(0, HISTORY_CAP)));
      if (res.tests.length) setResTab((x) => (x === "body" && res.tests.some((q) => !q.pass) ? "tests" : x));
    },
    [active, busy, t],
  );

  const currentSpec = (): Spec | null => {
    if (!tab) return null;
    try {
      return buildSpec(tab.req, ctx.chain, scope);
    } catch {
      return null;
    }
  };
  const copyCurl = () => {
    const s = currentSpec();
    if (s) copyText(generate("curl", s)).then(() => flash(t.curlCopied));
  };

  const applyCurl = (text: string) => {
    try {
      const { req, warnings } = parseCurl(text);
      updateReq((r) => ({ ...req, id: r.id, name: r.name || req.name }));
      flash(warnings.length ? fmt(t.curlImportedFiles, { files: warnings.map((w) => w.replace(/^file:/, "")).join(", ") }) : t.curlImported);
    } catch {
      flash(t.curlInvalid, "error");
    }
  };

  const onImport = async (text: string, name: string): Promise<string | null> => {
    try {
      const r = await importText(text, name);
      if (r.kind === "collection") {
        setCols((cs) => [...cs, r.col]);
        setSideView("collections");
        flash(fmt(t.importedCollection, { name: r.col.name }));
      } else if (r.kind === "env") {
        setWs((w) => ({ ...w, envs: [...w.envs, r.env], activeEnv: w.activeEnv ?? r.env.id }));
        flash(fmt(t.importedEnv, { name: r.env.name }));
      } else {
        newTab(r.req, null, true);
        flash(r.warnings.length ? fmt(t.curlImportedFiles, { files: r.warnings.map((w) => w.replace(/^file:/, "")).join(", ") }) : t.curlImported);
      }
      setDlg(null);
      return null;
    } catch (e) {
      const m = (e as Error).message;
      return m === "empty" ? t.importEmpty : m === "no url" ? t.curlInvalid : t.importUnknown;
    }
  };

  const openHistory = (h: HistoryEntry) => {
    const id = newTab(cloneReq(normRequest(h.req), true), null, true);
    if (h.response) setResults((r) => ({ ...r, [id]: { response: h.response, error: null, tests: [], logs: [] } }));
    if (!wide) setSide(false);
  };

  // ---------------------------------------------------------------- keys
  const onKey = (e: React.KeyboardEvent) => {
    if (document.querySelector("[data-ed-modal]") && !matchKey(e, "Mod+Enter")) return;
    if (matchKey(e, "Mod+Enter")) {
      e.preventDefault();
      e.stopPropagation();
      if (!document.querySelector("[data-ed-modal]")) send();
    } else if (matchKey(e, "Mod+s")) {
      e.preventDefault();
      e.stopPropagation();
      saveTab();
    } else if (matchKey(e, "Mod+t") || matchKey(e, "Alt+t")) {
      e.preventDefault();
      e.stopPropagation();
      newTab();
    } else if (matchKey(e, "Alt+w")) {
      e.preventDefault();
      if (active) closeTab(active);
    } else if (matchKey(e, "Mod+Shift+c") && tab) {
      e.preventDefault();
      setDlg("code");
    } else if (matchKey(e, "Mod+Alt+b") || matchKey(e, "Mod+\\")) {
      e.preventDefault();
      setSide((s) => !s);
    }
  };
  // Ctrl/Cmd+S outside the frame while it is visible would open the browser's save dialog; catch it globally too.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if ((isMac() ? e.metaKey : e.ctrlKey) && e.key.toLowerCase() === "s" && full) e.preventDefault();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [full]);

  // ---------------------------------------------------------------- split drag
  const splitBox = useRef<HTMLDivElement>(null);
  const sideBySide = layout === "side" && wide;
  const startDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    const box = splitBox.current;
    if (!box) return;
    const r = box.getBoundingClientRect();
    const rtl = getComputedStyle(box).direction === "rtl";
    const move = (ev: PointerEvent) => {
      const f = sideBySide ? (rtl ? r.right - ev.clientX : ev.clientX - r.left) / r.width : (ev.clientY - r.top) / r.height;
      setSplit(Math.max(0.15, Math.min(0.85, f)));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // ---------------------------------------------------------------- menus
  const exportCurrentCol = () => {
    const col = ctx.col ?? ws.collections[0];
    if (col) download(exportCollection(col), `${col.name.replace(/[^\w.-]+/g, "-")}.postman_collection.json`, "application/json");
  };
  const menus: Menu[] = [
    {
      label: t.menuFile,
      items: [
        { label: t.newRequest, shortcut: "Mod+T", onSelect: () => newTab() },
        { label: t.newCollection, onSelect: () => newCollectionNow() },
        { sep: true },
        { label: `${t.import}...`, onSelect: () => setDlg("import") },
        { label: t.exportCollection, onSelect: exportCurrentCol, disabled: !ws.collections.length },
        { label: t.exportEnvironment, onSelect: () => env && download(exportEnv(env), `${env.name.replace(/[^\w.-]+/g, "-")}.postman_environment.json`, "application/json"), disabled: !env },
        { sep: true },
        { label: t.save, shortcut: "Mod+S", onSelect: () => saveTab(), disabled: !tab },
        {
          label: `${t.saveAs}...`,
          onSelect: () => {
            setSaveAfterTab(active);
            setDlg("save");
          },
          disabled: !tab,
        },
        { label: t.closeTab, shortcut: "Alt+W", onSelect: () => active && closeTab(active), disabled: !tab },
      ],
    },
    {
      label: t.menuRequest,
      items: [
        { label: t.send, shortcut: "Mod+Enter", onSelect: () => send(), disabled: !tab || tabBusy },
        { label: t.cancel, onSelect: () => tab && busy[tab.id]?.abort(), disabled: !tabBusy },
        { sep: true },
        { label: `${t.generateCode}...`, shortcut: "Mod+Shift+C", onSelect: () => setDlg("code"), disabled: !tab },
        { label: t.copyAsCurl, onSelect: copyCurl, disabled: !tab },
        { label: t.duplicateTab, onSelect: () => tab && newTab(cloneReq(tab.req, true), null, true), disabled: !tab },
      ],
    },
    {
      label: t.menuView,
      items: [
        { label: t.sidebar, shortcut: "Mod+\\", checked: side, onSelect: () => setSide((s) => !s) },
        { label: t.history, onSelect: () => (setSide(true), setSideView("history")) },
        { label: t.sideBySide, checked: layout === "side", onSelect: () => setLayout((l) => (l === "side" ? "stack" : "side")), disabled: !wide },
        { label: t.fullScreen, checked: full, onSelect: () => setFull((f) => !f) },
      ],
    },
    {
      label: t.menuEnv,
      items: [
        { label: `${t.manageEnvs}...`, onSelect: () => setDlg("env") },
        { sep: true },
        { label: t.noEnvironment, checked: !ws.activeEnv, onSelect: () => setWs((w) => ({ ...w, activeEnv: null })) },
        ...ws.envs.map((e) => ({ label: e.name, checked: ws.activeEnv === e.id, onSelect: () => setWs((w) => ({ ...w, activeEnv: e.id })) })),
      ],
    },
    {
      label: t.menuHelp,
      items: [
        { label: t.shortcuts, onSelect: () => setDlg("shortcuts") },
        { label: t.scriptApi, onSelect: () => setDlg("api") },
        { label: t.limitsTitle, onSelect: () => setDlg("limits") },
      ],
    },
  ];

  function newCollectionNow() {
    const col = newCollection(t.newCollectionName);
    setCols((cs) => [...cs, col]);
    setSideView("collections");
    setSide(true);
    setRenaming({ col: col.id, id: null });
  }

  // ---------------------------------------------------------------- settings dialog target
  const settingsTarget = useMemo(() => {
    if (!settingsOf) return null;
    const col = ws.collections.find((x) => x.id === settingsOf.col);
    if (!col) return null;
    if (!settingsOf.id) return { target: col as Container, chain: [] as Container[], isCol: true, col };
    const p = findPath(col, settingsOf.id);
    if (!p || p.node.kind !== "folder") return null;
    return { target: p.node as Container, chain: p.chain, isCol: false, col };
  }, [settingsOf, ws.collections]);
  const settingsScope = useMemo(() => buildScope(ws.globals, settingsTarget?.col.vars ?? [], env?.vars ?? []), [ws.globals, settingsTarget?.col.vars, env?.vars]);

  const tabLabel = (x: Tab) => x.req.name || x.req.url.replace(/^https?:\/\//, "") || t.untitled;
  const breadcrumb = ctx.chain.map((x) => x.name);
  const shortcutList = [
    { keys: "Mod+Enter", label: t.send },
    { keys: "Mod+S", label: t.save },
    { keys: "Mod+T / Alt+T", label: t.newRequest },
    { keys: "Alt+W", label: t.closeTab },
    { keys: "Mod+Shift+C", label: t.generateCode },
    { keys: "Mod+\\", label: t.sidebar },
    { keys: "Mod+F", label: t.findInEditor },
    { keys: "Esc", label: t.exitFullScreen },
  ];

  if (!loaded)
    return (
      <EditorFrame full={false} setFull={() => {}} onDropData={() => {}} dropLabel="">
        <div className="grid flex-1 place-items-center text-sm text-text-tertiary">{t.loading}</div>
      </EditorFrame>
    );

  return (
    <VarCtx.Provider value={varCtx}>
      <EditorFrame
        full={full}
        setFull={setFull}
        dropLabel={t.dropImport}
        onKeyDownCapture={onKey}
        onDropData={async (dt) => {
          const f = dt.files[0];
          if (f) {
            const err = await onImport(await f.text(), f.name);
            if (err) flash(err, "error");
          }
        }}
      >
        <MenuBar menus={menus} label={t.menuBar} />
        <Toolbar label={t.toolbar}>
          <IconButton size="sm" label={t.sidebar} title={t.sidebar} active={side} onClick={() => setSide((s) => !s)}>
            <PanelLeft size={16} aria-hidden="true" />
          </IconButton>
          <ToolSep />
          <div className="w-40 shrink-0 sm:w-48">
            <Select
              size="sm"
              value={ws.activeEnv ?? ""}
              onChange={(v) => setWs((w) => ({ ...w, activeEnv: v || null }))}
              options={[{ value: "", label: t.noEnvironment }, ...ws.envs.map((e) => ({ value: e.id, label: e.name }))]}
              aria-label={t.environment}
            />
          </div>
          <IconButton size="sm" label={t.manageEnvs} title={t.manageEnvs} onClick={() => setDlg("env")}>
            <Settings2 size={16} aria-hidden="true" />
          </IconButton>
          <IconButton size="sm" label={t.showVariables} title={t.showVariables} onClick={() => setDlg("env")}>
            <Eye size={16} aria-hidden="true" />
          </IconButton>
          <ToolSep />
          <IconButton size="sm" label={t.import} title={t.import} onClick={() => setDlg("import")}>
            <Import size={16} aria-hidden="true" />
          </IconButton>
          <IconButton size="sm" label={t.generateCode} title={t.generateCode} disabled={!tab} onClick={() => setDlg("code")}>
            <Code2 size={16} aria-hidden="true" />
          </IconButton>
          {wide && (
            <IconButton size="sm" label={t.sideBySide} title={t.sideBySide} active={layout === "side"} onClick={() => setLayout((l) => (l === "side" ? "stack" : "side"))}>
              <SplitView size={16} aria-hidden="true" />
            </IconButton>
          )}
          <IconButton size="sm" label={t.limitsTitle} title={t.limitsTitle} onClick={() => setDlg("limits")}>
            <Info size={16} aria-hidden="true" />
          </IconButton>
          <span className="ms-auto" />
          <IconButton size="sm" label={full ? t.exitFullScreen : t.fullScreen} title={full ? t.exitFullScreen : t.fullScreen} onClick={() => setFull((f) => !f)}>
            {full ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
          </IconButton>
        </Toolbar>
        {notice && <Notice text={notice.text} tone={notice.tone} onClose={() => setNotice(null)} closeLabel={t.close} />}

        <div className="relative flex min-h-0 flex-1">
          <SidePanel side="start" open={side} label={t.sidebar} width="w-72" onClose={() => setSide(false)}>
            <Sidebar
              t={t}
              collections={ws.collections}
              history={history}
              activeRef={tab?.ref ?? null}
              view={sideView}
              setView={setSideView}
              onAction={onAction}
              onRename={onRename}
              onToggle={onToggle}
              onDrop={onDrop}
              onNewCollection={newCollectionNow}
              onImport={() => setDlg("import")}
              onOpenHistory={openHistory}
              onDeleteHistory={(id) => setHistory((h) => h.filter((x) => x.id !== id))}
              onClearHistory={() => confirm(t.confirmClearHistory) && setHistory([])}
              renaming={renaming}
              setRenaming={setRenaming}
              onClose={() => setSide(false)}
            />
          </SidePanel>

          <main className="flex min-w-0 flex-1 flex-col">
            {/* Tab bar */}
            <div role="tablist" aria-label={t.openRequests} className="flex h-9 shrink-0 items-stretch overflow-x-auto border-b border-border bg-surface-section [scrollbar-width:thin]">
              {tabs.map((x) => (
                <div
                  key={x.id}
                  role="tab"
                  aria-selected={x.id === active}
                  tabIndex={0}
                  onClick={() => setActive(x.id)}
                  onAuxClick={(e) => e.button === 1 && closeTab(x.id)}
                  onKeyDown={(e) => e.key === "Enter" && setActive(x.id)}
                  title={x.req.url}
                  className={cn(
                    "group relative flex max-w-[220px] shrink-0 cursor-pointer items-center gap-1.5 border-e border-border ps-3 pe-1 text-[13px] outline-none focus-visible:shadow-focus",
                    x.id === active ? "bg-surface-card text-text-primary" : "text-text-secondary hover:bg-surface-card/60",
                  )}
                >
                  {x.id === active && <span className="absolute inset-x-0 top-0 h-0.5 bg-brand-primary" aria-hidden="true" />}
                  <span className={cn("font-mono text-[11px] font-bold", methodColor[x.req.method])}>{x.req.method === "DELETE" ? "DEL" : x.req.method === "OPTIONS" ? "OPT" : x.req.method}</span>
                  <span className="min-w-0 truncate" dir="auto">
                    {tabLabel(x)}
                  </span>
                  {busy[x.id] && <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-brand-primary" aria-hidden="true" />}
                  <IconButton
                    label={fmt(t.closeTabNamed, { name: tabLabel(x) })}
                    title=""
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(x.id);
                    }}
                    className="relative h-6 w-6 rounded-md hover:bg-surface-elevated touch:h-8 touch:w-8 [&_svg]:h-[13px] [&_svg]:w-[13px]"
                  >
                    {x.dirty && <span className="absolute h-2 w-2 rounded-full bg-brand-primary group-hover:hidden" aria-label={t.unsaved} />}
                    <X size={13} aria-hidden="true" className={cn(x.dirty && "invisible group-hover:visible")} />
                  </IconButton>
                </div>
              ))}
              <IconButton label={t.newRequest} onClick={() => newTab()} className="h-auto self-stretch rounded-none hover:bg-surface-card touch:h-auto [&_svg]:h-[15px] [&_svg]:w-[15px]">
                <Plus size={15} aria-hidden="true" />
              </IconButton>
            </div>

            {tab ? (
              <>
                {/* Breadcrumb + name */}
                <div className="flex min-h-9 shrink-0 items-center gap-1 px-3 pt-1.5 text-xs text-text-tertiary">
                  {breadcrumb.map((b, i) => (
                    <span key={i} className="flex shrink-0 items-center gap-1" dir="auto">
                      <span className="max-w-[140px] truncate">{b}</span>
                      <span aria-hidden="true">/</span>
                    </span>
                  ))}
                  <input
                    dir="auto"
                    aria-label={t.requestName}
                    value={tab.req.name}
                    placeholder={t.untitled}
                    onChange={(e) => updateReq((r) => ({ ...r, name: e.target.value }))}
                    className="min-w-0 flex-1 rounded-md bg-transparent px-1.5 py-0.5 text-[13px] font-medium text-text-primary outline-none hover:bg-surface-section focus:bg-surface-card focus:shadow-focus"
                  />
                  {!tab.ref && <span className="shrink-0 rounded-md bg-surface-section px-1.5 py-0.5 text-[11px]">{t.notSaved}</span>}
                </div>
                <UrlBar req={tab.req} update={updateReq} t={t} busy={tabBusy} onSend={() => send()} onCancel={() => busy[tab.id]?.abort()} onSave={() => saveTab()} onCurl={applyCurl} />
                <div ref={splitBox} className={cn("flex min-h-0 flex-1", sideBySide ? "flex-row" : "flex-col")}>
                  <section aria-label={t.request} className="min-h-0 min-w-0 overflow-hidden" style={{ flexBasis: `${split * 100}%`, flexGrow: 0, flexShrink: 0 }}>
                    <RequestTabs req={tab.req} update={updateReq} t={t} tab={reqTab[tab.id] ?? "params"} setTab={(x) => setReqTab((r) => ({ ...r, [tab.id]: x }))} scope={scope} vars={varLookup} varsKey={varsKey} chain={ctx.chain} />
                  </section>
                  <div
                    role="separator"
                    aria-orientation={sideBySide ? "vertical" : "horizontal"}
                    aria-label={t.resize}
                    tabIndex={0}
                    onPointerDown={startDrag}
                    onKeyDown={(e) => {
                      const k = sideBySide ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
                      if (e.key === k[0]) setSplit((s) => Math.max(0.15, s - 0.05));
                      if (e.key === k[1]) setSplit((s) => Math.min(0.85, s + 0.05));
                    }}
                    className={cn("group relative shrink-0 bg-border outline-none focus-visible:bg-brand-primary", sideBySide ? "w-px cursor-col-resize" : "h-px cursor-row-resize")}
                  >
                    <span className={cn("absolute z-10 group-hover:bg-brand-primary/40", sideBySide ? "inset-y-0 -start-1.5 w-3" : "inset-x-0 -top-1.5 h-3")} />
                  </div>
                  <section aria-label={t.response} className="min-h-0 min-w-0 flex-1 overflow-hidden">
                    <ResponsePane result={results[tab.id] ?? null} busy={tabBusy} t={t} c={c} onCopyCurl={copyCurl} tab={resTab} setTab={setResTab} name={tab.req.name} />
                  </section>
                </div>
              </>
            ) : (
              <div className="grid flex-1 place-items-center p-6 text-center">
                <div className="space-y-3">
                  <p className="text-sm text-text-tertiary">{t.noTabs}</p>
                  <Button type="button" size="sm" className="gap-1.5" onClick={() => newTab()}>
                    <Plus size={15} aria-hidden="true" />
                    {t.newRequest}
                  </Button>
                </div>
              </div>
            )}
          </main>
        </div>

        <StatusBar>
          <span>{env ? fmt(t.statusEnv, { name: env.name }) : t.noEnvironment}</span>
          {ctx.col && <span className="hidden sm:inline">{fmt(t.statusCollection, { name: ctx.col.name })}</span>}
          {tab && <span>{tab.dirty ? t.unsaved : tab.ref ? t.saved : t.notSaved}</span>}
          <span className="ms-auto">{storage === "off" ? t.storageOff : t.statusDirect}</span>
        </StatusBar>
      </EditorFrame>

      <ImportDialog open={dlg === "import"} onClose={() => setDlg(null)} t={t} c={c} onImport={onImport} />
      <CodeDialog open={dlg === "code"} onClose={() => setDlg(null)} t={t} c={c} spec={dlg === "code" ? currentSpec() : null} lang={codeLang} setLang={setCodeLang} />
      <EnvDialog
        open={dlg === "env"}
        onClose={() => setDlg(null)}
        t={t}
        envs={ws.envs}
        globals={ws.globals}
        activeEnv={ws.activeEnv}
        onEnvs={(envs: Env[]) => setWs((w) => ({ ...w, envs }))}
        onGlobals={(globals: KV[]) => setWs((w) => ({ ...w, globals }))}
        onActivate={(id) => setWs((w) => ({ ...w, activeEnv: id }))}
        onImport={() => setDlg("import")}
      />
      <SaveDialog open={dlg === "save"} onClose={() => (setDlg(null), (confirmCloseAfterSave.current = null))} t={t} name={tabs.find((x) => x.id === saveAfterTab)?.req.name || tabs.find((x) => x.id === saveAfterTab)?.req.url || ""} collections={ws.collections} onSave={onSaveAs} />
      <ContainerDialog
        open={!!settingsTarget}
        onClose={() => setSettingsOf(null)}
        t={t}
        target={settingsTarget?.target ?? null}
        isCollection={!!settingsTarget?.isCol}
        parentChain={settingsTarget?.chain ?? []}
        scope={settingsScope}
        vars={(n) => lookup(settingsScope, n)}
        varsKey={Object.keys(settingsScope).join("|")}
        onChange={(p) => {
          if (!settingsOf) return;
          if (!settingsOf.id) setCol(settingsOf.col, (col) => ({ ...col, ...p }));
          else setCol(settingsOf.col, (col) => ({ ...col, items: mapItems(col.items, (n) => (n.id === settingsOf.id && n.kind === "folder" ? { ...n, ...(p as object) } : n)) }));
        }}
      />
      <ConfirmDialog
        open={!!confirmClose}
        title={t.unsavedTitle}
        text={t.unsavedText}
        t={t}
        onClose={() => setConfirmClose(null)}
        actions={[
          { label: t.cancel, variant: "ghost", run: () => setConfirmClose(null) },
          {
            label: t.discard,
            variant: "danger",
            run: () => {
              const id = confirmClose;
              setConfirmClose(null);
              if (id) reallyClose(id);
            },
          },
          {
            label: t.save,
            variant: "primary",
            run: () => {
              const id = confirmClose;
              setConfirmClose(null);
              if (!id) return;
              const ok = saveTab(id);
              if (ok) reallyClose(id);
              else confirmCloseAfterSave.current = id;
            },
          },
        ]}
      />
      <ShortcutsDialog open={dlg === "shortcuts"} onClose={() => setDlg(null)} title={t.shortcuts} closeLabel={t.close} list={shortcutList} />
      <Dialog open={dlg === "limits"} onClose={() => setDlg(null)} title={t.limitsTitle} closeLabel={t.close} wide>
        <BrowserLimits t={t} />
      </Dialog>
      <Dialog open={dlg === "api"} onClose={() => setDlg(null)} title={t.scriptApi} closeLabel={t.close} wide>
        <div className="space-y-3 text-sm text-text-secondary">
          <p>{t.apiIntro}</p>
          <pre dir="ltr" className="overflow-auto rounded-xl border border-border bg-surface-section p-3 font-mono text-xs leading-5 text-text-primary">{API_REF}</pre>
          <p className="text-xs text-text-tertiary">{fmt(t.apiLimits, { s: SCRIPT_TIMEOUT_MS / 1000 })}</p>
        </div>
      </Dialog>
    </VarCtx.Provider>
  );
}

const API_REF = `pm.environment | pm.globals | pm.collectionVariables
  .get(key)  .set(key, value)  .unset(key)  .has(key)  .clear()  .toObject()  .replaceIn(text)
pm.variables.get(key)  .set(key, value)   // set = this run only
pm.request.method   pm.request.url.toString()   pm.request.url = "https://..."
pm.request.url.query.add("a=1") / .upsert({key, value}) / .remove(key)
pm.request.headers.get(k) / .add({key, value}) / .upsert({key, value}) / .remove(k)
pm.request.body.raw   pm.request.body.update(text)
pm.response.code  .status  .responseTime  .responseSize
pm.response.json()  .text()  .headers.get(name)
pm.response.to.have.status(200)  .to.have.header(name)  .to.be.ok  .to.have.jsonBody("a.b", value)
pm.test(name, () => { ... })
pm.expect(value).to.equal(x) / .eql(obj) / .include(x) / .have.property(name[, value])
  / .be.oneOf([..]) / .be.below(n) / .be.above(n) / .be.a("string") / .have.lengthOf(n)
  / .match(/re/) / .be.true / .be.ok / .be.empty / .exist   (.not and .deep work too)
pm.info.requestName  pm.info.eventName
console.log / info / warn / error  ->  Console tab`;
