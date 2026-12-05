"use client";
// Slides editor: a PowerPoint-style presentation editor that runs entirely in the browser.
// Opens .pptx / .odp / JSON projects, edits slides on a canvas, presents full screen, exports .pptx / .pdf /
// PNG or JPG per slide / JSON. Pieces live in ./_ed-slides-editor/.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, FolderOpen, Help, Image as ImageIcon, Maximize, Minimize, MousePointer, PanelLeft, PanelRight, Play, Redo, Star, Table, Type, Undo, ZoomIn, ZoomOut } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Kbd } from "@/components/ui/Kbd";
import { cn } from "@/lib/utils";
import { ErrorText, FileDrop, baseName, download, fmt, type ToolProps } from "./kit";
import { SIZES, THEMES, isEmptyText, layoutSlide, newDeck, table as mkTable, tableSize, textBody, type Cell, type Deck, type Geom, type ImageObj, type LayoutId, type Obj, type Para, type Slide, type TableObj, type TextBody, type Theme, type Transition } from "./_ed-slides-editor/model";
import { RichEditable, SLIDE_CSS, type Hints, type RichApi } from "./_ed-slides-editor/SlideView";
import { Stage, type Tool } from "./_ed-slides-editor/Stage";
import { PropsPanel, Thumbs, LayoutMenu, type TextState } from "./_ed-slides-editor/Panels";
import { MenuBar, Popover, type MenuDef } from "./_ed-slides-editor/Menu";
import { Present } from "./_ed-slides-editor/Present";
import { ShapeIcon } from "./_ed-slides-editor/icons";
import { clearRecovery, loadRecovery, saveRecovery, useHistory, type Recovery } from "./_ed-slides-editor/state";
import { alignObjs, applyTheme, distributeObjs, duplicateSlide, groupSel, pasteObjs, setBox, styleObj, ungroupSel, updObjs, updSlide, zOrder, type AlignHow } from "./_ed-slides-editor/ops";
import { exportImages, exportOne, exportPdf, exportPptx, fileToDataUrl, openFile, sampleDeck, toProject } from "./_ed-slides-editor/io";
import { applyParaPatch, applyRunAll, styleOf, type RunStyle } from "./_ed-slides-editor/richtext";

const ACCEPT = ".pptx,.odp,.json,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.oasis.opendocument.presentation";
const ZOOMS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4];
const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? "⌘" : "Ctrl+";

type Editing = { id: string; cell?: [number, number]; selectAll?: boolean } | null;

function isTyping(el: Element | null) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (el as HTMLElement).isContentEditable;
}

function cellText(o: TableObj, cell: [number, number]): TextBody | undefined {
  return o.cells[cell[0]]?.[cell[1]]?.text;
}

export default function SlidesEditor({ t, c }: ToolProps) {
  const h = useHistory();
  const deck = h.deck;
  const [cur, setCur] = useState(0);
  const [sel, setSel] = useState<string[]>([]);
  const [editing, setEditing] = useState<Editing>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [actualZoom, setActualZoom] = useState(1);
  const [full, setFull] = useState(false);
  const [showLeft, setShowLeft] = useState(true);
  const [showRight, setShowRight] = useState(true);
  const [showNotes, setShowNotes] = useState(true);
  const [snap, setSnap] = useState(true);
  const [mobileLeft, setMobileLeft] = useState(false);
  const [mobileRight, setMobileRight] = useState(false);
  const [name, setName] = useState("presentation");
  const [err, setErr] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [present, setPresent] = useState<{ start: number; presenter: boolean } | null>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [textSel, setTextSel] = useState<{ run: RunStyle; para: Para } | null>(null);
  const [activeCell, setActiveCell] = useState<[number, number] | null>(null);
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [dialog, setDialog] = useState<"" | "shortcuts" | "table" | "about">("");
  const [newTheme, setNewTheme] = useState<Theme>(THEMES[0]);
  const [newSize, setNewSize] = useState(SIZES[0].id);
  const [tableDims, setTableDims] = useState({ r: 4, c: 3 });
  const root = useRef<HTMLDivElement>(null);
  const rich = useRef<RichApi>(null);
  const clip = useRef<Obj[]>([]);
  const pasteN = useRef(0);
  const fileIn = useRef<HTMLInputElement>(null);
  const imgIn = useRef<HTMLInputElement>(null);
  const imgMode = useRef<"insert" | "replace" | "bg">("insert");

  const slide: Slide | undefined = deck?.slides[Math.min(cur, (deck?.slides.length ?? 1) - 1)];
  const selObjs = useMemo(() => (slide ? slide.objs.filter((o) => sel.includes(o.id)) : []), [slide, sel]);
  const hints: Hints = useMemo(() => ({ title: t.phTitle, subtitle: t.phSubtitle, body: t.phBody, caption: t.phCaption, image: t.phImage }), [t]);

  // keep the current slide index valid
  useEffect(() => {
    if (deck && cur > deck.slides.length - 1) setCur(Math.max(0, deck.slides.length - 1));
  }, [deck, cur]);
  // drop selections that no longer exist (after undo etc.)
  useEffect(() => {
    if (!slide) return;
    const ids = new Set(slide.objs.map((o) => o.id));
    if (sel.some((s) => !ids.has(s))) setSel((s) => s.filter((x) => ids.has(x)));
    if (editing && !ids.has(editing.id)) setEditing(null);
  }, [slide, sel, editing]);

  // ---------- recovery ----------
  useEffect(() => {
    loadRecovery().then((r) => r && setRecovery(r));
  }, []);
  useEffect(() => {
    if (!deck || !h.dirty) return;
    const id = setTimeout(() => {
      saveRecovery({ deck, name, savedAt: Date.now() }).then((ok) => ok && setSavedAt(Date.now()));
    }, 1500);
    return () => clearTimeout(id);
  }, [deck, h.dirty, name]);
  useEffect(() => {
    if (!h.dirty) return;
    const on = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", on);
    return () => window.removeEventListener("beforeunload", on);
  }, [h.dirty]);

  // ---------- full screen ----------
  useEffect(() => {
    if (!full) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [full]);

  // ---------- open ----------
  const loadDeck = useCallback(
    (d: Deck, nm: string, dirty = false) => {
      h.load(d, dirty);
      setCur(0);
      setSel([]);
      setEditing(null);
      setTool("select");
      setZoom("fit");
      setName(nm);
      setErr("");
      setSavedAt(null);
    },
    [h],
  );

  const confirmReplace = useCallback(() => !deck || !h.dirty || window.confirm(t.replaceConfirm), [deck, h.dirty, t]);

  const openFiles = useCallback(
    async (files: File[]) => {
      const f = files[0];
      if (!f) return;
      if (!confirmReplace()) return;
      setBusy(t.opening);
      setErr("");
      setNotice("");
      try {
        const r = await openFile(f, { imageLabel: t.kind_image });
        if (!r.deck.slides.length) throw new Error("empty");
        loadDeck(r.deck, baseName(f.name));
        if (r.warnings.length) setNotice(t.importWarn);
      } catch (e) {
        const m = (e as Error).message;
        setErr(m === "ppt" ? t.errPpt : m === "bad-json" ? t.errJson : m === "empty" ? t.errEmpty : t.errOpen);
      } finally {
        setBusy("");
      }
    },
    [confirmReplace, loadDeck, t],
  );

  const newBlank = (theme = newTheme, sizeId = newSize) => {
    if (!confirmReplace()) return;
    const size = SIZES.find((s) => s.id === sizeId) ?? SIZES[0];
    loadDeck(newDeck(theme, size), t.untitled);
  };

  // ---------- edit helpers ----------
  const setSlideFn = useCallback((fn: (s: Slide) => Slide, key?: string) => h.set((d) => updSlide(d, cur, fn), key), [h, cur]);
  const setObjs = useCallback((fn: (o: Obj) => Obj, key?: string, ids = sel) => h.set((d) => updObjs(d, cur, ids, fn), key ? `${key}:${ids.join(",")}` : undefined), [h, cur, sel]);

  const stopEdit = useCallback(() => {
    if (!editing) return;
    h.commit();
    const o = slide?.objs.find((x) => x.id === editing.id);
    if (o && o.kind === "shape" && !o.ph && !o.fill && !o.stroke && isEmptyText(o.text)) {
      h.set((d) => updSlide(d, cur, (s) => ({ ...s, objs: s.objs.filter((x) => x.id !== o.id) })));
      setSel([]);
    }
    setEditing(null);
    setTextSel(null);
  }, [editing, h, slide, cur]);

  const startEdit = useCallback(
    (id: string, cell?: [number, number], selectAll?: boolean) => {
      const o = deck?.slides[cur]?.objs.find((x) => x.id === id);
      if (!o) return;
      if (o.kind === "shape" && !o.text) {
        h.set((d) => updObjs(d, cur, [id], (x) => (x.kind === "shape" ? { ...x, text: textBody([{ runs: [{ text: "", size: 18, color: "#ffffff", font: d.theme.body }], align: "center", end: { size: 18, color: "#ffffff", font: d.theme.body } }], { anchor: "middle" }) } : x)));
      }
      if (cell) setActiveCell(cell);
      setSel([id]);
      setEditing({ id, cell, selectAll });
    },
    [deck, cur, h],
  );

  const editObj = editing && slide ? slide.objs.find((o) => o.id === editing.id) : undefined;
  const editBody: TextBody | undefined = editObj ? (editObj.kind === "shape" ? editObj.text : editObj.kind === "table" && editing?.cell ? cellText(editObj, editing.cell) : undefined) : undefined;

  const onRichChange = useCallback(
    (tb: TextBody, contentH: number) => {
      if (!editing) return;
      h.live((d) =>
        updObjs(d, cur, [editing.id], (o) => {
          if (o.kind === "shape") {
            const nh = o.text?.autofit ? Math.max(contentH, 12) : o.h;
            return { ...o, text: tb, h: nh };
          }
          if (o.kind === "table" && editing.cell) {
            const [r, cc] = editing.cell;
            const cells = o.cells.map((row, ri) => (ri === r ? row.map((x, ci) => (ci === cc ? { ...x, text: tb } : x)) : row));
            const rowH = o.rowH.slice();
            if (contentH > rowH[r]) rowH[r] = contentH;
            return tableSize({ ...o, cells, rowH });
          }
          return o;
        }),
      );
    },
    [editing, h, cur],
  );

  const editNode =
    editing && editBody ? (
      <RichEditable key={`${editing.id}-${editing.cell?.join(",") ?? ""}`} ref={rich} body={editBody} onChange={onRichChange} onSel={(run, para) => setTextSel({ run, para })} onExit={stopEdit} selectAll={editing.selectAll} label={t.editText} />
    ) : null;
  const stageEdit = editing && editNode ? { id: editing.id, cell: editing.cell, node: editNode } : null;

  // ---------- object ops ----------
  const insertObj = useCallback(
    (o: Obj, edit = false) => {
      if (!deck) return;
      h.set((d) => updSlide(d, cur, (s) => ({ ...s, objs: [...s.objs, o] })));
      setSel([o.id]);
      setTool("select");
      if (edit) setTimeout(() => startEdit(o.id), 0);
    },
    [deck, h, cur, startEdit],
  );

  const delSel = useCallback(() => {
    if (!sel.length) return;
    h.set((d) => updSlide(d, cur, (s) => ({ ...s, objs: s.objs.filter((o) => !sel.includes(o.id)) })));
    setSel([]);
  }, [sel, h, cur]);

  const copySel = useCallback(() => {
    if (!selObjs.length) return false;
    clip.current = JSON.parse(JSON.stringify(selObjs));
    pasteN.current = 0;
    return true;
  }, [selObjs]);

  const pasteClip = useCallback(() => {
    if (!clip.current.length || !deck) return;
    pasteN.current += 1;
    let ids: string[] = [];
    h.set((d) =>
      updSlide(d, cur, (s) => {
        const r = pasteObjs(s.objs, clip.current, 12 * pasteN.current);
        ids = r.ids;
        return { ...s, objs: r.objs };
      }),
    );
    setSel(ids);
  }, [deck, h, cur]);

  const duplicateSel = useCallback(() => {
    if (!selObjs.length) return;
    let ids: string[] = [];
    h.set((d) =>
      updSlide(d, cur, (s) => {
        const r = pasteObjs(s.objs, selObjs, 12);
        ids = r.ids;
        return { ...s, objs: r.objs };
      }),
    );
    setSel(ids);
  }, [selObjs, h, cur]);

  const doAlign = useCallback(
    (how: string) => {
      if (!deck || !sel.length) return;
      h.set((d) =>
        updSlide(d, cur, (s) => ({
          ...s,
          objs: how === "distH" || how === "distV" ? distributeObjs(s.objs, sel, how === "distH" ? "h" : "v") : alignObjs(s.objs, sel, how as AlignHow, { x: 0, y: 0, w: d.w, h: d.h }),
        })),
      );
    },
    [deck, sel, h, cur],
  );

  const doGroup = useCallback(() => {
    let id: string | null = null;
    h.set((d) =>
      updSlide(d, cur, (s) => {
        const r = groupSel(s.objs, sel);
        id = r.id;
        return r.id ? { ...s, objs: r.objs } : s;
      }),
    );
    if (id) setSel([id]);
  }, [h, cur, sel]);

  const doUngroup = useCallback(() => {
    let ids: string[] = [];
    h.set((d) =>
      updSlide(d, cur, (s) => {
        const r = ungroupSel(s.objs, sel);
        ids = r.ids;
        return r.ids.length ? { ...s, objs: r.objs } : s;
      }),
    );
    if (ids.length) setSel(ids);
  }, [h, cur, sel]);

  const doZ = useCallback((how: "front" | "back" | "forward" | "backward") => sel.length && h.set((d) => updSlide(d, cur, (s) => ({ ...s, objs: zOrder(s.objs, sel, how) }))), [sel, h, cur]);

  const nudge = useCallback((dx: number, dy: number) => setObjs((o) => setBox(o, { x: o.x + dx, y: o.y + dy, w: o.w, h: o.h }), "nudge"), [setObjs]);

  // text formatting (selection inside an editing box, or whole objects)
  const onRun = useCallback(
    (p: Partial<RunStyle>) => {
      if (editing && rich.current) {
        rich.current.applyRun(p);
        return;
      }
      setObjs((o) => styleObj(o, p));
    },
    [editing, setObjs],
  );
  const onPara = useCallback(
    (p: Partial<Para> | ((q: Para) => Partial<Para>)) => {
      if (editing && rich.current) {
        rich.current.applyPara(p);
        return;
      }
      const all = (tb: TextBody): TextBody => ({ ...tb, paras: applyParaPatch(tb.paras, 0, 1e9, p) });
      setObjs((o) => (o.kind === "shape" && o.text ? { ...o, text: all(o.text) } : o.kind === "table" ? { ...o, cells: o.cells.map((r) => r.map((x) => ({ ...x, text: all(x.text) }))) } : o));
    },
    [editing, setObjs],
  );
  const onBody = useCallback(
    (p: Partial<{ anchor: TextBody["anchor"]; autofit: boolean; inset: number; insetY: number }>) => {
      const ids = editing ? [editing.id] : sel;
      h.commit();
      setObjs((o) => (o.kind === "shape" && o.text ? { ...o, text: { ...o.text, ...p } } : o.kind === "table" ? { ...o, cells: o.cells.map((r) => r.map((x) => ({ ...x, text: { ...x.text, ...p } }))) } : o), "body", ids);
    },
    [editing, sel, h, setObjs],
  );

  const textState: TextState | null = useMemo(() => {
    const o = editObj ?? selObjs[0];
    if (!o) return null;
    const tb = o.kind === "shape" ? o.text : o.kind === "table" ? (activeCell ? cellText(o, activeCell) : o.cells[0]?.[0]?.text) : undefined;
    if (!tb && !(o.kind === "table")) return null;
    if (editing && textSel) return { run: textSel.run, para: textSel.para, body: o.kind === "shape" ? tb : undefined };
    const p0 = tb?.paras[0];
    return { run: styleOf(p0?.runs.find((r) => r.text) ?? p0?.runs[0] ?? p0?.end), para: p0, body: o.kind === "shape" ? tb : undefined };
  }, [editObj, selObjs, editing, textSel, activeCell]);

  const tableOp = useCallback(
    (op: "addRow" | "addCol" | "delRow" | "delCol" | "even") => {
      const [r, cc] = activeCell ?? [0, 0];
      setEditing(null);
      setObjs((o) => {
        if (o.kind !== "table") return o;
        const blank = (src: Cell): Cell => ({ text: { ...src.text, paras: [{ ...src.text.paras[0], runs: [{ ...styleOf(src.text.paras[0]?.runs[0] ?? src.text.paras[0]?.end), text: "" }] }] }, fill: src.fill });
        let n: TableObj = o;
        if (op === "addRow") {
          const src = o.cells[Math.min(r, o.cells.length - 1)];
          const srcFill = o.cells[Math.min(r + 2, o.cells.length - 1)] && r === 0 ? o.cells[Math.min(1, o.cells.length - 1)] : src;
          const row = srcFill.map(blank);
          n = { ...o, cells: [...o.cells.slice(0, r + 1), row, ...o.cells.slice(r + 1)], rowH: [...o.rowH.slice(0, r + 1), o.rowH[r] ?? 30, ...o.rowH.slice(r + 1)] };
        } else if (op === "delRow" && o.cells.length > 1) n = { ...o, cells: o.cells.filter((_, i) => i !== r), rowH: o.rowH.filter((_, i) => i !== r) };
        else if (op === "addCol") {
          const w = o.colW[cc] ?? 80;
          n = { ...o, colW: [...o.colW.slice(0, cc + 1), w, ...o.colW.slice(cc + 1)], cells: o.cells.map((row) => [...row.slice(0, cc + 1), blank(row[cc] ?? row[0]), ...row.slice(cc + 1)]) };
        } else if (op === "delCol" && o.colW.length > 1) n = { ...o, colW: o.colW.filter((_, i) => i !== cc), cells: o.cells.map((row) => row.filter((_, i) => i !== cc)) };
        else if (op === "even") n = { ...o, colW: o.colW.map(() => o.w / o.colW.length) };
        return tableSize(n);
      });
      if (op === "delRow") setActiveCell([Math.max(0, r - 1), cc]);
      if (op === "delCol") setActiveCell([r, Math.max(0, cc - 1)]);
    },
    [activeCell, setObjs],
  );

  // ---------- slides ----------
  const addSlide = useCallback(
    (layout: LayoutId) => {
      if (!deck) return;
      h.set((d) => {
        const s = layoutSlide(layout, d);
        const prev = d.slides[cur];
        if (prev) s.bg = { ...prev.bg };
        const slides = d.slides.slice();
        slides.splice(cur + 1, 0, s);
        return { ...d, slides };
      });
      setCur(cur + 1);
      setSel([]);
      setEditing(null);
    },
    [deck, h, cur],
  );
  const dupSlide = useCallback(() => {
    h.set((d) => duplicateSlide(d, cur));
    setCur(cur + 1);
    setSel([]);
  }, [h, cur]);
  const delSlide = useCallback(() => {
    if (!deck || deck.slides.length < 2) return;
    h.set((d) => ({ ...d, slides: d.slides.filter((_, i) => i !== cur) }));
    setCur(Math.max(0, cur - 1));
    setSel([]);
    setEditing(null);
  }, [deck, h, cur]);
  const toggleHide = useCallback(() => setSlideFn((s) => ({ ...s, hidden: !s.hidden || undefined })), [setSlideFn]);
  const moveSlide = useCallback(
    (from: number, to: number) => {
      if (from === to) return;
      h.set((d) => {
        const slides = d.slides.slice();
        const [s] = slides.splice(from, 1);
        slides.splice(to, 0, s);
        return { ...d, slides };
      });
      setCur(to);
    },
    [h],
  );
  const pick = useCallback(
    (i: number) => {
      if (editing) stopEdit();
      setCur(i);
      setSel([]);
      setMobileLeft(false);
    },
    [editing, stopEdit],
  );

  const setTheme = (th: Theme) => h.set((d) => applyTheme(d, th));
  const setSize = (w: number, hh: number) =>
    h.set((d) => {
      const sx = w / d.w,
        sy = hh / d.h;
      return { ...d, w, h: hh, slides: d.slides.map((s) => ({ ...s, objs: s.objs.map((o) => setBox(o, { x: o.x * sx, y: o.y * sy, w: o.w * sx, h: o.h * sy })) })) };
    });
  const allTransitions = (tr: Transition) => h.set((d) => ({ ...d, slides: d.slides.map((s) => ({ ...s, transition: { ...tr } })) }));

  // ---------- images ----------
  const addImages = useCallback(
    async (files: File[], mode: "insert" | "replace" | "bg" = "insert") => {
      if (!deck) return;
      setBusy(t.addingImage);
      try {
        for (const f of files.filter((x) => x.type.startsWith("image/"))) {
          const im = await fileToDataUrl(f);
          if (mode === "bg") {
            setSlideFn((s) => ({ ...s, bg: { ...s.bg, image: im.src } }));
            break;
          }
          const target = selObjs.length === 1 ? selObjs[0] : null;
          if (mode === "replace" && target?.kind === "image") {
            setObjs((o) => (o.kind === "image" ? { ...o, src: im.src, crop: undefined, h: (o.w * im.h) / im.w } : o));
            break;
          }
          if (target && target.kind === "shape" && target.ph === "image") {
            // fill the image placeholder, cropping to its shape
            const ar = im.w / im.h,
              br = target.w / target.h;
            const crop = ar > br ? { l: (1 - br / ar) / 2, r: (1 - br / ar) / 2, t: 0, b: 0 } : { t: (1 - ar / br) / 2, b: (1 - ar / br) / 2, l: 0, r: 0 };
            const o: ImageObj = { id: target.id + "i", kind: "image", x: target.x, y: target.y, w: target.w, h: target.h, rot: target.rot, opacity: 1, src: im.src, crop };
            h.set((d) => updSlide(d, cur, (s) => ({ ...s, objs: s.objs.map((x) => (x.id === target.id ? o : x)) })));
            setSel([o.id]);
            continue;
          }
          const maxW = deck.w * 0.6,
            maxH = deck.h * 0.6;
          const s = Math.min(1, maxW / im.w, maxH / im.h);
          const w = im.w * s,
            hh = im.h * s;
          const o: ImageObj = { id: `img${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, kind: "image", x: (deck.w - w) / 2, y: (deck.h - hh) / 2, w, h: hh, rot: 0, opacity: 1, src: im.src };
          insertObj(o);
        }
      } catch {
        setErr(t.errImage);
      } finally {
        setBusy("");
      }
    },
    [deck, t, selObjs, setObjs, setSlideFn, h, cur, insertObj],
  );
  const pickImage = (mode: "insert" | "replace" | "bg") => {
    imgMode.current = mode;
    imgIn.current?.click();
  };

  const insertTable = (r: number, cc: number) => {
    if (!deck) return;
    const w = Math.min(deck.w * 0.8, cc * 160);
    const o = mkTable(r, cc, (deck.w - w) / 2, deck.h * 0.25, w, deck.theme);
    insertObj(o);
    setDialog("");
  };

  // ---------- export ----------
  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setErr("");
    try {
      await fn();
    } catch {
      setErr(t.errExport);
    } finally {
      setBusy("");
    }
  };
  const doSave = () => {
    if (!deck) return;
    download(toProject(deck), `${name}.slides.json`, "application/json");
    h.markSaved();
    clearRecovery();
  };
  const doPptx = () =>
    deck &&
    run(t.exporting, async () => {
      download(await exportPptx(deck), `${name}.pptx`);
      h.markSaved();
      clearRecovery();
    });
  const progress = (label: string) => (i: number, n: number) => setBusy(fmt(label, { n: i + 1, total: n }));
  const doPdf = () => deck && run(t.exporting, async () => download(await exportPdf(deck, { includeHidden: false, onProgress: progress(t.renderingSlide) }), `${name}.pdf`));
  const doImgs = (type: "png" | "jpg") => deck && run(t.exporting, async () => download(await exportImages(deck, { type, scale: 2, includeHidden: false, base: name, onProgress: progress(t.renderingSlide) }), `${name}-${type}.zip`));
  const doOne = () => deck && slide && run(t.exporting, async () => download(await exportOne(slide, deck, "png", 2), `${name}-${String(cur + 1).padStart(2, "0")}.png`));

  // ---------- zoom ----------
  const zoomBy = (dir: 1 | -1) => {
    const z = actualZoom;
    const next = dir > 0 ? ZOOMS.find((v) => v > z + 0.001) ?? z : [...ZOOMS].reverse().find((v) => v < z - 0.001) ?? z;
    setZoom(next);
  };
  const onZoom = useCallback((z: number) => setActualZoom(z), []);

  // ---------- keyboard ----------
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if (present || !deck) {
      if (e.key === "Escape" && full && !present) setFull(false);
      return;
    }
    const active = document.activeElement;
    const inside = root.current?.contains(active) || active === document.body || active === null;
    if (dialog) {
      if (e.key === "Escape") setDialog("");
      return;
    }
    if (!inside) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (isTyping(active)) {
      if (e.key === "Escape" && editing) stopEdit();
      return;
    }
    const handled = () => e.preventDefault();
    if (mod && k === "z") {
      handled();
      if (editing) setEditing(null);
      e.shiftKey ? h.redo() : h.undo();
    } else if (mod && k === "y") {
      handled();
      h.redo();
    } else if (mod && k === "c") {
      if (copySel()) handled();
    } else if (mod && k === "x") {
      if (copySel()) {
        handled();
        delSel();
      }
    } else if (mod && k === "d") {
      handled();
      duplicateSel();
    } else if (mod && k === "a") {
      handled();
      setSel(slide?.objs.map((o) => o.id) ?? []);
    } else if (mod && k === "g") {
      handled();
      e.shiftKey ? doUngroup() : doGroup();
    } else if (mod && k === "m") {
      handled();
      addSlide("titleContent");
    } else if (mod && k === "s") {
      handled();
      doSave();
    } else if (mod && k === "o") {
      handled();
      fileIn.current?.click();
    } else if (mod && (e.key === "]" || e.key === "}")) {
      handled();
      doZ(e.shiftKey ? "front" : "forward");
    } else if (mod && (e.key === "[" || e.key === "{")) {
      handled();
      doZ(e.shiftKey ? "back" : "backward");
    } else if (mod && (e.key === "=" || e.key === "+")) {
      handled();
      zoomBy(1);
    } else if (mod && e.key === "-") {
      handled();
      zoomBy(-1);
    } else if (mod && e.key === "0") {
      handled();
      setZoom("fit");
    } else if (e.key === "F5") {
      handled();
      setPresent({ start: e.shiftKey ? cur : 0, presenter: false });
    } else if (e.key === "Delete" || e.key === "Backspace") {
      if (sel.length) {
        handled();
        delSel();
      }
    } else if (e.key.startsWith("Arrow") && sel.length) {
      handled();
      const step = e.shiftKey ? 10 : 1;
      nudge(e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0, e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0);
    } else if ((e.key === "PageDown" || (e.key === "ArrowDown" && !sel.length)) && cur < deck.slides.length - 1) {
      handled();
      pick(cur + 1);
    } else if ((e.key === "PageUp" || (e.key === "ArrowUp" && !sel.length)) && cur > 0) {
      handled();
      pick(cur - 1);
    } else if (e.key === "Enter" && sel.length === 1) {
      const o = selObjs[0];
      if (o?.kind === "shape") {
        handled();
        startEdit(o.id, undefined, true);
      } else if (o?.kind === "table") {
        handled();
        startEdit(o.id, activeCell ?? [0, 0], true);
      }
    } else if (e.key === "Escape") {
      if (tool !== "select") setTool("select");
      else if (sel.length) setSel([]);
      else if (full) setFull(false);
    } else if (!mod && !e.altKey) {
      const map: Record<string, Tool> = { v: "select", t: "text", r: "rect", o: "ellipse", l: "line", a: "arrow" };
      if (map[k]) {
        handled();
        setTool(map[k]);
      }
    }
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  // paste: images from the clipboard, copied objects, or plain text as a new text box
  const pasteRef = useRef<(e: ClipboardEvent) => void>(() => {});
  pasteRef.current = (e: ClipboardEvent) => {
    if (!deck || present || isTyping(document.activeElement)) return;
    const active = document.activeElement;
    if (!(root.current?.contains(active) || active === document.body)) return;
    const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
    if (files.length) {
      e.preventDefault();
      addImages(files);
      return;
    }
    if (clip.current.length) {
      e.preventDefault();
      pasteClip();
      return;
    }
    const text = e.clipboardData?.getData("text/plain");
    if (text) {
      e.preventDefault();
      const th = deck.theme;
      const paras: Para[] = text.split(/\r?\n/).map((l) => ({ runs: [{ text: l, size: 20, color: th.fg, font: th.body }], end: { size: 20, color: th.fg, font: th.body } }));
      insertObj({ id: `t${Date.now().toString(36)}`, kind: "shape", geom: "rect", x: deck.w * 0.15, y: deck.h * 0.3, w: deck.w * 0.7, h: 40, rot: 0, opacity: 1, fill: null, stroke: null, strokeW: 1, text: textBody(paras, { autofit: true }) });
    }
  };
  useEffect(() => {
    const on = (e: ClipboardEvent) => pasteRef.current(e);
    document.addEventListener("paste", on);
    return () => document.removeEventListener("paste", on);
  }, []);

  // ---------- menus ----------
  const hasSel = sel.length > 0;
  const shapeTools: { tool: Tool; label: string }[] = [
    { tool: "rect", label: t.geom_rect },
    { tool: "roundRect", label: t.geom_roundRect },
    { tool: "ellipse", label: t.geom_ellipse },
    { tool: "triangle", label: t.geom_triangle },
    { tool: "diamond", label: t.geom_diamond },
    { tool: "hexagon", label: t.geom_hexagon },
    { tool: "star5", label: t.geom_star5 },
    { tool: "rightArrow", label: t.geom_rightArrow },
    { tool: "line", label: t.toolLine },
    { tool: "arrow", label: t.toolArrow },
  ];
  const menus: MenuDef[] = deck
    ? [
        {
          id: "file",
          label: t.mFile,
          items: [
            { label: t.newBlank, onClick: () => newBlank(deck.theme, newSize) },
            { label: t.openFile, shortcut: `${MOD}O`, onClick: () => fileIn.current?.click() },
            "sep",
            { label: t.saveProject, shortcut: `${MOD}S`, onClick: doSave },
            { heading: t.exportAs },
            { label: t.exportPptx, onClick: doPptx },
            { label: t.exportPdf, onClick: doPdf },
            { label: t.exportPng, onClick: () => doImgs("png") },
            { label: t.exportJpg, onClick: () => doImgs("jpg") },
            { label: t.exportSlidePng, onClick: doOne },
          ],
        },
        {
          id: "edit",
          label: t.mEdit,
          items: [
            { label: t.undo, shortcut: `${MOD}Z`, onClick: h.undo, disabled: !h.canUndo },
            { label: t.redo, shortcut: `${MOD}Y`, onClick: h.redo, disabled: !h.canRedo },
            "sep",
            { label: t.cut, shortcut: `${MOD}X`, disabled: !hasSel, onClick: () => copySel() && delSel() },
            { label: t.copy, shortcut: `${MOD}C`, disabled: !hasSel, onClick: () => copySel() },
            { label: t.paste, shortcut: `${MOD}V`, disabled: !clip.current.length, onClick: pasteClip },
            { label: t.duplicate, shortcut: `${MOD}D`, disabled: !hasSel, onClick: duplicateSel },
            { label: t.delete, shortcut: "Del", disabled: !hasSel, onClick: delSel },
            "sep",
            { label: t.selectAll, shortcut: `${MOD}A`, onClick: () => setSel(slide?.objs.map((o) => o.id) ?? []) },
          ],
        },
        {
          id: "view",
          label: t.mView,
          items: [
            { label: t.zoomIn, shortcut: `${MOD}+`, onClick: () => zoomBy(1) },
            { label: t.zoomOut, shortcut: `${MOD}-`, onClick: () => zoomBy(-1) },
            { label: t.zoomFit, shortcut: `${MOD}0`, onClick: () => setZoom("fit") },
            { label: "100%", onClick: () => setZoom(1) },
            "sep",
            { label: t.showSlides, checked: showLeft, onClick: () => setShowLeft((v) => !v) },
            { label: t.showProps, checked: showRight, onClick: () => setShowRight((v) => !v) },
            { label: t.showNotes, checked: showNotes, onClick: () => setShowNotes((v) => !v) },
            { label: t.snapping, checked: snap, onClick: () => setSnap((v) => !v) },
            "sep",
            { label: full ? t.exitFull : t.fullScreen, onClick: () => setFull((v) => !v) },
          ],
        },
        {
          id: "insert",
          label: t.mInsert,
          items: [
            { label: t.newSlide, shortcut: `${MOD}M`, onClick: () => addSlide("titleContent") },
            "sep",
            { label: t.toolText, shortcut: "T", onClick: () => setTool("text") },
            { label: t.image, onClick: () => pickImage("insert") },
            { label: t.table, onClick: () => setDialog("table") },
            { heading: t.shapes },
            ...shapeTools.map((s) => ({ label: s.label, onClick: () => setTool(s.tool) })),
          ],
        },
        {
          id: "arrange",
          label: t.mArrange,
          items: [
            { label: t.bringFront, shortcut: `${MOD}⇧]`, disabled: !hasSel, onClick: () => doZ("front") },
            { label: t.forward, shortcut: `${MOD}]`, disabled: !hasSel, onClick: () => doZ("forward") },
            { label: t.backward, shortcut: `${MOD}[`, disabled: !hasSel, onClick: () => doZ("backward") },
            { label: t.sendBack, shortcut: `${MOD}⇧[`, disabled: !hasSel, onClick: () => doZ("back") },
            "sep",
            { label: t.group, shortcut: `${MOD}G`, disabled: sel.length < 2, onClick: doGroup },
            { label: t.ungroup, shortcut: `${MOD}⇧G`, disabled: !selObjs.some((o) => o.kind === "group"), onClick: doUngroup },
            "sep",
            ...(["left", "hcenter", "right", "top", "vmiddle", "bottom"] as const).map((a) => ({ label: t[`align_${a}`], disabled: !hasSel, onClick: () => doAlign(a) })),
            { label: t.distributeH, disabled: sel.length < 3, onClick: () => doAlign("distH") },
            { label: t.distributeV, disabled: sel.length < 3, onClick: () => doAlign("distV") },
          ],
        },
        {
          id: "slide",
          label: t.mSlide,
          items: [
            { label: t.newSlide, onClick: () => addSlide("titleContent") },
            { label: t.duplicateSlide, onClick: dupSlide },
            { label: t.deleteSlide, disabled: deck.slides.length < 2, onClick: delSlide },
            { label: slide?.hidden ? t.showSlide : t.hideSlide, onClick: toggleHide },
            "sep",
            { label: t.moveUp, disabled: cur === 0, onClick: () => moveSlide(cur, cur - 1) },
            { label: t.moveDown, disabled: cur >= deck.slides.length - 1, onClick: () => moveSlide(cur, cur + 1) },
            "sep",
            { label: t.presentStart, shortcut: "F5", onClick: () => setPresent({ start: 0, presenter: false }) },
            { label: t.presentCurrent, shortcut: "⇧F5", onClick: () => setPresent({ start: cur, presenter: false }) },
            { label: t.presenterView, onClick: () => setPresent({ start: cur, presenter: true }) },
          ],
        },
        {
          id: "help",
          label: t.mHelp,
          items: [
            { label: t.shortcuts, onClick: () => setDialog("shortcuts") },
            { label: t.limits, onClick: () => setDialog("about") },
          ],
        },
      ]
    : [];

  // ---------- drop anywhere ----------
  const onDrop = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files);
    if (!files.length) return;
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    if (deck && imgs.length === files.length) addImages(imgs);
    else openFiles(files);
  };

  const hintText = editing ? t.hint_editing : tool !== "select" ? (tool === "text" ? t.hint_text : tool === "line" || tool === "arrow" ? t.hint_line : t.hint_shape) : sel.length ? t.hint_selected : t.hint_select;
  const mode = editing ? t.modeEditing : tool !== "select" ? t.modeDraw : t.modeSelect;

  // ---------- render ----------
  const hiddenInputs = (
    <>
      <input
        ref={fileIn}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          const f = Array.from(e.target.files ?? []);
          e.target.value = "";
          openFiles(f);
        }}
      />
      <input
        ref={imgIn}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const f = Array.from(e.target.files ?? []);
          e.target.value = "";
          addImages(f, imgMode.current);
        }}
      />
    </>
  );

  if (!deck) {
    return (
      <div className="space-y-4" onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()} onDrop={onDrop}>
        <style>{SLIDE_CSS}</style>
        {hiddenInputs}
        {recovery ? (
          <div className="panel flex flex-wrap items-center gap-3" role="status">
            <div className="min-w-0 flex-1 basis-56">
              <p className="text-sm font-medium text-text-primary">{t.restoreTitle}</p>
              <p className="text-[13px] text-text-secondary">{fmt(t.restoreBody, { name: recovery.name, n: recovery.deck.slides.length, time: new Date(recovery.savedAt).toLocaleString() })}</p>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                loadDeck(recovery.deck, recovery.name, true);
                setRecovery(null);
              }}
            >
              {t.restore}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                clearRecovery();
                setRecovery(null);
              }}
            >
              {t.discard}
            </Button>
          </div>
        ) : null}
        <FileDrop
          accept={ACCEPT}
          onFiles={openFiles}
          c={c}
          hint={t.dropHint}
          sample={() => {
            loadDeck(sampleDeck(t), t.sampleName);
            return [];
          }}
          sampleLabel={t.trySample}
        />
        {busy ? <p className="text-sm text-text-secondary" aria-live="polite">{busy}</p> : null}
        <ErrorText msg={err} />
        <div className="panel space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">{t.startBlank}</h2>
            <div className="flex items-center gap-1" role="radiogroup" aria-label={t.slideSize}>
              {SIZES.filter((s) => s.id !== "16:10").map((s) => (
                <button key={s.id} type="button" role="radio" aria-checked={newSize === s.id} onClick={() => setNewSize(s.id)} className={cn("rounded-lg border px-2.5 py-1 text-xs", newSize === s.id ? "border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border text-text-secondary hover:border-border-hover")}>
                  {s.id}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {THEMES.map((th) => (
              <button key={th.id} type="button" onClick={() => setNewTheme(th)} onDoubleClick={() => newBlank(th)} aria-pressed={newTheme.id === th.id} className={cn("overflow-hidden rounded-xl border text-start transition-shadow", newTheme.id === th.id ? "border-brand-primary ring-2 ring-brand-primary/30" : "border-border hover:border-border-hover")}>
                <div className="flex aspect-video flex-col justify-end gap-1 p-3" style={{ background: th.bg }}>
                  <span className="text-base font-bold leading-tight" style={{ color: th.fg, fontFamily: th.head }}>
                    {t.themeSampleTitle}
                  </span>
                  <span className="h-1 w-10 rounded" style={{ background: th.accent }} />
                  <span className="text-[11px]" style={{ color: th.muted, fontFamily: th.body }}>
                    {th.head}
                  </span>
                </div>
                <div className="px-2.5 py-1.5 text-xs text-text-secondary">{t[`theme_${th.id}`] ?? th.name}</div>
              </button>
            ))}
          </div>
          <Button variant="primary" onClick={() => newBlank()}>
            {t.createBlank}
          </Button>
        </div>
      </div>
    );
  }

  const left = (
    <Thumbs deck={deck} cur={Math.min(cur, deck.slides.length - 1)} onPick={pick} onMove={moveSlide} onAdd={addSlide} onDuplicate={dupSlide} onDelete={delSlide} onToggleHide={toggleHide} t={t} />
  );
  const right = slide ? (
    <PropsPanel
      deck={deck}
      slide={slide}
      sel={selObjs}
      t={t}
      editing={!!editing}
      text={textState}
      activeCell={activeCell}
      onObjs={(fn, key) => setObjs(fn, key)}
      onRun={onRun}
      onPara={onPara}
      onBody={onBody}
      onSlide={setSlideFn}
      onDeck={(fn, key) => h.set(fn, key)}
      onAllTransitions={allTransitions}
      onTheme={setTheme}
      onSize={setSize}
      onAlign={doAlign}
      onGroup={doGroup}
      onUngroup={doUngroup}
      onZ={doZ}
      onReplaceImage={() => pickImage("replace")}
      onBgImage={() => pickImage("bg")}
      onTable={tableOp}
    />
  ) : null;

  const toolBtn = (tl: Tool, label: string, icon: React.ReactNode, key?: string) => (
    <IconButton key={tl} label={key ? `${label} (${key})` : label} size="sm" active={tool === tl} aria-pressed={tool === tl} onClick={() => setTool(tool === tl ? "select" : tl)} className={cn(tool === tl && "bg-brand-primary-light text-brand-primary")}>
      {icon}
    </IconButton>
  );

  return (
    <div
      ref={root}
      className={cn("flex flex-col overflow-hidden border-border bg-surface-card text-text-primary", full ? "fixed inset-0 z-50 bg-surface-page" : "h-[min(80vh,900px)] min-h-[520px] rounded-2xl border shadow-card")}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={onDrop}
    >
      <style>{SLIDE_CSS}</style>
      {hiddenInputs}
      {/* menu bar */}
      <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border px-1.5 py-1 [scrollbar-width:none]">
        <MenuBar menus={menus} />
        <span className="mx-1 h-5 w-px shrink-0 bg-border" />
        <IconButton label={`${t.undo} (${MOD}Z)`} size="sm" disabled={!h.canUndo} onClick={h.undo}>
          <Undo size={16} />
        </IconButton>
        <IconButton label={`${t.redo} (${MOD}Y)`} size="sm" disabled={!h.canRedo} onClick={h.redo}>
          <Redo size={16} />
        </IconButton>
        <span className="mx-1 h-5 w-px shrink-0 bg-border" />
        <IconButton label={t.zoomOut} size="sm" onClick={() => zoomBy(-1)}>
          <ZoomOut size={16} />
        </IconButton>
        <button type="button" onClick={() => setZoom("fit")} title={t.zoomFit} className="min-w-12 shrink-0 rounded-md px-1 text-xs tabular-nums text-text-secondary hover:bg-surface-section" dir="ltr">
          {Math.round(actualZoom * 100)}%
        </button>
        <IconButton label={t.zoomIn} size="sm" onClick={() => zoomBy(1)}>
          <ZoomIn size={16} />
        </IconButton>
        <IconButton label={full ? t.exitFull : t.fullScreen} size="sm" onClick={() => setFull((v) => !v)}>
          {full ? <Minimize size={16} /> : <Maximize size={16} />}
        </IconButton>
        <div className="ms-auto flex shrink-0 items-center gap-1.5 ps-2">
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setPresent({ start: cur, presenter: false })}>
            <Play size={15} aria-hidden="true" />
            <span className="hidden sm:inline">{t.present}</span>
          </Button>
          <Popover
            align="end"
            trigger={({ toggle, open }) => (
              <Button size="sm" variant="primary" className="gap-1.5" onClick={toggle} aria-expanded={open} isLoading={!!busy && busy !== t.addingImage}>
                <Download size={15} aria-hidden="true" />
                {t.export}
              </Button>
            )}
          >
            {(close) => (
              <div className="w-60 space-y-0.5 rounded-xl border border-border bg-surface-card p-1 shadow-elevated" role="menu">
                {[
                  [t.exportPptx, doPptx],
                  [t.exportPdf, doPdf],
                  [t.exportPng, () => doImgs("png")],
                  [t.exportJpg, () => doImgs("jpg")],
                  [t.exportSlidePng, doOne],
                  [t.saveProject, doSave],
                ].map(([label, fn]) => (
                  <button
                    key={label as string}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      close();
                      (fn as () => void)();
                    }}
                    className="block w-full rounded-lg px-2.5 py-1.5 text-start text-sm hover:bg-surface-section"
                  >
                    {label as string}
                  </button>
                ))}
              </div>
            )}
          </Popover>
        </div>
      </div>
      {/* tool strip */}
      <div className="flex shrink-0 items-center gap-0.5 overflow-x-auto border-b border-border px-1.5 py-1 [scrollbar-width:none]">
        <IconButton label={t.toggleSlides} size="sm" className="lg:hidden" onClick={() => setMobileLeft((v) => !v)} active={mobileLeft}>
          <PanelLeft size={16} />
        </IconButton>
        {toolBtn("select", t.toolSelect, <MousePointer size={16} />, "V")}
        {toolBtn("text", t.toolText, <Type size={16} />, "T")}
        {toolBtn("rect", t.geom_rect, <ShapeIcon geom="rect" />, "R")}
        {toolBtn("roundRect", t.geom_roundRect, <ShapeIcon geom="roundRect" />)}
        {toolBtn("ellipse", t.geom_ellipse, <ShapeIcon geom="ellipse" />, "O")}
        {toolBtn("triangle", t.geom_triangle, <ShapeIcon geom="triangle" />)}
        {toolBtn("line", t.toolLine, <ShapeIcon geom="line" />, "L")}
        {toolBtn("arrow", t.toolArrow, <ShapeIcon geom="arrow" />, "A")}
        {toolBtn("star5", t.geom_star5, <Star size={16} />)}
        <Popover
          trigger={({ toggle, open }) => (
            <IconButton label={t.moreShapes} size="sm" onClick={toggle} aria-expanded={open} active={["diamond", "hexagon", "rightArrow"].includes(tool)}>
              <ShapeIcon geom="hexagon" />
            </IconButton>
          )}
        >
          {(close) => (
            <div className="grid grid-cols-5 gap-0.5 rounded-xl border border-border bg-surface-card p-1.5 shadow-elevated">
              {shapeTools.map((s) => (
                <IconButton
                  key={s.tool}
                  size="sm"
                  label={s.label}
                  active={tool === s.tool}
                  onClick={() => {
                    setTool(s.tool);
                    close();
                  }}
                >
                  <ShapeIcon geom={s.tool as Geom} />
                </IconButton>
              ))}
            </div>
          )}
        </Popover>
        <span className="mx-1 h-5 w-px shrink-0 bg-border" />
        <IconButton label={t.image} size="sm" onClick={() => pickImage("insert")}>
          <ImageIcon size={16} />
        </IconButton>
        <IconButton label={t.table} size="sm" onClick={() => setDialog("table")}>
          <Table size={16} />
        </IconButton>
        <div className="hidden lg:block">
          <LayoutMenu onAdd={addSlide} t={t} />
        </div>
        <span className="ms-2 hidden truncate text-xs text-text-muted xl:inline">{hintText}</span>
        <IconButton label={t.toggleProps} size="sm" className="ms-auto lg:hidden" onClick={() => setMobileRight((v) => !v)} active={mobileRight}>
          <PanelRight size={16} />
        </IconButton>
      </div>
      {err || notice ? (
        <div className={cn("flex shrink-0 items-start gap-2 border-b border-border px-3 py-1.5 text-[13px]", err ? "text-semantic-error" : "text-text-secondary")} role={err ? "alert" : "status"}>
          <span className="flex-1">{err || notice}</span>
          <button type="button" className="text-xs underline" onClick={() => (setErr(""), setNotice(""))}>
            {t.dismiss}
          </button>
        </div>
      ) : null}
      {/* body */}
      <div className="relative flex min-h-0 flex-1">
        <aside className={cn("w-44 shrink-0 border-e border-border bg-surface-card xl:w-48", mobileLeft ? "absolute inset-y-0 start-0 z-30 flex w-52 flex-col shadow-elevated" : "hidden", showLeft ? "lg:static lg:flex lg:flex-col lg:shadow-none" : "lg:hidden")} aria-label={t.slides}>
          {left}
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          {slide ? (
            <Stage
              deck={deck}
              slideIdx={Math.min(cur, deck.slides.length - 1)}
              h={h}
              sel={sel}
              setSel={(ids) => {
                setSel(ids);
                if (ids.length !== 1) setActiveCell(null);
              }}
              edit={stageEdit}
              startEdit={startEdit}
              stopEdit={stopEdit}
              tool={tool}
              setTool={setTool}
              zoom={zoom}
              onZoom={onZoom}
              hints={hints}
              snap={snap}
              onCursor={setCursor}
              onActivate={() => {
                setMobileLeft(false);
                if (document.activeElement instanceof HTMLElement && isTyping(document.activeElement) && !editing) document.activeElement.blur();
              }}
              textDefaults={{ font: deck.theme.body, color: deck.theme.fg }}
            />
          ) : null}
          {showNotes && slide ? (
            <div className="shrink-0 border-t border-border bg-surface-card">
              <label className="sr-only" htmlFor="sle-notes">
                {t.notes}
              </label>
              <textarea
                id="sle-notes"
                className="block h-16 w-full resize-y bg-transparent px-3 py-2 text-sm text-text-primary outline-none placeholder:text-text-muted lg:h-20"
                placeholder={t.notesPlaceholder}
                dir="auto"
                value={slide.notes}
                onChange={(e) => setSlideFn((s) => ({ ...s, notes: e.target.value }), `notes-${slide.id}`)}
              />
            </div>
          ) : null}
        </div>
        <aside className={cn("w-72 shrink-0 overflow-y-auto border-s border-border bg-surface-card", mobileRight ? "absolute inset-y-0 end-0 z-30 block w-[min(18rem,90%)] shadow-elevated" : "hidden", showRight ? "lg:static lg:block lg:shadow-none" : "lg:hidden")} aria-label={t.properties}>
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">{editing ? t.text : selObjs.length ? (selObjs.length > 1 ? fmt(t.nSelected, { n: selObjs.length }) : t[`kind_${selObjs[0].kind}`]) : t.slide}</span>
            {hasSel ? (
              <Button size="sm" variant="ghost" onClick={delSel}>
                {t.delete}
              </Button>
            ) : null}
          </div>
          {right}
        </aside>
        {dragOver ? (
          <div className="pointer-events-none absolute inset-0 z-40 grid place-items-center border-2 border-dashed border-brand-primary bg-brand-primary-light/60 text-sm font-medium text-brand-primary">{t.dropToOpen}</div>
        ) : null}
        {busy ? (
          <div className="absolute inset-x-0 top-0 z-40 flex justify-center p-2" aria-live="polite">
            <span className="rounded-full bg-surface-card px-3 py-1 text-xs text-text-secondary shadow-elevated">{busy}</span>
          </div>
        ) : null}
      </div>
      {/* status bar */}
      <div className="flex shrink-0 items-center gap-3 overflow-x-auto whitespace-nowrap border-t border-border px-3 py-1 text-xs text-text-tertiary [scrollbar-width:none]">
        <span>{fmt(t.slideOf, { n: Math.min(cur, deck.slides.length - 1) + 1, total: deck.slides.length })}</span>
        <span dir="ltr">{Math.round(actualZoom * 100)}%</span>
        {cursor ? (
          <span className="hidden tabular-nums sm:inline" dir="ltr">
            {Math.round(cursor.x)}, {Math.round(cursor.y)} pt
          </span>
        ) : null}
        <span>{mode}</span>
        {sel.length ? <span>{fmt(t.nSelected, { n: sel.length })}</span> : null}
        <span className="ms-auto">{h.dirty ? t.unsaved : t.allSaved}</span>
        {savedAt && h.dirty ? <span className="hidden md:inline">{t.recoverySaved}</span> : null}
        <button type="button" onClick={() => setDialog("shortcuts")} className="inline-flex items-center gap-1 hover:text-text-primary" aria-label={t.shortcuts}>
          <Help size={13} aria-hidden="true" />
        </button>
        <button type="button" onClick={() => fileIn.current?.click()} className="inline-flex items-center gap-1 hover:text-text-primary" aria-label={t.openFile}>
          <FolderOpen size={13} aria-hidden="true" />
        </button>
      </div>

      {present ? (
        <Present
          deck={deck}
          start={present.start}
          presenter={present.presenter}
          t={t}
          onExit={(last) => {
            setPresent(null);
            setCur(last);
          }}
        />
      ) : null}

      {dialog ? (
        <div className="fixed inset-0 z-[75] grid place-items-center bg-black/40 p-4" onClick={() => setDialog("")} role="presentation">
          <div role="dialog" aria-modal="true" aria-label={dialog === "table" ? t.insertTable : dialog === "shortcuts" ? t.shortcuts : t.limits} className="max-h-[85vh] w-full max-w-lg overflow-auto rounded-2xl border border-border bg-surface-card p-4 shadow-elevated" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && setDialog("")}>
            {dialog === "table" ? (
              <TablePicker t={t} dims={tableDims} setDims={setTableDims} onInsert={insertTable} onCancel={() => setDialog("")} />
            ) : dialog === "shortcuts" ? (
              <Shortcuts t={t} onClose={() => setDialog("")} />
            ) : (
              <div className="space-y-3 text-sm text-text-secondary">
                <h2 className="text-base font-semibold text-text-primary">{t.limits}</h2>
                <ul className="list-disc space-y-1.5 ps-5">
                  {[t.limit1, t.limit2, t.limit3, t.limit4, t.limit5].map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
                <Button size="sm" variant="secondary" onClick={() => setDialog("")} autoFocus>
                  {t.close}
                </Button>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function TablePicker({ t, dims, setDims, onInsert, onCancel }: { t: Record<string, string>; dims: { r: number; c: number }; setDims: (d: { r: number; c: number }) => void; onInsert: (r: number, c: number) => void; onCancel: () => void }) {
  const [hover, setHover] = useState<{ r: number; c: number } | null>(null);
  const show = hover ?? dims;
  return (
    <div className="space-y-3">
      <h2 className="text-base font-semibold text-text-primary">{t.insertTable}</h2>
      <div className="inline-grid gap-1" style={{ gridTemplateColumns: "repeat(10, 1.25rem)" }} onPointerLeave={() => setHover(null)}>
        {Array.from({ length: 80 }, (_, i) => {
          const r = Math.floor(i / 10) + 1,
            cc = (i % 10) + 1;
          const on = r <= show.r && cc <= show.c;
          return (
            <button
              key={i}
              type="button"
              aria-label={fmt(t.tableSize, { r, c: cc })}
              onPointerEnter={() => setHover({ r, c: cc })}
              onFocus={() => setHover({ r, c: cc })}
              onClick={() => onInsert(r, cc)}
              className={cn("h-5 w-5 rounded border", on ? "border-brand-primary bg-brand-primary-light" : "border-border bg-surface-section")}
            />
          );
        })}
      </div>
      <p className="text-sm text-text-secondary" aria-live="polite">
        {fmt(t.tableSize, { r: show.r, c: show.c })}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="block w-24">
          <span className="mb-1 block text-xs text-text-tertiary">{t.rows}</span>
          <input className="field h-8 w-full px-2 py-0 text-sm" type="text" inputMode="numeric" value={dims.r} onChange={(e) => setDims({ ...dims, r: Math.max(1, Math.min(30, Number(e.target.value) || 1)) })} />
        </label>
        <label className="block w-24">
          <span className="mb-1 block text-xs text-text-tertiary">{t.cols}</span>
          <input className="field h-8 w-full px-2 py-0 text-sm" type="text" inputMode="numeric" value={dims.c} onChange={(e) => setDims({ ...dims, c: Math.max(1, Math.min(15, Number(e.target.value) || 1)) })} />
        </label>
        <Button size="sm" variant="primary" onClick={() => onInsert(dims.r, dims.c)}>
          {t.insert}
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          {t.cancel}
        </Button>
      </div>
    </div>
  );
}

function Shortcuts({ t, onClose }: { t: Record<string, string>; onClose: () => void }) {
  const rows: [string, string][] = [
    [`${MOD}Z`, t.undo],
    [`${MOD}Y / ${MOD}⇧Z`, t.redo],
    [`${MOD}C / X / V`, `${t.copy} / ${t.cut} / ${t.paste}`],
    [`${MOD}D`, t.duplicate],
    ["Del", t.delete],
    [`${MOD}A`, t.selectAll],
    [`${MOD}G / ${MOD}⇧G`, `${t.group} / ${t.ungroup}`],
    [`${MOD}] / [`, `${t.forward} / ${t.backward}`],
    ["← ↑ → ↓", t.scNudge],
    ["Shift", t.scShift],
    ["Alt", t.scAlt],
    ["Enter", t.scEnter],
    ["Esc", t.scEsc],
    [`${MOD}B / I / U`, t.scFormat],
    ["Tab / ⇧Tab", t.scIndent],
    ["V T R O L A", t.scTools],
    [`${MOD}M`, t.newSlide],
    ["PgUp / PgDn", t.scSlides],
    [`${MOD}S`, t.saveProject],
    [`${MOD}O`, t.openFile],
    [`${MOD}+ / - / 0`, t.scZoom],
    ["F5 / ⇧F5", `${t.presentStart} / ${t.presentCurrent}`],
    ["B / W", t.scBlank],
  ];
  return (
    <div className="space-y-3">
      <h2 className="text-base font-semibold text-text-primary">{t.shortcuts}</h2>
      <table className="w-full text-sm">
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k + v} className="border-b border-border last:border-0">
              <td className="py-1.5 pe-3 align-top">
                <Kbd>{k}</Kbd>
              </td>
              <td className="py-1.5 text-text-secondary">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Button size="sm" variant="secondary" onClick={onClose} autoFocus>
        {t.close}
      </Button>
    </div>
  );
}
