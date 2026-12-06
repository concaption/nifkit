"use client";
// Code editor: a VS Code-lite workspace of text files. CodeMirror 6 (loaded on demand) does the editing;
// this file owns the workspace (files, tabs, settings), menus, panels, export and the recovery copy.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { EditorState, Text } from "@codemirror/state";
import type { EditorView, ViewUpdate } from "@codemirror/view";
import {
  Close,
  Code2,
  Download,
  Eye,
  File as FileIcon,
  FilePlus,
  Folder,
  FolderOpen,
  Hash,
  Keyboard,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  PanelLeft,
  PanelRight,
  Pencil,
  Redo2,
  Search,
  Trash2,
  Undo2,
  Wand2,
  CornerDownLeft,
  ZoomIn,
  ZoomOut,
} from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { Switch } from "@/components/ui/Switch";
import { cn } from "@/lib/utils";
import { FileDrop, Segmented, copyText, download, fmt, formatBytes, type ToolProps, useRecordFiles } from "../kit";
import { LANGS, defaultExt, detectLang, langById } from "./langs";
import { Minimap } from "./Minimap";
import { sampleFiles } from "./sample";
import {
  Dialog,
  EditorFrame,
  MenuBar,
  Notice,
  PanelTitle,
  RecoveryBanner,
  ShortcutsDialog,
  SidePanel,
  StatusBar,
  StatusButton,
  ToolSep,
  Toolbar,
  filesFromDrop,
  isTyping,
  matchKey,
  useDarkTheme,
  useRecovery,
  useWide,
  type Menu,
} from "./shell";
import { ENC_LABEL, convertIndent, decodeBytes, detectEol, detectIndent, encodeText, freeName, looksBinary, normalizeEol, trimTrailing, type Enc, type Eol } from "./text";

type CM = typeof import("./cm");
type Meta = {
  id: string;
  name: string;
  path: string;
  lang: string;
  langAuto: boolean;
  enc: Enc;
  bom: boolean;
  eol: Eol;
  tabSize: number;
  useTabs: boolean;
  dirty: boolean;
  size: number;
};
type Saved = Omit<Meta, "size"> & { text: string };
type Snapshot = { files: Saved[]; tabs: string[]; active: string | null };

const MAX_FILE = 20 * 1024 * 1024;
const MAX_FILES = 2000;
const MAX_RECOVERY = 25_000_000;
const SKIP_DIRS = new Set([".git", "node_modules", ".next", "dist", "build", ".cache", "__pycache__", ".venv"]);
const PREFS = "toolkit:code-editor:prefs";
const uid = () => Math.random().toString(36).slice(2, 10);
const dirOf = (rel: string) => rel.split("/").slice(0, -1).join("/");
const fullPath = (m: Meta) => (m.path ? `${m.path}/${m.name}` : m.name);

export default function CodeEditor({ t, c }: ToolProps) {
  const dark = useDarkTheme();
  const wide = useWide();
  const [files, setFiles] = useState<Meta[]>([]);
  const [tabs, setTabs] = useState<string[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const [left, setLeft] = useState(true);
  const [right, setRight] = useState(false);
  const [wrap, setWrap] = useState(false);
  const [minimap, setMinimap] = useState(true);
  const [preview, setPreview] = useState(true);
  const [fontSize, setFontSize] = useState(14);
  const [cursor, setCursor] = useState({ line: 1, col: 1, sel: 0, cursors: 1 });
  const [rev, setRev] = useState(0);
  const [notice, setNotice] = useState<{ text: string; tone?: "info" | "error" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadingCm, setLoadingCm] = useState(false);
  const [dialog, setDialog] = useState<null | "rename" | "shortcuts" | "about">(null);
  const [renameTo, setRenameTo] = useState("");
  const [previewHtml, setPreviewHtml] = useState("");
  const [tooBig, setTooBig] = useState(false);

  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const cmRef = useRef<CM | null>(null);
  const states = useRef(new Map<string, EditorState>());
  const texts = useRef(new Map<string, string>());
  const saved = useRef(new Map<string, Text | null>());
  const forced = useRef(new Set<string>());
  const bytes = useRef(new Map<string, Uint8Array>());
  const filesRef = useRef(files);
  filesRef.current = files;
  const activeRef = useRef(active);
  const openInput = useRef<HTMLInputElement>(null);
  // The empty-state FileDrop restores; the editor keeps its own files. Open only records.
  const record = useRecordFiles();
  const folderInput = useRef<HTMLInputElement>(null);
  const [viewObj, setViewObj] = useState<EditorView | null>(null);

  const meta = files.find((f) => f.id === active) ?? null;
  const lang = meta ? langById(meta.lang) : null;

  // Narrow screens start with the file list closed.
  useEffect(() => setLeft(wide), [wide]);
  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(PREFS) ?? "{}");
      if (typeof p.wrap === "boolean") setWrap(p.wrap);
      if (typeof p.minimap === "boolean") setMinimap(p.minimap);
      if (typeof p.preview === "boolean") setPreview(p.preview);
      if (typeof p.fontSize === "number") setFontSize(p.fontSize);
    } catch {}
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(PREFS, JSON.stringify({ wrap, minimap, preview, fontSize }));
    } catch {}
  }, [wrap, minimap, preview, fontSize]);

  const phrases = useMemo(
    () => ({
      Find: t.cmFind,
      Replace: t.cmReplace,
      next: t.cmNext,
      previous: t.cmPrevious,
      all: t.cmAll,
      "match case": t.cmMatchCase,
      regexp: t.cmRegexp,
      "by word": t.cmByWord,
      replace: t.cmReplaceOne,
      "replace all": t.cmReplaceAll,
      close: t.cmClose,
      "Go to line": t.cmGoToLine,
      go: t.cmGo,
      "current match": t.cmCurrentMatch,
      "on line": t.cmOnLine,
      "replaced $ matches": t.cmReplacedN,
      "replaced match on line $": t.cmReplacedOnLine,
    }),
    [t],
  );

  // ------------------------------------------------------------ text access

  const docOf = useCallback((id: string): string => {
    if (id === activeRef.current && viewRef.current) return viewRef.current.state.doc.toString();
    const st = states.current.get(id);
    return st ? st.doc.toString() : (texts.current.get(id) ?? "");
  }, []);

  const patch = useCallback((id: string, p: Partial<Meta>) => setFiles((fs) => fs.map((f) => (f.id === id ? { ...f, ...p } : f))), []);

  // ------------------------------------------------------------ recovery

  const recovery = useRecovery<Snapshot>("code-editor", () => {
    const fs = filesRef.current;
    if (!fs.length) return null;
    let total = 0;
    const out: Saved[] = [];
    for (const f of fs) {
      const text = docOf(f.id);
      total += text.length;
      if (total > MAX_RECOVERY) {
        setTooBig(true);
        return null;
      }
      const { size: _size, ...rest } = f;
      void _size;
      out.push({ ...rest, text });
    }
    setTooBig(false);
    return { files: out, tabs, active: activeRef.current };
  });
  const touch = recovery.touch;
  useEffect(() => touch(), [files, tabs, active, touch]);

  // ------------------------------------------------------------ CodeMirror

  const ensureCm = useCallback(async () => {
    if (cmRef.current) return cmRef.current;
    setLoadingCm(true);
    try {
      cmRef.current = await import("./cm");
    } finally {
      setLoadingCm(false);
    }
    return cmRef.current;
  }, []);

  const listener = useCallback(
    (u: ViewUpdate) => {
      const id = activeRef.current;
      if (!id) return;
      if (u.docChanged) {
        const base = saved.current.get(id);
        const dirty = forced.current.has(id) || !base || !u.state.doc.eq(base);
        if (filesRef.current.find((f) => f.id === id)?.dirty !== dirty) patch(id, { dirty });
        setRev((r) => r + 1);
        touch();
      }
      if (u.docChanged || u.selectionSet) {
        const sel = u.state.selection;
        const head = sel.main.head;
        const line = u.state.doc.lineAt(head);
        const tab = u.state.tabSize;
        let col = 0;
        for (const ch of line.text.slice(0, head - line.from)) col = ch === "\t" ? col + tab - (col % tab) : col + 1;
        setCursor({ line: line.number, col: col + 1, sel: sel.ranges.reduce((n, r) => n + (r.to - r.from), 0), cursors: sel.ranges.length });
      }
    },
    [patch, touch],
  );

  const ensureView = useCallback(
    (cm: CM) => {
      if (viewRef.current) return viewRef.current;
      const v = new cm.EditorView({ parent: host.current! });
      viewRef.current = v;
      setViewObj(v);
      return v;
    },
    [],
  );
  useEffect(() => () => viewRef.current?.destroy(), []);

  const settingsFor = useCallback((m: Meta) => ({ dark, wrap, tabSize: m.tabSize, useTabs: m.useTabs }), [dark, wrap]);
  const settingsRef = useRef(settingsFor);
  settingsRef.current = settingsFor;

  const extraKeys = useCallback((cm: CM) => cm.keymap.of([{ key: "Mod-g", run: cm.gotoLine }]), []);

  const activate = useCallback(
    async (id: string, focus = true) => {
      const m = filesRef.current.find((f) => f.id === id);
      if (!m) return;
      const cm = await ensureCm();
      const view = ensureView(cm);
      const cur = activeRef.current;
      if (cur && cur !== id && filesRef.current.some((f) => f.id === cur)) states.current.set(cur, view.state);
      const langExt = await cm.loadLang(m.lang);
      let st = states.current.get(id);
      if (!st) {
        st = cm.createState(texts.current.get(id) ?? "", langExt, settingsRef.current(m), phrases, listener, extraKeys(cm));
        texts.current.delete(id);
        if (!saved.current.has(id)) saved.current.set(id, m.dirty ? null : st.doc);
      }
      states.current.delete(id);
      activeRef.current = id;
      view.setState(st);
      view.dispatch({ effects: [...cm.settingsEffects(settingsRef.current(m)), cm.langEffect(langExt)] });
      setActive(id);
      setTabs((ts) => (ts.includes(id) ? ts : [...ts, id]));
      const head = st.selection.main.head;
      const line = st.doc.lineAt(head);
      setCursor({ line: line.number, col: head - line.from + 1, sel: 0, cursors: st.selection.ranges.length });
      setRev((r) => r + 1);
      if (focus) requestAnimationFrame(() => view.focus());
    },
    [ensureCm, ensureView, listener, phrases, extraKeys],
  );

  // Theme, wrap and indentation follow the settings live.
  useEffect(() => {
    const cm = cmRef.current;
    const v = viewRef.current;
    if (!cm || !v || !meta) return;
    v.dispatch({ effects: cm.settingsEffects(settingsFor(meta)) });
    // Only when a setting changes, not on every dirty-flag update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark, wrap, meta?.id, meta?.tabSize, meta?.useTabs]);

  // ------------------------------------------------------------ opening files

  const addFiles = useCallback(
    async (list: { file: File; path: string }[], open = true) => {
      let binary = 0;
      let big = 0;
      let over = 0;
      const added: Meta[] = [];
      const existing = filesRef.current;
      const byPath = new Map(existing.map((f) => [fullPath(f), f]));
      const replaced: Meta[] = [];
      for (const { file, path } of list) {
        if (existing.length + added.length >= MAX_FILES) {
          over++;
          continue;
        }
        if (file.size > MAX_FILE) {
          big++;
          continue;
        }
        const buf = new Uint8Array(await file.arrayBuffer());
        if (looksBinary(buf)) {
          binary++;
          continue;
        }
        const d = decodeBytes(buf);
        const text = normalizeEol(d.text);
        const ind = detectIndent(text) ?? { useTabs: false, size: 2 };
        const old = byPath.get(path ? `${path}/${file.name}` : file.name);
        if (old?.dirty && !confirm(fmt(t.confirmReplaceFile, { name: old.name }))) continue;
        const id = old?.id ?? uid();
        const m: Meta = { id, name: file.name, path, lang: detectLang(file.name), langAuto: true, enc: d.enc, bom: d.bom, eol: detectEol(d.text), tabSize: ind.size, useTabs: ind.useTabs, dirty: false, size: file.size };
        states.current.delete(id);
        saved.current.delete(id);
        forced.current.delete(id);
        texts.current.set(id, text);
        if (buf.length < 8 * 1024 * 1024) bytes.current.set(id, buf);
        if (old) replaced.push(m);
        else added.push(m);
      }
      const next = [...existing.map((f) => replaced.find((r) => r.id === f.id) ?? f), ...added].sort((a, b) => fullPath(a).localeCompare(fullPath(b)));
      filesRef.current = next;
      setFiles(next);
      const skipped = [binary && fmt(t.skippedBinary, { n: binary }), big && fmt(t.skippedBig, { n: big }), over && fmt(t.skippedLimit, { n: over })].filter(Boolean).join(" ");
      if (skipped) setNotice({ text: skipped });
      const first = added[0] ?? replaced[0];
      if (open && first) {
        // A replaced active file must be rebuilt from its new text.
        if (first.id === activeRef.current) activeRef.current = null;
        await activate(first.id);
      }
      if (!added.length && !replaced.length && list.length) setNotice({ text: t.nothingOpened, tone: "error" });
    },
    [activate, t],
  );

  const onPicked = (fl: FileList | null) => {
    if (!fl?.length) return;
    const list = Array.from(fl)
      .map((file) => ({ file, path: dirOf((file as File & { webkitRelativePath?: string }).webkitRelativePath ?? "") }))
      .filter((x) => !x.path.split("/").some((p) => SKIP_DIRS.has(p)));
    void addFiles(list);
  };

  const newFile = useCallback(async () => {
    const taken = new Set(filesRef.current.filter((f) => !f.path).map((f) => f.name));
    const name = freeName("untitled", ".txt", taken);
    const id = uid();
    const m: Meta = { id, name, path: "", lang: "plain", langAuto: true, enc: "utf-8", bom: false, eol: "\n", tabSize: 2, useTabs: false, dirty: false, size: 0 };
    texts.current.set(id, "");
    const next = [...filesRef.current, m];
    filesRef.current = next;
    setFiles(next);
    await activate(id);
    setRenameTo(name);
    setDialog("rename");
  }, [activate]);

  // ------------------------------------------------------------ closing

  const closeTab = useCallback(
    (id: string) => {
      const idx = tabs.indexOf(id);
      const rest = tabs.filter((x) => x !== id);
      setTabs(rest);
      if (id === activeRef.current) {
        const v = viewRef.current;
        if (v) states.current.set(id, v.state);
        const nextId = rest[Math.min(idx, rest.length - 1)];
        if (nextId) void activate(nextId);
        else {
          activeRef.current = null;
          setActive(null);
        }
      }
    },
    [tabs, activate],
  );

  const removeFiles = useCallback(
    (ids: string[]) => {
      const dirty = filesRef.current.filter((f) => ids.includes(f.id) && f.dirty);
      if (dirty.length && !confirm(fmt(t.confirmDiscard, { n: dirty.length }))) return;
      for (const id of ids) {
        states.current.delete(id);
        texts.current.delete(id);
        saved.current.delete(id);
        forced.current.delete(id);
        bytes.current.delete(id);
      }
      const next = filesRef.current.filter((f) => !ids.includes(f.id));
      filesRef.current = next;
      setFiles(next);
      const rest = tabs.filter((x) => !ids.includes(x));
      setTabs(rest);
      if (activeRef.current && ids.includes(activeRef.current)) {
        activeRef.current = null;
        setActive(null);
        const nextId = rest[0] ?? next[0]?.id;
        if (nextId) void activate(nextId);
      }
    },
    [tabs, activate, t],
  );

  // ------------------------------------------------------------ saving

  const markSaved = (id: string) => {
    forced.current.delete(id);
    const doc = id === activeRef.current ? viewRef.current?.state.doc : states.current.get(id)?.doc;
    saved.current.set(id, doc ?? null);
    if (!doc) saved.current.delete(id);
  };

  const downloadCurrent = useCallback(() => {
    if (!meta) return;
    const data = encodeText(docOf(meta.id), meta.eol, meta.bom);
    download(new Blob([data as BlobPart], { type: "text/plain;charset=utf-8" }), meta.name);
    markSaved(meta.id);
    patch(meta.id, { dirty: false });
  }, [meta, docOf, patch]);

  const downloadAll = useCallback(async () => {
    const fs = filesRef.current;
    if (!fs.length) return;
    setBusy(true);
    try {
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      for (const f of fs) zip.file(fullPath(f), encodeText(docOf(f.id), f.eol, f.bom));
      const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
      const root = fs[0].path.split("/")[0];
      download(blob, `${root && fs.every((f) => f.path.split("/")[0] === root) ? root : "files"}.zip`);
      for (const f of fs) markSaved(f.id);
      setFiles((x) => x.map((f) => ({ ...f, dirty: false })));
    } finally {
      setBusy(false);
    }
  }, [docOf]);

  // ------------------------------------------------------------ editing commands

  const run = useCallback((fn: (v: EditorView, cm: CM) => unknown) => {
    const v = viewRef.current;
    const cm = cmRef.current;
    if (!v || !cm || !activeRef.current) return;
    fn(v, cm);
    v.focus();
  }, []);

  const format = useCallback(async () => {
    if (!meta || !lang) return;
    if (!lang.format) return setNotice({ text: fmt(t.noFormatter, { lang: lang.label }) });
    const v = viewRef.current;
    const cm = cmRef.current;
    if (!v || !cm) return;
    setBusy(true);
    try {
      const { formatCode } = await import("./format");
      const out = normalizeEol(await formatCode(lang.format, v.state.doc.toString(), { tabWidth: meta.tabSize, useTabs: meta.useTabs }));
      if (out !== v.state.doc.toString()) cm.replaceDoc(v, out);
      setNotice(null);
    } catch (e) {
      setNotice({ text: fmt(t.formatFailed, { msg: (e instanceof Error ? e.message : String(e)).split("\n")[0] }), tone: "error" });
    } finally {
      setBusy(false);
    }
  }, [meta, lang, t]);

  const setLang = useCallback(
    async (id: string, langId: string) => {
      patch(id, { lang: langId, langAuto: false });
      if (id !== activeRef.current) return;
      const cm = cmRef.current;
      const v = viewRef.current;
      if (!cm || !v) return;
      v.dispatch({ effects: cm.langEffect(await cm.loadLang(langId)) });
    },
    [patch],
  );

  const forceDirty = (id: string, p: Partial<Meta>) => {
    forced.current.add(id);
    patch(id, { ...p, dirty: true });
  };

  const convertIndentation = (toTabs: boolean) => {
    if (!meta) return;
    run((v, cm) => cm.replaceDoc(v, convertIndent(v.state.doc.toString(), toTabs, meta.tabSize)));
    patch(meta.id, { useTabs: toTabs });
  };

  const reopenAs = async (enc: Enc) => {
    if (!meta) return;
    const b = bytes.current.get(meta.id);
    if (!b) return setNotice({ text: t.reopenUnavailable, tone: "error" });
    if (meta.dirty && !confirm(fmt(t.confirmReplaceFile, { name: meta.name }))) return;
    const d = decodeBytes(b, enc);
    states.current.delete(meta.id);
    saved.current.delete(meta.id);
    forced.current.delete(meta.id);
    texts.current.set(meta.id, normalizeEol(d.text));
    const m = { ...meta, enc: d.enc, bom: d.bom, dirty: false };
    filesRef.current = filesRef.current.map((f) => (f.id === m.id ? m : f));
    setFiles(filesRef.current);
    activeRef.current = null;
    await activate(m.id);
  };

  const doRename = () => {
    if (!meta) return setDialog(null);
    const name = renameTo.trim();
    if (!name || /[\\/]/.test(name)) return;
    const p: Partial<Meta> = { name };
    if (meta.langAuto) {
      const l = detectLang(name);
      if (l !== meta.lang) {
        p.lang = l;
        void (async () => {
          const cm = cmRef.current;
          const v = viewRef.current;
          if (cm && v && activeRef.current === meta.id) v.dispatch({ effects: cm.langEffect(await cm.loadLang(l)) });
        })();
      }
    }
    patch(meta.id, p);
    setDialog(null);
  };

  // ------------------------------------------------------------ preview

  const showPreview = preview && !!lang?.preview;
  useEffect(() => {
    if (!showPreview || !meta) return;
    let live = true;
    const id = setTimeout(async () => {
      const src = docOf(meta.id);
      if (lang?.preview === "html") return live && setPreviewHtml(src);
      const { renderMarkdown, htmlDocument } = await import("../_text/md");
      const body = await renderMarkdown(src, { newTab: true });
      if (live) setPreviewHtml(htmlDocument(body, meta.name));
    }, 300);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [rev, showPreview, meta?.id, lang?.preview, docOf, meta]);

  // ------------------------------------------------------------ drop + restore

  const onDropData = useCallback(
    async (dt: DataTransfer) => {
      const list = await filesFromDrop(dt, (n) => SKIP_DIRS.has(n));
      void addFiles(list);
    },
    [addFiles],
  );

  const restore = async (yes: boolean) => {
    const snap = recovery.answer(yes);
    if (!snap) return;
    if (filesRef.current.some((f) => f.dirty) && !confirm(t.confirmRestore)) return;
    states.current.clear();
    saved.current.clear();
    forced.current.clear();
    bytes.current.clear();
    texts.current.clear();
    const fs: Meta[] = snap.files.map(({ text, ...m }) => {
      texts.current.set(m.id, text);
      if (m.dirty) forced.current.add(m.id);
      return { ...m, size: text.length };
    });
    filesRef.current = fs;
    activeRef.current = null;
    setFiles(fs);
    setTabs(snap.tabs.filter((id) => fs.some((f) => f.id === id)));
    const target = snap.active && fs.some((f) => f.id === snap.active) ? snap.active : fs[0]?.id;
    if (target) await activate(target, false);
  };

  // ------------------------------------------------------------ keyboard

  const toggleFull = useCallback(() => setFull((f) => !f), []);
  const keys: { spec: string; run: () => void }[] = [
    { spec: "Mod+s", run: downloadCurrent },
    { spec: "Mod+Shift+s", run: () => void downloadAll() },
    { spec: "Mod+o", run: () => openInput.current?.click() },
    { spec: "Alt+n", run: () => void newFile() },
    { spec: "Alt+w", run: () => active && closeTab(active) },
    { spec: "Alt+z", run: () => setWrap((w) => !w) },
    { spec: "Alt+p", run: () => setPreview((p) => !p) },
    { spec: "Shift+Alt+f", run: () => void format() },
    { spec: "F1", run: () => setDialog("shortcuts") },
  ];
  const onKeyDownCapture = (e: React.KeyboardEvent) => {
    if (document.querySelector("[data-ed-modal]")) return;
    for (const k of keys)
      if (matchKey(e, k.spec)) {
        e.preventDefault();
        e.stopPropagation();
        k.run();
        return;
      }
    if (!isTyping(e) && matchKey(e, "Mod+z")) (e.preventDefault(), run((v, cm) => cm.undo(v)));
  };

  // ------------------------------------------------------------ menus

  const hasFile = !!meta;
  const menus: Menu[] = [
    {
      label: t.menuFile,
      items: [
        { label: t.newFile, shortcut: "Alt+N", onSelect: () => void newFile() },
        { label: t.openFiles, shortcut: "Mod+O", onSelect: () => openInput.current?.click() },
        { label: t.openFolder, onSelect: () => folderInput.current?.click() },
        { sep: true },
        { label: t.rename, onSelect: () => meta && (setRenameTo(meta.name), setDialog("rename")), disabled: !hasFile },
        { label: t.downloadFile, shortcut: "Mod+S", onSelect: downloadCurrent, disabled: !hasFile },
        { label: t.downloadZip, shortcut: "Mod+Shift+S", onSelect: () => void downloadAll(), disabled: !files.length },
        { label: t.copyAll, onSelect: () => meta && void copyText(docOf(meta.id)).then(() => setNotice({ text: t.copiedFile })), disabled: !hasFile },
        { sep: true },
        { label: fmt(t.reopenAs, { enc: "UTF-8" }), onSelect: () => void reopenAs("utf-8"), disabled: !hasFile },
        { label: fmt(t.reopenAs, { enc: "UTF-16 LE" }), onSelect: () => void reopenAs("utf-16le"), disabled: !hasFile },
        { label: fmt(t.reopenAs, { enc: "UTF-16 BE" }), onSelect: () => void reopenAs("utf-16be"), disabled: !hasFile },
        { label: fmt(t.reopenAs, { enc: "Latin-1" }), onSelect: () => void reopenAs("latin1"), disabled: !hasFile },
        { sep: true },
        { label: t.closeTab, shortcut: "Alt+W", onSelect: () => active && closeTab(active), disabled: !hasFile },
        { label: t.closeAll, onSelect: () => removeFiles(files.map((f) => f.id)), disabled: !files.length },
      ],
    },
    {
      label: t.menuEdit,
      items: [
        { label: t.undo, shortcut: "Mod+Z", onSelect: () => run((v, cm) => cm.undo(v)), disabled: !hasFile },
        { label: t.redo, shortcut: "Mod+Shift+Z", onSelect: () => run((v, cm) => cm.redo(v)), disabled: !hasFile },
        { sep: true },
        { label: t.find, shortcut: "Mod+F", onSelect: () => run((v, cm) => cm.openSearchPanel(v)), disabled: !hasFile },
        { label: t.replace, shortcut: "Mod+F", onSelect: () => run((v, cm) => cm.openSearchPanel(v)), disabled: !hasFile },
        { label: t.goToLine, shortcut: "Mod+G", onSelect: () => run((v, cm) => cm.gotoLine(v)), disabled: !hasFile },
        { sep: true },
        { label: t.selectAll, shortcut: "Mod+A", onSelect: () => run((v, cm) => cm.selectAll(v)), disabled: !hasFile },
        { label: t.selectNext, shortcut: "Mod+D", onSelect: () => run((v, cm) => cm.selectNextOccurrence(v)), disabled: !hasFile },
        { label: t.cursorAbove, shortcut: "Mod+Alt+ArrowUp", onSelect: () => run((v, cm) => cm.addCursorAbove(v)), disabled: !hasFile },
        { label: t.cursorBelow, shortcut: "Mod+Alt+ArrowDown", onSelect: () => run((v, cm) => cm.addCursorBelow(v)), disabled: !hasFile },
        { label: t.toggleComment, shortcut: "Mod+/", onSelect: () => run((v, cm) => cm.toggleComment(v)), disabled: !hasFile },
        { sep: true },
        { label: t.formatDoc, shortcut: "Shift+Alt+F", onSelect: () => void format(), disabled: !lang?.format },
        { label: t.toSpaces, onSelect: () => convertIndentation(false), disabled: !hasFile },
        { label: t.toTabs, onSelect: () => convertIndentation(true), disabled: !hasFile },
        { label: t.trimTrailing, onSelect: () => run((v, cm) => cm.replaceDoc(v, trimTrailing(v.state.doc.toString()))), disabled: !hasFile },
        { label: t.sortLines, onSelect: () => run((v, cm) => cm.transformSelections(v, (s) => s.split("\n").sort((a, b) => a.localeCompare(b)).join("\n"))), disabled: !hasFile },
        { label: t.upperCase, onSelect: () => run((v, cm) => cm.transformSelections(v, (s) => s.toUpperCase())), disabled: !hasFile },
        { label: t.lowerCase, onSelect: () => run((v, cm) => cm.transformSelections(v, (s) => s.toLowerCase())), disabled: !hasFile },
      ],
    },
    {
      label: t.menuView,
      items: [
        { label: t.fileList, checked: left, onSelect: () => setLeft((x) => !x) },
        { label: t.properties, checked: right, onSelect: () => setRight((x) => !x) },
        { label: t.previewPane, shortcut: "Alt+P", checked: preview, onSelect: () => setPreview((x) => !x) },
        { label: t.minimap, checked: minimap, onSelect: () => setMinimap((x) => !x) },
        { label: t.wordWrap, shortcut: "Alt+Z", checked: wrap, onSelect: () => setWrap((x) => !x) },
        { sep: true },
        { label: t.foldAll, onSelect: () => run((v, cm) => cm.foldAll(v)), disabled: !hasFile },
        { label: t.unfoldAll, onSelect: () => run((v, cm) => cm.unfoldAll(v)), disabled: !hasFile },
        { sep: true },
        { label: t.zoomIn, onSelect: () => setFontSize((s) => Math.min(28, s + 1)) },
        { label: t.zoomOut, onSelect: () => setFontSize((s) => Math.max(9, s - 1)) },
        { label: t.zoomReset, onSelect: () => setFontSize(14) },
        { sep: true },
        { label: full ? t.exitFullScreen : t.fullScreen, onSelect: toggleFull },
      ],
    },
    {
      label: t.menuHelp,
      items: [
        { label: t.shortcuts, shortcut: "F1", onSelect: () => setDialog("shortcuts") },
        { label: t.aboutLimits, onSelect: () => setDialog("about") },
      ],
    },
  ];

  const shortcuts = [
    { keys: "Mod+S", label: t.downloadFile },
    { keys: "Mod+Shift+S", label: t.downloadZip },
    { keys: "Mod+O", label: t.openFiles },
    { keys: "Alt+N", label: t.newFile },
    { keys: "Alt+W", label: t.closeTab },
    { keys: "Mod+Z", label: t.undo },
    { keys: "Mod+Shift+Z / Mod+Y", label: t.redo },
    { keys: "Mod+F", label: t.find },
    { keys: "Mod+G", label: t.goToLine },
    { keys: "Mod+D", label: t.selectNext },
    { keys: "Mod+Alt+ArrowUp / Mod+Alt+ArrowDown", label: t.addCursor },
    { keys: "Alt+Click", label: t.addCursorClick },
    { keys: "Mod+/", label: t.toggleComment },
    { keys: "Shift+Alt+F", label: t.formatDoc },
    { keys: "Mod+Shift+[ / Mod+Shift+]", label: t.foldUnfold },
    { keys: "Alt+ArrowUp / Alt+ArrowDown", label: t.moveLine },
    { keys: "Shift+Alt+ArrowDown", label: t.copyLine },
    { keys: "Tab / Shift+Tab", label: t.indentOutdent },
    { keys: "Alt+Z", label: t.wordWrap },
    { keys: "Alt+P", label: t.previewPane },
    { keys: "F1", label: t.shortcuts },
    { keys: "Esc", label: t.exitFullScreen },
  ];

  // ------------------------------------------------------------ render

  const groups = useMemo(() => {
    const g = new Map<string, Meta[]>();
    for (const f of files) g.set(f.path, [...(g.get(f.path) ?? []), f]);
    return Array.from(g.entries()).sort(([a], [b]) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b)));
  }, [files]);
  const dirtyCount = files.filter((f) => f.dirty).length;
  const empty = files.length === 0;

  return (
    <EditorFrame full={full} setFull={setFull} onDropData={onDropData} dropLabel={t.dropAnywhere} onKeyDownCapture={onKeyDownCapture}>
      <input ref={openInput} type="file" multiple hidden onChange={(e) => (record(e.target.files), onPicked(e.target.files), (e.target.value = ""))} />
      <input ref={folderInput} type="file" multiple hidden {...{ webkitdirectory: "", directory: "" }} onChange={(e) => (onPicked(e.target.files), (e.target.value = ""))} />

      <MenuBar menus={menus} label={t.menuBar}>
        <IconButton size="sm" label={full ? t.exitFullScreen : t.fullScreen} onClick={toggleFull}>
          {full ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
        </IconButton>
      </MenuBar>

      <Toolbar label={t.toolbar}>
        <IconButton size="sm" label={t.fileList} active={left} onClick={() => setLeft((x) => !x)}>
          <PanelLeft aria-hidden="true" />
        </IconButton>
        <ToolSep />
        <IconButton size="sm" label={t.newFile} onClick={() => void newFile()}>
          <FilePlus aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.openFiles} onClick={() => openInput.current?.click()}>
          <FolderOpen aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.downloadFile} disabled={!hasFile} onClick={downloadCurrent}>
          <Download aria-hidden="true" />
        </IconButton>
        <ToolSep />
        <IconButton size="sm" label={t.undo} disabled={!hasFile} onClick={() => run((v, cm) => cm.undo(v))}>
          <Undo2 aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.redo} disabled={!hasFile} onClick={() => run((v, cm) => cm.redo(v))}>
          <Redo2 aria-hidden="true" />
        </IconButton>
        <ToolSep />
        <IconButton size="sm" label={t.findReplace} disabled={!hasFile} onClick={() => run((v, cm) => cm.openSearchPanel(v))}>
          <Search aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.goToLine} disabled={!hasFile} onClick={() => run((v, cm) => cm.gotoLine(v))}>
          <Hash aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.toggleComment} disabled={!hasFile} onClick={() => run((v, cm) => cm.toggleComment(v))}>
          <Code2 aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.formatDoc} disabled={!lang?.format || busy} onClick={() => void format()}>
          {busy ? <Spinner size="sm" /> : <Wand2 aria-hidden="true" />}
        </IconButton>
        <ToolSep />
        <IconButton size="sm" label={t.wordWrap} active={wrap} onClick={() => setWrap((x) => !x)}>
          <CornerDownLeft aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.minimap} active={minimap} onClick={() => setMinimap((x) => !x)}>
          <MapIcon aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.previewPane} active={showPreview} disabled={!lang?.preview} onClick={() => setPreview((x) => !x)}>
          <Eye aria-hidden="true" />
        </IconButton>
        <ToolSep />
        <IconButton size="sm" label={t.zoomOut} onClick={() => setFontSize((s) => Math.max(9, s - 1))}>
          <ZoomOut aria-hidden="true" />
        </IconButton>
        <span className="w-9 shrink-0 text-center text-xs tabular-nums text-text-secondary" dir="ltr">
          {fontSize}px
        </span>
        <IconButton size="sm" label={t.zoomIn} onClick={() => setFontSize((s) => Math.min(28, s + 1))}>
          <ZoomIn aria-hidden="true" />
        </IconButton>
        <ToolSep />
        <IconButton size="sm" label={t.properties} active={right} onClick={() => setRight((x) => !x)}>
          <PanelRight aria-hidden="true" />
        </IconButton>
        <span className="ms-3 hidden truncate text-xs text-text-tertiary xl:inline">{t.toolbarHint}</span>
      </Toolbar>

      {recovery.offer && (
        <RecoveryBanner
          text={fmt(t.restorePrompt, { n: recovery.offer.data.files.length, time: new Date(recovery.offer.savedAt).toLocaleString() })}
          restore={t.restore}
          discard={t.discard}
          onRestore={() => void restore(true)}
          onDiscard={() => void restore(false)}
        />
      )}
      {notice && <Notice text={notice.text} tone={notice.tone} onClose={() => setNotice(null)} closeLabel={t.dismiss} />}

      <div className="relative flex min-h-0 flex-1">
        <SidePanel side="start" open={left} label={t.fileList} onClose={() => setLeft(false)} width="w-60">
          <PanelTitle
            actions={
              <>
                <IconButton size="sm" label={t.newFile} onClick={() => void newFile()}>
                  <FilePlus aria-hidden="true" />
                </IconButton>
                <IconButton size="sm" label={t.openFolder} onClick={() => folderInput.current?.click()}>
                  <Folder aria-hidden="true" />
                </IconButton>
              </>
            }
          >
            {fmt(t.filesCount, { n: files.length })}
          </PanelTitle>
          <div className="min-h-0 flex-1 overflow-y-auto py-1" role="list" aria-label={t.fileList}>
            {empty && <p className="px-3 py-2 text-xs text-text-tertiary">{t.noFilesYet}</p>}
            {groups.map(([path, list]) => (
              <div key={path || "."} role="presentation">
                {path && (
                  <div className="flex items-center gap-1.5 px-3 pb-0.5 pt-2 text-[11px] font-medium text-text-tertiary" title={path} dir="auto">
                    <Folder size={13} aria-hidden="true" className="shrink-0" />
                    <span className="truncate">{path}</span>
                  </div>
                )}
                {list.map((f) => (
                  <div
                    key={f.id}
                    role="listitem"
                    className={cn("group flex items-center gap-1 pe-1", path ? "ps-5" : "ps-2", f.id === active ? "bg-brand-primary-light/60" : "hover:bg-surface-section")}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        void activate(f.id);
                        if (!wide) setLeft(false);
                      }}
                      onDoubleClick={() => (setRenameTo(f.name), setDialog("rename"))}
                      className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 text-start text-[13px] text-text-primary focus-visible:shadow-focus focus-visible:outline-none touch:min-h-10"
                      title={fullPath(f)}
                    >
                      <FileIcon size={14} aria-hidden="true" className="shrink-0 text-text-tertiary" />
                      <span className="truncate" dir="auto">
                        {f.name}
                      </span>
                      {f.dirty && <span aria-label={t.unsaved} className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-primary" />}
                    </button>
                    <IconButton size="sm" variant="danger" label={fmt(t.removeFile, { name: f.name })} onClick={() => removeFiles([f.id])} className="opacity-60 group-hover:opacity-100">
                      <Trash2 aria-hidden="true" />
                    </IconButton>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </SidePanel>

        <div className="flex min-w-0 flex-1 flex-col">
          {!empty && (
            <div role="tablist" aria-label={t.openTabs} className="flex h-9 shrink-0 items-stretch overflow-x-auto border-b border-border bg-surface-section [scrollbar-width:thin]">
              {tabs.map((id) => {
                const f = files.find((x) => x.id === id);
                if (!f) return null;
                const on = id === active;
                return (
                  <div
                    key={id}
                    className={cn("group flex shrink-0 items-center gap-1 border-e border-border ps-3 pe-1 text-[13px]", on ? "bg-surface-card text-text-primary shadow-[inset_0_-2px_0_rgb(var(--fx-brand-primary))]" : "text-text-secondary hover:bg-surface-card/60")}
                    onAuxClick={(e) => e.button === 1 && closeTab(id)}
                  >
                    <button type="button" role="tab" aria-selected={on} onClick={() => void activate(id)} className="max-w-[180px] truncate py-1 focus-visible:outline-none" dir="auto" title={fullPath(f)}>
                      {f.name}
                    </button>
                    {f.dirty && <span aria-label={t.unsaved} className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-primary" />}
                    <IconButton label={fmt(t.closeTabNamed, { name: f.name })} title="" size="sm" onClick={() => closeTab(id)} className="h-6 w-6 rounded-md hover:bg-surface-elevated touch:h-8 touch:w-8 [&_svg]:h-[13px] [&_svg]:w-[13px]">
                      <Close size={13} aria-hidden="true" />
                    </IconButton>
                  </div>
                );
              })}
            </div>
          )}

          <div className={cn("relative flex min-h-0 flex-1", showPreview && "flex-col lg:flex-row")}>
            <div className={cn("relative flex min-h-0 min-w-0 flex-1", (empty || !active) && "hidden")} dir="ltr" style={{ ["--ced-font" as string]: `${fontSize}px` }}>
              <div ref={host} className="min-h-0 min-w-0 flex-1 [&_.cm-editor]:h-full [&_.cm-editor.cm-focused]:outline-none" />
              {minimap && active && <Minimap view={viewObj} rev={rev} label={t.minimap} />}
            </div>
            {showPreview && active && (
              <div className="flex min-h-0 min-w-0 flex-1 flex-col border-t border-border lg:border-s lg:border-t-0">
                <PanelTitle>{lang?.preview === "html" ? t.htmlPreview : t.markdownPreview}</PanelTitle>
                <iframe title={t.previewPane} sandbox="" srcDoc={previewHtml} className="min-h-0 w-full flex-1 bg-white" />
                {lang?.preview === "html" && <p className="border-t border-border px-3 py-1 text-[11px] text-text-tertiary">{t.previewNoScripts}</p>}
              </div>
            )}
            {!empty && !active && (
              <div className="grid flex-1 place-items-center p-6 text-center text-sm text-text-tertiary">{loadingCm ? <Spinner /> : t.pickAFile}</div>
            )}
            {empty && (
              <div className="flex-1 overflow-y-auto p-4 sm:p-8">
                <div className="mx-auto max-w-xl space-y-4">
                  <FileDrop multiple onFiles={(fs) => void addFiles(fs.map((file) => ({ file, path: "" })))} c={c} hint={t.dropHint} sample={sampleFiles} sampleLabel={t.trySample} />
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => void newFile()}>
                      <FilePlus size={15} aria-hidden="true" />
                      {t.newBlank}
                    </Button>
                    <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => folderInput.current?.click()}>
                      <FolderOpen size={15} aria-hidden="true" />
                      {t.openFolder}
                    </Button>
                  </div>
                  <p className="text-center text-xs text-text-tertiary">{t.privacyNote}</p>
                </div>
              </div>
            )}
            {loadingCm && !empty && (
              <div className="absolute inset-0 grid place-items-center bg-surface-card/60">
                <Spinner />
              </div>
            )}
          </div>
        </div>

        <SidePanel side="end" open={right} label={t.properties} onClose={() => setRight(false)} width="w-72">
          <PanelTitle
            actions={
              <IconButton size="sm" label={t.closePanel} onClick={() => setRight(false)}>
                <Close aria-hidden="true" />
              </IconButton>
            }
          >
            {t.properties}
          </PanelTitle>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 text-sm">
            {meta ? (
              <>
                <div className="flex items-end gap-1.5">
                  <div className="min-w-0 flex-1">
                    <Input label={t.fileName} value={meta.name} readOnly dir="auto" />
                  </div>
                  <IconButton variant="secondary" label={t.rename} onClick={() => (setRenameTo(meta.name), setDialog("rename"))}>
                    <Pencil aria-hidden="true" />
                  </IconButton>
                </div>
                <Select label={t.language} size="sm" value={meta.lang} options={LANGS.map((l) => ({ value: l.id, label: l.label }))} onChange={(v) => void setLang(meta.id, v)} searchable />
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                  <dt className="text-text-tertiary">{t.lines}</dt>
                  <dd className="text-end tabular-nums">{viewObj && active ? viewObj.state.doc.lines.toLocaleString() : "-"}</dd>
                  <dt className="text-text-tertiary">{t.characters}</dt>
                  <dd className="text-end tabular-nums">{viewObj && active ? viewObj.state.doc.length.toLocaleString() : "-"}</dd>
                  <dt className="text-text-tertiary">{t.openedSize}</dt>
                  <dd className="text-end tabular-nums" dir="ltr">
                    {formatBytes(meta.size)}
                  </dd>
                  <dt className="text-text-tertiary">{t.readAs}</dt>
                  <dd className="text-end">{ENC_LABEL[meta.enc] + (meta.bom ? " BOM" : "")}</dd>
                </dl>
                <div>
                  <span className="label">{t.saveEncoding}</span>
                  <Segmented
                    label={t.saveEncoding}
                    value={meta.bom ? "bom" : "nobom"}
                    options={[
                      { value: "nobom", label: "UTF-8" },
                      { value: "bom", label: t.utf8Bom },
                    ]}
                    onChange={(v) => forceDirty(meta.id, { bom: v === "bom" })}
                  />
                </div>
                <div>
                  <span className="label">{t.lineEndings}</span>
                  <Segmented
                    label={t.lineEndings}
                    value={meta.eol === "\n" ? "lf" : "crlf"}
                    options={[
                      { value: "lf", label: "LF" },
                      { value: "crlf", label: "CRLF" },
                    ]}
                    onChange={(v) => forceDirty(meta.id, { eol: v === "lf" ? "\n" : "\r\n" })}
                  />
                </div>
                <div>
                  <span className="label">{t.indentation}</span>
                  <Segmented
                    label={t.indentation}
                    value={meta.useTabs ? "tabs" : "spaces"}
                    options={[
                      { value: "spaces", label: t.spaces },
                      { value: "tabs", label: t.tabs },
                    ]}
                    onChange={(v) => patch(meta.id, { useTabs: v === "tabs" })}
                  />
                  <div className="mt-2 flex items-end gap-2">
                    <NumberField label={t.indentSize} value={meta.tabSize} min={1} max={8} onChange={(v) => v && patch(meta.id, { tabSize: v })} className="w-28" />
                    <Button size="sm" variant="secondary" onClick={() => convertIndentation(meta.useTabs)}>
                      {t.convert}
                    </Button>
                  </div>
                  <p className="mt-1 text-xs text-text-tertiary">{t.convertHint}</p>
                </div>
              </>
            ) : (
              <p className="text-xs text-text-tertiary">{t.noFileSelected}</p>
            )}
            <div className="space-y-2 border-t border-border pt-3">
              <span className="label">{t.editorSettings}</span>
              <Switch checked={wrap} onChange={setWrap} label={t.wordWrap} />
              <Switch checked={minimap} onChange={setMinimap} label={t.minimap} />
              <Switch checked={preview} onChange={setPreview} label={t.previewPane} />
              <NumberField label={t.fontSize} value={fontSize} min={9} max={28} suffix="px" onChange={(v) => v && setFontSize(v)} className="w-32" />
              <p className="text-xs text-text-tertiary">{t.themeNote}</p>
            </div>
          </div>
        </SidePanel>
      </div>

      <StatusBar>
        {meta ? (
          <>
            <span dir="ltr">{fmt(t.lnCol, { line: cursor.line, col: cursor.col })}</span>
            {cursor.cursors > 1 ? <span>{fmt(t.cursorsN, { n: cursor.cursors })}</span> : cursor.sel > 0 && <span>{fmt(t.selectedN, { n: cursor.sel })}</span>}
            <StatusButton title={t.language} onClick={() => setRight(true)}>
              {lang?.label}
            </StatusButton>
            <StatusButton title={t.indentation} onClick={() => setRight(true)}>
              {fmt(meta.useTabs ? t.tabSizeN : t.spacesN, { n: meta.tabSize })}
            </StatusButton>
            <StatusButton title={t.lineEndings} onClick={() => forceDirty(meta.id, { eol: meta.eol === "\n" ? "\r\n" : "\n" })}>
              {meta.eol === "\n" ? "LF" : "CRLF"}
            </StatusButton>
            <StatusButton title={t.saveEncoding} onClick={() => forceDirty(meta.id, { bom: !meta.bom })}>
              {meta.bom ? t.utf8Bom : "UTF-8"}
              {meta.enc !== "utf-8" && <span className="text-text-tertiary">{` (${fmt(t.readAsShort, { enc: ENC_LABEL[meta.enc] })})`}</span>}
            </StatusButton>
          </>
        ) : (
          <span>{t.ready}</span>
        )}
        <span className="ms-auto" />
        {dirtyCount > 0 ? <span className="font-medium text-text-primary">{meta?.dirty ? t.unsavedChanges : fmt(t.unsavedFiles, { n: dirtyCount })}</span> : files.length > 0 && <span>{t.allSaved}</span>}
        {tooBig ? <span>{t.recoveryTooBig}</span> : recovery.status === "saved" && files.length > 0 ? <span>{t.recoverySaved}</span> : recovery.status === "off" && <span>{t.recoveryOff}</span>}
        <Keyboard size={14} aria-hidden="true" className="hidden shrink-0 sm:block" />
        <StatusButton onClick={() => setDialog("shortcuts")}>{t.shortcuts}</StatusButton>
      </StatusBar>

      <Dialog
        open={dialog === "rename"}
        title={t.rename}
        onClose={() => setDialog(null)}
        closeLabel={t.dismiss}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setDialog(null)}>
              {t.cancel}
            </Button>
            <Button variant="primary" size="sm" data-primary="" onClick={doRename} disabled={!renameTo.trim() || /[\\/]/.test(renameTo)}>
              {t.rename}
            </Button>
          </>
        }
      >
        <Input
          label={t.fileName}
          value={renameTo}
          onChange={(e) => setRenameTo(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && doRename()}
          dir="auto"
          error={/[\\/]/.test(renameTo) ? t.noSlashes : undefined}
          onFocus={(e) => {
            const i = e.currentTarget.value.lastIndexOf(".");
            e.currentTarget.setSelectionRange(0, i > 0 ? i : e.currentTarget.value.length);
          }}
        />
        <p className="mt-1 text-xs text-text-tertiary">{fmt(t.renameHint, { ext: meta ? defaultExt(meta.lang) : "txt" })}</p>
      </Dialog>
      <ShortcutsDialog open={dialog === "shortcuts"} onClose={() => setDialog(null)} title={t.shortcuts} closeLabel={t.dismiss} list={shortcuts} />
      <Dialog open={dialog === "about"} title={t.aboutLimits} onClose={() => setDialog(null)} closeLabel={t.dismiss}>
        <ul className="list-disc space-y-2 ps-5 text-sm text-text-secondary">
          <li>{t.limitLocal}</li>
          <li>{t.limitSize}</li>
          <li>{t.limitEncoding}</li>
          <li>{t.limitFormat}</li>
          <li>{t.limitPreview}</li>
          <li>{t.limitRecovery}</li>
        </ul>
      </Dialog>
      <span className="sr-only" aria-live="polite">
        {busy ? c.processing : ""}
      </span>
    </EditorFrame>
  );
}
