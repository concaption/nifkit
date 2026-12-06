"use client";
// LaTeX workspace: several projects (IndexedDB), a folder tree, CodeMirror with project-aware completion, pdfTeX or
// XeTeX compiled to WebAssembly (with BibTeX), clickable errors that jump into \input files, PDF preview, Overleaf-
// compatible ZIP import/export and an offline mode. Documents never leave the device: only TeX Live file names are
// requested from the package server.
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import {
  ChevronLeft,
  ChevronRight,
  CloudDownload,
  Copy,
  Download,
  FilePlus,
  FolderOpen,
  FolderPlus,
  List,
  Maximize,
  Pencil,
  Play,
  Plus,
  Search,
  Settings,
  Square,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Disclosure, download, ErrorText, fmt, formatBytes, Panel, Segmented, type ToolProps } from "./kit";
import { pdfBlob } from "./pdf";
import { CancelledError, ENGINE_SIZES, TexEngine, clearTexCache, parseLog, texCacheInfo, type CacheInfo, type EngineKind, type LogIssue } from "./_latex/engine";
import { FileTree } from "./_latex/FileTree";
import { OFFLINE_BYTES, makeOffline } from "./_latex/offline";
import {
  ENVIRONMENTS,
  PACKAGES,
  TEXT_EXT,
  IMAGE_EXT,
  baseOf,
  cleanPath,
  decodeText,
  detectEngine,
  detectMain,
  dirOf,
  exportZip,
  importZip,
  isText,
  joinPath,
  outline as buildOutline,
  scanBib,
  scanLabels,
  texOrder,
  type WsFile,
} from "./_latex/project";
import type { LatexContext } from "./_latex/stex";
import { countLatex } from "./_latex/texcount";
import { deleteProject, getProject, legacyProject, listProjects, newId, patchMeta, putProject, type Project, type ProjectMeta } from "./_latex/workspace-db";
import type { Diag } from "./_latex/ws-editor";
import { WsPdf } from "./_latex/WsPdf";
import { WS_TEMPLATES, wsTemplate, type WsTemplateId } from "./_latex/ws-templates";

type CM = typeof import("./_ed-code-editor/cm");
type View = InstanceType<CM["EditorView"]>;
type State = View["state"];
type WsEditor = typeof import("./_latex/ws-editor");

const MAX_FILE = 25 * 1024 * 1024;
const TIMEOUT_MS = 180_000;
const WRAPPER = "__nifkit_main.tex";
const SETTINGS_KEY = "nifkit-latex-settings";
type Settings = { fontSize: number; wrap: boolean; auto: boolean; split: number };
const DEFAULTS: Settings = { fontSize: 14, wrap: true, auto: true, split: 0.5 };

// One engine per kind for the whole page session (loading is the slow part).
const engines = new Map<EngineKind, TexEngine>();

function useDarkTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const read = () => setDark(root.classList.contains("dark"));
    read();
    const mo = new MutationObserver(read);
    mo.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return dark;
}

function loadSettings(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
}

/** Files dropped or picked (folders included, via the entries API), as project-relative paths. */
async function readDropped(items: DataTransferItemList | null, list: FileList | null): Promise<File[] | { file: File; path: string }[]> {
  const entries = items ? Array.from(items).map((i) => (i.kind === "file" ? i.webkitGetAsEntry?.() : null)).filter(Boolean) : [];
  if (!entries.length) return Array.from(list ?? []);
  const out: { file: File; path: string }[] = [];
  const walk = async (e: FileSystemEntry, prefix: string): Promise<void> => {
    if (e.isFile) {
      const file = await new Promise<File>((res, rej) => (e as FileSystemFileEntry).file(res, rej));
      out.push({ file, path: prefix + e.name });
    } else if (e.isDirectory) {
      const reader = (e as FileSystemDirectoryEntry).createReader();
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
        if (!batch.length) break;
        for (const c of batch) await walk(c, prefix + e.name + "/");
      }
    }
  };
  for (const e of entries) await walk(e as FileSystemEntry, "");
  return out;
}

async function toWsFile(file: File, path: string): Promise<WsFile | null> {
  if (file.size > MAX_FILE) return null;
  const p = cleanPath(path);
  if (!p) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { path: p, data: TEXT_EXT.test(p) ? decodeText(bytes) : bytes };
}

const fromTemplate = (id: WsTemplateId, name: string): Project => {
  const tpl = wsTemplate(id);
  const now = Date.now();
  return { id: newId(), name, engine: tpl.engine, main: tpl.main, created: now, opened: now, updated: now, files: tpl.files.map((f) => ({ ...f })), folders: [], active: tpl.main };
};

export default function LatexEditor({ t }: ToolProps) {
  const dark = useDarkTheme();
  const [projects, setProjects] = useState<ProjectMeta[]>([]);
  const [proj, setProj] = useState<Project | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [panel, setPanel] = useState<"none" | "projects" | "new" | "settings" | "help">("none");
  const [side, setSide] = useState<"files" | "outline" | "search">("files");
  const [mobile, setMobile] = useState<"files" | "editor" | "pdf">("editor");
  const [out, setOut] = useState<"pdf" | "log">("pdf");
  const [phase, setPhase] = useState<"idle" | "engine" | "compile">("idle");
  const [engineProgress, setEngineProgress] = useState(0);
  const [pass, setPass] = useState(0);
  const [pdf, setPdf] = useState<Uint8Array | null>(null);
  const [log, setLog] = useState("");
  const [issues, setIssues] = useState<LogIssue[]>([]);
  const [lastOk, setLastOk] = useState<boolean | null>(null);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(1);
  const [jump, setJump] = useState({ page: 1, n: 0 });
  const [cache, setCache] = useState<CacheInfo | null>(null);
  const [offline, setOffline] = useState<{ done: number; total: number; label: string } | null>(null);
  const [offlineXe, setOfflineXe] = useState(false);
  const [offlineMsg, setOfflineMsg] = useState<string | null>(null);
  const [selected, setSelected] = useState("");
  const [newName, setNewName] = useState("");
  const [query, setQuery] = useState("");
  const [replace, setReplace] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [saved, setSaved] = useState(true);
  const [gen, setGen] = useState(0);
  const [dragOver, setDragOver] = useState(false);

  const host = useRef<HTMLDivElement>(null);
  const splitBox = useRef<HTMLDivElement>(null);
  const cmRef = useRef<CM | null>(null);
  const wsRef = useRef<WsEditor | null>(null);
  const viewRef = useRef<View | null>(null);
  const states = useRef(new Map<string, State>());
  const stale = useRef(new Set<string>());
  const projRef = useRef(proj);
  projRef.current = proj;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const busy = useRef(false);
  const dirty = useRef(false);
  const autoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const compileRef = useRef<() => void>(() => undefined);
  const pendingJump = useRef<{ path: string; line: number | null } | null>(null);
  const stopReason = useRef<"stop" | "timeout" | null>(null);
  const offlineAbort = useRef<AbortController | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const zipRef = useRef<HTMLInputElement>(null);
  const issuesRef = useRef(issues);
  issuesRef.current = issues;

  const files = useMemo(() => proj?.files ?? [], [proj?.files]);
  const main = proj?.main ?? "main.tex";
  const active = proj?.active ?? main;
  const kind: EngineKind = proj?.engine ?? "pdftex";
  const activeFile = files.find((f) => f.path === active);

  // ---- Project scanning (labels, citations, outline) on a deferred copy so typing stays fast ----
  const lazyFiles = useDeferredValue(files);
  const labels = useMemo(() => scanLabels(lazyFiles), [lazyFiles]);
  const bib = useMemo(() => scanBib(lazyFiles), [lazyFiles]);
  const heads = useMemo(() => buildOutline(lazyFiles, main), [lazyFiles, main]);
  const words = useMemo(() => {
    const order = texOrder(lazyFiles, main);
    const text = order.map((p) => lazyFiles.find((f) => f.path === p)?.data as string).join("\n");
    return countLatex(text, { includeFootnotes: true, includeBibliography: false, countNumbers: true }).total;
  }, [lazyFiles, main]);
  const ctxRef = useRef<LatexContext>({ labels: [], bib: [], packages: PACKAGES, environments: ENVIRONMENTS, paths: [] });
  ctxRef.current = { labels, bib, packages: PACKAGES, environments: ENVIRONMENTS, paths: lazyFiles.map((f) => f.path) };

  // ---- Load ----
  useEffect(() => {
    setSettings(loadSettings());
    (async () => {
      let list = await listProjects();
      if (!list.length) {
        const legacy = await legacyProject();
        const first = legacy ?? fromTemplate("paper", t.tpl_paper ?? "Research paper");
        if (legacy) legacy.name = t.untitled ?? "Project";
        await putProject(first);
        list = await listProjects();
      }
      setProjects(list);
      const p = list[0] ? await getProject(list[0].id) : null;
      if (p) openLoaded(p);
    })();
    void texCacheInfo().then(setCache);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  function resetEditor() {
    states.current.clear();
    stale.current.clear();
    viewRef.current?.destroy();
    viewRef.current = null;
    host.current?.replaceChildren();
  }

  function openLoaded(p: Project) {
    resetEditor();
    const now = Date.now();
    void patchMeta(p.id, { opened: now });
    setProj({ ...p, opened: now, active: p.files.some((f) => f.path === p.active) ? p.active : p.main });
    setSelected(p.active);
    setPdf(null);
    setLog("");
    setIssues([]);
    setLastOk(null);
    setErr(null);
    setNotice(null);
    setPages(0);
    setGen((g) => g + 1);
  }

  async function openProject(id: string) {
    await flushSave();
    const p = await getProject(id);
    if (p) openLoaded(p);
    setProjects(await listProjects());
    setPanel("none");
  }

  // ---- Autosave ----
  const flushSave = useCallback(async () => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
      const p = projRef.current;
      if (p) await putProject(p);
      setSaved(true);
    }
  }, []);
  useEffect(() => {
    if (!proj) return;
    setSaved(false);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      void putProject({ ...proj, updated: Date.now() }).then((ok) => setSaved(ok));
    }, 500);
  }, [proj]);
  useEffect(() => {
    const h = () => void flushSave();
    window.addEventListener("pagehide", h);
    return () => window.removeEventListener("pagehide", h);
  }, [flushSave]);

  const update = useCallback((fn: (p: Project) => Project) => setProj((p) => (p ? fn(p) : p)), []);

  // ---- Editor ----
  const onDocChange = useCallback(
    (path: string, text: string) => {
      update((p) => ({ ...p, files: p.files.map((f) => (f.path === path ? { ...f, data: text } : f)) }));
      if (!settingsRef.current.auto) return;
      if (autoTimer.current) clearTimeout(autoTimer.current);
      autoTimer.current = setTimeout(() => {
        const k = projRef.current?.engine ?? "pdftex";
        // Only after a first manual compile has loaded the engine (no surprise downloads while typing).
        if (engines.get(k)?.ready) compileRef.current();
      }, 1200);
    },
    [update],
  );

  const makeState = useCallback(
    async (cm: CM, ws: WsEditor, f: WsFile & { data: string }) => {
      const { latexLanguage } = await import("./_latex/stex");
      const lang = /\.(tex|sty|cls|bib|ltx|bbx|cbx|def|clo)$/i.test(f.path) ? latexLanguage(() => ctxRef.current) : [];
      const path = f.path;
      const listener = (u: { docChanged: boolean; state: State }) => {
        if (u.docChanged) onDocChange(path, u.state.doc.toString());
      };
      const run = () => (compileRef.current(), true);
      const extra = [cm.keymap.of([{ key: "Mod-Enter", run }, { key: "Mod-s", run }]), ws.diagnostics(), ws.autoCloseEnv()];
      const s = settingsRef.current;
      return cm.createState(f.data, lang, { dark, wrap: s.wrap, tabSize: 2, useTabs: false }, {}, listener as never, extra);
    },
    [dark, onDocChange],
  );

  const diagsFor = useCallback(
    (path: string): Diag[] =>
      issuesRef.current
        .filter((i) => i.kind !== "badbox" && i.line != null && (i.file === path || (!i.file && !i.system && path === projRef.current?.main)))
        .map((i) => ({ line: i.line!, severity: i.kind === "error" ? "error" : "warning", message: i.message })),
    [],
  );

  const jumpTo = useCallback((line: number | null) => {
    const v = viewRef.current;
    if (!v || !line) return;
    const ln = v.state.doc.line(Math.max(1, Math.min(v.state.doc.lines, line)));
    v.dispatch({ selection: { anchor: ln.from, head: ln.to }, scrollIntoView: true });
    v.focus();
  }, []);

  useEffect(() => {
    if (!proj) return;
    let live = true;
    const path = proj.active;
    (async () => {
      const cm = cmRef.current ?? (cmRef.current = await import("./_ed-code-editor/cm"));
      const ws = wsRef.current ?? (wsRef.current = await import("./_latex/ws-editor"));
      if (!live || !host.current) return;
      const f = projRef.current?.files.find((x) => x.path === path);
      if (!isText(f)) return;
      if (!viewRef.current) viewRef.current = new cm.EditorView({ parent: host.current });
      const view = viewRef.current;
      let st = states.current.get(path);
      if (!st) {
        st = await makeState(cm, ws, f);
        if (!live) return;
        states.current.set(path, st);
      }
      view.setState(st);
      const s = settingsRef.current;
      view.dispatch({ effects: cm.settingsEffects({ dark, wrap: s.wrap, tabSize: 2, useTabs: false }) });
      ws.setDiagnostics(view, diagsFor(path));
      if (pendingJump.current?.path === path) {
        const l = pendingJump.current.line;
        pendingJump.current = null;
        requestAnimationFrame(() => jumpTo(l));
      }
    })();
    return () => {
      live = false;
      const v = viewRef.current;
      if (v && !stale.current.has(path) && states.current.has(path)) states.current.set(path, v.state);
      stale.current.delete(path);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proj?.id, proj?.active, dark, settings.wrap, gen, makeState]);
  useEffect(() => () => viewRef.current?.destroy(), []);

  // New diagnostics after a compile go into the open editor.
  useEffect(() => {
    const v = viewRef.current;
    if (v && wsRef.current && proj) wsRef.current.setDiagnostics(v, diagsFor(proj.active));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issues]);

  function setActive(path: string) {
    update((p) => ({ ...p, active: path }));
    setSelected(path);
  }

  function gotoLine(path: string | null, line: number | null) {
    const target = path && files.some((f) => f.path === path) ? path : main;
    setMobile("editor");
    if (target !== active) {
      pendingJump.current = { path: target, line };
      setActive(target);
    } else jumpTo(line);
  }

  // Rebuild editor states for these paths (their text changed outside the editor).
  function invalidate(paths: string[]) {
    for (const p of paths) {
      states.current.delete(p);
      stale.current.add(p);
    }
    setGen((g) => g + 1);
  }

  // ---- Compile ----
  async function compile() {
    const p = projRef.current;
    if (!p) return;
    if (busy.current) {
      dirty.current = true;
      return;
    }
    busy.current = true;
    dirty.current = false;
    setErr(null);
    setNotice(null);
    stopReason.current = null;
    const k = p.engine;
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      let eng = engines.get(k);
      if (!eng) engines.set(k, (eng = new TexEngine(k)));
      if (!eng.ready) {
        setPhase("engine");
        setEngineProgress(0);
        await eng.load(setEngineProgress);
      }
      setPhase("compile");
      const t0 = performance.now();
      // The engine writes the PDF next to the job in the project root, so a main file in a folder gets a root wrapper.
      const sub = p.main.includes("/");
      const fs: WsFile[] = sub ? [...p.files, { path: WRAPPER, data: `\\input{${p.main}}\n` }] : p.files;
      const e = eng;
      timer = setTimeout(() => {
        stopReason.current = "timeout";
        e.terminate();
      }, TIMEOUT_MS);
      const res = await eng.compile(fs, sub ? WRAPPER : p.main, setPass);
      setElapsed(Math.round(performance.now() - t0));
      setLog(res.log);
      const iss = parseLog(res.log).map((i) => (sub && i.file === WRAPPER ? { ...i, file: p.main } : i));
      setIssues(iss);
      setLastOk(res.ok);
      if (res.ok && res.pdf) setPdf(res.pdf);
      else setOut("log");
    } catch (e) {
      if (e instanceof CancelledError || stopReason.current) setNotice(stopReason.current === "timeout" ? fmt(t.timedOut, { s: TIMEOUT_MS / 1000 }) : t.stopped);
      else {
        setErr(fmt(t.engineError, { msg: e instanceof Error ? e.message : String(e) }));
        engines.get(k)?.terminate();
        engines.delete(k);
      }
    } finally {
      if (timer) clearTimeout(timer);
      busy.current = false;
      setPhase("idle");
      setPass(0);
      void texCacheInfo().then(setCache);
      if (dirty.current && !stopReason.current) setTimeout(() => compileRef.current(), 0);
    }
  }
  compileRef.current = () => void compile();

  function stop() {
    stopReason.current = "stop";
    dirty.current = false;
    engines.get(kind)?.terminate();
  }

  // Ctrl/Cmd+S and Ctrl/Cmd+Enter anywhere in the tool (the editor handles its own).
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.key !== "s" && e.key !== "Enter")) return;
      if ((e.target as HTMLElement | null)?.closest?.(".cm-editor")) return;
      e.preventDefault();
      void flushSave();
      compileRef.current();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [flushSave]);

  // ---- Files ----
  const cwd = useMemo(() => {
    if (!proj) return "";
    if (proj.folders.includes(selected) || files.some((f) => f.path.startsWith(selected + "/"))) return selected;
    return dirOf(selected);
  }, [proj, selected, files]);

  function addFile() {
    const name = newName.trim();
    if (!name || !proj) return;
    const path = joinPath(cwd, /\.[a-z0-9]+$/i.test(name) ? name : name + ".tex");
    if (!path || files.some((f) => f.path === path)) return;
    update((p) => ({ ...p, files: [...p.files, { path, data: path.endsWith(".tex") ? `% ${baseOf(path)}\n` : "" }], active: path }));
    setSelected(path);
    setNewName("");
    setMobile("editor");
  }

  function addFolder() {
    const name = newName.trim();
    if (!name || !proj) return;
    const path = joinPath(cwd, name);
    if (!path || proj.folders.includes(path)) return;
    update((p) => ({ ...p, folders: [...p.folders, path] }));
    setSelected(path);
    setNewName("");
  }

  function addFiles(added: WsFile[]) {
    if (!added.length || !proj) return;
    update((p) => ({ ...p, files: [...p.files.filter((f) => !added.some((a) => a.path === f.path)), ...added] }));
    invalidate(added.map((a) => a.path));
    const firstText = added.find((a) => typeof a.data === "string" && /\.tex$/i.test(a.path));
    if (firstText) setSelected(firstText.path);
  }

  async function onPick(list: FileList | null, keepDirs: boolean) {
    if (!list) return;
    const added: WsFile[] = [];
    for (const file of Array.from(list)) {
      const rel = keepDirs && file.webkitRelativePath ? file.webkitRelativePath : file.name;
      const f = await toWsFile(file, joinPath(cwd, rel));
      if (f) added.push(f);
    }
    addFiles(added);
  }

  async function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    const got = await readDropped(e.dataTransfer.items, e.dataTransfer.files);
    const items = got.map((g) => (g instanceof File ? { file: g, path: g.name } : g));
    if (items.length === 1 && /\.zip$/i.test(items[0].file.name)) return void importProjectZip(items[0].file);
    const added: WsFile[] = [];
    for (const it of items) {
      const f = await toWsFile(it.file, joinPath(cwd, it.path));
      if (f) added.push(f);
    }
    addFiles(added);
  }

  function renameItem(path: string, name: string, dir: boolean) {
    if (!proj) return;
    const to = joinPath(dirOf(path), name);
    if (!to || to === path) return;
    const move = (p: string) => (p === path ? to : dir && p.startsWith(path + "/") ? to + p.slice(path.length) : p);
    if (files.some((f) => f.path === to) || proj.folders.includes(to)) return setErr(fmt(t.exists, { name: to }));
    const touched = files.filter((f) => move(f.path) !== f.path).map((f) => f.path);
    update((p) => ({ ...p, files: p.files.map((f) => ({ ...f, path: move(f.path) })), folders: p.folders.map(move), main: move(p.main), active: move(p.active) }));
    invalidate([...touched, ...touched.map(move)]);
    setSelected(to);
  }

  function deleteItem(path: string, dir: boolean) {
    if (!proj || path === main || (dir && main.startsWith(path + "/"))) return;
    if (!confirm(fmt(t.deleteConfirm, { name: path }))) return;
    const gone = (p: string) => p === path || (dir && p.startsWith(path + "/"));
    update((p) => ({ ...p, files: p.files.filter((f) => !gone(f.path)), folders: p.folders.filter((d) => !gone(d)), active: gone(p.active) ? p.main : p.active }));
    for (const f of files) if (gone(f.path)) states.current.delete(f.path);
    setSelected(main);
  }

  // ---- Projects ----
  async function createProject(p: Project) {
    await flushSave();
    await putProject(p);
    openLoaded(p);
    setProjects(await listProjects());
    setPanel("none");
  }

  async function importProjectZip(file: File) {
    try {
      const fs = await importZip(file);
      if (!fs.length) throw new Error(t.zipEmpty);
      const m = detectMain(fs) ?? fs[0].path;
      const now = Date.now();
      await createProject({ id: newId(), name: file.name.replace(/\.zip$/i, ""), engine: detectEngine(fs, m), main: m, created: now, opened: now, updated: now, files: fs, folders: [], active: m });
      setNotice(fmt(t.imported, { n: fs.length, main: m }));
    } catch (e) {
      setErr(fmt(t.zipError, { msg: e instanceof Error ? e.message : String(e) }));
    }
  }

  async function duplicateProject(id: string) {
    const p = await getProject(id);
    if (!p) return;
    const now = Date.now();
    const copy: Project = { ...p, id: newId(), name: fmt(t.copyOf, { name: p.name }), created: now, opened: p.opened - 1, updated: now, files: p.files.map((f) => ({ ...f })) };
    await putProject(copy);
    setProjects(await listProjects());
  }

  async function removeProject(id: string) {
    const meta = projects.find((x) => x.id === id);
    if (!confirm(fmt(t.deleteProjectConfirm, { name: meta?.name ?? "" }))) return;
    await deleteProject(id);
    const list = await listProjects();
    if (proj?.id === id) {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = null;
      if (list.length) {
        const p = await getProject(list[0].id);
        if (p) openLoaded(p);
      } else await createProject(fromTemplate("blank", t.untitled ?? "Project"));
    }
    setProjects(await listProjects());
  }

  async function renameProject(id: string, name: string) {
    const n = name.trim();
    setRenaming(null);
    if (!n) return;
    if (proj?.id === id) update((p) => ({ ...p, name: n }));
    else await patchMeta(id, { name: n });
    setProjects((ps) => ps.map((x) => (x.id === id ? { ...x, name: n } : x)));
  }

  async function downloadZip() {
    if (!proj) return;
    await flushSave();
    const blob = await exportZip(proj.files, proj.folders);
    download(blob, (proj.name.replace(/[^\w.-]+/g, "-") || "latex-project") + ".zip", "application/zip");
  }

  // ---- Search ----
  const results = useMemo(() => {
    const q = query;
    if (!q) return [];
    const out: { path: string; line: number; text: string }[] = [];
    const needle = matchCase ? q : q.toLowerCase();
    for (const f of lazyFiles) {
      if (!isText(f)) continue;
      f.data.split("\n").forEach((l, i) => {
        if (out.length < 300 && (matchCase ? l : l.toLowerCase()).includes(needle)) out.push({ path: f.path, line: i + 1, text: l.trim().slice(0, 140) });
      });
    }
    return out;
  }, [query, matchCase, lazyFiles]);

  function replaceAll() {
    if (!query || !proj) return;
    const re = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), matchCase ? "g" : "gi");
    const touched: string[] = [];
    let count = 0;
    const next = proj.files.map((f) => {
      if (!isText(f)) return f;
      const m = f.data.match(re);
      if (!m) return f;
      count += m.length;
      touched.push(f.path);
      return { ...f, data: f.data.replace(re, () => replace) };
    });
    update((p) => ({ ...p, files: next }));
    invalidate(touched);
    setNotice(fmt(t.replaced, { n: count, files: touched.length }));
  }

  // ---- Offline ----
  async function goOffline() {
    const ac = new AbortController();
    offlineAbort.current = ac;
    setOfflineMsg(null);
    try {
      const r = await makeOffline(offlineXe ? ["pdftex", "xetex"] : ["pdftex"], setOffline, ac.signal);
      setOfflineMsg(r.failed.length ? fmt(t.offlinePartial, { n: r.failed.length }) : t.offlineReady);
    } catch (e) {
      setOfflineMsg(e instanceof CancelledError || ac.signal.aborted ? t.stopped : fmt(t.engineError, { msg: e instanceof Error ? e.message : String(e) }));
    } finally {
      setOffline(null);
      offlineAbort.current = null;
      // The workspace engines read the cache when they start, so restart them to pick up the new files.
      engines.forEach((e) => e.terminate());
      void texCacheInfo().then(setCache);
    }
  }

  // ---- Split ----
  function dragSplit(e: React.PointerEvent) {
    const box = splitBox.current;
    if (!box) return;
    e.preventDefault();
    const rtl = getComputedStyle(box).direction === "rtl";
    const move = (ev: PointerEvent) => {
      const r = box.getBoundingClientRect();
      const x = rtl ? r.right - ev.clientX : ev.clientX - r.left;
      setSettings((s) => ({ ...s, split: Math.min(0.8, Math.max(0.2, x / r.width)) }));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  // ---- Derived UI ----
  const errors = issues.filter((i) => i.kind === "error");
  const warnings = issues.filter((i) => i.kind === "warning");
  const badboxes = issues.filter((i) => i.kind === "badbox");
  const firstError = errors[0];
  const fileOf = (i: LogIssue) => (i.file && files.some((f) => f.path === i.file) ? i.file : main);
  const engineCached = cache?.engines.includes(kind);
  const busyLabel = phase === "engine" ? fmt(t.downloadingEngine, { pct: Math.round(engineProgress * 100) }) : phase === "compile" ? (pass > 1 ? fmt(t.compilingPass, { n: pass }) : t.compiling) : "";
  const imgUrl = useMemo(() => {
    if (!activeFile || typeof activeFile.data === "string" || !IMAGE_EXT.test(activeFile.path)) return null;
    const ext = activeFile.path.split(".").pop()!.toLowerCase();
    return URL.createObjectURL(new Blob([activeFile.data as BlobPart], { type: ext === "svg" ? "image/svg+xml" : "image/" + ext.replace("jpg", "jpeg") }));
  }, [activeFile]);
  useEffect(() => () => void (imgUrl && URL.revokeObjectURL(imgUrl)), [imgUrl]);
  const textPaths = useMemo(() => new Set(files.filter((f) => typeof f.data === "string").map((f) => f.path)), [files]);
  const goPage = (n: number) => {
    const p = Math.max(1, Math.min(pages || 1, n));
    setPage(p);
    setJump((j) => ({ page: p, n: j.n + 1 }));
  };
  const offlineSize = OFFLINE_BYTES.pdftex + (offlineXe ? OFFLINE_BYTES.xetex : 0);

  if (!proj) return <p className="text-sm text-text-tertiary">{t.loading}</p>;

  return (
    <div className="space-y-3" onDragOver={(e) => (e.preventDefault(), setDragOver(true))} onDragLeave={(e) => e.currentTarget === e.target && setDragOver(false)} onDrop={(e) => void onDrop(e)}>
      {/* Toolbar */}
      <div className="panel flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" size="sm" className="max-w-[16rem] gap-1.5" onClick={() => setPanel((p) => (p === "projects" ? "none" : "projects"))} aria-expanded={panel === "projects"}>
          <FolderOpen size={15} aria-hidden="true" />
          <span className="truncate">{proj.name}</span>
        </Button>
        <Button type="button" variant="ghost" size="sm" className="gap-1.5" onClick={() => setPanel((p) => (p === "new" ? "none" : "new"))} aria-expanded={panel === "new"}>
          <Plus size={15} aria-hidden="true" />
          {t.newProject}
        </Button>
        <span className="hidden h-6 w-px bg-border sm:block" aria-hidden="true" />
        {phase === "idle" ? (
          <Button type="button" variant="primary" size="sm" className="gap-1.5" onClick={() => void compile()} title={t.compileKeys}>
            <Play size={15} aria-hidden="true" />
            {t.compile}
          </Button>
        ) : (
          <Button type="button" variant="danger" size="sm" className="gap-1.5" onClick={stop}>
            <Square size={14} aria-hidden="true" />
            {t.stop}
          </Button>
        )}
        <Select
          aria-label={t.engine}
          size="sm"
          value={kind}
          onChange={(v) => update((p) => ({ ...p, engine: v as EngineKind }))}
          containerClassName="w-36"
          options={[
            { value: "pdftex", label: "pdfLaTeX" },
            { value: "xetex", label: "XeLaTeX" },
          ]}
        />
        <Check label={t.autoCompile} v={settings.auto} set={(b) => setSettings((s) => ({ ...s, auto: b }))} />
        <div className="ms-auto flex flex-wrap items-center gap-1.5">
          <Button type="button" variant="secondary" size="sm" className="gap-1.5" disabled={!pdf} onClick={() => pdf && download(pdfBlob(pdf), baseOf(main).replace(/\.tex$/i, "") + ".pdf", "application/pdf")}>
            <Download size={15} aria-hidden="true" />
            PDF
          </Button>
          <Button type="button" variant="secondary" size="sm" className="gap-1.5" onClick={() => void downloadZip()}>
            <Download size={15} aria-hidden="true" />
            {t.zip}
          </Button>
          <IconButton label={t.settings} variant="secondary" size="sm" active={panel === "settings"} onClick={() => setPanel((p) => (p === "settings" ? "none" : "settings"))}>
            <Settings size={15} aria-hidden="true" />
          </IconButton>
          <IconButton label={t.help} variant="secondary" size="sm" active={panel === "help"} onClick={() => setPanel((p) => (p === "help" ? "none" : "help"))}>
            <List size={15} aria-hidden="true" />
          </IconButton>
        </div>
      </div>

      {/* Projects */}
      {panel === "projects" && (
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="me-auto text-sm font-semibold text-text-primary">{t.projects}</h2>
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => zipRef.current?.click()}>
              <Upload size={15} aria-hidden="true" />
              {t.importZip}
            </Button>
          </div>
          <ul className="divide-y divide-border">
            {projects.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-2 py-2">
                {renaming === m.id ? (
                  <form
                    className="min-w-0 flex-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void renameProject(m.id, renameDraft);
                    }}
                  >
                    <Input aria-label={t.projectName} value={renameDraft} onChange={(e) => setRenameDraft(e.target.value)} onBlur={() => void renameProject(m.id, renameDraft)} autoFocus />
                  </form>
                ) : (
                  <button type="button" className="min-w-0 flex-1 rounded-lg px-1 text-start focus-visible:shadow-focus focus-visible:outline-none" onClick={() => void openProject(m.id)}>
                    <span className={cn("block truncate text-sm", m.id === proj.id ? "font-semibold text-text-primary" : "text-text-primary")}>
                      {m.id === proj.id ? proj.name : m.name}
                      {m.id === proj.id && <Badge variant="brand" size="xs" className="ms-2">{t.open}</Badge>}
                    </span>
                    <span className="block text-xs text-text-tertiary">
                      {fmt(t.projectMeta, { files: m.fileCount, size: formatBytes(m.bytes), date: new Date(m.updated).toLocaleString() })} {m.engine === "xetex" ? "· XeLaTeX" : "· pdfLaTeX"}
                    </span>
                  </button>
                )}
                <span className="flex items-center">
                  <IconButton
                    label={fmt(t.renameItem, { name: m.name })}
                    size="sm"
                    onClick={() => {
                      setRenameDraft(m.id === proj.id ? proj.name : m.name);
                      setRenaming(m.id);
                    }}
                  >
                    <Pencil size={14} aria-hidden="true" />
                  </IconButton>
                  <IconButton label={fmt(t.duplicate, { name: m.name })} size="sm" onClick={() => void flushSave().then(() => duplicateProject(m.id))}>
                    <Copy size={14} aria-hidden="true" />
                  </IconButton>
                  <IconButton label={fmt(t.deleteItem, { name: m.name })} size="sm" variant="danger" onClick={() => void removeProject(m.id)}>
                    <Trash2 size={14} aria-hidden="true" />
                  </IconButton>
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <input ref={zipRef} type="file" accept=".zip,application/zip" hidden onChange={(e) => (e.target.files?.[0] && void importProjectZip(e.target.files[0]), (e.target.value = ""))} />

      {/* Template picker */}
      {panel === "new" && (
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="me-auto text-sm font-semibold text-text-primary">{t.chooseTemplate}</h2>
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => zipRef.current?.click()}>
              <Upload size={15} aria-hidden="true" />
              {t.importZip}
            </Button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {WS_TEMPLATES.map((tp) => (
              <button
                key={tp.id}
                type="button"
                className="rounded-xl border border-border p-3 text-start transition-colors hover:border-brand-primary hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none"
                onClick={() => void createProject(fromTemplate(tp.id, t["tpl_" + tp.id] ?? tp.id))}
              >
                <span className="flex items-center gap-2 text-sm font-medium text-text-primary">
                  {t["tpl_" + tp.id] ?? tp.id}
                  {tp.engine === "xetex" && (
                    <Badge size="xs" variant="info">
                      XeLaTeX
                    </Badge>
                  )}
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-text-tertiary">{t["tplDesc_" + tp.id]}</span>
              </button>
            ))}
          </div>
        </Panel>
      )}

      {/* Settings */}
      {panel === "settings" && (
        <Panel className="space-y-4">
          <div className="flex flex-wrap items-end gap-4">
            <Select
              label={t.fontSize}
              size="sm"
              value={String(settings.fontSize)}
              onChange={(v) => setSettings((s) => ({ ...s, fontSize: +v }))}
              containerClassName="w-28"
              options={[12, 13, 14, 15, 16, 18, 20].map((n) => ({ value: String(n), label: `${n} px` }))}
            />
            <Check label={t.wrap} v={settings.wrap} set={(b) => setSettings((s) => ({ ...s, wrap: b }))} />
            <Check label={t.autoCompile} v={settings.auto} set={(b) => setSettings((s) => ({ ...s, auto: b }))} />
          </div>
          <div className="space-y-2 border-t border-border pt-3">
            <h3 className="text-sm font-semibold text-text-primary">{t.offlineTitle}</h3>
            <p className="text-xs leading-5 text-text-tertiary">{fmt(t.offlineNote, { size: formatBytes(OFFLINE_BYTES.pdftex) })}</p>
            <Check label={fmt(t.offlineXe, { size: formatBytes(OFFLINE_BYTES.xetex) })} v={offlineXe} set={setOfflineXe} disabled={!!offline} />
            <div className="flex flex-wrap items-center gap-2">
              {offline ? (
                <Button type="button" size="sm" variant="danger" className="gap-1.5" onClick={() => offlineAbort.current?.abort()}>
                  <Square size={14} aria-hidden="true" />
                  {t.stop}
                </Button>
              ) : (
                <Button type="button" size="sm" variant="primary" className="gap-1.5" onClick={() => void goOffline()} disabled={phase !== "idle"}>
                  <CloudDownload size={15} aria-hidden="true" />
                  {fmt(t.offlineButton, { size: formatBytes(offlineSize) })}
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={!!offline}
                onClick={() => {
                  if (!confirm(t.clearCacheConfirm)) return;
                  engines.forEach((e) => e.terminate());
                  engines.clear();
                  void clearTexCache().then(() => texCacheInfo().then(setCache));
                }}
              >
                {t.clearCache}
              </Button>
            </div>
            {offline && (
              <p className="text-sm text-text-secondary" aria-live="polite">
                {fmt(t.offlineProgress, { done: offline.done, total: offline.total, item: offline.label })}
              </p>
            )}
            {offlineMsg && <p className="text-sm text-text-secondary">{offlineMsg}</p>}
            {cache && (
              <p className="text-xs text-text-tertiary">
                {fmt(t.cacheInfo, { files: cache.files, size: formatBytes(cache.bytes), engines: cache.engines.length ? cache.engines.map((e) => (e === "xetex" ? "XeLaTeX" : "pdfLaTeX")).join(", ") : t.none })}
              </p>
            )}
          </div>
        </Panel>
      )}

      {/* Help: intro, how-to, FAQ */}
      {panel === "help" && (
        <Panel className="space-y-3 text-sm leading-6 text-text-secondary">
          <p>{t.helpIntro}</p>
          <ol className="list-decimal space-y-1 ps-5">
            {[1, 2, 3, 4, 5, 6].map((n) => t["how" + n] && <li key={n}>{t["how" + n]}</li>)}
          </ol>
          <div className="space-y-2">
            {[1, 2, 3, 4, 5, 6, 7].map(
              (n) =>
                t["faq" + n + "q"] && (
                  <Disclosure key={n} variant="plain" summary={t["faq" + n + "q"]}>
                    <p className="pb-1">{t["faq" + n + "a"]}</p>
                  </Disclosure>
                ),
            )}
          </div>
        </Panel>
      )}

      {/* Status line */}
      <div className="flex min-h-5 flex-wrap items-center gap-x-4 gap-y-1 text-xs" aria-live="polite">
        {busyLabel ? <span className="text-sm text-text-secondary">{busyLabel}</span> : null}
        {!busyLabel && lastOk !== null && <span className={lastOk ? "text-semantic-success" : "text-semantic-error"}>{lastOk ? fmt(t.compiledIn, { s: ((elapsed ?? 0) / 1000).toFixed(1) }) : t.compileFailed}</span>}
        {!engineCached && phase === "idle" && cache && <span className="text-text-tertiary">{fmt(t.engineNote, { engine: formatBytes(ENGINE_SIZES[kind].engine), format: formatBytes(ENGINE_SIZES[kind].format) })}</span>}
        <span className="ms-auto text-text-tertiary">{saved ? t.saved : t.saving}</span>
      </div>
      {notice && <p className="text-sm text-text-secondary">{notice}</p>}
      <ErrorText msg={err} />
      {firstError && phase === "idle" && (
        <button type="button" onClick={() => gotoLine(fileOf(firstError), firstError.line)} className="block w-full rounded-xl border border-semantic-error/40 bg-semantic-error/5 px-3 py-2 text-start text-sm focus-visible:shadow-focus focus-visible:outline-none">
          <span className="me-2 font-medium text-semantic-error">{fmt(t.firstError, { n: errors.length })}</span>
          <span className="font-mono text-xs text-text-secondary" dir="ltr">
            {fileOf(firstError)}
            {firstError.line != null ? `:${firstError.line}` : ""}
          </span>
          <span className="ms-2 text-text-primary" dir="ltr">
            {firstError.message}
          </span>
        </button>
      )}

      {/* Phone tabs */}
      <div className="lg:hidden">
        <Segmented
          label={t.view}
          value={mobile}
          onChange={setMobile}
          options={[
            { value: "files", label: t.filesTab },
            { value: "editor", label: t.editorTab },
            { value: "pdf", label: t.pdfTab },
          ]}
        />
      </div>

      <div className={cn("flex flex-col gap-3 lg:h-[78vh] lg:min-h-[520px] lg:flex-row", dragOver && "rounded-2xl outline-dashed outline-2 outline-brand-primary")}>
        {/* Sidebar */}
        <aside className={cn("flex min-w-0 flex-col gap-2 rounded-2xl border border-border bg-surface-card p-2 max-lg:h-[70dvh] lg:w-64 lg:shrink-0", mobile !== "files" && "max-lg:hidden")} aria-label={t.sidebar}>
          <Segmented
            label={t.sidebar}
            size="sm"
            value={side}
            onChange={setSide}
            options={[
              { value: "files", label: t.filesTab },
              { value: "outline", label: t.outline },
              { value: "search", label: t.search },
            ]}
          />
          {side === "files" && (
            <>
              <div className="flex flex-wrap items-center gap-1">
                <div className="min-w-0 flex-1">
                  <Input aria-label={t.newFileName} placeholder={t.newFilePlaceholder} value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addFile()} dir="ltr" className="h-8 text-sm" />
                </div>
                <IconButton label={t.newFile} size="sm" variant="secondary" onClick={addFile} disabled={!newName.trim()}>
                  <FilePlus size={15} aria-hidden="true" />
                </IconButton>
                <IconButton label={t.newFolder} size="sm" variant="secondary" onClick={addFolder} disabled={!newName.trim()}>
                  <FolderPlus size={15} aria-hidden="true" />
                </IconButton>
              </div>
              <div className="flex flex-wrap gap-1">
                <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => uploadRef.current?.click()}>
                  <Upload size={14} aria-hidden="true" />
                  {t.upload}
                </Button>
                <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => folderRef.current?.click()}>
                  <FolderOpen size={14} aria-hidden="true" />
                  {t.uploadFolder}
                </Button>
              </div>
              {cwd && (
                <p className="truncate text-xs text-text-tertiary">
                  {t.addingTo}{" "}
                  <span className="font-mono" dir="ltr">
                    {cwd}/
                  </span>
                </p>
              )}
              <input ref={uploadRef} type="file" multiple hidden onChange={(e) => (void onPick(e.target.files, false), (e.target.value = ""))} />
              <input
                ref={(el) => {
                  folderRef.current = el;
                  el?.setAttribute("webkitdirectory", "");
                }}
                type="file"
                multiple
                hidden
                onChange={(e) => (void onPick(e.target.files, true), (e.target.value = ""))}
              />
              <div className="min-h-0 flex-1 overflow-auto">
                <FileTree
                  t={t}
                  paths={files.map((f) => f.path)}
                  textPaths={textPaths}
                  folders={proj.folders}
                  active={active}
                  main={main}
                  selected={selected}
                  onSelect={(path, dir) => {
                    setSelected(path);
                    if (!dir) {
                      setActive(path);
                      setMobile("editor");
                    }
                  }}
                  onRename={renameItem}
                  onDelete={deleteItem}
                  onSetMain={(path) => update((p) => ({ ...p, main: path }))}
                />
              </div>
              <p className="text-xs leading-5 text-text-tertiary">{t.dropHint}</p>
            </>
          )}
          {side === "outline" && (
            <div className="flex min-h-0 flex-1 flex-col gap-2">
              <ul className="min-h-0 flex-1 space-y-0.5 overflow-auto" aria-label={t.outline}>
                {heads.length === 0 && <li className="p-2 text-xs text-text-tertiary">{t.noOutline}</li>}
                {heads.map((h, i) => (
                  <li key={i}>
                    <button type="button" onClick={() => gotoLine(h.file, h.line)} className="block w-full truncate rounded-lg py-1 pe-2 text-start text-sm text-text-secondary hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none" style={{ paddingInlineStart: 6 + h.level * 10 }} dir="ltr">
                      {h.title}
                    </button>
                  </li>
                ))}
              </ul>
              <div className="rounded-xl bg-surface-section p-2 text-xs text-text-secondary">
                <p className="font-medium text-text-primary">{fmt(t.wordsTotal, { n: (words.text + words.headers + words.captions).toLocaleString() })}</p>
                <p>{fmt(t.wordsDetail, { text: words.text, headers: words.headers, captions: words.captions, math: words.inline + words.display })}</p>
              </div>
            </div>
          )}
          {side === "search" && (
            <div className="flex min-h-0 flex-1 flex-col gap-2">
              <Input aria-label={t.findInProject} placeholder={t.findInProject} value={query} onChange={(e) => setQuery(e.target.value)} dir="ltr" className="h-8 text-sm" />
              <Input aria-label={t.replaceWith} placeholder={t.replaceWith} value={replace} onChange={(e) => setReplace(e.target.value)} dir="ltr" className="h-8 text-sm" />
              <div className="flex flex-wrap items-center gap-2">
                <Check label={t.matchCase} v={matchCase} set={setMatchCase} />
                <Button type="button" size="sm" variant="secondary" className="ms-auto" disabled={!query || !results.length} onClick={replaceAll}>
                  {t.replaceAll}
                </Button>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="gap-1.5 self-start"
                onClick={() => {
                  const v = viewRef.current;
                  if (v && cmRef.current) {
                    setMobile("editor");
                    cmRef.current.openSearchPanel(v);
                  }
                }}
              >
                <Search size={14} aria-hidden="true" />
                {t.findInFile}
              </Button>
              <p className="text-xs text-text-tertiary" aria-live="polite">
                {query ? fmt(t.matches, { n: results.length }) : ""}
              </p>
              <ul className="min-h-0 flex-1 space-y-0.5 overflow-auto">
                {results.map((r, i) => (
                  <li key={i}>
                    <button type="button" onClick={() => gotoLine(r.path, r.line)} className="block w-full rounded-lg px-2 py-1 text-start hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none" dir="ltr">
                      <span className="block truncate font-mono text-[11px] text-text-tertiary">
                        {r.path}:{r.line}
                      </span>
                      <span className="block truncate text-xs text-text-primary">{r.text}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>

        {/* Editor + output, resizable */}
        <div ref={splitBox} className="flex min-w-0 flex-1 flex-col gap-3 lg:flex-row lg:gap-0" style={{ ["--split" as string]: `${settings.split * 100}%` }}>
          <section className={cn("flex min-w-0 flex-col gap-1.5 max-lg:h-[70dvh] lg:shrink-0 lg:grow-0 lg:basis-[var(--split)]", mobile !== "editor" && "max-lg:hidden")} aria-label={t.editorTab}>
            <div className="flex min-h-8 items-center gap-2 text-xs text-text-tertiary">
              <span className="truncate font-mono" dir="ltr">
                {active}
              </span>
              {isText(activeFile) && /\.tex$/i.test(active) && active !== main && (
                <Button type="button" size="sm" variant="ghost" onClick={() => update((p) => ({ ...p, main: active }))}>
                  {t.setMain}
                </Button>
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-hidden rounded-2xl border border-border bg-surface-card shadow-card" dir="ltr" style={{ ["--ced-font" as string]: `${settings.fontSize}px` }}>
              <div ref={host} className={cn("h-full", !isText(activeFile) && "hidden")} />
              {!isText(activeFile) && activeFile && (
                <div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-sm text-text-secondary">
                  {imgUrl ? <img src={imgUrl} alt={activeFile.path} className="max-h-[80%] max-w-full object-contain" /> : null}
                  <span>
                    {activeFile.path} ({formatBytes((activeFile.data as Uint8Array).length)})
                  </span>
                </div>
              )}
            </div>
          </section>

          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={t.resize}
            aria-valuenow={Math.round(settings.split * 100)}
            aria-valuemin={20}
            aria-valuemax={80}
            tabIndex={0}
            onPointerDown={dragSplit}
            onDoubleClick={() => setSettings((s) => ({ ...s, split: 0.5 }))}
            onKeyDown={(e) => {
              const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
              const d = e.key === "ArrowLeft" ? -0.05 : e.key === "ArrowRight" ? 0.05 : 0;
              if (!d) return;
              e.preventDefault();
              setSettings((s) => ({ ...s, split: Math.min(0.8, Math.max(0.2, s.split + (rtl ? -d : d))) }));
            }}
            className="group hidden w-3 shrink-0 cursor-col-resize items-center justify-center focus-visible:outline-none lg:flex"
          >
            <span className="h-12 w-1 rounded-full bg-border transition-colors group-hover:bg-brand-primary group-focus-visible:bg-brand-primary" />
          </div>

          <section className={cn("flex min-w-0 flex-1 flex-col gap-1.5 max-lg:h-[70dvh]", mobile !== "pdf" && "max-lg:hidden")} aria-label={t.output}>
            <div className="flex min-h-8 flex-wrap items-center justify-between gap-1.5">
              <Segmented
                label={t.output}
                size="sm"
                value={out}
                onChange={setOut}
                options={[
                  { value: "pdf", label: "PDF" },
                  { value: "log", label: fmt(t.logTab, { e: errors.length, w: warnings.length }) },
                ]}
              />
              {out === "pdf" && pdf && (
                <div className="flex items-center gap-0.5">
                  <IconButton label={t.prevPage} size="sm" onClick={() => goPage(page - 1)} disabled={page <= 1}>
                    <ChevronLeft size={15} className="rtl:rotate-180" aria-hidden="true" />
                  </IconButton>
                  <span className="min-w-14 text-center text-xs tabular-nums text-text-secondary" dir="ltr">
                    {page} / {pages}
                  </span>
                  <IconButton label={t.nextPage} size="sm" onClick={() => goPage(page + 1)} disabled={page >= pages}>
                    <ChevronRight size={15} className="rtl:rotate-180" aria-hidden="true" />
                  </IconButton>
                  <IconButton label={t.zoomOut} size="sm" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}>
                    <ZoomOut size={15} aria-hidden="true" />
                  </IconButton>
                  <span className="w-11 text-center text-xs tabular-nums text-text-secondary" dir="ltr">
                    {Math.round(zoom * 100)}%
                  </span>
                  <IconButton label={t.zoomIn} size="sm" onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}>
                    <ZoomIn size={15} aria-hidden="true" />
                  </IconButton>
                  <IconButton label={t.fitWidth} size="sm" active={zoom === 1} onClick={() => setZoom(1)}>
                    <Maximize size={15} aria-hidden="true" />
                  </IconButton>
                </div>
              )}
            </div>
            <div className={cn("min-h-0 flex-1 overflow-hidden rounded-2xl border border-border bg-surface-section", out !== "pdf" && "hidden")}>
              {pdf ? <WsPdf bytes={pdf} label={t.pdfPreview} zoom={zoom} jump={jump} onPages={setPages} onPage={setPage} /> : <p className="p-6 text-sm text-text-tertiary">{t.noPdf}</p>}
            </div>
            {out === "log" && (
              <Panel className="min-h-0 flex-1 space-y-3 overflow-auto">
                {issues.length === 0 && <p className="text-sm text-text-tertiary">{log ? t.noIssues : t.noLog}</p>}
                <ul className="space-y-1.5">
                  {[...errors, ...warnings].map((i, n) => (
                    <li key={n}>
                      <button type="button" onClick={() => gotoLine(fileOf(i), i.line)} className="w-full rounded-lg border border-border px-3 py-2 text-start text-sm hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none">
                        <span className={cn("me-2 font-medium", i.kind === "error" ? "text-semantic-error" : "text-semantic-warning")}>{i.kind === "error" ? t.error : t.warning}</span>
                        <span className="me-2 font-mono text-xs text-text-tertiary" dir="ltr">
                          {i.system ? t.inPackage : fileOf(i)}
                          {i.line != null && !i.system ? `:${i.line}` : ""}
                        </span>
                        <span className="text-text-primary" dir="ltr">
                          {i.message}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {badboxes.length > 0 && (
                  <Disclosure variant="plain" summary={fmt(t.badBoxes, { n: badboxes.length })}>
                    <ul className="space-y-1">
                      {badboxes.map((i, n) => (
                        <li key={n}>
                          <button type="button" onClick={() => gotoLine(fileOf(i), i.line)} className="w-full rounded-lg px-2 py-1 text-start font-mono text-xs text-text-secondary hover:bg-surface-section" dir="ltr">
                            {fileOf(i)}
                            {i.line != null ? `:${i.line}` : ""} {i.message}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </Disclosure>
                )}
                {log && (
                  <Disclosure variant="plain" summary={t.rawLog}>
                    <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-surface-section p-2 font-mono text-xs text-text-secondary" dir="ltr">
                      {log}
                    </pre>
                  </Disclosure>
                )}
              </Panel>
            )}
          </section>
        </div>
      </div>
      <p className="text-xs leading-5 text-text-tertiary">{t.privacy}</p>
    </div>
  );
}
