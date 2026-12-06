"use client";
// The word processor shell: start screen, menu bar, toolbar, outline, paged canvas, properties, status bar.
// The document lives in a contentEditable element driven by Engine (engine.ts). Pages are drawn behind it and
// blocks that would cross a page edge get pushed to the next page with a temporary margin (data-wpush).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Bold, Code, FilePlus, Help, Image as ImageIcon, Italic, Link as LinkIcon, ListChecks, ListOrdered, List, Maximize, Minimize, PanelLeft, PanelRight, Print, Redo, Search, Strikethrough, Table as TableIcon, Underline, Undo, ZoomIn, ZoomOut, Download, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Kbd } from "@/components/ui/Kbd";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { baseName, download, ErrorText, FileDrop, fmt, type Common, useRecordFiles } from "../kit";
import { DEFAULT_PAGE, esc, mmToPx, type PageSettings } from "./dom";
import { Engine } from "./engine";
import { blocksToHtml, readBlocks, sanitizeHtml, type ListType, type PStyle } from "./model";
import { BASE_SIZE, docCss, FONTS, SIZES } from "./styles";
import { ACCEPT, docxLoader, imageFileToDataUrl, openFile, pdfLoader, printHtml, sampleDocx, standaloneHtml, textToHtml } from "./io";
import { clearRecovery, loadRecovery, saveRecovery, type Recovery } from "./store";
import { ColorGrid, MenuBar, Modal, Pop, Sep, TB, TablePicker, type MenuDef } from "./ui";
import { EMPTY_UI, LINE_HEIGHTS, Outline, Properties, styleOptions, type OutlineItem, type UiState } from "./Panels";
import { clearFindHighlights, FindBar } from "./FindBar";
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, ClearFormat, Highlighter, HRule, IndentLess, IndentMore, LineSpacing, PageBreak, Subscript, Superscript, TextColor } from "./icons";

type T = Record<string, string>;
const GAP = 24; // px between pages
const ZOOMS = [0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? "\u2318" : "Ctrl+";
const SHIFT = isMac ? "\u21e7" : "Shift+";
const ALT = isMac ? "\u2325" : "Alt+";
const PB_HTML = blocksToHtml([{ k: "pb" }]);
const HR_HTML = blocksToHtml([{ k: "hr" }]);
const BLANK = "<p><br></p>";

type ExportKind = "docx" | "odt" | "pdf" | "html" | "md" | "txt";
type Pending = { kind: "file"; file: File } | { kind: "new" } | { kind: "restore"; r: Recovery };

function styleOfBlock(b: HTMLElement | null): PStyle {
  if (!b) return "p";
  const tag = b.tagName.toLowerCase();
  if (/^h[1-6]$/.test(tag)) return tag as PStyle;
  if (tag === "blockquote") return "quote";
  if (tag === "pre") return "code";
  if (b.getAttribute("data-style") === "title") return "title";
  return "p";
}
function listOfBlock(b: HTMLElement | null): ListType | "" {
  if (!b || b.tagName !== "LI") return "";
  const l = b.parentElement;
  if (l?.getAttribute("data-type") === "check") return "check";
  return l?.tagName === "OL" ? "ol" : "ul";
}
function countWords(s: string) {
  const m = s.match(/[\p{L}\p{N}][\p{L}\p{N}'\u2019_-]*/gu);
  if (!m) return 0;
  // CJK has no spaces: count each ideograph as a word
  let n = 0;
  for (const w of m) n += /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(w) ? w.replace(/[^\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g, "").length : 1;
  return n;
}

export function Editor({ t, c }: { t: T; c: Common }) {
  // ---------------------------------------------------------------- state
  const shell = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // The empty-state FileDrop restores after a reload; File > Open only records.
  const record = useRecordFiles();
  const imgInput = useRef<HTMLInputElement>(null);
  const eng = useRef<Engine | null>(null);
  const pendingLoad = useRef<string | null>(null);
  const preSpans = useRef<Set<Element> | null>(null);
  const plainNext = useRef(false);
  const internalDrag = useRef(false);
  const outlineEls = useRef<OutlineItem[]>([]);

  const [started, setStarted] = useState(false);
  const [name, setName] = useState(t.untitled);
  const [page, setPageState] = useState<PageSettings>(DEFAULT_PAGE);
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [fitZoom, setFitZoom] = useState(1);
  const z = zoom === "fit" ? fitZoom : zoom;
  const [dirty, setDirty] = useState(false);
  const [recState, setRecState] = useState<"none" | "saved" | "off">("none");
  const [ver, setVer] = useState(0);
  const [ui, setUi] = useState<UiState>(EMPTY_UI);
  const [pages, setPages] = useState(1);
  const [curPage, setCurPage] = useState(1);
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [curHeading, setCurHeading] = useState(-1);
  const [stats, setStats] = useState({ words: 0, chars: 0, paras: 0 });
  const [selStats, setSelStats] = useState<{ words: number; chars: number } | null>(null);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [drawer, setDrawer] = useState<"left" | "right" | null>(null);
  const [width, setWidth] = useState(1200);
  const narrow = width < 900;
  const [full, setFull] = useState(false);
  const [find, setFind] = useState<null | { replace: boolean; seed: string; n: number }>(null);
  const [modal, setModal] = useState<null | "link" | "shortcuts" | "limits" | "confirm">(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [linkForm, setLinkForm] = useState({ href: "", text: "", hasText: false });
  const [warnings, setWarnings] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [imgBox, setImgBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [pops, setPops] = useState<Record<string, boolean>>({});
  const pop = (k: string) => ({ open: !!pops[k], setOpen: (b: boolean) => setPops((p) => ({ ...p, [k]: b })) });
  const closePops = () => setPops({});

  const W = mmToPx(page.w);
  const H = mmToPx(page.h);
  const contentWidth = W - mmToPx(page.ml) - mmToPx(page.mr);
  const stride = H + GAP;

  const changed = useCallback(() => {
    setDirty(true);
    setVer((v) => v + 1);
  }, []);
  const changedRef = useRef(changed);
  changedRef.current = changed;

  const setPage = (p: PageSettings) => {
    setPageState(p);
    changed();
  };

  // ---------------------------------------------------------------- recovery offer
  useEffect(() => {
    let live = true;
    loadRecovery().then((r) => live && r && r.html && setRecovery(r));
    return () => {
      live = false;
    };
  }, []);

  // ---------------------------------------------------------------- engine lifecycle
  useLayoutEffect(() => {
    if (!started || !rootRef.current || eng.current) return;
    const e = new Engine(rootRef.current, () => changedRef.current());
    eng.current = e;
    try {
      document.execCommand("defaultParagraphSeparator", false, "p");
    } catch {
      /* not supported */
    }
    e.load(pendingLoad.current ?? BLANK);
    pendingLoad.current = null;
    setVer((v) => v + 1);
  }, [started]);

  const loadDoc = useCallback(
    (html: string, pg: PageSettings | null, nm: string, warn: string[], isDirty = false) => {
      setPageState(pg ?? DEFAULT_PAGE);
      setName(nm);
      setWarnings(warn);
      setError(null);
      setImg(null);
      setFind(null);
      clearFindHighlights();
      setDirty(isDirty);
      setRecovery(null);
      if (eng.current) {
        eng.current.load(html);
        scroller.current?.scrollTo({ top: 0 });
        setVer((v) => v + 1);
      } else {
        pendingLoad.current = html;
        setStarted(true);
      }
      requestAnimationFrame(() => {
        const e = eng.current;
        if (!e) return;
        const first = e.root.querySelector("p,h1,h2,h3,h4,h5,h6,li,blockquote,pre");
        if (first) e.caretIn(first);
      });
    },
    [],
  );

  const openFiles = useCallback(
    async (file: File) => {
      setBusy(t.opening);
      setError(null);
      try {
        const r = await openFile(file);
        const warn = r.warnings.map((w) => t["warn_" + w] ?? w);
        loadDoc(r.html, r.page, file.name.replace(/\.[^.]+$/, "") || t.untitled, warn);
      } catch (e) {
        setError((e as Error)?.message === "legacy-doc" ? t.errLegacyDoc : t.errOpen);
      } finally {
        setBusy(null);
      }
    },
    [loadDoc, t],
  );

  // replacing the document asks first when there is unsaved work
  const request = (p: Pending) => {
    if (started && dirty) {
      setPending(p);
      setModal("confirm");
    } else doPending(p);
  };
  const doPending = (p: Pending) => {
    if (p.kind === "file") void openFiles(p.file);
    else if (p.kind === "new") loadDoc(BLANK, DEFAULT_PAGE, t.untitled, []);
    else loadDoc(p.r.html, p.r.page, p.r.name || t.untitled, [], true);
  };

  // ---------------------------------------------------------------- toolbar state from the selection
  const refreshUi = useCallback(() => {
    const e = eng.current;
    if (!e) return;
    const r = e.range();
    const block = e.currentBlock();
    const m = r ? e.activeMarks() : {};
    const cs = block ? block.style : null;
    const al = (cs?.textAlign || "left") as string;
    const lh = parseFloat(cs?.lineHeight || "") || 1.15;
    const a = r && (r.startContainer.nodeType === 3 ? r.startContainer.parentElement : (r.startContainer as Element))?.closest("a");
    setUi({
      marks: m,
      style: styleOfBlock(block),
      list: listOfBlock(block),
      align: al === "center" ? "center" : al === "right" || al === "end" ? "right" : al === "justify" ? "justify" : "left",
      lh,
      inTable: !!e.cellAt(),
      link: a && e.root.contains(a) ? a.getAttribute("href") : null,
      hasSel: !!r && !r.collapsed,
      canUndo: e.undoStack.length > 0,
      canRedo: e.redoStack.length > 0,
    });
    if (r) {
      // current page from the caret
      const rect = (r.collapsed ? r : r.cloneRange()).getBoundingClientRect();
      const rootRect = e.root.getBoundingClientRect();
      let y = rect.top - rootRect.top;
      if (!rect.height && block) y = block.getBoundingClientRect().top - rootRect.top;
      setCurPage(Math.max(1, Math.floor(y / z / stride) + 1));
      if (!r.collapsed) {
        const s = r.toString();
        setSelStats({ words: countWords(s), chars: s.replace(/\u200b/g, "").length });
      } else setSelStats(null);
      const items = outlineEls.current;
      let ch = -1;
      for (let i = 0; i < items.length; i++) {
        const pos = items[i].el.compareDocumentPosition(r.startContainer);
        if (items[i].el === r.startContainer || pos & Node.DOCUMENT_POSITION_FOLLOWING || pos & Node.DOCUMENT_POSITION_CONTAINED_BY) ch = i;
        else break;
      }
      setCurHeading(ch);
    }
  }, [z, stride]);
  const refreshRef = useRef(refreshUi);
  refreshRef.current = refreshUi;

  useEffect(() => {
    let raf = 0;
    const on = () => {
      const e = eng.current;
      if (!e) return;
      const s = document.getSelection();
      if (!s || !s.rangeCount || !e.root.contains(s.getRangeAt(0).commonAncestorContainer)) return;
      e.remember();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => refreshRef.current());
    };
    document.addEventListener("selectionchange", on);
    return () => {
      document.removeEventListener("selectionchange", on);
      cancelAnimationFrame(raf);
    };
  }, []);

  // ---------------------------------------------------------------- pagination
  const paginate = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const mt = mmToPx(page.mt),
      mb = mmToPx(page.mb);
    const cTop = (p: number) => p * stride + mt;
    const cBot = (p: number) => p * stride + H - mb;
    root.querySelectorAll<HTMLElement>("[data-wpush]").forEach((el) => {
      el.style.marginTop = "";
      el.removeAttribute("data-wpush");
      if (!el.getAttribute("style")) el.removeAttribute("style");
    });
    root.querySelectorAll<HTMLElement>(".wd-pb").forEach((el) => {
      el.style.height = "";
      if (!el.getAttribute("style")) el.removeAttribute("style");
    });
    const units: HTMLElement[] = [];
    for (const k of Array.from(root.children) as HTMLElement[]) {
      if (k.tagName === "UL" || k.tagName === "OL") units.push(...(Array.from(k.children) as HTMLElement[]));
      else units.push(k);
    }
    const rootTop = root.getBoundingClientRect().top;
    const pos = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      return { top: (r.top - rootTop) / z, bot: (r.bottom - rootTop) / z };
    };
    let last = mt;
    for (const el of units) {
      let { top, bot } = pos(el);
      if (el.classList.contains("wd-pb")) {
        const p = Math.max(0, Math.floor(top / stride));
        const target = top > cTop(p) + 1 || p === 0 ? cTop(p + 1) : cTop(p);
        el.style.height = `${Math.max(6, target - top)}px`;
        last = target;
        continue;
      }
      if (bot - top < 0.5) continue;
      const p = Math.max(0, Math.floor(top / stride));
      let target: number | null = null;
      if (top < cTop(p) - 0.5) target = cTop(p);
      else if (top >= cBot(p) - 0.5) target = cTop(p + 1);
      else if (bot > cBot(p) + 0.5 && top > cTop(p) + 2) target = cTop(p + 1);
      if (target != null) {
        const base = parseFloat(getComputedStyle(el).marginTop) || 0;
        let m = base + (target - top);
        el.style.marginTop = `${m}px`;
        el.setAttribute("data-wpush", "1");
        const fix = target - pos(el).top;
        if (Math.abs(fix) > 0.5) {
          m += fix;
          el.style.marginTop = `${m}px`;
        }
        ({ top, bot } = pos(el));
      }
      last = Math.max(last, bot);
    }
    const n = Math.max(1, Math.floor((last + mb - 1) / stride) + 1);
    root.style.minHeight = `${n * stride - GAP}px`;
    setPages(n);
  }, [page, stride, H, z]);

  const pagTimer = useRef(0);
  useEffect(() => {
    if (!started) return;
    clearTimeout(pagTimer.current);
    pagTimer.current = window.setTimeout(() => requestAnimationFrame(paginate), 60);
  }, [ver, paginate, started]);
  // images change height when they load
  useEffect(() => {
    const root = rootRef.current;
    if (!started || !root) return;
    const on = (e: Event) => {
      if ((e.target as Element)?.tagName === "IMG") {
        clearTimeout(pagTimer.current);
        pagTimer.current = window.setTimeout(() => requestAnimationFrame(paginate), 30);
      }
    };
    root.addEventListener("load", on, true);
    return () => root.removeEventListener("load", on, true);
  }, [started, paginate]);

  // ---------------------------------------------------------------- outline, counts, recovery (debounced)
  useEffect(() => {
    if (!started) return;
    const id = setTimeout(() => {
      const root = rootRef.current;
      if (!root) return;
      const items: OutlineItem[] = [];
      root.querySelectorAll<HTMLElement>("p[data-style=title],h1,h2,h3,h4").forEach((el) => {
        if (el.closest("td,th")) return;
        const lv = el.tagName === "P" ? 0 : Number(el.tagName[1]);
        items.push({ level: lv, text: (el.textContent || "").replace(/\u200b/g, "").trim().slice(0, 80), el });
      });
      outlineEls.current = items;
      setOutline(items);
      const text = (root.innerText || "").replace(/\u200b/g, "");
      setStats({ words: countWords(text), chars: text.replace(/\n/g, "").length, paras: root.querySelectorAll("p,h1,h2,h3,h4,h5,h6,li,blockquote,pre").length });
      refreshRef.current();
    }, 250);
    return () => clearTimeout(id);
  }, [ver, started]);

  useEffect(() => {
    if (!started || !dirty) return;
    const id = setTimeout(() => {
      const e = eng.current;
      if (!e) return;
      saveRecovery({ html: e.html(), page, name, savedAt: Date.now() }).then((ok) => setRecState(ok ? "saved" : "off"));
    }, 1500);
    return () => clearTimeout(id);
  }, [ver, dirty, started, page, name]);

  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  // ---------------------------------------------------------------- size: fit zoom, narrow layout
  useEffect(() => {
    const el = shell.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, [started]);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setFitZoom(Math.min(1, Math.max(0.25, (el.clientWidth - (narrow ? 16 : 48)) / W))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [started, W, narrow]);
  useEffect(() => {
    if (!narrow) setDrawer(null);
  }, [narrow]);

  // ---------------------------------------------------------------- image selection overlay
  useLayoutEffect(() => {
    if (!img || !img.isConnected || !rootRef.current) {
      if (img && !img.isConnected) setImg(null);
      setImgBox(null);
      return;
    }
    const pr = rootRef.current.getBoundingClientRect();
    const r = img.getBoundingClientRect();
    setImgBox({ x: (r.left - pr.left) / z, y: (r.top - pr.top) / z, w: r.width / z, h: r.height / z });
  }, [img, ver, z, pages, page]);

  const startResize = (corner: "nw" | "ne" | "sw" | "se") => (ev: React.PointerEvent) => {
    if (!img) return;
    ev.preventDefault();
    ev.stopPropagation();
    const e = eng.current;
    e?.checkpoint();
    const x0 = ev.clientX;
    const w0 = img.getBoundingClientRect().width / z;
    const rtlFlip = corner === "nw" || corner === "sw" ? -1 : 1;
    const move = (m: PointerEvent) => {
      const w = Math.round(Math.max(16, Math.min(contentWidth, w0 + (rtlFlip * (m.clientX - x0)) / z)));
      img.setAttribute("width", String(w));
      img.removeAttribute("height");
      const pr = rootRef.current!.getBoundingClientRect();
      const r = img.getBoundingClientRect();
      setImgBox({ x: (r.left - pr.left) / z, y: (r.top - pr.top) / z, w: r.width / z, h: r.height / z });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      changed();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // ---------------------------------------------------------------- commands
  const run = useCallback((f: (e: Engine) => void) => {
    const e = eng.current;
    if (!e) return;
    e.restore();
    f(e);
    refreshRef.current();
  }, []);
  const mark = (k: "b" | "i" | "u" | "s" | "sup" | "sub" | "code") => run((e) => e.toggleMark(k));
  const insert = (html: string) => run((e) => e.insertHtml(html));

  const openLink = () => {
    const e = eng.current;
    if (!e) return;
    e.restore();
    const a = e.selectLinkAt();
    const r = e.range();
    setLinkForm({ href: a?.getAttribute("href") ?? "", text: a ? a.textContent ?? "" : r?.toString() ?? "", hasText: !!a || (!!r && !r.collapsed) });
    setModal("link");
  };
  const applyLink = () => {
    let href = linkForm.href.trim();
    setModal(null);
    if (!href) return;
    if (!/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(href)) href = (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(href) ? "mailto:" : "https://") + href;
    run((e) => {
      const r = e.range();
      if (r && !r.collapsed && linkForm.hasText) e.setMarks({ href });
      else e.insertLink(href, linkForm.text.trim() || undefined);
    });
  };

  const insertImages = async (files: File[]) => {
    const e = eng.current;
    if (!e) return;
    setBusy(t.addingImage);
    try {
      for (const f of files) {
        const im = await imageFileToDataUrl(f, 2000);
        e.restore();
        e.insertImage(im.src, Math.min(im.w, contentWidth), f.name.replace(/\.[^.]+$/, ""));
      }
    } catch {
      setError(t.errImage);
    } finally {
      setBusy(null);
    }
  };

  const reveal = useCallback((r: Range) => {
    const sc = scroller.current;
    if (!sc) return;
    const rr = r.getBoundingClientRect();
    const sr = sc.getBoundingClientRect();
    if (rr.top < sr.top + 40 || rr.bottom > sr.bottom - 40) sc.scrollBy({ top: rr.top - sr.top - sr.height / 3, behavior: "smooth" });
  }, []);

  const exportAs = async (kind: ExportKind) => {
    const e = eng.current;
    if (!e) return;
    const base = baseName(name.trim() || t.untitled) || "document";
    setBusy(t.exporting);
    setError(null);
    try {
      const blocks = e.blocks();
      if (kind === "docx") {
        const { writeDocx, DOCX_MIME } = await import("./docx-write");
        const bytes = await writeDocx(blocks, page, { load: docxLoader, meta: { title: name } });
        download(new Blob([bytes as BlobPart], { type: DOCX_MIME }), `${base}.docx`);
      } else if (kind === "odt") {
        const { writeOdt, ODT_MIME } = await import("./odt");
        const bytes = await writeOdt(blocks, page, { load: docxLoader, title: name });
        download(new Blob([bytes as BlobPart], { type: ODT_MIME }), `${base}.odt`);
      } else if (kind === "pdf") {
        const { writePdf } = await import("./pdf");
        const bytes = await writePdf(blocks, page, { load: pdfLoader, title: name });
        download(new Blob([bytes as BlobPart], { type: "application/pdf" }), `${base}.pdf`);
      } else if (kind === "html") {
        download(standaloneHtml(blocksToHtml(blocks), page, name), `${base}.html`, "text/html;charset=utf-8");
      } else if (kind === "md") {
        const { toMarkdown } = await import("./text");
        download(toMarkdown(blocks), `${base}.md`, "text/markdown;charset=utf-8");
      } else {
        const { toText } = await import("./text");
        download(toText(blocks), `${base}.txt`);
      }
      if (kind === "docx" || kind === "odt" || kind === "html") setDirty(false);
    } catch {
      setError(t.errExport);
    } finally {
      setBusy(null);
    }
  };
  const print = () => {
    const e = eng.current;
    if (e) void printHtml(e.html(), page, name);
  };
  const openFind = (replace: boolean) => {
    const r = eng.current?.range();
    const seed = r && !r.collapsed ? r.toString().split("\n")[0].slice(0, 200) : find?.seed ?? "";
    setFind({ replace, seed, n: (find?.n ?? 0) + 1 });
  };
  const zoomBy = (d: 1 | -1) => {
    const cur = z;
    const next = d > 0 ? ZOOMS.find((x) => x > cur + 0.001) : [...ZOOMS].reverse().find((x) => x < cur - 0.001);
    if (next) setZoom(next);
  };

  // ---------------------------------------------------------------- native editing events
  useEffect(() => {
    const root = rootRef.current;
    const e = eng.current;
    if (!started || !root || !e) return;
    const caretAt = (x: number, y: number) => {
      const d = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null };
      let r: Range | null = null;
      if (d.caretRangeFromPoint) r = d.caretRangeFromPoint(x, y);
      else if (d.caretPositionFromPoint) {
        const p = d.caretPositionFromPoint(x, y);
        if (p) {
          r = document.createRange();
          r.setStart(p.offsetNode, p.offset);
        }
      }
      if (r && root.contains(r.startContainer)) {
        const s = document.getSelection()!;
        s.removeAllRanges();
        s.addRange(r);
        e.remember();
      }
    };
    const beforeinput = (ev: InputEvent) => {
      const it = ev.inputType;
      if (it === "historyUndo" || it === "historyRedo") {
        ev.preventDefault();
        if (it === "historyUndo") e.undo();
        else e.redo();
        return;
      }
      const fm: Record<string, () => void> = {
        formatBold: () => e.toggleMark("b"),
        formatItalic: () => e.toggleMark("i"),
        formatUnderline: () => e.toggleMark("u"),
        formatStrikeThrough: () => e.toggleMark("s"),
        formatSuperscript: () => e.toggleMark("sup"),
        formatSubscript: () => e.toggleMark("sub"),
        formatJustifyLeft: () => e.setAlign("left"),
        formatJustifyCenter: () => e.setAlign("center"),
        formatJustifyRight: () => e.setAlign("right"),
        formatJustifyFull: () => e.setAlign("justify"),
        formatIndent: () => e.indent(1),
        formatOutdent: () => e.indent(-1),
        formatRemove: () => e.clearFormatting(),
      };
      if (it.startsWith("format")) {
        ev.preventDefault();
        fm[it]?.();
        return;
      }
      preSpans.current = new Set(root.querySelectorAll("span[style],font,b,i"));
      e.beforeTyping(it);
    };
    const input = (ev: Event) => {
      const it = (ev as InputEvent).inputType;
      // Chrome copies computed styles into <span style> / <font> when it merges blocks: drop the ones it just made
      const pre = preSpans.current;
      if (pre) {
        root.querySelectorAll("span[style],font,b,i").forEach((s) => {
          if (pre.has(s) || s.closest("[data-x-b],[data-x-i]")) return;
          if (s.tagName === "B" || s.tagName === "I") return;
          s.replaceWith(...Array.from(s.childNodes));
        });
        preSpans.current = null;
      }
      const block = e.currentBlock();
      if (it === "insertParagraph" && block) {
        const tag = block.tagName.toLowerCase();
        const empty = !(block.textContent || "").replace(/\u200b/g, "");
        const prev = block.previousElementSibling;
        if (empty && prev && prev.tagName === block.tagName && (/^h[1-6]$/.test(tag) || block.getAttribute("data-style") === "title")) {
          const p = document.createElement("p");
          p.innerHTML = "<br>";
          block.replaceWith(p);
          e.caretIn(p);
        }
        if (tag === "li" && block.parentElement?.getAttribute("data-type") === "check" && empty) block.setAttribute("data-checked", "false");
      }
      const s = e.saveSel();
      if (e.ensureStructure()) e.setSel(s.a, s.f);
      changedRef.current();
    };
    const copy = (ev: ClipboardEvent, cut = false) => {
      const r = e.range();
      if (!r || r.collapsed || !ev.clipboardData) return;
      const div = document.createElement("div");
      div.appendChild(r.cloneContents());
      const blocks = readBlocks(div, { collapse: false });
      ev.preventDefault();
      ev.clipboardData.setData("text/html", blocksToHtml(blocks));
      ev.clipboardData.setData("text/plain", r.toString().replace(/\u200b/g, ""));
      if (cut) document.execCommand("delete");
    };
    const insertPlain = (text: string) => {
      const clean = text.replace(/\r\n?/g, "\n").replace(/\u200b/g, "");
      if (!clean) return;
      e.insertHtml(clean.includes("\n") ? textToHtml(clean) : esc(clean));
    };
    const paste = (ev: ClipboardEvent) => {
      const dt = ev.clipboardData;
      if (!dt) return;
      ev.preventDefault();
      const html = dt.getData("text/html");
      const text = dt.getData("text/plain");
      const files = Array.from(dt.files).filter((f) => f.type.startsWith("image/"));
      if (plainNext.current) {
        plainNext.current = false;
        return insertPlain(text);
      }
      if (html && /<(p|div|h\d|li|table|span|b|i|strong|em|a|img|br)\b/i.test(html)) {
        const clean = sanitizeHtml(html, { collapse: true });
        if (/<img\b/i.test(clean) || clean.replace(/<[^>]+>/g, "").trim() || !files.length) return e.insertHtml(clean);
      }
      if (files.length) return void insertImages(files);
      insertPlain(text);
    };
    const dragstart = () => {
      internalDrag.current = true;
    };
    const dragend = () => {
      internalDrag.current = false;
    };
    const drop = (ev: DragEvent) => {
      const dt = ev.dataTransfer;
      setDragOver(false);
      if (!dt) return;
      if (dt.files.length) {
        ev.preventDefault();
        ev.stopPropagation();
        const files = Array.from(dt.files);
        if (files.every((f) => f.type.startsWith("image/"))) {
          caretAt(ev.clientX, ev.clientY);
          void insertImages(files);
        } else request({ kind: "file", file: files[0] });
        return;
      }
      if (internalDrag.current) {
        internalDrag.current = false;
        return; // the browser moves it; beforeinput records the undo step
      }
      const html = dt.getData("text/html");
      const text = dt.getData("text/plain");
      if (html || text) {
        ev.preventDefault();
        caretAt(ev.clientX, ev.clientY);
        if (html) e.insertHtml(sanitizeHtml(html, { collapse: true }));
        else insertPlain(text);
      }
    };
    const mousedown = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement;
      if (target.tagName === "IMG" && root.contains(target)) {
        ev.preventDefault();
        root.focus({ preventScroll: true });
        const r = document.createRange();
        r.selectNode(target);
        const s = document.getSelection()!;
        s.removeAllRanges();
        s.addRange(r);
        e.remember();
        setImg(target as HTMLImageElement);
        return;
      }
      setImg(null);
      const li = target.closest("li");
      if (li && li.parentElement?.getAttribute("data-type") === "check" && root.contains(li) && target === li) {
        const rect = li.getBoundingClientRect();
        const rtl = getComputedStyle(li).direction === "rtl";
        const x = (rtl ? rect.right - ev.clientX : ev.clientX - rect.left) / z;
        if (x >= 0 && x < 24) {
          ev.preventDefault();
          e.toggleCheck(li);
          return;
        }
      }
      const a = target.closest("a");
      if (a && (ev.ctrlKey || ev.metaKey) && root.contains(a)) {
        ev.preventDefault();
        const href = a.getAttribute("href") || "";
        if (/^(https?:|mailto:|tel:)/i.test(href)) window.open(href, "_blank", "noopener,noreferrer");
      }
    };
    const onCut = (ev: ClipboardEvent) => copy(ev, true);
    root.addEventListener("beforeinput", beforeinput);
    root.addEventListener("input", input);
    root.addEventListener("copy", copy);
    root.addEventListener("cut", onCut);
    root.addEventListener("paste", paste);
    root.addEventListener("dragstart", dragstart);
    root.addEventListener("dragend", dragend);
    root.addEventListener("drop", drop);
    root.addEventListener("mousedown", mousedown);
    return () => {
      root.removeEventListener("beforeinput", beforeinput);
      root.removeEventListener("input", input);
      root.removeEventListener("copy", copy);
      root.removeEventListener("cut", onCut);
      root.removeEventListener("paste", paste);
      root.removeEventListener("dragstart", dragstart);
      root.removeEventListener("dragend", dragend);
      root.removeEventListener("drop", drop);
      root.removeEventListener("mousedown", mousedown);
    };
    // request/insertImages read fresh state through closures that only touch refs and setters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, z, dirty, contentWidth]);

  // Esc leaves full screen even when focus is outside the editor
  useEffect(() => {
    if (!full) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !modal && !find) setFull(false);
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [full, modal, find]);

  // ---------------------------------------------------------------- keyboard shortcuts
  const onKeyDown = (ev: React.KeyboardEvent) => {
    const e = eng.current;
    const mod = ev.ctrlKey || ev.metaKey;
    const k = ev.key.toLowerCase();
    const target = ev.target as HTMLElement;
    const inDoc = !!e && e.root.contains(target);
    const stop = () => {
      ev.preventDefault();
      ev.stopPropagation();
    };
    if (!e) return;
    if (mod && !ev.altKey) {
      if (k === "s") return stop(), void exportAs("docx");
      if (k === "o") return stop(), fileInput.current?.click();
      if (k === "p") return stop(), print();
      if (k === "f") return stop(), openFind(false);
      if (k === "h") return stop(), openFind(true);
    }
    if (!inDoc) return;
    if (mod && ev.shiftKey && k === "v") {
      plainNext.current = true;
      return;
    }
    if (mod && !ev.altKey) {
      if (k === "z" && !ev.shiftKey) return stop(), e.undo();
      if ((k === "z" && ev.shiftKey) || k === "y") return stop(), e.redo();
      if (k === "b") return stop(), mark("b");
      if (k === "i") return stop(), mark("i");
      if (k === "u") return stop(), mark("u");
      if (k === "x" && ev.shiftKey) return stop(), mark("s");
      if (k === "." || ev.code === "Period") return stop(), mark("sup");
      if (k === "," || ev.code === "Comma") return stop(), mark("sub");
      if (k === "k") return stop(), openLink();
      if (k === "\\") return stop(), run((x) => x.clearFormatting());
      if (k === "[") return stop(), run((x) => x.indent(-1));
      if (k === "]") return stop(), run((x) => x.indent(1));
      if (k === "enter") return stop(), insert(PB_HTML);
      if (ev.shiftKey && ev.code === "Digit7") return stop(), run((x) => x.toggleList("ol"));
      if (ev.shiftKey && ev.code === "Digit8") return stop(), run((x) => x.toggleList("ul"));
      if (ev.shiftKey && ev.code === "Digit9") return stop(), run((x) => x.toggleList("check"));
      if (ev.shiftKey && k === "l") return stop(), run((x) => x.setAlign("left"));
      if (ev.shiftKey && k === "e") return stop(), run((x) => x.setAlign("center"));
      if (ev.shiftKey && k === "r") return stop(), run((x) => x.setAlign("right"));
      if (ev.shiftKey && k === "j") return stop(), run((x) => x.setAlign("justify"));
      if (k === "a") {
        // select only the document
        stop();
        const s = document.getSelection()!;
        const r = document.createRange();
        r.selectNodeContents(e.root);
        s.removeAllRanges();
        s.addRange(r);
        return;
      }
    }
    if (mod && ev.altKey) {
      const d = /^Digit([0-4])$/.exec(ev.code)?.[1];
      if (d != null) return stop(), run((x) => x.setStyle((["p", "h1", "h2", "h3", "h4"] as PStyle[])[+d]));
    }
    if (k === "tab" && !mod && !ev.altKey) {
      stop();
      if (e.tabInTable(ev.shiftKey)) return;
      const b = e.currentBlock();
      if (b?.tagName === "LI" || ev.shiftKey) return run((x) => x.indent(ev.shiftKey ? -1 : 1));
      document.execCommand("insertText", false, "\t");
      return;
    }
    if (k === "escape" && img) {
      setImg(null);
      return;
    }
    if (img && (k === "delete" || k === "backspace")) {
      stop();
      e.checkpoint();
      img.remove();
      setImg(null);
      changed();
    }
  };

  // ---------------------------------------------------------------- menus
  const S = (keys: string) => keys.replace(/Mod\+/g, MOD).replace(/Shift\+/g, SHIFT).replace(/Alt\+/g, ALT);
  const shortcuts: [string, string][] = [
    [t.scSave, "Mod+S"],
    [t.scOpen, "Mod+O"],
    [t.print, "Mod+P"],
    [t.undo, "Mod+Z"],
    [t.redo, "Mod+Shift+Z / Mod+Y"],
    [t.bold, "Mod+B"],
    [t.italic, "Mod+I"],
    [t.underline, "Mod+U"],
    [t.strike, "Mod+Shift+X"],
    [t.superscript, "Mod+."],
    [t.subscript, "Mod+,"],
    [t.link, "Mod+K"],
    [t.clearFormatting, "Mod+\\"],
    [t.stNormal, "Mod+Alt+0"],
    [`${t.stH1} - ${t.stH4}`, "Mod+Alt+1..4"],
    [t.numbered, "Mod+Shift+7"],
    [t.bullets, "Mod+Shift+8"],
    [t.checklist, "Mod+Shift+9"],
    [t.alignLeft, "Mod+Shift+L"],
    [t.alignCenter, "Mod+Shift+E"],
    [t.alignRight, "Mod+Shift+R"],
    [t.alignJustify, "Mod+Shift+J"],
    [t.indent, "Mod+] / Tab"],
    [t.outdent, "Mod+[ / Shift+Tab"],
    [t.pageBreak, "Mod+Enter"],
    [t.find, "Mod+F"],
    [t.replace, "Mod+H"],
    [t.pastePlain, "Mod+Shift+V"],
    [t.openLinkKey, "Mod+Click"],
  ];
  const menuDefs: MenuDef[] = [
    {
      id: "file",
      label: t.mFile,
      items: [
        { label: t.newDoc, onSelect: () => request({ kind: "new" }) },
        { label: t.openDoc, shortcut: S("Mod+O"), onSelect: () => fileInput.current?.click() },
        "sep",
        { heading: t.saveAs },
        { label: t.exDocx, shortcut: S("Mod+S"), onSelect: () => void exportAs("docx") },
        { label: t.exOdt, onSelect: () => void exportAs("odt") },
        { label: t.exPdf, onSelect: () => void exportAs("pdf") },
        { label: t.exHtml, onSelect: () => void exportAs("html") },
        { label: t.exMd, onSelect: () => void exportAs("md") },
        { label: t.exTxt, onSelect: () => void exportAs("txt") },
        "sep",
        { label: t.printPdf, shortcut: S("Mod+P"), onSelect: print },
      ],
    },
    {
      id: "edit",
      label: t.mEdit,
      items: [
        { label: t.undo, shortcut: S("Mod+Z"), disabled: !ui.canUndo, onSelect: () => run((e) => e.undo()) },
        { label: t.redo, shortcut: S("Mod+Shift+Z"), disabled: !ui.canRedo, onSelect: () => run((e) => e.redo()) },
        "sep",
        {
          label: t.selectAll,
          shortcut: S("Mod+A"),
          onSelect: () => {
            const e = eng.current;
            if (!e) return;
            e.root.focus();
            const r = document.createRange();
            r.selectNodeContents(e.root);
            const s = document.getSelection()!;
            s.removeAllRanges();
            s.addRange(r);
          },
        },
        { label: t.find, shortcut: S("Mod+F"), onSelect: () => openFind(false) },
        { label: t.findReplace, shortcut: S("Mod+H"), onSelect: () => openFind(true) },
      ],
    },
    {
      id: "view",
      label: t.mView,
      items: [
        { label: t.outline, checked: narrow ? drawer === "left" : leftOpen, onSelect: () => (narrow ? setDrawer(drawer === "left" ? null : "left") : setLeftOpen(!leftOpen)) },
        { label: t.properties, checked: narrow ? drawer === "right" : rightOpen, onSelect: () => (narrow ? setDrawer(drawer === "right" ? null : "right") : setRightOpen(!rightOpen)) },
        "sep",
        { label: t.zoomIn, onSelect: () => zoomBy(1) },
        { label: t.zoomOut, onSelect: () => zoomBy(-1) },
        { label: t.zoom100, onSelect: () => setZoom(1) },
        { label: t.zoomFit, checked: zoom === "fit", onSelect: () => setZoom("fit") },
        "sep",
        { label: full ? t.exitFull : t.fullScreen, onSelect: () => setFull(!full) },
      ],
    },
    {
      id: "insert",
      label: t.mInsert,
      items: [
        { label: t.image, onSelect: () => imgInput.current?.click() },
        { label: t.table3, onSelect: () => run((e) => e.insertTable(3, 3, true)) },
        { label: t.link, shortcut: S("Mod+K"), onSelect: openLink },
        "sep",
        { label: t.hr, onSelect: () => insert(HR_HTML) },
        { label: t.pageBreak, shortcut: S("Mod+Enter"), onSelect: () => insert(PB_HTML) },
        { label: t.dateToday, onSelect: () => insert(esc(new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }))) },
      ],
    },
    {
      id: "format",
      label: t.mFormat,
      items: [
        { label: t.bold, shortcut: S("Mod+B"), checked: !!ui.marks.b, onSelect: () => mark("b") },
        { label: t.italic, shortcut: S("Mod+I"), checked: !!ui.marks.i, onSelect: () => mark("i") },
        { label: t.underline, shortcut: S("Mod+U"), checked: !!ui.marks.u, onSelect: () => mark("u") },
        { label: t.strike, shortcut: S("Mod+Shift+X"), checked: !!ui.marks.s, onSelect: () => mark("s") },
        { label: t.superscript, shortcut: S("Mod+."), checked: !!ui.marks.sup, onSelect: () => mark("sup") },
        { label: t.subscript, shortcut: S("Mod+,"), checked: !!ui.marks.sub, onSelect: () => mark("sub") },
        { label: t.inlineCode, checked: !!ui.marks.code, onSelect: () => mark("code") },
        "sep",
        { heading: t.style },
        ...styleOptions(t).map((o) => ({ label: o.label, checked: ui.style === o.value && !ui.list, onSelect: () => run((e) => e.setStyle(o.value)) })),
        "sep",
        { label: t.bullets, shortcut: S("Mod+Shift+8"), checked: ui.list === "ul", onSelect: () => run((e) => e.toggleList("ul")) },
        { label: t.numbered, shortcut: S("Mod+Shift+7"), checked: ui.list === "ol", onSelect: () => run((e) => e.toggleList("ol")) },
        { label: t.checklist, shortcut: S("Mod+Shift+9"), checked: ui.list === "check", onSelect: () => run((e) => e.toggleList("check")) },
        "sep",
        { label: t.clearFormatting, shortcut: S("Mod+\\"), onSelect: () => run((e) => e.clearFormatting()) },
      ],
    },
    {
      id: "table",
      label: t.mTable,
      items: [
        { label: t.table3, onSelect: () => run((e) => e.insertTable(3, 3, true)) },
        "sep",
        { label: t.rowAbove, disabled: !ui.inTable, onSelect: () => run((e) => e.tableOp("rowAbove")) },
        { label: t.rowBelow, disabled: !ui.inTable, onSelect: () => run((e) => e.tableOp("rowBelow")) },
        { label: t.colLeft, disabled: !ui.inTable, onSelect: () => run((e) => e.tableOp("colLeft")) },
        { label: t.colRight, disabled: !ui.inTable, onSelect: () => run((e) => e.tableOp("colRight")) },
        "sep",
        { label: t.delRow, disabled: !ui.inTable, onSelect: () => run((e) => e.tableOp("delRow")) },
        { label: t.delCol, disabled: !ui.inTable, onSelect: () => run((e) => e.tableOp("delCol")) },
        { label: t.delTable, disabled: !ui.inTable, danger: true, onSelect: () => run((e) => e.tableOp("delTable")) },
        "sep",
        { label: t.mergeCells, disabled: !ui.inTable, onSelect: () => run((e) => e.tableOp("merge")) },
        { label: t.splitCell, disabled: !ui.inTable, onSelect: () => run((e) => e.tableOp("split")) },
        { label: t.headerRow, disabled: !ui.inTable, onSelect: () => run((e) => e.tableOp("header")) },
      ],
    },
    {
      id: "help",
      label: t.mHelp,
      items: [
        { label: t.shortcuts, onSelect: () => setModal("shortcuts") },
        { label: t.limitsTitle, onSelect: () => setModal("limits") },
      ],
    },
  ];

  // ---------------------------------------------------------------- start screen
  if (!started) {
    return (
      <div className="space-y-4">
        {recovery && (
          <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface-section px-4 py-3 text-sm">
            <span className="flex-1 text-text-primary">
              <strong className="font-semibold">{t.restoreTitle}</strong> <span className="text-text-secondary">{fmt(t.restoreBody, { name: recovery.name || t.untitled, time: new Date(recovery.savedAt).toLocaleString() })}</span>
            </span>
            <Button size="sm" variant="primary" onClick={() => doPending({ kind: "restore", r: recovery })}>
              {t.restore}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                void clearRecovery();
                setRecovery(null);
              }}
            >
              {t.discard}
            </Button>
          </div>
        )}
        <FileDrop accept={ACCEPT} onFiles={(f) => f[0] && void openFiles(f[0])} c={c} hint={t.dropHint} sample={async () => [await sampleDocx(t)]} sampleLabel={t.trySample} />
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" onClick={() => loadDoc(BLANK, DEFAULT_PAGE, t.untitled, [])} className="gap-1.5">
            <FilePlus size={16} aria-hidden="true" />
            {t.newBlank}
          </Button>
          {busy && <span className="text-sm text-text-secondary">{busy}</span>}
        </div>
        <ErrorText msg={error} />
        <p className="text-xs text-text-tertiary">{t.formatsNote}</p>
      </div>
    );
  }

  // ---------------------------------------------------------------- editor
  const m = ui.marks;
  const fontValue = m.font && FONTS.includes(m.font) ? m.font : m.font ? m.font : "";
  const sizeValue = m.size ? String(m.size) : ui.style === "p" && !ui.list ? String(BASE_SIZE) : "";
  const leftPanel = <Outline t={t} items={outline} current={curHeading} onPick={(i) => {
    const it = outlineEls.current[i];
    if (!it || !eng.current) return;
    eng.current.caretIn(it.el);
    const r = document.createRange();
    r.selectNodeContents(it.el);
    reveal(r);
    if (narrow) setDrawer(null);
  }} />;
  const rightPanel = (
    <Properties
      t={t}
      eng={eng.current}
      ui={ui}
      page={page}
      setPage={setPage}
      img={img}
      contentWidth={contentWidth}
      changed={changed}
      run={run}
      onEditLink={openLink}
      stats={{ pages, ...stats }}
    />
  );
  const totalH = pages * stride - GAP;

  return (
    <div
      ref={shell}
      className={cn("relative flex flex-col overflow-hidden border-border bg-surface-card text-text-primary", full ? "fixed inset-0 z-50 bg-surface-page" : "h-[min(80vh,900px)] min-h-[540px] rounded-2xl border shadow-card")}
      onKeyDown={onKeyDown}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(false);
      }}
      onDrop={(e) => {
        setDragOver(false);
        const f = e.dataTransfer.files[0];
        if (!f) return;
        e.preventDefault();
        if (f.type.startsWith("image/")) void insertImages(Array.from(e.dataTransfer.files));
        else request({ kind: "file", file: f });
      }}
    >
      <style>{`${docCss(".wd-doc", page)}
.wd-doc{outline:none;position:relative;box-sizing:border-box}
.wd-doc :is(p,h1,h2,h3,h4,h5,h6,li,blockquote,pre){unicode-bidi:plaintext}
.wd-doc .wd-pb{position:relative;cursor:default}
.wd-doc .wd-pb::after{content:var(--wd-pb-label);position:absolute;inset-inline:0;top:2px;text-align:center;font:500 10px/1.4 system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#8c959f;border-top:1px dashed #c4c9cf;padding-top:2px}
.wd-doc img{cursor:default}
.wd-doc a{cursor:text}
::highlight(wd-find){background:#fde68a;color:#111}
::highlight(wd-find-cur){background:#f59e0b;color:#111}`}</style>
      <input ref={fileInput} type="file" accept={ACCEPT} className="hidden" onChange={(e) => {
        const f = record(e.target.files)[0];
        e.target.value = "";
        if (f) request({ kind: "file", file: f });
      }} />
      <input ref={imgInput} type="file" accept="image/*" multiple className="hidden" onChange={(e) => {
        const fs = Array.from(e.target.files ?? []);
        e.target.value = "";
        if (fs.length) void insertImages(fs);
      }} />

      {/* menu bar */}
      <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border px-1.5 py-1 [scrollbar-width:none]">
        <MenuBar menus={menuDefs} label={t.menu} />
        <input
          aria-label={t.docName}
          title={t.docName}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setDirty(true);
          }}
          className="ms-1 h-8 w-40 min-w-24 shrink rounded-lg border border-transparent bg-transparent px-2 text-sm font-medium text-text-primary outline-none hover:border-border focus:border-brand-primary sm:w-56"
        />
        <span className={cn("hidden shrink-0 text-xs sm:inline", dirty ? "text-semantic-warning" : "text-text-tertiary")} aria-live="polite">
          {dirty ? t.unsaved : t.allSaved}
        </span>
        <div className="ms-auto flex shrink-0 items-center gap-1 ps-2">
          <TB label={full ? t.exitFull : t.fullScreen} onClick={() => setFull(!full)}>
            {full ? <Minimize /> : <Maximize />}
          </TB>
          <Pop label={t.export} align="end" {...pop("export")} button={<span className="flex items-center gap-1.5 text-sm font-medium text-brand-primary"><Download aria-hidden="true" />{t.export}</span>}>
            <div role="menu" className="space-y-0.5">
              {(
                [
                  ["docx", t.exDocx],
                  ["pdf", t.exPdf],
                  ["odt", t.exOdt],
                  ["html", t.exHtml],
                  ["md", t.exMd],
                  ["txt", t.exTxt],
                ] as [ExportKind, string][]
              ).map(([k, label]) => (
                <button key={k} type="button" role="menuitem" onClick={() => { closePops(); void exportAs(k); }} className="block w-full rounded-lg px-2.5 py-1.5 text-start text-sm hover:bg-surface-section">
                  {label}
                </button>
              ))}
              <div className="my-1 h-px bg-border" />
              <button type="button" role="menuitem" onClick={() => { closePops(); print(); }} className="block w-full rounded-lg px-2.5 py-1.5 text-start text-sm hover:bg-surface-section">
                {t.printPdf}
              </button>
            </div>
          </Pop>
        </div>
      </div>

      {/* toolbar */}
      <div role="toolbar" aria-label={t.toolbar} className="flex shrink-0 items-center gap-0.5 overflow-x-auto border-b border-border px-1.5 py-1 [scrollbar-width:thin]">
        <TB label={narrow ? t.outline : leftOpen ? t.hideOutline : t.showOutline} active={narrow ? drawer === "left" : leftOpen} onClick={() => (narrow ? setDrawer(drawer === "left" ? null : "left") : setLeftOpen(!leftOpen))}>
          <PanelLeft />
        </TB>
        <Sep />
        <TB label={`${t.undo} (${S("Mod+Z")})`} disabled={!ui.canUndo} onClick={() => run((e) => e.undo())}>
          <Undo />
        </TB>
        <TB label={`${t.redo} (${S("Mod+Y")})`} disabled={!ui.canRedo} onClick={() => run((e) => e.redo())}>
          <Redo />
        </TB>
        <TB label={`${t.print} (${S("Mod+P")})`} onClick={print}>
          <Print />
        </TB>
        <Sep />
        <div className="w-32 shrink-0">
          <Select size="sm" aria-label={t.style} options={styleOptions(t)} value={ui.style} onChange={(v) => run((e) => e.setStyle(v as PStyle))} />
        </div>
        <div className="w-36 shrink-0">
          <Select
            size="sm"
            aria-label={t.font}
            placeholder={t.font}
            options={[...(fontValue && !FONTS.includes(fontValue) ? [fontValue] : []), ...FONTS].map((f) => ({ value: f, label: f }))}
            value={fontValue}
            onChange={(v) => run((e) => e.setMarks({ font: v }))}
            searchable
          />
        </div>
        <div className="w-[4.5rem] shrink-0">
          <Select
            size="sm"
            aria-label={t.fontSize}
            placeholder={t.fontSize}
            options={[...(sizeValue && !SIZES.includes(Number(sizeValue)) ? [Number(sizeValue)] : []), ...SIZES].map((s) => ({ value: String(s), label: String(s) }))}
            value={sizeValue}
            onChange={(v) => run((e) => e.setMarks({ size: v }))}
            searchable={false}
          />
        </div>
        <Sep />
        <TB label={`${t.bold} (${S("Mod+B")})`} active={!!m.b} onClick={() => mark("b")}>
          <Bold />
        </TB>
        <TB label={`${t.italic} (${S("Mod+I")})`} active={!!m.i} onClick={() => mark("i")}>
          <Italic />
        </TB>
        <TB label={`${t.underline} (${S("Mod+U")})`} active={!!m.u} onClick={() => mark("u")}>
          <Underline />
        </TB>
        <TB label={`${t.strike} (${S("Mod+Shift+X")})`} active={!!m.s} onClick={() => mark("s")}>
          <Strikethrough />
        </TB>
        <TB label={`${t.superscript} (${S("Mod+.")})`} active={!!m.sup} onClick={() => mark("sup")}>
          <Superscript />
        </TB>
        <TB label={`${t.subscript} (${S("Mod+,")})`} active={!!m.sub} onClick={() => mark("sub")}>
          <Subscript />
        </TB>
        <TB label={t.inlineCode} active={!!m.code} onClick={() => mark("code")}>
          <Code />
        </TB>
        <Pop label={t.textColor} {...pop("color")} button={<span className="relative"><TextColor /><span className="absolute inset-x-0.5 -bottom-0.5 h-1 rounded-sm" style={{ background: m.color || "#1f2328" }} /></span>}>
          <ColorGrid value={m.color} noneLabel={t.autoColor} customLabel={t.customColor} onPick={(col) => { closePops(); run((e) => e.setMarks({ color: col })); }} />
        </Pop>
        <Pop label={t.highlight} {...pop("bg")} button={<span className="relative"><Highlighter /><span className="absolute inset-x-0.5 -bottom-0.5 h-1 rounded-sm border border-border" style={{ background: m.bg || "transparent" }} /></span>}>
          <ColorGrid value={m.bg} noneLabel={t.noColor} customLabel={t.customColor} onPick={(col) => { closePops(); run((e) => e.setMarks({ bg: col })); }} />
        </Pop>
        <Sep />
        <TB label={`${t.alignLeft} (${S("Mod+Shift+L")})`} active={ui.align === "left"} onClick={() => run((e) => e.setAlign("left"))}>
          <AlignLeft />
        </TB>
        <TB label={`${t.alignCenter} (${S("Mod+Shift+E")})`} active={ui.align === "center"} onClick={() => run((e) => e.setAlign("center"))}>
          <AlignCenter />
        </TB>
        <TB label={`${t.alignRight} (${S("Mod+Shift+R")})`} active={ui.align === "right"} onClick={() => run((e) => e.setAlign("right"))}>
          <AlignRight />
        </TB>
        <TB label={`${t.alignJustify} (${S("Mod+Shift+J")})`} active={ui.align === "justify"} onClick={() => run((e) => e.setAlign("justify"))}>
          <AlignJustify />
        </TB>
        <Pop label={t.lineSpacing} {...pop("lh")} button={<LineSpacing />}>
          <div role="menu" className="space-y-0.5">
            {LINE_HEIGHTS.map((v) => (
              <button key={v} type="button" role="menuitemradio" aria-checked={Math.abs(ui.lh - v) < 0.01} onMouseDown={(e) => e.preventDefault()} onClick={() => { closePops(); run((e) => e.setLineHeight(v)); }} className={cn("block w-full rounded-lg px-2.5 py-1.5 text-start text-sm hover:bg-surface-section", Math.abs(ui.lh - v) < 0.01 && "font-semibold text-brand-primary")}>
                {v}
              </button>
            ))}
          </div>
        </Pop>
        <Sep />
        <TB label={`${t.bullets} (${S("Mod+Shift+8")})`} active={ui.list === "ul"} onClick={() => run((e) => e.toggleList("ul"))}>
          <List />
        </TB>
        <TB label={`${t.numbered} (${S("Mod+Shift+7")})`} active={ui.list === "ol"} onClick={() => run((e) => e.toggleList("ol"))}>
          <ListOrdered />
        </TB>
        <TB label={`${t.checklist} (${S("Mod+Shift+9")})`} active={ui.list === "check"} onClick={() => run((e) => e.toggleList("check"))}>
          <ListChecks />
        </TB>
        <TB label={`${t.outdent} (${S("Mod+[")})`} onClick={() => run((e) => e.indent(-1))}>
          <IndentLess />
        </TB>
        <TB label={`${t.indent} (${S("Mod+]")})`} onClick={() => run((e) => e.indent(1))}>
          <IndentMore />
        </TB>
        <Sep />
        <TB label={`${t.link} (${S("Mod+K")})`} active={!!ui.link} onClick={openLink}>
          <LinkIcon />
        </TB>
        <TB label={t.image} onClick={() => imgInput.current?.click()}>
          <ImageIcon />
        </TB>
        <Pop label={t.table} {...pop("table")} button={<TableIcon />}>
          <TablePicker label={(r, col) => fmt(t.tableSize, { r, c: col })} onPick={(r, col) => { closePops(); run((e) => e.insertTable(r, col, r > 1)); }} />
        </Pop>
        <TB label={t.hr} onClick={() => insert(HR_HTML)}>
          <HRule />
        </TB>
        <TB label={`${t.pageBreak} (${S("Mod+Enter")})`} onClick={() => insert(PB_HTML)}>
          <PageBreak />
        </TB>
        <TB label={`${t.clearFormatting} (${S("Mod+\\")})`} onClick={() => run((e) => e.clearFormatting())}>
          <ClearFormat />
        </TB>
        <Sep />
        <TB label={`${t.findReplace} (${S("Mod+F")})`} active={!!find} onClick={() => (find ? setFind(null) : openFind(false))}>
          <Search />
        </TB>
        <TB label={t.zoomOut} onClick={() => zoomBy(-1)}>
          <ZoomOut />
        </TB>
        <Button type="button" variant="ghost" size="sm" onClick={() => setZoom(zoom === "fit" ? 1 : "fit")} title={zoom === "fit" ? t.zoom100 : t.zoomFit} className="min-w-12 shrink-0 rounded-lg px-1 text-xs font-normal tabular-nums" dir="ltr">
          {Math.round(z * 100)}%
        </Button>
        <TB label={t.zoomIn} onClick={() => zoomBy(1)}>
          <ZoomIn />
        </TB>
        <Sep />
        <TB label={t.shortcuts} onClick={() => setModal("shortcuts")}>
          <Help />
        </TB>
        <TB label={narrow ? t.properties : rightOpen ? t.hideProps : t.showProps} active={narrow ? drawer === "right" : rightOpen} onClick={() => (narrow ? setDrawer(drawer === "right" ? null : "right") : setRightOpen(!rightOpen))}>
          <PanelRight />
        </TB>
      </div>

      {find && eng.current && <FindBar key={find.n} t={t} eng={eng.current} ver={ver} replace={find.replace} seed={find.seed} reveal={reveal} onClose={() => setFind(null)} />}

      {(warnings.length > 0 || error) && (
        <div className="shrink-0 space-y-1 border-b border-border bg-surface-section px-3 py-2 text-sm">
          {warnings.map((w, i) => (
            <p key={i} className="flex items-start gap-2 text-text-secondary">
              <Info size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span className="flex-1">{w}</span>
              {i === 0 && (
                <Button type="button" variant="ghost" size="sm" className="-my-1 h-6 shrink-0 rounded-lg px-2 text-xs font-normal" onClick={() => setWarnings([])}>
                  {t.dismiss}
                </Button>
              )}
            </p>
          ))}
          <ErrorText msg={error} />
        </div>
      )}

      {/* body */}
      <div className="relative flex min-h-0 flex-1">
        {!narrow && leftOpen && <aside className="w-56 shrink-0 overflow-y-auto border-e border-border bg-surface-card">{leftPanel}</aside>}
        <div
          ref={scroller}
          className="relative min-w-0 flex-1 overflow-auto bg-surface-page"
          onMouseDown={(e) => {
            // clicking the grey area or a page margin puts the caret into the document
            if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.page != null) {
              e.preventDefault();
              const en = eng.current;
              if (!en) return;
              const rr = en.root.getBoundingClientRect();
              const y = e.clientY;
              const blocks = Array.from(en.root.querySelectorAll<HTMLElement>(":scope > *"));
              const b = blocks.find((x) => x.getBoundingClientRect().bottom >= y) ?? blocks[blocks.length - 1];
              if (b) en.caretIn(b.matches("ul,ol,table") ? b.querySelector("li,p") ?? b : b, y > rr.top && b.getBoundingClientRect().top < y);
            }
          }}
        >
          <div className="relative mx-auto" style={{ width: W * z, height: totalH * z, marginBlock: narrow ? 8 : 20 }}>
            <div className="absolute top-0" style={{ left: 0, width: W, height: totalH, transform: `scale(${z})`, transformOrigin: "0 0" }} dir="ltr">
              {Array.from({ length: pages }, (_, i) => (
                <div key={i} data-page={i} aria-hidden="true" className="absolute inset-x-0 bg-white shadow-[0_1px_3px_rgba(0,0,0,.12),0_0_0_1px_rgba(0,0,0,.04)]" style={{ top: i * stride, height: H }} />
              ))}
              <div
                ref={rootRef}
                className="wd-doc"
                contentEditable
                suppressContentEditableWarning
                role="textbox"
                aria-multiline="true"
                aria-label={t.docArea}
                spellCheck
                style={{ width: W, padding: `${mmToPx(page.mt)}px ${mmToPx(page.mr)}px ${mmToPx(page.mb)}px ${mmToPx(page.ml)}px`, ["--wd-pb-label" as string]: JSON.stringify(t.pageBreak) }}
              />
              {imgBox && img && (
                <div className="pointer-events-none absolute border-2 border-brand-primary" style={{ left: imgBox.x, top: imgBox.y, width: imgBox.w, height: imgBox.h }}>
                  {(["nw", "ne", "sw", "se"] as const).map((cn_) => (
                    <span
                      key={cn_}
                      role="presentation"
                      onPointerDown={startResize(cn_)}
                      className="pointer-events-auto absolute h-3 w-3 rounded-sm border-2 border-brand-primary bg-white touch:h-5 touch:w-5"
                      style={{ [cn_[0] === "n" ? "top" : "bottom"]: -7, [cn_[1] === "w" ? "left" : "right"]: -7, cursor: cn_ === "nw" || cn_ === "se" ? "nwse-resize" : "nesw-resize" }}
                    />
                  ))}
                  <span className="absolute -top-6 start-0 rounded-sm bg-brand-primary px-1.5 py-0.5 text-[11px] tabular-nums text-brand-on-primary" dir="ltr">
                    {Math.round(imgBox.w)} x {Math.round(imgBox.h)}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
        {!narrow && rightOpen && <aside className="w-64 shrink-0 overflow-y-auto border-s border-border bg-surface-card" aria-label={t.properties}>{rightPanel}</aside>}

        {narrow && drawer && (
          <>
            <button type="button" aria-label={t.close} className="absolute inset-0 z-30 bg-black/20" onClick={() => setDrawer(null)} />
            <aside aria-label={drawer === "left" ? t.outline : t.properties} className={cn("absolute inset-y-0 z-40 w-[min(85%,300px)] overflow-y-auto bg-surface-card shadow-elevated", drawer === "left" ? "start-0 border-e border-border" : "end-0 border-s border-border")}>
              {drawer === "left" ? leftPanel : rightPanel}
            </aside>
          </>
        )}
        {dragOver && (
          <div className="pointer-events-none absolute inset-2 z-40 grid place-items-center rounded-2xl border-2 border-dashed border-brand-primary bg-brand-primary-light/60 text-sm font-medium text-brand-primary">{t.dropToOpen}</div>
        )}
      </div>

      {/* status bar */}
      <div className="flex shrink-0 items-center gap-3 overflow-x-auto whitespace-nowrap border-t border-border px-3 py-1 text-xs text-text-secondary [scrollbar-width:none]" aria-live="polite">
        <span className="tabular-nums">{fmt(t.pageOf, { i: Math.min(curPage, pages), n: pages })}</span>
        <span className="tabular-nums">{selStats ? fmt(t.selCount, { w: selStats.words, c: selStats.chars }) : fmt(t.wordCount, { w: stats.words.toLocaleString(), c: stats.chars.toLocaleString() })}</span>
        <span className="tabular-nums" dir="ltr">{Math.round(z * 100)}%</span>
        <span className={cn(dirty ? "text-semantic-warning" : "")}>{dirty ? t.unsaved : t.allSaved}</span>
        {recState !== "none" && <span className="hidden md:inline">{recState === "saved" ? t.recoverySaved : t.recoveryOff}</span>}
        {busy && <span className="text-brand-primary">{busy}</span>}
        <span className="ms-auto hidden lg:inline text-text-tertiary">{t.local}</span>
      </div>

      {/* modals */}
      {modal === "link" && (
        <Modal
          title={t.link}
          closeLabel={t.close}
          onClose={() => setModal(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setModal(null)}>
                {t.cancel}
              </Button>
              <Button variant="primary" onClick={applyLink} disabled={!linkForm.href.trim()}>
                {t.apply}
              </Button>
            </>
          }
        >
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              applyLink();
            }}
          >
            <Input label={t.linkUrl} value={linkForm.href} placeholder="https://" dir="ltr" onChange={(e) => setLinkForm({ ...linkForm, href: e.target.value })} />
            {!linkForm.hasText && <Input label={t.linkText} value={linkForm.text} onChange={(e) => setLinkForm({ ...linkForm, text: e.target.value })} />}
            <button type="submit" className="hidden" />
          </form>
        </Modal>
      )}
      {modal === "shortcuts" && (
        <Modal title={t.shortcuts} closeLabel={t.close} wide onClose={() => setModal(null)}>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
            {shortcuts.map(([label, keys]) => (
              <div key={label + keys} className="contents">
                <dt className="text-text-secondary">{label}</dt>
                <dd className="text-end" dir="ltr">
                  <Kbd>{S(keys)}</Kbd>
                </dd>
              </div>
            ))}
          </dl>
        </Modal>
      )}
      {modal === "limits" && (
        <Modal title={t.limitsTitle} closeLabel={t.close} wide onClose={() => setModal(null)}>
          <ul className="list-disc space-y-1.5 ps-5 text-sm text-text-secondary">
            {[t.lim1, t.lim2, t.lim3, t.lim4, t.lim5, t.lim6].map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </Modal>
      )}
      {modal === "confirm" && pending && (
        <Modal
          title={t.replaceTitle}
          closeLabel={t.close}
          onClose={() => {
            setModal(null);
            setPending(null);
          }}
          footer={
            <>
              <Button
                variant="ghost"
                onClick={() => {
                  setModal(null);
                  setPending(null);
                }}
              >
                {t.cancel}
              </Button>
              <Button variant="secondary" onClick={() => void exportAs("docx")}>
                {t.saveFirst}
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  const p = pending;
                  setModal(null);
                  setPending(null);
                  doPending(p);
                }}
              >
                {t.replaceDoc}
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
