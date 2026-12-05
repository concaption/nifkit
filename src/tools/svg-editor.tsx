"use client";
// SVG editor: a desktop-style vector editor in the browser. App shell (menu bar, tool strip, layers, canvas, code
// view, properties, status bar), undo history, recovery copy, clipboard, drag and drop, full screen. The document is
// a real <svg> element edited in place, so groups, transforms, ids, gradients and defs survive round trips.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Download, FolderOpen, ImagePlus, Layers as LayersIcon, Maximize, Minimize, MousePointer, PanelLeft, PanelRight, PenTool, Redo, Sliders, Square, Type, Undo, ZoomIn, ZoomOut } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Kbd } from "@/components/ui/Kbd";
import { Segmented } from "@/components/ui/Segmented";
import { cn } from "@/lib/utils";
import { FileDrop, baseName, copyText, download, fmt, type ToolProps } from "./kit";
import { Canvas } from "./_ed-svg-editor/Canvas";
import { CodeView } from "./_ed-svg-editor/CodeView";
import { ExportDialog } from "./_ed-svg-editor/ExportDialog";
import { IconEllipse, IconHand, IconLine, IconNode, IconPencil, IconPipette, IconStar } from "./_ed-svg-editor/icons";
import { Layers } from "./_ed-svg-editor/Layers";
import { PRESETS, Props } from "./_ed-svg-editor/Props";
import { SAMPLE_NAME, SAMPLE_SVG } from "./_ed-svg-editor/sample";
import { clearRecovery, loadRecovery, saveRecovery, type Recovery } from "./_ed-svg-editor/storage";
import { Editor, type ToolId } from "./_ed-svg-editor/store";
import { SvgError, blankSvg, isContainer, parseSvg, serialize, snapshot } from "./_ed-svg-editor/svgdoc";
import { MenuBar, Modal, Num, useEditor, type Menu } from "./_ed-svg-editor/ui";

const TOOLS: { id: ToolId; key: string; icon: typeof Square }[] = [
  { id: "select", key: "V", icon: MousePointer },
  { id: "direct", key: "A", icon: IconNode },
  { id: "pen", key: "P", icon: PenTool },
  { id: "pencil", key: "N", icon: IconPencil },
  { id: "rect", key: "R", icon: Square },
  { id: "ellipse", key: "O", icon: IconEllipse },
  { id: "line", key: "L", icon: IconLine },
  { id: "polygon", key: "Y", icon: IconStar },
  { id: "text", key: "T", icon: Type },
  { id: "eyedropper", key: "I", icon: IconPipette },
  { id: "hand", key: "H", icon: IconHand },
  { id: "zoom", key: "Z", icon: ZoomIn },
];
const ACCEPT = ".svg,image/svg+xml,image/png,image/jpeg,image/webp,image/gif";
const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

function readAsDataUrl(f: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });
}
async function imageSize(url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return { w: img.naturalWidth || 300, h: img.naturalHeight || 150 };
}

export default function SvgEditor({ t, c }: ToolProps) {
  const ed = useMemo(() => new Editor(), []);
  useEditor(ed);
  const shell = useRef<HTMLDivElement>(null);
  const openInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const [full, setFull] = useState(false);
  const [left, setLeft] = useState(true);
  const [right, setRight] = useState(true);
  const [view, setView] = useState<"design" | "code">("design");
  const [dialog, setDialog] = useState<null | "export" | "exportPng" | "shortcuts" | "about" | "new">(null);
  const [confirm, setConfirm] = useState<null | { onYes: () => void }>(null);
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const [saved, setSaved] = useState(false);
  const [over, setOver] = useState(false);
  const [err, setErr] = useState("");
  const mod = isMac() ? "Cmd" : "Ctrl";

  // Panels start closed on phones.
  useEffect(() => {
    if (!window.matchMedia("(min-width: 1024px)").matches) {
      setLeft(false);
      setRight(false);
    }
  }, []);

  // Recovery copy: offered on open, saved 1.5 s after each change.
  useEffect(() => {
    loadRecovery().then((r) => r && r.svg && setRecovery(r));
  }, []);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    ed.onCommit = () => {
      setSaved(false);
      if (timer) clearTimeout(timer);
      timer = setTimeout(async () => {
        if (!ed.root) return;
        const ok = await saveRecovery({ svg: snapshot(ed.root), name: ed.name, at: Date.now() });
        setSaved(ok);
      }, 1500);
    };
    return () => {
      ed.onCommit = null;
      if (timer) clearTimeout(timer);
    };
  }, [ed]);

  // Warn before leaving with unsaved work.
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (ed.dirty && ed.root) e.preventDefault();
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [ed]);

  // Full screen locks the page scroll.
  useEffect(() => {
    if (!full) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => void (document.body.style.overflow = prev);
  }, [full]);

  const guard = useCallback(
    (fn: () => void) => {
      if (ed.root && ed.dirty) setConfirm({ onYes: fn });
      else fn();
    },
    [ed],
  );

  const openText = useCallback(
    (text: string, name: string) => {
      try {
        const { root, removed } = parseSvg(text);
        ed.load(root, name.endsWith(".svg") ? name : baseName(name) + ".svg");
        setErr("");
        if (removed) ed.flash(fmt(t.sanitized, { n: removed }));
      } catch (e) {
        setErr(fmt(t.openFailed, { error: e instanceof SvgError ? e.message : String(e) }));
      }
    },
    [ed, t],
  );

  const handleFiles = useCallback(
    async (files: File[], mode: "open" | "insert" = "open") => {
      const f = files[0];
      if (!f) return;
      const isSvg = f.type === "image/svg+xml" || /\.svg$/i.test(f.name);
      try {
        if (isSvg) {
          const text = await f.text();
          if (mode === "insert" && ed.root) {
            if (!ed.pasteMarkup(text)) setErr(fmt(t.openFailed, { error: t.notSvg }));
          } else guard(() => openText(text, f.name));
          return;
        }
        if (!f.type.startsWith("image/")) {
          setErr(fmt(t.openFailed, { error: t.unsupported }));
          return;
        }
        const url = await readAsDataUrl(f);
        const { w, h } = await imageSize(url);
        if (ed.root) {
          for (const file of files) {
            const u = file === f ? url : await readAsDataUrl(file);
            const s = file === f ? { w, h } : await imageSize(u);
            ed.insertImage(u, s.w, s.h);
          }
        } else {
          const root = blankSvg(w, h);
          ed.load(root, baseName(f.name) + ".svg");
          ed.insertImage(url, w, h);
          ed.dirty = false;
          ed.emit();
        }
        setErr("");
      } catch (e) {
        setErr(fmt(t.openFailed, { error: e instanceof Error ? e.message : String(e) }));
      }
    },
    [ed, guard, openText, t],
  );

  const newDoc = (w: number, h: number) =>
    guard(() => {
      ed.load(blankSvg(w, h), "drawing.svg");
      setDialog(null);
    });
  const save = useCallback(() => {
    if (!ed.root) return;
    ed.flush();
    download(serialize(ed.root, { pretty: true, xmlDecl: false }), ed.name.endsWith(".svg") ? ed.name : ed.name + ".svg", "image/svg+xml;charset=utf-8");
    ed.dirty = false;
    ed.emit();
  }, [ed]);
  const pasteFromClipboard = useCallback(async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text && ed.pasteMarkup(text)) return;
    } catch {
      /* permission denied: fall back to our own clipboard */
    }
    if (ed.clipboard) ed.pasteMarkup(ed.clipboard);
  }, [ed]);
  const copySel = useCallback(async () => {
    const m = ed.copy();
    if (m) {
      await copyText(m);
      ed.flash(t.copiedSel);
    }
  }, [ed, t]);

  // ----- keyboard shortcuts -----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target?.closest?.("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      if (dialog || confirm) return;
      const inside = shell.current?.contains(target) || target === document.body || full;
      if (!inside) return;
      const k = e.key;
      const m = e.ctrlKey || e.metaKey;
      const root = ed.root;
      const stop = () => {
        e.preventDefault();
        e.stopPropagation();
      };
      if (m && (k === "o" || k === "O")) return stop(), openInput.current?.click();
      if (!root) return;
      if (m && !e.shiftKey && (k === "z" || k === "Z")) return stop(), ed.undo();
      if (m && ((e.shiftKey && (k === "z" || k === "Z")) || k === "y" || k === "Y")) return stop(), ed.redo();
      if (m && (k === "s" || k === "S")) return stop(), save();
      if (m && (k === "e" || k === "E")) return stop(), setDialog(e.shiftKey ? "exportPng" : "export");
      if (m && (k === "a" || k === "A")) return stop(), ed.selectAll();
      if (m && (k === "d" || k === "D")) return stop(), ed.duplicate();
      if (m && (k === "g" || k === "G")) return stop(), e.shiftKey ? ed.ungroup() : ed.group();
      if (m && k === "]") return stop(), ed.arrange(e.shiftKey ? "front" : "forward");
      if (m && k === "[") return stop(), ed.arrange(e.shiftKey ? "back" : "backward");
      if (m && (k === "=" || k === "+")) return stop(), ed.zoomBy(1.25);
      if (m && k === "-") return stop(), ed.zoomBy(0.8);
      if (m && k === "0") return stop(), ed.zoomTo(1);
      if (m && k === "'") return stop(), ((ed.opts.grid = !ed.opts.grid), ed.emit());
      if (m) return;
      if (k === "Escape") {
        if (ed.tool !== "select" && ed.tool !== "direct") return stop(), ed.setTool("select");
        if (ed.nodeSel.length) return stop(), ((ed.nodeSel = []), ed.emit());
        if (ed.sel.length) return stop(), ed.select([]);
        if (ed.scope) return stop(), ed.enterScope(null);
        if (ed.tool === "direct") return stop(), ed.setTool("select");
        if (full) return stop(), setFull(false);
        return;
      }
      if (k === "Delete" || k === "Backspace") {
        stop();
        if (ed.tool === "direct" && ed.nodeSel.length) ed.nodeAction("delete");
        else ed.deleteSel();
        return;
      }
      if (k.startsWith("Arrow") && ed.sel.length) {
        stop();
        const d = e.shiftKey ? 10 : 1;
        ed.nudge(k === "ArrowLeft" ? -d : k === "ArrowRight" ? d : 0, k === "ArrowUp" ? -d : k === "ArrowDown" ? d : 0);
        return;
      }
      if (k === "Enter" && ed.sel.length === 1) {
        const s = ed.sel[0];
        if (isContainer(s)) {
          stop();
          ed.enterScope(s);
          ed.select(ed.kids(s).slice(0, 1));
        }
        return;
      }
      if (e.shiftKey && (k === "H" || k === "h")) return stop(), ed.flip("h");
      if (e.shiftKey && (k === "V" || k === "v")) return stop(), ed.flip("v");
      if (e.shiftKey && k === ")") return stop(), ed.zoomTo(1);
      if (e.shiftKey && (k === "!" || e.code === "Digit1")) return stop(), ed.fit();
      if (e.shiftKey && (k === "@" || e.code === "Digit2")) return stop(), ed.fit(ed.box());
      if (e.shiftKey && (k === "R" || k === "r")) return stop(), ((ed.opts.rulers = !ed.opts.rulers), ed.emit());
      if (k === "?") return stop(), setDialog("shortcuts");
      if (k === "+" || k === "=") return stop(), ed.zoomBy(1.25);
      if (k === "-") return stop(), ed.zoomBy(0.8);
      if (e.shiftKey || e.altKey) return;
      const tool = TOOLS.find((x) => x.key.toLowerCase() === k.toLowerCase());
      if (tool) return stop(), ed.setTool(tool.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ed, dialog, confirm, full, save]);

  // ----- clipboard events -----
  useEffect(() => {
    const ours = (e: Event) => {
      const tg = e.target as HTMLElement;
      if (tg?.closest?.("input, textarea, [contenteditable=true], [role=dialog]")) return false;
      return !!(shell.current?.contains(tg) || tg === document.body || full);
    };
    const onCopy = (e: ClipboardEvent) => {
      if (!ours(e) || !ed.root || !ed.sel.length) return;
      const m = ed.copy();
      e.clipboardData?.setData("text/plain", m);
      e.preventDefault();
      if (e.type === "cut") ed.deleteSel();
      ed.flash(e.type === "cut" ? t.cutSel : t.copiedSel);
    };
    const onPaste = (e: ClipboardEvent) => {
      if (!ours(e)) return;
      const files = Array.from(e.clipboardData?.files ?? []);
      const text = e.clipboardData?.getData("text/plain") ?? "";
      if (!ed.root) {
        if (/<svg[\s>]/i.test(text)) {
          e.preventDefault();
          openText(text, "pasted.svg");
        }
        return; // files are taken by the drop zone
      }
      e.preventDefault();
      if (files.length) handleFiles(files, "insert");
      else if (text && ed.pasteMarkup(text)) ed.flash(t.pasted);
      else if (text) ed.flash(t.pasteNotSvg);
    };
    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCopy);
    document.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCopy);
      document.removeEventListener("paste", onPaste);
    };
  }, [ed, full, handleFiles, openText, t]);

  const root = ed.root;
  const sel = ed.sel;
  const has = !!root;
  const toggle = (k: "grid" | "snapGrid" | "snapObjects" | "rulers") => {
    ed.opts[k] = !ed.opts[k];
    ed.emit();
  };

  const menus: Menu[] = [
    {
      label: t.menuFile,
      items: [
        { label: t.newDoc, onClick: () => setDialog("new") },
        { label: t.open, shortcut: `${mod}+O`, onClick: () => openInput.current?.click() },
        { label: t.openSample, onClick: () => guard(() => openText(SAMPLE_SVG, SAMPLE_NAME)) },
        "-",
        { label: t.importImage, disabled: !has, onClick: () => imageInput.current?.click() },
        "-",
        { label: t.saveSvg, shortcut: `${mod}+S`, disabled: !has, onClick: save },
        { label: t.exportDots, shortcut: `${mod}+E`, disabled: !has, onClick: () => setDialog("export") },
        { label: t.exportPng, shortcut: `${mod}+Shift+E`, disabled: !has, onClick: () => setDialog("exportPng") },
        "-",
        { label: t.closeDoc, disabled: !has, onClick: () => guard(() => ed.close()) },
      ],
    },
    {
      label: t.menuEdit,
      items: [
        { label: t.undo, shortcut: `${mod}+Z`, disabled: !ed.canUndo, onClick: () => ed.undo() },
        { label: t.redo, shortcut: `${mod}+Shift+Z`, disabled: !ed.canRedo, onClick: () => ed.redo() },
        "-",
        { label: t.cut, shortcut: `${mod}+X`, disabled: !sel.length, onClick: async () => (await copySel(), ed.deleteSel()) },
        { label: t.copy, shortcut: `${mod}+C`, disabled: !sel.length, onClick: copySel },
        { label: t.paste, shortcut: `${mod}+V`, disabled: !has, onClick: pasteFromClipboard },
        { label: t.duplicate, shortcut: `${mod}+D`, disabled: !sel.length, onClick: () => ed.duplicate() },
        { label: t.delete, shortcut: "Del", disabled: !sel.length, onClick: () => ed.deleteSel() },
        "-",
        { label: t.selectAll, shortcut: `${mod}+A`, disabled: !has, onClick: () => ed.selectAll() },
        { label: t.deselect, shortcut: "Esc", disabled: !sel.length, onClick: () => ed.select([]) },
      ],
    },
    {
      label: t.menuObject,
      items: [
        { label: t.group, shortcut: `${mod}+G`, disabled: !sel.length, onClick: () => ed.group() },
        { label: t.ungroup, shortcut: `${mod}+Shift+G`, disabled: !sel.some(isContainer), onClick: () => ed.ungroup() },
        "-",
        { label: t.bringToFront, shortcut: `${mod}+Shift+]`, disabled: !sel.length, onClick: () => ed.arrange("front") },
        { label: t.bringForward, shortcut: `${mod}+]`, disabled: !sel.length, onClick: () => ed.arrange("forward") },
        { label: t.sendBackward, shortcut: `${mod}+[`, disabled: !sel.length, onClick: () => ed.arrange("backward") },
        { label: t.sendToBack, shortcut: `${mod}+Shift+[`, disabled: !sel.length, onClick: () => ed.arrange("back") },
        "-",
        { label: t.flipH, shortcut: "Shift+H", disabled: !sel.length, onClick: () => ed.flip("h") },
        { label: t.flipV, shortcut: "Shift+V", disabled: !sel.length, onClick: () => ed.flip("v") },
        { label: t.rotate90, disabled: !sel.length, onClick: () => ed.rotateBy(90) },
        "-",
        { label: t.union, disabled: sel.length < 2, onClick: () => ed.boolean("union") === "needShapes" && ed.flash(t.needShapes) },
        { label: t.subtract, disabled: sel.length < 2, onClick: () => ed.boolean("subtract") },
        { label: t.intersect, disabled: sel.length < 2, onClick: () => ed.boolean("intersect") },
        { label: t.exclude, disabled: sel.length < 2, onClick: () => ed.boolean("exclude") === "needShapes" && ed.flash(t.needShapes) },
        { label: t.convertToPath, disabled: !sel.length, onClick: () => ed.convertToPaths() },
      ],
    },
    {
      label: t.menuView,
      items: [
        { label: t.zoomIn, shortcut: `${mod}+=`, disabled: !has, onClick: () => ed.zoomBy(1.25) },
        { label: t.zoomOut, shortcut: `${mod}+-`, disabled: !has, onClick: () => ed.zoomBy(0.8) },
        { label: t.zoomFit, shortcut: "Shift+1", disabled: !has, onClick: () => ed.fit() },
        { label: t.zoomSelection, shortcut: "Shift+2", disabled: !sel.length, onClick: () => ed.fit(ed.box()) },
        { label: t.zoom100, shortcut: "Shift+0", disabled: !has, onClick: () => ed.zoomTo(1) },
        "-",
        { label: t.showGrid, shortcut: `${mod}+'`, checked: ed.opts.grid, onClick: () => toggle("grid") },
        { label: t.snapGrid, checked: ed.opts.snapGrid, onClick: () => toggle("snapGrid") },
        { label: t.snapObjects, checked: ed.opts.snapObjects, onClick: () => toggle("snapObjects") },
        { label: t.rulers, shortcut: "Shift+R", checked: ed.opts.rulers, onClick: () => toggle("rulers") },
        "-",
        { label: t.layersPanel, checked: left, onClick: () => setLeft(!left) },
        { label: t.propertiesPanel, checked: right, onClick: () => setRight(!right) },
        { label: t.codeView, checked: view === "code", onClick: () => setView(view === "code" ? "design" : "code") },
        { label: full ? t.exitFullScreen : t.fullScreen, onClick: () => setFull(!full) },
      ],
    },
    {
      label: t.menuHelp,
      items: [
        { label: t.shortcuts, shortcut: "?", onClick: () => setDialog("shortcuts") },
        { label: t.aboutLimits, onClick: () => setDialog("about") },
      ],
    },
  ];

  const toolLabel = (id: ToolId) => t["tool_" + id];
  const activeHint = t["hint_" + ed.tool];

  return (
    <div
      ref={shell}
      className={cn("flex flex-col overflow-hidden border-border bg-surface-card text-text-primary", full ? "fixed inset-0 z-50 bg-surface-page" : "relative h-[min(80vh,900px)] min-h-[520px] rounded-2xl border shadow-card")}
      onDragOver={(e) => {
        if (!Array.from(e.dataTransfer.types).includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!shell.current?.contains(e.relatedTarget as Node)) setOver(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setOver(false);
        handleFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <input ref={openInput} type="file" hidden accept={ACCEPT} onChange={(e) => (handleFiles(Array.from(e.target.files ?? [])), (e.target.value = ""))} />
      <input ref={imageInput} type="file" hidden multiple accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" onChange={(e) => (handleFiles(Array.from(e.target.files ?? []), "insert"), (e.target.value = ""))} />

      {/* Menu row */}
      <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border px-1.5 py-1 [scrollbar-width:none]">
        <MenuBar menus={menus} label={t.menuBar} />
        <span className="mx-1 h-5 w-px shrink-0 bg-border" />
        <IconBtn label={`${t.undo} (${mod}+Z)`} disabled={!ed.canUndo} onClick={() => ed.undo()}>
          <Undo aria-hidden="true" />
        </IconBtn>
        <IconBtn label={`${t.redo} (${mod}+Shift+Z)`} disabled={!ed.canRedo} onClick={() => ed.redo()}>
          <Redo aria-hidden="true" />
        </IconBtn>
        {has && (
          <>
            <span className="mx-1 h-5 w-px shrink-0 bg-border" />
            <IconBtn label={t.zoomOut} onClick={() => ed.zoomBy(0.8)}>
              <ZoomOut aria-hidden="true" />
            </IconBtn>
            <button type="button" title={t.zoomFit} onClick={() => ed.fit()} className="h-8 min-w-[52px] shrink-0 rounded-lg px-1 text-[12px] tabular-nums text-text-secondary hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none" dir="ltr">
              {Math.round(ed.view.zoom * 100)}%
            </button>
            <IconBtn label={t.zoomIn} onClick={() => ed.zoomBy(1.25)}>
              <ZoomIn aria-hidden="true" />
            </IconBtn>
          </>
        )}
        <div className="ms-auto flex shrink-0 items-center gap-1">
          {has && (
            <Segmented
              size="sm"
              label={t.viewMode}
              value={view}
              onChange={setView}
              options={[
                { value: "design", label: t.design },
                { value: "code", label: t.code },
              ]}
            />
          )}
          <IconBtn label={full ? t.exitFullScreen : t.fullScreen} onClick={() => setFull(!full)}>
            {full ? <Minimize aria-hidden="true" /> : <Maximize aria-hidden="true" />}
          </IconBtn>
          {has && (
            <Button size="sm" variant="primary" onClick={() => setDialog("export")} className="shrink-0">
              <Download size={15} aria-hidden="true" className="me-1.5" />
              {t.export}
            </Button>
          )}
        </div>
      </div>

      {/* Tool row */}
      {has && (
        <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border px-1.5 py-1 [scrollbar-width:none]">
          <IconBtn label={t.layersPanel} active={left} onClick={() => setLeft(!left)}>
            <PanelLeft aria-hidden="true" />
          </IconBtn>
          <span className="mx-0.5 h-5 w-px shrink-0 bg-border" />
          <div role="toolbar" aria-label={t.tools} className="flex shrink-0 items-center gap-0.5">
            {TOOLS.map(({ id, key, icon: Icon }) => (
              <IconBtn key={id} label={`${toolLabel(id)} (${key})`} active={ed.tool === id} onClick={() => ed.setTool(id)}>
                <Icon aria-hidden="true" />
              </IconBtn>
            ))}
            <IconBtn label={t.tool_image} onClick={() => imageInput.current?.click()}>
              <ImagePlus aria-hidden="true" />
            </IconBtn>
          </div>
          <span className="mx-0.5 h-5 w-px shrink-0 bg-border" />
          <ToolOptions ed={ed} t={t} />
          <span className="hidden min-w-0 shrink truncate ps-2 text-[12px] text-text-tertiary xl:inline">{activeHint}</span>
          <div className="ms-auto flex shrink-0 items-center">
            <IconBtn label={t.propertiesPanel} active={right} onClick={() => setRight(!right)}>
              <PanelRight aria-hidden="true" />
            </IconBtn>
          </div>
        </div>
      )}

      {/* Body */}
      <div className="relative flex min-h-0 flex-1">
        {!has ? (
          <StartScreen t={t} c={c} recovery={recovery} err={err} onFiles={(f) => handleFiles(f)} onNew={newDoc}
            onRestore={() => {
              if (!recovery) return;
              openText(recovery.svg, recovery.name);
              ed.dirty = true;
              ed.emit();
              setRecovery(null);
            }}
            onDiscard={() => {
              clearRecovery();
              setRecovery(null);
            }}
          />
        ) : (
          <>
            {left && (
              <aside aria-label={t.layers} className="absolute inset-y-0 start-0 z-20 flex w-64 max-w-[85%] flex-col border-e border-border bg-surface-card shadow-elevated lg:static lg:z-auto lg:w-56 lg:shadow-none">
                <div className="flex items-center gap-1.5 border-b border-border px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-text-tertiary">
                  <LayersIcon size={13} aria-hidden="true" />
                  <span className="flex-1">{t.layers}</span>
                  {ed.scope && (
                    <button type="button" className="rounded px-1 text-[11px] normal-case tracking-normal text-brand-primary hover:underline" onClick={() => (ed.enterScope(null), ed.select([]))}>
                      {t.exitGroup}
                    </button>
                  )}
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto">
                  <Layers ed={ed} t={t} />
                </div>
              </aside>
            )}
            <main className="relative flex min-w-0 flex-1">
              <div className={cn("relative min-w-0 flex-1", view === "code" && "max-lg:invisible")}>
                <Canvas ed={ed} t={t} />
              </div>
              {view === "code" && (
                <div className="absolute inset-0 z-10 border-s border-border lg:static lg:z-auto lg:w-[44%]">
                  <CodeView ed={ed} t={t} />
                </div>
              )}
            </main>
            {right && (
              <aside aria-label={t.properties} className="absolute inset-y-0 end-0 z-20 flex w-72 max-w-[88%] flex-col border-s border-border bg-surface-card shadow-elevated lg:static lg:z-auto lg:w-64 lg:shadow-none">
                <div className="flex items-center gap-1.5 border-b border-border px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-text-tertiary">
                  <Sliders size={13} aria-hidden="true" />
                  <span>{t.properties}</span>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto">
                  <Props ed={ed} t={t} />
                </div>
              </aside>
            )}
          </>
        )}
        {over && (
          <div className="pointer-events-none absolute inset-2 z-40 grid place-items-center rounded-2xl border-2 border-dashed border-brand-primary bg-brand-primary-light/70 text-sm font-semibold text-brand-primary">
            {has ? t.dropToOpenOrAdd : t.dropToOpen}
          </div>
        )}
      </div>

      {/* Status bar */}
      <div className="flex shrink-0 items-center gap-3 overflow-x-auto whitespace-nowrap border-t border-border px-3 py-1 text-[11.5px] text-text-tertiary [scrollbar-width:none]" aria-live="polite">
        {has ? (
          <>
            <CursorPos ed={ed} />
            <span dir="ltr">{Math.round(ed.view.zoom * 100)}%</span>
            <span>{toolLabel(ed.tool)}</span>
            {sel.length > 0 && <span>{fmt(t.nSelected, { n: sel.length })}</span>}
            {ed.scope && <span className="text-brand-primary">{t.insideGroup}</span>}
            {ed.note && <span className="text-text-primary">{ed.note}</span>}
            <span className="ms-auto">{ed.dirty ? t.unsaved : t.allSaved}</span>
            {saved && ed.dirty && <span>{t.recoverySaved}</span>}
          </>
        ) : (
          <span>{t.privacyNote}</span>
        )}
        {!has && err && <span className="text-semantic-error">{err}</span>}
      </div>

      {(dialog === "export" || dialog === "exportPng") && root && <ExportDialog ed={ed} t={t} c={c} initial={dialog === "exportPng" ? "png" : "svg"} onClose={() => setDialog(null)} />}
      {dialog === "new" && <NewDialog t={t} onNew={newDoc} onClose={() => setDialog(null)} />}
      {dialog === "shortcuts" && <ShortcutsDialog t={t} mod={mod} onClose={() => setDialog(null)} />}
      {dialog === "about" && (
        <Modal title={t.aboutLimits} closeLabel={t.close} onClose={() => setDialog(null)}>
          <ul className="list-disc space-y-2 ps-5 text-sm text-text-secondary">
            {["limitText", "limitBoolean", "limitPdf", "limitFonts", "limitSanitize", "limitArcs", "limitLocal"].map((k) => (
              <li key={k}>{t[k]}</li>
            ))}
          </ul>
        </Modal>
      )}
      {confirm && (
        <Modal
          title={t.replaceTitle}
          closeLabel={t.close}
          onClose={() => setConfirm(null)}
          footer={
            <>
              <Button size="sm" variant="secondary" onClick={() => setConfirm(null)}>
                {t.cancel}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => (save(), confirm.onYes(), setConfirm(null))}>
                {t.saveFirst}
              </Button>
              <Button size="sm" variant="danger" onClick={() => (confirm.onYes(), setConfirm(null))}>
                {t.discardChanges}
              </Button>
            </>
          }
        >
          <p className="text-sm text-text-secondary">{t.replaceBody}</p>
        </Modal>
      )}
    </div>
  );
}

function IconBtn({ label, onClick, children, active, disabled }: { label: string; onClick: () => void; children: React.ReactNode; active?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "grid h-8 w-8 shrink-0 place-items-center rounded-lg text-text-secondary transition-colors hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none disabled:opacity-35 touch:h-10 touch:w-10 [&_svg]:h-[17px] [&_svg]:w-[17px]",
        active && "bg-brand-primary-light text-brand-primary hover:bg-brand-primary-light hover:text-brand-primary",
      )}
    >
      {children}
    </button>
  );
}

function CursorPos({ ed }: { ed: Editor }) {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => ed.onCursor(force), [ed]);
  const p = ed.cursor;
  return (
    <span className="min-w-[110px] tabular-nums" dir="ltr">
      {p ? `x ${Math.round(p.x)}  y ${Math.round(p.y)}` : "x -  y -"}
    </span>
  );
}

function ToolOptions({ ed, t }: { ed: Editor; t: Record<string, string> }) {
  const d = ed.defaults;
  const set = (k: keyof typeof d, v: number | string | boolean) => {
    (d as Record<string, unknown>)[k] = v;
    ed.emit();
  };
  const tool = ed.tool;
  const drawing = ["pen", "pencil", "rect", "ellipse", "line", "polygon", "text"].includes(tool);
  if (!drawing) return null;
  const strokeTool = tool === "pen" || tool === "pencil" || tool === "line";
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      {!strokeTool && (
        <label className="flex items-center gap-1 text-[11px] text-text-tertiary" title={t.fill}>
          <span className="sr-only">{t.fill}</span>
          <input type="color" aria-label={t.fill} value={d.fill === "none" ? "#000000" : d.fill} onChange={(e) => set("fill", e.target.value)} className="color-input h-7 w-8 rounded-md p-0.5" />
        </label>
      )}
      {strokeTool && (
        <>
          <input type="color" aria-label={t.stroke} title={t.stroke} value={d.stroke} onChange={(e) => set("stroke", e.target.value)} className="color-input h-7 w-8 rounded-md p-0.5" />
          <Num label={t.widthShort} title={t.strokeWidth} value={d.strokeWidth} min={0} step={0.5} onChange={(v) => set("strokeWidth", v)} className="w-[84px]" />
        </>
      )}
      {tool === "rect" && <Num label={t.radius} value={d.radius} min={0} onChange={(v) => set("radius", v)} className="w-[110px]" />}
      {tool === "polygon" && (
        <>
          <Num label={t.sides} value={d.sides} min={3} max={40} digits={0} onChange={(v) => set("sides", Math.round(v))} className="w-[92px]" />
          <button type="button" aria-pressed={d.star} onClick={() => set("star", !d.star)} className={cn("h-7 rounded-md border border-border px-2 text-[12px] touch:h-10", d.star ? "bg-brand-primary-light text-brand-primary" : "text-text-secondary")}>
            {t.star}
          </button>
          {d.star && <Num label={t.innerShort} title={t.innerRadius} value={Math.round(d.inner * 100)} min={5} max={95} digits={0} suffix="%" onChange={(v) => set("inner", v / 100)} className="w-[96px]" />}
        </>
      )}
      {tool === "pencil" && <Num label={t.smoothing} value={d.smoothing} min={0} max={100} digits={0} onChange={(v) => set("smoothing", v)} className="w-[124px]" />}
      {tool === "text" && <Num label={t.sizeShort} title={t.fontSize} value={d.fontSize} min={1} onChange={(v) => set("fontSize", v)} className="w-[90px]" />}
    </div>
  );
}

function StartScreen({ t, c, recovery, err, onFiles, onNew, onRestore, onDiscard }: { t: Record<string, string>; c: Record<string, string>; recovery: Recovery | null; err: string; onFiles: (f: File[]) => void; onNew: (w: number, h: number) => void; onRestore: () => void; onDiscard: () => void }) {
  const [w, setW] = useState(1200);
  const [h, setH] = useState(800);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-5 px-4 py-6">
        {recovery && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-brand-primary/40 bg-brand-primary-light/50 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-text-primary">{t.restoreTitle}</p>
              <p className="truncate text-xs text-text-secondary" dir="auto">
                {fmt(t.restoreBody, { name: recovery.name, time: new Date(recovery.at).toLocaleString() })}
              </p>
            </div>
            <Button size="sm" variant="primary" onClick={onRestore}>
              {t.restore}
            </Button>
            <Button size="sm" variant="ghost" onClick={onDiscard}>
              {t.discard}
            </Button>
          </div>
        )}
        <FileDrop c={c} accept={ACCEPT} onFiles={onFiles} hint={t.dropHint} sample={() => [new File([SAMPLE_SVG], SAMPLE_NAME, { type: "image/svg+xml" })]} />
        {err && <p className="text-sm text-semantic-error">{err}</p>}
        <div>
          <p className="label">{t.startBlank}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {PRESETS.map((p) => (
              <button key={p.key} type="button" onClick={() => onNew(p.w, p.h)} className="flex items-center gap-2.5 rounded-xl border border-border bg-surface-card px-3 py-2.5 text-start shadow-xs transition-colors hover:border-brand-primary/60 hover:bg-brand-primary-light/30 focus-visible:shadow-focus focus-visible:outline-none">
                <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center">
                  <span className="block rounded-[3px] border-2 border-text-tertiary" style={{ width: 28 * Math.min(1, p.w / p.h), height: 28 * Math.min(1, p.h / p.w) }} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-medium text-text-primary">{t[p.key]}</span>
                  <span className="block text-[11px] text-text-tertiary" dir="ltr">
                    {p.w} x {p.h}
                  </span>
                </span>
              </button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Num label="W" value={w} min={1} max={20000} digits={0} onChange={(v) => setW(Math.round(v))} className="w-28" />
            <Num label="H" value={h} min={1} max={20000} digits={0} onChange={(v) => setH(Math.round(v))} className="w-28" />
            <Button size="sm" variant="secondary" onClick={() => onNew(w, h)}>
              <FolderOpen size={14} aria-hidden="true" className="me-1.5" />
              {t.createBlank}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function NewDialog({ t, onNew, onClose }: { t: Record<string, string>; onNew: (w: number, h: number) => void; onClose: () => void }) {
  const [w, setW] = useState(1200);
  const [h, setH] = useState(800);
  return (
    <Modal
      title={t.newDoc}
      closeLabel={t.close}
      onClose={onClose}
      footer={
        <Button size="sm" variant="primary" onClick={() => onNew(w, h)}>
          {t.createBlank}
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-2">
        {PRESETS.map((p) => (
          <button key={p.key} type="button" onClick={() => onNew(p.w, p.h)} className="rounded-xl border border-border px-3 py-2 text-start hover:border-brand-primary/60 hover:bg-brand-primary-light/30 focus-visible:shadow-focus focus-visible:outline-none">
            <span className="block text-[13px] font-medium">{t[p.key]}</span>
            <span className="block text-[11px] text-text-tertiary" dir="ltr">
              {p.w} x {p.h}
            </span>
          </button>
        ))}
      </div>
      <div className="mt-4 flex gap-2">
        <Num label="W" value={w} min={1} max={20000} digits={0} onChange={(v) => setW(Math.round(v))} />
        <Num label="H" value={h} min={1} max={20000} digits={0} onChange={(v) => setH(Math.round(v))} />
      </div>
    </Modal>
  );
}

function ShortcutsDialog({ t, mod, onClose }: { t: Record<string, string>; mod: string; onClose: () => void }) {
  const rows: [string, string][] = [
    ...TOOLS.map((x) => [x.key, t["tool_" + x.id]] as [string, string]),
    ["Space", t.scPan],
    [`${mod}+Z`, t.undo],
    [`${mod}+Shift+Z`, t.redo],
    [`${mod}+C / X / V`, t.scClipboard],
    [`${mod}+D`, t.duplicate],
    [`${mod}+G`, t.group],
    [`${mod}+Shift+G`, t.ungroup],
    [`${mod}+] / [`, t.scArrange],
    [`${mod}+A`, t.selectAll],
    ["Del", t.delete],
    [t.scArrows, t.scNudge],
    ["Shift+H / Shift+V", t.scFlip],
    ["Shift+1 / 2 / 0", t.scZoomKeys],
    [`${mod}+wheel`, t.scZoomWheel],
    [`${mod}+'`, t.showGrid],
    ["Shift+R", t.rulers],
    [`${mod}+S`, t.saveSvg],
    [`${mod}+E`, t.exportDots],
    ["Shift", t.scShift],
    ["Alt", t.scAlt],
    [`${mod}+${t.scClick}`, t.scDeep],
    [t.scDouble, t.scDoubleDesc],
    ["Enter / Esc", t.scEnterEsc],
  ];
  return (
    <Modal title={t.shortcuts} closeLabel={t.close} onClose={onClose} wide>
      <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
        {rows.map(([k, v]) => (
          <div key={k + v} className="flex items-center justify-between gap-3 border-b border-border py-1">
            <dt className="text-text-secondary">{v}</dt>
            <dd dir="ltr">
              <Kbd>{k}</Kbd>
            </dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}

