"use client";
// Spreadsheet editor shell: menus, toolbar, formula bar, grid, format panel, sheet tabs and status bar.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Bold,
  Copy,
  Cut,
  DollarSign,
  Download,
  Filter,
  Italic,
  Maximize2,
  Merge,
  Minimize2,
  Minus,
  PanelRight,
  Paste,
  Percent,
  Plus,
  Redo2,
  Search,
  SortAsc,
  SortDesc,
  Split,
  Strikethrough,
  Underline,
  Undo2,
} from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Kbd } from "@/components/ui/Kbd";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/utils";
import { baseName, download, fmt, type Common, useRecordFiles } from "../kit";
import { MAXC, MAXR, a1, colName, norm, overlaps, parseRefText, rectA1, type Rect } from "./addr";
import { Book, cellFromInput, editText, type Sheet } from "./engine";
import { toDelimited, toHtmlDoc, toHtmlTable, toJson, printSheet, toTsv } from "./exporters";
import { formulaRefs, normalizeFormula, shiftFormula } from "./formula";
import { FN, SIGS } from "./functions";
import { Grid, type GridApi, type GridHandlers, type HitTarget } from "./Grid";
import { writeFile } from "./io";
import { parseDelimited } from "./io-core";
import { selAt, selRect, type Sel } from "./layout";
import { adjustDecimals, formatValue, generalNumber, nowSerial } from "./numfmt";
import { BordersG, FreezeG, MenuBar, MenuList, ColorButton, Dialog, AlignCenterG, AlignLeftG, AlignRightG, WrapG, SigmaG, FunctionG, FillG, TextColorG, DecLessG, DecMoreG, type MenuDef, type MenuItem } from "./ui";
import { FilterPopover, FindReplace, FormatPanel, NF_PRESETS, SheetTabs, borderItems, nfOptions, type BorderKind, type FindOpts } from "./panels";
import { saveRecovery } from "./recovery";
import { cleanStyle, isErr, type BookData, type Cell, type Style } from "./types";

type T = Record<string, string>;

type Point = { start: number; end: number; ar: number; ac: number; r: number; c: number };
type Edit = { sid: number; r: number; c: number; text: string; orig: string; where: "cell" | "bar"; mode: "enter" | "edit"; caret: number; point: Point | null };
type Clip = { text: string; sid: number; rect: Rect; block: (Cell | undefined)[][]; cut: boolean };
type DialogKind = "find" | "replace" | "shortcuts" | "functions" | "limits" | "confirm" | "rename" | null;

const REF_COLORS = ["#2563EB", "#DC2626", "#7C3AED", "#059669", "#D97706", "#DB2777"];
const BORDER = "#000000";
const MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const MIME_ODS = "application/vnd.oasis.opendocument.spreadsheet";
const ZOOMS = [0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];

const filled = (cell: Cell | undefined) => !!cell && (cell.f !== undefined || (cell.v !== undefined && cell.v !== null && cell.v !== ""));
const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const POINTABLE = /[=(,+\-*/^&<>:;]$/;

/** Name being typed before the caret and the innermost open function (for autocomplete and the signature hint). */
function formulaContext(text: string, caret: number) {
  if (!text.startsWith("=")) return null;
  const before = text.slice(0, caret);
  // Skip when inside a string literal.
  if ((before.match(/"/g)?.length ?? 0) % 2 === 1) return null;
  const m = /(?:^=|[=(,+\-*/^&<>:;\s])([A-Za-z_][A-Za-z0-9_.]*)$/.exec(before);
  const partial = m && !/^[A-Za-z]{1,3}\d+$/.test(m[1]) ? m[1].toUpperCase() : null;
  let depth = 0;
  let arg = 0;
  let fn: string | null = null;
  for (let i = before.length - 1; i > 0; i--) {
    const ch = before[i];
    if (ch === ")") depth++;
    else if (ch === "(") {
      if (depth === 0) {
        const n = /([A-Za-z_][A-Za-z0-9_.]*)$/.exec(before.slice(0, i));
        fn = n ? n[1].toUpperCase() : null;
        break;
      }
      depth--;
    } else if (ch === "," && depth === 0) arg++;
  }
  return { partial, partialLen: m ? m[1].length : 0, fn, arg };
}

function cycleAbs(text: string, caret: number): { text: string; caret: number } | null {
  const re = /(\$?)([A-Za-z]{1,3})(\$?)(\d{1,7})(?![A-Za-z0-9_(])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const s = m.index;
    const e = s + m[0].length;
    if (caret < s || caret > e) continue;
    if (s > 0 && /[A-Za-z0-9_.]/.test(text[s - 1])) continue;
    const ca = !!m[1];
    const ra = !!m[3];
    // A1 -> $A$1 -> A$1 -> $A1 -> A1
    const [nc, nr] = !ca && !ra ? [true, true] : ca && ra ? [false, true] : !ca && ra ? [true, false] : [false, false];
    const rep = `${nc ? "$" : ""}${m[2]}${nr ? "$" : ""}${m[4]}`;
    return { text: text.slice(0, s) + rep + text.slice(e), caret: s + rep.length };
  }
  return null;
}

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(text: string, font: string) {
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * 7;
  measureCtx.font = font;
  return measureCtx.measureText(text).width;
}

export type EditorProps = {
  t: T;
  c: Common;
  data: BookData;
  name: string;
  restored: boolean;
  /** Replace the document: a file to open, or null for a new blank workbook. */
  onReplace: (file: File | null) => void;
  onClose: () => void;
};

export default function Editor({ t, c, data, name, restored, onReplace, onClose }: EditorProps) {
  const book = useMemo(() => {
    const b = new Book();
    b.load(data);
    return b;
  }, [data]);
  const [version, setVersion] = useState(0);
  useEffect(() => book.subscribe(() => setVersion((v) => v + 1)), [book]);

  const [sid, setSid] = useState(() => book.sheets[Math.max(0, Math.min(data.active ?? 0, book.sheets.length - 1))].id);
  const sheet: Sheet = book.sheets.find((s) => s.id === sid) ?? book.sheets[0];
  useEffect(() => {
    if (sheet.id !== sid) setSid(sheet.id);
  }, [sheet.id, sid]);

  const [sel, setSel] = useState<Sel>(selAt(0, 0));
  const selMap = useRef(new Map<number, Sel>());
  const rect = selRect(sel, sheet);
  const single = rect.r1 === rect.r2 && rect.c1 === rect.c2;

  const [edit, setEditState] = useState<Edit | null>(null);
  const editRef = useRef<Edit | null>(null);
  const setEdit = (e: Edit | null) => {
    editRef.current = e;
    setEditState(e);
  };
  const pendingCaret = useRef<number | null>(null);
  const pointDrag = useRef(false);
  const cellInput = useRef<HTMLTextAreaElement>(null);
  const barInput = useRef<HTMLTextAreaElement>(null);
  const [sugIdx, setSugIdx] = useState(0);
  const [sugOff, setSugOff] = useState(false);

  const grid = useRef<GridApi>(null);
  const root = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // The page FileDrop restores after a reload; File > Open only records.
  const record = useRecordFiles();

  const [zoom, setZoom] = useState(1);
  const [gridlines, setGridlines] = useState(true);
  const [fs, setFs] = useState(false);
  const [panel, setPanel] = useState(false);
  useEffect(() => {
    try {
      setPanel(window.matchMedia("(min-width: 1024px)").matches);
    } catch {}
  }, []);

  const [clip, setClip] = useState<Clip | null>(null);
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [pendingReplace, setPendingReplace] = useState<{ file: File | null } | "close" | null>(null);
  const [ctx, setCtx] = useState<{ items: MenuItem[]; x: number; y: number } | null>(null);
  const [filterPop, setFilterPop] = useState<{ c: number; x: number; y: number } | null>(null);
  const [renameId, setRenameId] = useState<number | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [renameErr, setRenameErr] = useState("");
  const [findOpts, setFindOpts] = useState<FindOpts>({ find: "", replace: "", matchCase: false, whole: false, formulas: false, allSheets: false });
  const [findMsg, setFindMsg] = useState("");
  const [fnQuery, setFnQuery] = useState("");
  const [nameBox, setNameBox] = useState<string | null>(null);
  const [nameErr, setNameErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const say = (msg: string) => {
    setFlash(msg);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(""), 3500);
  };

  // ---------- dirty state and recovery ----------
  const savedMark = useRef<unknown>(book.undoStack[book.undoStack.length - 1]);
  const [restoredDirty, setRestoredDirty] = useState(restored);
  const dirty = restoredDirty || book.undoStack[book.undoStack.length - 1] !== savedMark.current;
  const [recState, setRecState] = useState<"none" | "saved" | "off">("none");
  const sheetIndex = book.sheets.indexOf(sheet);
  useEffect(() => {
    if (!dirty) return;
    const h = setTimeout(() => {
      saveRecovery({ book: book.toData(), name, savedAt: Date.now(), active: Math.max(0, sheetIndex) })
        .then((ok) => setRecState(ok ? "saved" : "off"))
        .catch(() => setRecState("off"));
    }, 1500);
    return () => clearTimeout(h);
  }, [version, dirty, book, name, sheetIndex]);
  useEffect(() => {
    if (!dirty) return;
    const fn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", fn);
    return () => window.removeEventListener("beforeunload", fn);
  }, [dirty]);
  const markSaved = () => {
    savedMark.current = book.undoStack[book.undoStack.length - 1];
    setRestoredDirty(false);
    setVersion((v) => v + 1);
  };

  // ---------- full screen ----------
  useEffect(() => {
    if (!fs) return;
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = prev;
    };
  }, [fs]);

  // Caret placement after programmatic edits.
  useLayoutEffect(() => {
    if (pendingCaret.current === null || !edit) return;
    const el = edit.where === "cell" ? cellInput.current : barInput.current;
    if (!el) return;
    const p = pendingCaret.current;
    pendingCaret.current = null;
    if (document.activeElement !== el) el.focus({ preventScroll: true });
    el.setSelectionRange(p, p);
  });

  const focusGrid = () => requestAnimationFrame(() => grid.current?.focus());
  const reveal = (r: number, c: number) => requestAnimationFrame(() => grid.current?.scrollTo(r, c));

  // ---------- navigation ----------
  const snap = (r: number, c: number): [number, number] => {
    const m = book.mergeAt(sheet, r, c);
    return m ? [m.r1, m.c1] : [r, c];
  };
  const clampR = (r: number) => Math.max(0, Math.min(sheet.rows - 1, r));
  const clampC = (c: number) => Math.max(0, Math.min(sheet.cols - 1, c));

  function step(r: number, c: number, dr: number, dc: number, merges = true): [number, number] {
    if (merges) {
      const m = book.mergeAt(sheet, r, c);
      if (m) {
        if (dr > 0) r = m.r2;
        if (dr < 0) r = m.r1;
        if (dc > 0) c = m.c2;
        if (dc < 0) c = m.c1;
      }
    }
    let nr = clampR(r + dr);
    const nc = clampC(c + dc);
    while (dr && sheet.hidden.has(nr) && nr > 0 && nr < sheet.rows - 1) nr += dr;
    if (sheet.hidden.has(nr)) nr = r;
    if (!merges) return [nr, nc];
    const [sr, sc] = snap(nr, nc);
    return [sr, sc];
  }

  function edge(r: number, c: number, dr: number, dc: number): [number, number] {
    const has = (rr: number, cc: number) => filled(book.get(sheet.id, rr, cc));
    const inb = (rr: number, cc: number) => rr >= 0 && cc >= 0 && rr < sheet.rows && cc < sheet.cols;
    let nr = r + dr;
    let nc = c + dc;
    if (!inb(nr, nc)) return [r, c];
    if (has(r, c) && has(nr, nc)) {
      while (inb(nr + dr, nc + dc) && has(nr + dr, nc + dc)) {
        nr += dr;
        nc += dc;
      }
      return [nr, nc];
    }
    const usedR = book.usedRows(sheet);
    const usedC = book.usedCols(sheet);
    while (!has(nr, nc)) {
      if ((dr > 0 && nr >= usedR) || (dc > 0 && nc >= usedC)) return [dr > 0 ? sheet.rows - 1 : nr, dc > 0 ? sheet.cols - 1 : nc];
      if (!inb(nr + dr, nc + dc)) return [nr, nc];
      nr += dr;
      nc += dc;
    }
    return [nr, nc];
  }

  function moveTo(r: number, c: number) {
    const [sr, sc] = snap(clampR(r), clampC(c));
    setSel(selAt(sr, sc));
    reveal(sr, sc);
  }
  function move(dr: number, dc: number, extend = false, jump = false) {
    if (extend) {
      const [fr, fc] = jump ? edge(sel.fr, sel.fc, dr, dc) : step(sel.fr, sel.fc, dr, dc, false);
      setSel({ ...sel, fr, fc });
      reveal(fr, fc);
      return;
    }
    const [r, c] = jump ? edge(sel.r, sel.c, dr, dc) : step(sel.r, sel.c, dr, dc);
    setSel(selAt(...snap(r, c)));
    reveal(r, c);
  }
  /** Enter / Tab inside a multi-cell selection cycle through it, like Excel. */
  function moveWithin(dr: number, dc: number) {
    const whole = rect.r2 >= sheet.rows - 1 || rect.c2 >= sheet.cols - 1;
    if (single || whole) return move(dr, dc);
    let { r, c } = sel;
    if (dr) {
      r += dr;
      if (r > rect.r2) {
        r = rect.r1;
        c = c + 1 > rect.c2 ? rect.c1 : c + 1;
      } else if (r < rect.r1) {
        r = rect.r2;
        c = c - 1 < rect.c1 ? rect.c2 : c - 1;
      }
    } else {
      c += dc;
      if (c > rect.c2) {
        c = rect.c1;
        r = r + 1 > rect.r2 ? rect.r1 : r + 1;
      } else if (c < rect.c1) {
        c = rect.c2;
        r = r - 1 < rect.r1 ? rect.r2 : r - 1;
      }
    }
    setSel({ ...sel, r, c });
    reveal(r, c);
  }
  const selectAll = () => setSel({ ar: 0, ac: 0, fr: sheet.rows - 1, fc: sheet.cols - 1, r: sel.r, c: sel.c });

  function switchSheet(id: number) {
    if (id === sheet.id) return;
    commit();
    selMap.current.set(sheet.id, sel);
    setSid(id);
    setSel(selMap.current.get(id) ?? selAt(0, 0));
    setFilterPop(null);
  }

  // ---------- editing ----------
  function startEdit(initial: string | null, where: "cell" | "bar" = "cell", mode: "enter" | "edit" = initial === null ? "edit" : "enter") {
    const [r, c] = snap(sel.r, sel.c);
    const orig = editText(book.get(sheet.id, r, c));
    const text = initial ?? orig;
    pendingCaret.current = text.length;
    setSugOff(false);
    setSugIdx(0);
    setClip((x) => (x && !x.cut ? null : x));
    setEdit({ sid: sheet.id, r, c, text, orig, where, mode, caret: text.length, point: null });
    reveal(r, c);
  }

  function commit(dr = 0, dc = 0, all = false) {
    const e = editRef.current;
    if (!e) return false;
    setEdit(null);
    if (all) {
      const rc = book.clampRect(sheet, rect);
      book.batch(() => {
        for (let r = rc.r1; r <= rc.r2; r++)
          for (let c = rc.c1; c <= rc.c2; c++) {
            if (sheet.hidden.has(r)) continue;
            const txt = e.text.startsWith("=") && e.text.length > 1 ? "=" + shiftFormula(normalizeFormula(e.text.slice(1)), r - e.r, c - e.c) : e.text;
            book.setInput(e.sid, r, c, txt);
          }
      });
    } else if (e.text !== e.orig) book.setInput(e.sid, e.r, e.c, e.text);
    if (dr || dc) moveWithin(dr, dc);
    focusGrid();
    return true;
  }
  function cancel() {
    setEdit(null);
    focusGrid();
  }

  const canPoint = (e: Edit) => e.text.startsWith("=") && ((e.point !== null && e.point.end === e.caret) || POINTABLE.test(e.text.slice(0, e.caret).trimEnd()));

  function putRef(e: Edit, ar: number, ac: number, r: number, c: number) {
    let start = e.caret;
    let end = e.caret;
    if (e.point && e.point.end === e.caret) {
      start = e.point.start;
      end = e.point.end;
    }
    const ref = rectA1(norm({ r1: ar, c1: ac, r2: r, c2: c }));
    const text = e.text.slice(0, start) + ref + e.text.slice(end);
    const caret = start + ref.length;
    pendingCaret.current = caret;
    setEdit({ ...e, text, caret, point: { start, end: caret, ar, ac, r, c } });
    reveal(r, c);
  }

  function setText(text: string, caret: number) {
    const e = editRef.current;
    if (!e) return;
    setSugOff(false);
    setSugIdx(0);
    setEdit({ ...e, text, caret, point: null });
  }

  const fctx = edit ? formulaContext(edit.text, edit.caret) : null;
  const suggestions = useMemo(() => {
    if (!fctx?.partial || sugOff) return [];
    return Object.keys(FN)
      .filter((n) => n.startsWith(fctx.partial!))
      .sort()
      .slice(0, 8);
  }, [fctx?.partial, sugOff]);

  function acceptSuggestion(name: string) {
    const e = editRef.current;
    if (!e || !fctx) return;
    const start = e.caret - fctx.partialLen;
    const ins = name + "(";
    const text = e.text.slice(0, start) + ins + e.text.slice(e.caret);
    pendingCaret.current = start + ins.length;
    setEdit({ ...e, text, caret: start + ins.length, point: null });
    setSugIdx(0);
  }

  function onEditKey(ev: React.KeyboardEvent<HTMLTextAreaElement>) {
    const e = editRef.current;
    if (!e) return;
    const el = ev.currentTarget;
    const caret = el.selectionStart ?? e.caret;
    const cur = { ...e, caret };
    if (suggestions.length) {
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault();
        setSugIdx((i) => (i + (ev.key === "ArrowDown" ? 1 : -1) + suggestions.length) % suggestions.length);
        return;
      }
      if (ev.key === "Tab") {
        ev.preventDefault();
        acceptSuggestion(suggestions[Math.min(sugIdx, suggestions.length - 1)]);
        return;
      }
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        setSugOff(true);
        return;
      }
    }
    if (ev.key === "Enter" && ev.altKey) {
      ev.preventDefault();
      const text = e.text.slice(0, caret) + "\n" + e.text.slice(el.selectionEnd ?? caret);
      pendingCaret.current = caret + 1;
      setEdit({ ...cur, text, caret: caret + 1, point: null });
      return;
    }
    if (ev.key === "Enter") {
      ev.preventDefault();
      if (ev.ctrlKey || ev.metaKey) commit(0, 0, true);
      else commit(ev.shiftKey ? -1 : 1, 0);
      return;
    }
    if (ev.key === "Tab") {
      ev.preventDefault();
      commit(0, ev.shiftKey ? -1 : 1);
      return;
    }
    if (ev.key === "Escape") {
      ev.preventDefault();
      ev.stopPropagation();
      cancel();
      return;
    }
    if (ev.key === "F2") {
      ev.preventDefault();
      setEdit({ ...cur, mode: e.mode === "enter" ? "edit" : "enter" });
      return;
    }
    if (ev.key === "F4") {
      ev.preventDefault();
      const r = cycleAbs(e.text, caret);
      if (r) {
        pendingCaret.current = r.caret;
        setEdit({ ...cur, text: r.text, caret: r.caret, point: null });
      }
      return;
    }
    const arrows: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    const d = arrows[ev.key];
    if (d && e.mode === "enter" && e.where === "cell" && !ev.altKey) {
      ev.preventDefault();
      if (canPoint(cur) && cur.sid === sheet.id) {
        const p = cur.point && cur.point.end === caret ? cur.point : null;
        const base = p ? { r: p.r, c: p.c } : { r: e.r, c: e.c };
        const nr = clampR(base.r + d[0]);
        const nc = clampC(base.c + d[1]);
        if (ev.shiftKey && p) putRef(cur, p.ar, p.ac, nr, nc);
        else putRef(cur, nr, nc, nr, nc);
      } else commit(d[0], d[1]);
    }
  }

  function onEditChange(ev: React.ChangeEvent<HTMLTextAreaElement>) {
    setText(ev.target.value, ev.target.selectionStart ?? ev.target.value.length);
  }
  function onEditSelect(ev: React.SyntheticEvent<HTMLTextAreaElement>) {
    const e = editRef.current;
    const p = ev.currentTarget.selectionStart;
    if (e && p !== null && p !== e.caret) setEdit({ ...e, caret: p });
  }

  // ---------- current region / helpers ----------
  function currentRegion(r: number, c: number): Rect {
    const has = (rr: number, cc: number) => rr >= 0 && cc >= 0 && filled(book.get(sheet.id, rr, cc));
    const rc = { r1: r, c1: c, r2: r, c2: c };
    for (let guard = 0; guard < 2_000_000; guard++) {
      let grew = false;
      const rowHas = (rr: number) => {
        for (let cc = rc.c1 - 1; cc <= rc.c2 + 1; cc++) if (has(rr, cc)) return true;
        return false;
      };
      const colHas = (cc: number) => {
        for (let rr = rc.r1 - 1; rr <= rc.r2 + 1; rr++) if (has(rr, cc)) return true;
        return false;
      };
      if (rc.r1 > 0 && rowHas(rc.r1 - 1)) (rc.r1--, (grew = true));
      if (rc.r2 < sheet.rows - 1 && rowHas(rc.r2 + 1)) (rc.r2++, (grew = true));
      if (rc.c1 > 0 && colHas(rc.c1 - 1)) (rc.c1--, (grew = true));
      if (rc.c2 < sheet.cols - 1 && colHas(rc.c2 + 1)) (rc.c2++, (grew = true));
      if (!grew) break;
    }
    return rc;
  }
  const usedClamp = (rc: Rect): Rect => ({ r1: rc.r1, c1: rc.c1, r2: Math.max(rc.r1, Math.min(rc.r2, book.usedRows(sheet) - 1)), c2: Math.max(rc.c1, Math.min(rc.c2, book.usedCols(sheet) - 1)) });
  const targetRegion = () => (single ? currentRegion(sel.r, sel.c) : usedClamp(rect));
  const looksLikeHeader = (rc: Rect) => {
    if (rc.r2 <= rc.r1) return false;
    let text = 0;
    for (let c = rc.c1; c <= rc.c2; c++) {
      const v = book.value(sheet.id, rc.r1, c);
      if (v !== null && v !== "" && typeof v !== "string") return false;
      if (typeof v === "string" && v) text++;
    }
    if (!text) return false;
    for (let c = rc.c1; c <= rc.c2; c++) {
      const v = book.value(sheet.id, rc.r1 + 1, c);
      if (v !== null && typeof v !== "string") return true;
    }
    return book.get(sheet.id, rc.r1, rc.c1)?.s?.b === true;
  };

  // ---------- actions ----------
  const act = (fn: () => void) => () => {
    commit();
    fn();
    focusGrid();
  };
  const st: Style = book.get(sheet.id, sel.r, sel.c)?.s ?? {};
  const applyStyle = (patch: Partial<Style>) => {
    commit();
    book.styleCells(sheet.id, [rect], patch);
  };
  const toggle = (k: "b" | "i" | "u" | "s") => applyStyle({ [k]: st[k] ? undefined : true });
  const decimals = (d: number) => {
    commit();
    const sample = book.value(sheet.id, sel.r, sel.c);
    const nf = adjustDecimals(st.nf, d, typeof sample === "number" ? sample : 0);
    book.styleCells(sheet.id, [rect], { nf: nf === "General" ? undefined : nf });
  };
  function borders(k: BorderKind) {
    commit();
    const rc = rect;
    book.styleCells(sheet.id, [rc], (s0, r, c) => {
      const s: Style = { ...s0 };
      const top = r === rc.r1;
      const bot = r === rc.r2 || r === sheet.rows - 1;
      const left = c === rc.c1;
      const right = c === rc.c2 || c === sheet.cols - 1;
      if (k === "none") {
        delete s.bt;
        delete s.bb;
        delete s.bl;
        delete s.br;
      } else if (k === "all") s.bt = s.bb = s.bl = s.br = BORDER;
      else {
        if ((k === "outer" || k === "top") && top) s.bt = BORDER;
        if ((k === "outer" || k === "bottom") && bot) s.bb = BORDER;
        if ((k === "outer" || k === "left") && left) s.bl = BORDER;
        if ((k === "outer" || k === "right") && right) s.br = BORDER;
      }
      return cleanStyle(s);
    });
    focusGrid();
  }
  const merged = sheet.merges.some((m) => overlaps(m, rect));
  const doMerge = () => {
    commit();
    if (rect.r2 - rect.r1 > 5000 || rect.c2 - rect.c1 > 500) return say(t.mergeTooBig);
    book.merge(sheet.id, rect);
    setSel(selAt(rect.r1, rect.c1));
  };
  const doUnmerge = () => {
    commit();
    book.unmerge(sheet.id, rect);
  };

  const wholeCols = rect.r1 === 0 && rect.r2 >= sheet.rows - 1;
  const wholeRows = rect.c1 === 0 && rect.c2 >= sheet.cols - 1;
  function insertRows(below: boolean) {
    commit();
    const n = Math.min(rect.r2 - rect.r1 + 1, 10000);
    book.insert(sheet.id, "r", below ? rect.r2 + 1 : rect.r1, n);
    if (below) setSel({ ar: rect.r2 + 1, ac: wholeRows ? 0 : rect.c1, fr: rect.r2 + n, fc: wholeRows ? sheet.cols - 1 : rect.c2, r: rect.r2 + 1, c: wholeRows ? 0 : sel.c });
  }
  function insertCols(right: boolean) {
    commit();
    const n = Math.min(rect.c2 - rect.c1 + 1, 1000);
    book.insert(sheet.id, "c", right ? rect.c2 + 1 : rect.c1, n);
    if (right) setSel({ ar: wholeCols ? 0 : rect.r1, ac: rect.c2 + 1, fr: wholeCols ? sheet.rows - 1 : rect.r2, fc: rect.c2 + n, r: wholeCols ? 0 : sel.r, c: rect.c2 + 1 });
  }
  function deleteRows() {
    commit();
    book.remove(sheet.id, "r", rect.r1, Math.min(rect.r2, sheet.rows - 1) - rect.r1 + 1);
    setSel(selAt(rect.r1, sel.c));
  }
  function deleteCols() {
    commit();
    book.remove(sheet.id, "c", rect.c1, Math.min(rect.c2, sheet.cols - 1) - rect.c1 + 1);
    setSel(selAt(sel.r, rect.c1));
  }
  const clearSel = (what: "all" | "contents" | "formats") => {
    commit();
    book.clear(sheet.id, [rect], what);
  };

  function sortRange(asc: boolean, col = sel.c) {
    commit();
    let rc: Rect;
    const f = sheet.filter;
    const region = targetRegion();
    if (f && overlaps(region, { r1: f.r, c1: f.c1, r2: f.r2, c2: f.c2 })) rc = { r1: f.r + 1, r2: f.r2, c1: f.c1, c2: f.c2 };
    else {
      rc = region;
      if (single && looksLikeHeader(rc)) rc = { ...rc, r1: rc.r1 + 1 };
    }
    if (rc.r2 <= rc.r1) return say(t.nothingToSort);
    if (rc.r2 - rc.r1 > 200000) return say(t.sortTooBig);
    book.sort(sheet.id, rc, Math.max(rc.c1, Math.min(rc.c2, col)), asc);
    say(fmt(t.sortedRows, { n: rc.r2 - rc.r1 + 1 }));
  }

  function toggleFilter() {
    commit();
    if (sheet.filter) {
      book.setFilter(sheet.id, null);
      return;
    }
    const rc = targetRegion();
    const r2 = Math.max(rc.r2, rc.r1 + 1);
    book.setFilter(sheet.id, { r: rc.r1, r2, c1: rc.c1, c2: rc.c2, crit: {} });
    say(fmt(t.filterOn, { range: rectA1({ r1: rc.r1, c1: rc.c1, r2, c2: rc.c2 }) }));
  }
  const clearFilterCriteria = () => {
    if (sheet.filter) book.setFilter(sheet.id, { ...sheet.filter, crit: {} });
  };

  function setFreeze(r: number, c: number) {
    commit();
    book.setProps(sheet.id, (s) => {
      s.freezeR = Math.max(0, Math.min(r, 200));
      s.freezeC = Math.max(0, Math.min(c, 50));
    });
  }

  function autoSum() {
    commit();
    const has = (r: number, c: number) => {
      const v = book.value(sheet.id, r, c);
      return typeof v === "number";
    };
    if (single) {
      const { r, c } = sel;
      let r1 = r - 1;
      while (r1 >= 0 && !has(r1, c) && r1 > r - 2) r1--;
      let top = r1;
      while (top - 1 >= 0 && has(top - 1, c)) top--;
      if (r1 >= 0 && has(r1, c)) {
        startEdit(`=SUM(${a1(top, c)}:${a1(r1, c)})`, "cell", "edit");
        return;
      }
      let left = c - 1;
      while (left - 1 >= 0 && has(r, left - 1)) left--;
      if (c > 0 && has(r, c - 1)) {
        startEdit(`=SUM(${a1(r, left)}:${a1(r, c - 1)})`, "cell", "edit");
        return;
      }
      startEdit("=SUM()", "cell", "edit");
      pendingCaret.current = 5;
      return;
    }
    const rc = usedClamp(rect);
    const below = rc.r2 + 1;
    book.batch(() => {
      for (let c = rc.c1; c <= rc.c2; c++) book.setInput(sheet.id, below, c, `=SUM(${a1(rc.r1, c)}:${a1(rc.r2, c)})`);
    });
    setSel({ ar: rc.r1, ac: rc.c1, fr: below, fc: rc.c2, r: rc.r1, c: rc.c1 });
  }

  function fillDir(down: boolean) {
    commit();
    const rc = usedClamp(rect);
    if (down) {
      const src = rc.r2 > rc.r1 ? { ...rc, r2: rc.r1 } : rc.r1 > 0 ? { ...rc, r1: rc.r1 - 1, r2: rc.r1 - 1 } : null;
      if (!src) return;
      book.fill(sheet.id, src, { ...rc, r1: src.r1 }, false);
    } else {
      const src = rc.c2 > rc.c1 ? { ...rc, c2: rc.c1 } : rc.c1 > 0 ? { ...rc, c1: rc.c1 - 1, c2: rc.c1 - 1 } : null;
      if (!src) return;
      book.fill(sheet.id, src, { ...rc, c1: src.c1 }, false);
    }
  }

  function insertNow(withTime: boolean) {
    commit();
    const v = nowSerial(withTime);
    book.setCells(sheet.id, [[sel.r, sel.c, { v: withTime ? v : Math.floor(v), s: cleanStyle({ ...book.get(sheet.id, sel.r, sel.c)?.s, nf: withTime ? "yyyy-mm-dd hh:mm" : "yyyy-mm-dd" }) }]]);
  }

  const fontFamily = () => (root.current ? getComputedStyle(root.current).fontFamily : "system-ui, sans-serif");
  function autoFit(kind: "col" | "row", i: number) {
    const s = sheet;
    if (kind === "col") {
      let w = 0;
      const rows = Math.min(book.usedRows(s), 20000);
      const ff = fontFamily();
      for (let r = 0; r < rows; r++) {
        const cell = book.get(s.id, r, i);
        if (!filled(cell) || s.hidden.has(r)) continue;
        if (s.merges.some((m) => m.c1 !== m.c2 && r >= m.r1 && r <= m.r2 && i >= m.c1 && i <= m.c2)) continue;
        const text = book.display(s.id, r, i).text;
        for (const line of text.split("\n")) w = Math.max(w, textWidth(line, `${cell?.s?.b ? "bold " : ""}13px ${ff}`));
      }
      book.setProps(s.id, (sh) => {
        if (w) sh.colW.set(i, Math.min(600, Math.ceil(w + 14)));
        else sh.colW.delete(i);
      });
    } else {
      let lines = 1;
      const cols = Math.min(book.usedCols(s), 500);
      const ff = fontFamily();
      for (let c = 0; c < cols; c++) {
        const cell = book.get(s.id, i, c);
        if (!filled(cell)) continue;
        const text = book.display(s.id, i, c).text;
        let n = text.split("\n").length;
        if (cell?.s?.wrap) {
          const cw = (s.colW.get(c) ?? 100) - 8;
          n = text.split("\n").reduce((a, l) => a + Math.max(1, Math.ceil(textWidth(l, `13px ${ff}`) / cw)), 0);
        }
        lines = Math.max(lines, n);
      }
      book.setProps(s.id, (sh) => {
        if (lines > 1) sh.rowH.set(i, Math.min(600, lines * 17 + 7));
        else sh.rowH.delete(i);
      });
    }
  }

  // ---------- clipboard ----------
  function copyData(cut: boolean) {
    const rc = usedClamp(rect);
    const block: (Cell | undefined)[][] = [];
    for (let r = rc.r1; r <= rc.r2; r++) {
      const row: (Cell | undefined)[] = [];
      for (let c = rc.c1; c <= rc.c2; c++) row.push(book.get(sheet.id, r, c));
      block.push(row);
    }
    const text = toTsv(book, sheet, rc);
    setClip({ text, sid: sheet.id, rect: rc, block, cut });
    return { text, html: toHtmlTable(book, sheet, rc) };
  }
  function pasteText(raw: string) {
    commit();
    const text = raw.replace(/\r\n?/g, "\n");
    const norm2 = (s: string) => s.replace(/\r\n?/g, "\n").replace(/\n$/, "");
    if (clip && norm2(clip.text) === norm2(text)) {
      const from = clip.cut ? null : { r: clip.rect.r1, c: clip.rect.c1 };
      book.batch(() => {
        if (clip.cut) book.clear(clip.sid, [clip.rect], "all");
        book.paste(sheet.id, rect.r1, rect.c1, clip.block, from, single ? undefined : rect);
      });
      const h = clip.block.length;
      const w = clip.block[0]?.length ?? 1;
      if (single) setSel({ ar: rect.r1, ac: rect.c1, fr: rect.r1 + h - 1, fc: rect.c1 + w - 1, r: rect.r1, c: rect.c1 });
      if (clip.cut) setClip(null);
      return;
    }
    const rows = parseDelimited(text.endsWith("\n") ? text.slice(0, -1) : text, "\t");
    if (!rows.length) return;
    const list: [number, number, Cell | undefined][] = [];
    rows.forEach((row, i) =>
      row.forEach((v, j) => {
        const r = rect.r1 + i;
        const c = rect.c1 + j;
        if (r < MAXR && c < MAXC) list.push([r, c, cellFromInput(v, book.get(sheet.id, r, c))]);
      }),
    );
    book.setCells(sheet.id, list);
    const w = Math.max(...rows.map((r) => r.length));
    setSel({ ar: rect.r1, ac: rect.c1, fr: rect.r1 + rows.length - 1, fc: rect.c1 + w - 1, r: rect.r1, c: rect.c1 });
  }
  async function menuCopy(cut: boolean) {
    const { text } = copyData(cut);
    try {
      await navigator.clipboard.writeText(text);
      say(cut ? t.cutDone : t.copied);
    } catch {
      say(t.clipboardBlocked);
    }
  }
  async function menuPaste() {
    try {
      pasteText(await navigator.clipboard.readText());
    } catch {
      say(fmt(t.pasteHint, { key: isMac() ? "Cmd+V" : "Ctrl+V" }));
    }
  }

  // ---------- find & replace ----------
  function findList(): [number, number, number][] {
    const out: [number, number, number][] = [];
    const q = findOpts.find;
    if (!q) return out;
    const cmp = findOpts.matchCase ? (s: string) => s : (s: string) => s.toLowerCase();
    const needle = cmp(q);
    const sheets = findOpts.allSheets ? book.sheets : [sheet];
    sheets.forEach((s, si) => {
      const hits: [number, number, number][] = [];
      for (const [k, cell] of s.cells) {
        if (!filled(cell)) continue;
        const r = Math.floor(k / MAXC);
        const c = k % MAXC;
        const text = findOpts.formulas && cell.f !== undefined ? "=" + cell.f : book.display(s.id, r, c).text;
        const hay = cmp(text);
        if (findOpts.whole ? hay === needle : hay.includes(needle)) hits.push([si, r, c]);
      }
      hits.sort((a, b) => a[1] - b[1] || a[2] - b[2]);
      out.push(...hits);
    });
    return out;
  }
  function goToCell(si: number, r: number, c: number) {
    const s = findOpts.allSheets ? book.sheets[si] : sheet;
    if (s.id !== sheet.id) {
      selMap.current.set(sheet.id, sel);
      setSid(s.id);
    }
    setSel(selAt(r, c));
    reveal(r, c);
  }
  function findNext(back: boolean) {
    commit();
    const list = findList();
    if (!list.length) return setFindMsg(t.noMatches);
    const si = findOpts.allSheets ? sheetIndex : 0;
    const cur: [number, number, number] = [si, sel.r, sel.c];
    const cmp = (a: [number, number, number], b: [number, number, number]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
    let i = back ? list.length - 1 : 0;
    if (back) {
      for (let k = list.length - 1; k >= 0; k--)
        if (cmp(list[k], cur) < 0) {
          i = k;
          break;
        }
    } else
      for (let k = 0; k < list.length; k++)
        if (cmp(list[k], cur) > 0) {
          i = k;
          break;
        }
    goToCell(...list[i]);
    setFindMsg(fmt(t.matchOf, { i: i + 1, n: list.length }));
  }
  const findRegex = () => {
    const esc = findOpts.find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(findOpts.whole ? `^${esc}$` : esc, findOpts.matchCase ? "g" : "gi");
  };
  function replaceIn(sidX: number, r: number, c: number): boolean {
    const cell = book.get(sidX, r, c);
    if (!cell) return false;
    if (cell.f !== undefined && !findOpts.formulas) return false;
    const src = editText(cell);
    const next = src.replace(findRegex(), () => findOpts.replace);
    if (next === src) return false;
    book.setInput(sidX, r, c, next);
    return true;
  }
  function replaceOne() {
    if (!findOpts.find) return;
    replaceIn(sheet.id, sel.r, sel.c);
    findNext(false);
  }
  function replaceAll() {
    commit();
    const list = findList();
    let n = 0;
    book.batch(() => {
      for (const [si, r, c] of list) if (replaceIn(findOpts.allSheets ? book.sheets[si].id : sheet.id, r, c)) n++;
    });
    setFindMsg(fmt(t.replacedN, { n }));
  }

  // ---------- export ----------
  async function exportAs(kind: "xlsx" | "ods" | "csv" | "tsv" | "json" | "html" | "print") {
    commit();
    const base = baseName(name) || "spreadsheet";
    const many = book.sheets.length > 1;
    const sheetBase = many ? `${base}-${sheet.name}` : base;
    try {
      if (kind === "xlsx" || kind === "ods") {
        setBusy(true);
        const buf = await writeFile(book.toData(), kind);
        const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
        const mime = kind === "xlsx" ? MIME_XLSX : MIME_ODS;
        download(new Blob([ab], { type: mime }), `${base}.${kind}`, mime);
        markSaved();
      } else if (kind === "csv") download(String.fromCharCode(0xfeff) + toDelimited(book, sheet, ","), `${sheetBase}.csv`, "text/csv;charset=utf-8");
      else if (kind === "tsv") download(toDelimited(book, sheet, "\t"), `${sheetBase}.tsv`, "text/tab-separated-values;charset=utf-8");
      else if (kind === "json") download(toJson(book, sheet), `${sheetBase}.json`, "application/json");
      else if (kind === "html") download(toHtmlDoc(book, sheet), `${sheetBase}.html`, "text/html;charset=utf-8");
      else printSheet(book, sheet);
    } catch {
      say(t.exportFailed);
    } finally {
      setBusy(false);
    }
  }

  // ---------- replace document ----------
  function guard(next: { file: File | null } | "close") {
    commit();
    if (dirty) return setPendingReplace(next);
    if (next === "close") onClose();
    else onReplace(next.file);
  }

  // ---------- sheets ----------
  const addSheet = () => {
    commit();
    const id = book.addSheet(sheetIndex + 1);
    switchSheet(id);
  };
  const deleteSheet = (id: number) => {
    if (book.sheets.length <= 1) return say(t.lastSheet);
    commit();
    const i = book.sheets.findIndex((s) => s.id === id);
    const next = book.sheets[i + 1] ?? book.sheets[i - 1];
    book.deleteSheet(id);
    if (id === sheet.id) {
      setSid(next.id);
      setSel(selMap.current.get(next.id) ?? selAt(0, 0));
    }
  };
  const sheetMenu = (id: number, x: number, y: number) => {
    const i = book.sheets.findIndex((s) => s.id === id);
    setCtx({
      x,
      y,
      items: [
        {
          label: t.renameSheet,
          onClick: () => {
            setRenameId(id);
            setRenameDraft(book.sheet(id).name);
            setRenameErr("");
            setDialog("rename");
          },
        },
        { label: t.duplicateSheet, onClick: () => switchSheet(book.duplicateSheet(id)) },
        { label: t.insertSheet, onClick: addSheet },
        "sep",
        { label: t.moveLeft, disabled: i <= 0, onClick: () => book.moveSheet(id, i - 1) },
        { label: t.moveRight, disabled: i >= book.sheets.length - 1, onClick: () => book.moveSheet(id, i + 1) },
        "sep",
        { label: t.deleteSheet, danger: true, disabled: book.sheets.length <= 1, onClick: () => deleteSheet(id) },
      ],
    });
  };

  // ---------- name box ----------
  function goName(text: string) {
    const p = parseRefText(text);
    if (!p) {
      setNameErr(true);
      return;
    }
    let target = sheet;
    if (p.sheet) {
      const s = book.sheets.find((x) => x.name.toLowerCase() === p.sheet!.toLowerCase());
      if (!s) {
        setNameErr(true);
        return;
      }
      target = s;
    }
    commit();
    const rc = { r1: p.rect.r1, c1: p.rect.c1, r2: Math.min(p.rect.r2, target.rows - 1), c2: Math.min(p.rect.c2, target.cols - 1) };
    if (p.rect.r2 >= target.rows || p.rect.c2 >= target.cols) book.grow(target.id, p.rect.r2 < MAXR - 1 ? p.rect.r2 + 100 : target.rows, p.rect.c2 < MAXC - 1 ? p.rect.c2 + 5 : target.cols);
    if (target.id !== sheet.id) {
      selMap.current.set(sheet.id, sel);
      setSid(target.id);
    }
    setSel({ ar: rc.r1, ac: rc.c1, fr: p.rect.r2, fc: p.rect.c2, r: rc.r1, c: rc.c1 });
    setNameBox(null);
    setNameErr(false);
    reveal(rc.r1, rc.c1);
    focusGrid();
  }

  // ---------- grid handlers ----------
  const handlers: GridHandlers = {
    onCellDown(r, c, { shift }) {
      setCtx(null);
      const e = editRef.current;
      if (e) {
        const live = e.where === "cell" ? cellInput.current : barInput.current;
        const cur = { ...e, caret: live?.selectionStart ?? e.caret };
        if (cur.sid === sheet.id && canPoint(cur)) {
          pointDrag.current = true;
          if (shift && cur.point && cur.point.end === cur.caret) putRef(cur, cur.point.ar, cur.point.ac, r, c);
          else putRef(cur, r, c, r, c);
          return;
        }
        commit();
      }
      if (shift) setSel({ ...sel, fr: r, fc: c });
      else setSel(selAt(...snap(r, c)));
      focusGrid();
    },
    onCellDrag(r, c) {
      const e = editRef.current;
      if (pointDrag.current && e?.point) {
        putRef(e, e.point.ar, e.point.ac, r, c);
        return;
      }
      setSel((s) => ({ ...s, fr: r, fc: c }));
    },
    onCellUp() {
      if (pointDrag.current) {
        pointDrag.current = false;
        const e = editRef.current;
        (e?.where === "bar" ? barInput.current : cellInput.current)?.focus({ preventScroll: true });
      }
    },
    onCellDouble(r, c) {
      commit();
      const [sr, sc] = snap(r, c);
      setSel(selAt(sr, sc));
      const orig = editText(book.get(sheet.id, sr, sc));
      pendingCaret.current = orig.length;
      setEdit({ sid: sheet.id, r: sr, c: sc, text: orig, orig, where: "cell", mode: "edit", caret: orig.length, point: null });
    },
    onHeaderDown(kind, i, shift) {
      commit();
      if (kind === "col") setSel(shift ? { ...sel, ar: 0, fr: sheet.rows - 1, fc: i } : { ar: 0, ac: i, fr: sheet.rows - 1, fc: i, r: 0, c: i });
      else setSel(shift ? { ...sel, ac: 0, fc: sheet.cols - 1, fr: i } : { ar: i, ac: 0, fr: i, fc: sheet.cols - 1, r: i, c: 0 });
      focusGrid();
    },
    onHeaderDrag(kind, i) {
      setSel((s) => (kind === "col" ? { ...s, fc: i } : { ...s, fr: i }));
    },
    onCorner() {
      commit();
      selectAll();
      focusGrid();
    },
    onResize(kind, i, size) {
      const v = Math.round(size);
      book.setProps(sheet.id, (s) => {
        const many = kind === "col" ? wholeCols && i >= rect.c1 && i <= rect.c2 : wholeRows && i >= rect.r1 && i <= rect.r2;
        const [a, b] = many ? (kind === "col" ? [rect.c1, rect.c2] : [rect.r1, Math.min(rect.r2, rect.r1 + 5000)]) : [i, i];
        for (let k = a; k <= b; k++) (kind === "col" ? s.colW : s.rowH).set(k, v);
      });
    },
    onAutoFit(kind, i) {
      autoFit(kind, i);
    },
    onFill(target) {
      commit();
      book.fill(sheet.id, rect, target, true);
      setSel({ ar: target.r1, ac: target.c1, fr: target.r2, fc: target.c2, r: sel.r, c: sel.c });
      focusGrid();
    },
    onFillDouble() {
      commit();
      const has = (r: number, c: number) => c >= 0 && filled(book.get(sheet.id, r, c));
      let end = rect.r2;
      for (const c of [rect.c1 - 1, rect.c2 + 1]) {
        let r = rect.r2;
        while (r + 1 < sheet.rows && has(r + 1, c)) r++;
        end = Math.max(end, r);
      }
      if (end > rect.r2) {
        const target = { ...rect, r2: end };
        book.fill(sheet.id, rect, target, true);
        setSel({ ar: target.r1, ac: target.c1, fr: target.r2, fc: target.c2, r: sel.r, c: sel.c });
      }
    },
    onFilterButton(c, x, y) {
      commit();
      setFilterPop({ c, x, y });
    },
    onContext(target: HitTarget, x, y) {
      commit();
      if (target.kind === "cell" && !(target.r >= rect.r1 && target.r <= rect.r2 && target.c >= rect.c1 && target.c <= rect.c2)) setSel(selAt(...snap(target.r, target.c)));
      if (target.kind === "col" && !(wholeCols && target.c >= rect.c1 && target.c <= rect.c2)) setSel({ ar: 0, ac: target.c, fr: sheet.rows - 1, fc: target.c, r: 0, c: target.c });
      if (target.kind === "row" && !(wholeRows && target.r >= rect.r1 && target.r <= rect.r2)) setSel({ ar: target.r, ac: 0, fr: target.r, fc: sheet.cols - 1, r: target.r, c: 0 });
      const clipItems: MenuItem[] = [
        { label: t.cut, kbd: mod("X"), onClick: () => menuCopy(true) },
        { label: t.copy, kbd: mod("C"), onClick: () => menuCopy(false) },
        { label: t.paste, kbd: mod("V"), onClick: menuPaste },
        "sep",
      ];
      const items: MenuItem[] =
        target.kind === "col"
          ? [...clipItems, { label: t.insertColLeft, onClick: () => insertCols(false) }, { label: t.insertColRight, onClick: () => insertCols(true) }, { label: t.deleteCols, onClick: deleteCols }, "sep", { label: t.autoFitCol, onClick: () => autoFit("col", target.c) }, { label: t.sortAsc, onClick: () => sortRange(true, target.c) }, { label: t.sortDesc, onClick: () => sortRange(false, target.c) }, { label: t.clearContents, onClick: () => clearSel("contents") }]
          : target.kind === "row"
            ? [...clipItems, { label: t.insertRowAbove, onClick: () => insertRows(false) }, { label: t.insertRowBelow, onClick: () => insertRows(true) }, { label: t.deleteRows, onClick: deleteRows }, "sep", { label: t.autoFitRow, onClick: () => autoFit("row", target.r) }, { label: t.clearContents, onClick: () => clearSel("contents") }]
            : [
                ...clipItems,
                { label: t.insertRowAbove, onClick: () => insertRows(false) },
                { label: t.insertColLeft, onClick: () => insertCols(false) },
                { label: t.deleteRows, onClick: deleteRows },
                { label: t.deleteCols, onClick: deleteCols },
                "sep",
                { label: t.sortAsc, onClick: () => sortRange(true) },
                { label: t.sortDesc, onClick: () => sortRange(false) },
                { label: sheet.filter ? t.removeFilter : t.addFilter, onClick: toggleFilter },
                "sep",
                { label: t.clearContents, kbd: "Del", onClick: () => clearSel("contents") },
                { label: t.clearFormats, onClick: () => clearSel("formats") },
                { label: t.formatCells, kbd: mod("1"), onClick: () => setPanel(true) },
              ];
      setCtx({ items, x, y });
    },
  };

  const mod = (k: string) => (isMac() ? "Cmd+" : "Ctrl+") + k;

  // ---------- keyboard ----------
  function onSinkKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.nativeEvent.isComposing) return;
    const m = e.ctrlKey || e.metaKey;
    const k = e.key;
    const arrows: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (arrows[k]) {
      e.preventDefault();
      move(arrows[k][0], arrows[k][1], e.shiftKey, m);
      return;
    }
    switch (k) {
      case "Enter":
        e.preventDefault();
        if (m) return;
        moveWithin(e.shiftKey ? -1 : 1, 0);
        return;
      case "Tab":
        e.preventDefault();
        moveWithin(0, e.shiftKey ? -1 : 1);
        return;
      case "F2":
        e.preventDefault();
        startEdit(null, "cell", "edit");
        return;
      case "Delete":
      case "Backspace":
        e.preventDefault();
        if (k === "Backspace" && single) startEdit("", "cell", "enter");
        else clearSel("contents");
        return;
      case "Home":
        e.preventDefault();
        if (m) moveTo(sheet.freezeR, 0);
        else moveTo(sel.r, 0);
        return;
      case "End":
        if (m) {
          e.preventDefault();
          moveTo(Math.max(0, book.usedRows(sheet) - 1), Math.max(0, book.usedCols(sheet) - 1));
        }
        return;
      case "PageDown":
      case "PageUp": {
        e.preventDefault();
        if (m) {
          const i = sheetIndex + (k === "PageDown" ? 1 : -1);
          if (book.sheets[i]) switchSheet(book.sheets[i].id);
          return;
        }
        const n = grid.current?.pageRows() ?? 20;
        move(k === "PageDown" ? n : -n, 0, e.shiftKey);
        return;
      }
      case "Escape":
        if (clip) {
          e.preventDefault();
          e.stopPropagation();
          setClip(null);
        }
        return;
      case " ":
        if (m && !e.shiftKey) {
          e.preventDefault();
          setSel({ ar: 0, ac: rect.c1, fr: sheet.rows - 1, fc: rect.c2, r: sel.r, c: sel.c });
          return;
        }
        if (e.shiftKey && !m) {
          e.preventDefault();
          setSel({ ar: rect.r1, ac: 0, fr: rect.r2, fc: sheet.cols - 1, r: sel.r, c: sel.c });
          return;
        }
    }
  }
  function onSinkInput(e: React.FormEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget;
    if ((e.nativeEvent as InputEvent).isComposing) return;
    const v = el.value;
    el.value = "";
    if (v) startEdit(v === "\n" ? "" : v, "cell", "enter");
  }
  function onSinkCompositionEnd(e: React.CompositionEvent<HTMLTextAreaElement>) {
    const v = e.currentTarget.value;
    e.currentTarget.value = "";
    if (v) startEdit(v, "cell", "enter");
  }

  /** Shortcuts that work anywhere in the editor except inside text fields (where the browser handles them). */
  function onRootKey(e: React.KeyboardEvent) {
    const target = e.target as HTMLElement;
    const inSink = target.dataset?.sink === "1";
    const inField = !inSink && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
    const m = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (e.key === "Escape" && fs && !inField && !edit && !clip && !dialog) {
      e.preventDefault();
      setFs(false);
      return;
    }
    if (!m || e.altKey) {
      if (e.key === "=" && e.altKey && !inField) {
        e.preventDefault();
        autoSum();
      }
      return;
    }
    const run = (fn: () => void) => {
      e.preventDefault();
      fn();
    };
    // Global (also from text fields)
    if (k === "s" && !e.shiftKey) return run(() => exportAs("xlsx"));
    if (k === "o") return run(() => fileInput.current?.click());
    if (k === "f" && !e.shiftKey) return run(() => openFind("find"));
    if (k === "h") return run(() => openFind("replace"));
    if (k === "p") return run(() => exportAs("print"));
    if (k === "g") return run(() => document.getElementById(nameId)?.focus());
    if (inField) return;
    if (k === "z") return run(() => (e.shiftKey ? book.redo() : book.undo()));
    if (k === "y") return run(() => book.redo());
    if (k === "b") return run(() => toggle("b"));
    if (k === "i") return run(() => toggle("i"));
    if (k === "u") return run(() => toggle("u"));
    if (k === "5") return run(() => toggle("s"));
    if (k === "1") return run(() => setPanel(true));
    if (k === "a") return run(selectAll);
    if (k === "d") return run(() => fillDir(true));
    if (k === "r") return run(() => fillDir(false));
    if (e.key === ";") return run(() => insertNow(false));
    if (e.key === ":") return run(() => insertNow(true));
    if (e.key === "%" || (e.shiftKey && k === "5")) return run(() => applyStyle({ nf: "0%" }));
    if (e.key === "$" || (e.shiftKey && k === "4")) return run(() => applyStyle({ nf: "$#,##0.00" }));
    if (k === "l" && e.shiftKey) return run(toggleFilter);
    if (e.key === "+" || (e.shiftKey && e.key === "=")) return run(() => (wholeCols ? insertCols(false) : insertRows(false)));
    if (e.key === "-") return run(() => (wholeCols ? deleteCols() : deleteRows()));
  }

  const openFind = (kind: "find" | "replace") => {
    commit();
    setFindMsg("");
    if (!findOpts.find && single) {
      const txt = book.display(sheet.id, sel.r, sel.c).text;
      if (txt && txt.length < 60) setFindOpts((o) => ({ ...o, find: txt }));
    }
    setDialog(kind);
  };

  // ---------- drag & drop ----------
  const onDragOver = (e: React.DragEvent) => {
    if (!Array.from(e.dataTransfer.types).includes("Files")) return;
    e.preventDefault();
    setDragOver(true);
  };
  const onDrop = (e: React.DragEvent) => {
    if (!Array.from(e.dataTransfer.types).includes("Files")) return;
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f) guard({ file: f });
  };

  // ---------- derived ----------
  const refs = useMemo(() => {
    if (!edit || edit.sid !== sheet.id || !edit.text.startsWith("=")) return [];
    try {
      const list = formulaRefs(edit.text.slice(1));
      const out: { rect: Rect; color: string }[] = [];
      list.forEach((x, i) => {
        if (x.sheet && x.sheet.toLowerCase() !== sheet.name.toLowerCase()) return;
        out.push({ rect: x.rect, color: REF_COLORS[i % REF_COLORS.length] });
      });
      return out;
    } catch {
      return [];
    }
  }, [edit, sheet.id, sheet.name]);

  const stats = useMemo(() => {
    void version;
    if (single) return null;
    const rc = usedClamp(rect);
    let sum = 0;
    let nums = 0;
    let count = 0;
    const visit = (r: number, c: number) => {
      if (sheet.hidden.has(r)) return;
      const v = book.value(sheet.id, r, c);
      if (v === null || v === "") return;
      count++;
      if (typeof v === "number") {
        sum += v;
        nums++;
      }
    };
    const area = (rc.r2 - rc.r1 + 1) * (rc.c2 - rc.c1 + 1);
    if (area > sheet.cells.size)
      for (const k of sheet.cells.keys()) {
        const r = Math.floor(k / MAXC);
        const c = k % MAXC;
        if (r >= rc.r1 && r <= rc.r2 && c >= rc.c1 && c <= rc.c2) visit(r, c);
      }
    else for (let r = rc.r1; r <= rc.r2; r++) for (let c = rc.c1; c <= rc.c2; c++) visit(r, c);
    return { sum, nums, count };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, rect.r1, rect.c1, rect.r2, rect.c2, sheet, single]);

  const activeCell = book.get(sheet.id, sel.r, sel.c);
  const activeVal = book.value(sheet.id, sel.r, sel.c);
  const kind = activeCell?.f !== undefined ? t.kindFormula : activeVal === null ? t.kindEmpty : typeof activeVal === "number" ? t.kindNumber : typeof activeVal === "boolean" ? t.kindBoolean : isErr(activeVal) ? t.kindError : t.kindText;
  const address = single ? a1(sel.r, sel.c) : wholeCols ? `${colName(rect.c1)}:${colName(rect.c2)}` : wholeRows ? `${rect.r1 + 1}:${rect.r2 + 1}` : rectA1(rect);
  const nameId = "sse-namebox";
  const mode = edit ? (canPoint(edit) && edit.where === "cell" && edit.mode === "enter" ? t.modePoint : edit.mode === "enter" ? t.modeEnter : t.modeEdit) : t.modeReady;
  const barText = edit ? edit.text : editText(activeCell);
  const sig = fctx?.fn && SIGS[fctx.fn] ? { name: fctx.fn, sig: SIGS[fctx.fn], arg: fctx.arg } : null;
  const fmtNum = (n: number) => generalNumber(+n.toPrecision(12));
  const zoomBy = (d: number) => {
    const i = ZOOMS.findIndex((z) => z >= zoom - 0.001);
    setZoom(ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, (i < 0 ? ZOOMS.length - 1 : i) + d))]);
  };

  // ---------- menus ----------
  const menus: MenuDef[] = [
    {
      label: t.menuFile,
      items: [
        { label: t.newBlank, onClick: () => guard({ file: null }) },
        { label: t.open, kbd: mod("O"), onClick: () => fileInput.current?.click() },
        "sep",
        { label: t.downloadXlsx, kbd: mod("S"), onClick: () => exportAs("xlsx") },
        { label: t.downloadOds, onClick: () => exportAs("ods") },
        { label: t.downloadCsv, onClick: () => exportAs("csv") },
        { label: t.downloadTsv, onClick: () => exportAs("tsv") },
        { label: t.downloadJson, onClick: () => exportAs("json") },
        { label: t.downloadHtml, onClick: () => exportAs("html") },
        "sep",
        { label: t.print, kbd: mod("P"), onClick: () => exportAs("print") },
        "sep",
        { label: t.closeFile, onClick: () => guard("close") },
      ],
    },
    {
      label: t.menuEdit,
      items: [
        { label: t.undo, kbd: mod("Z"), disabled: !book.canUndo(), onClick: act(() => book.undo()) },
        { label: t.redo, kbd: mod("Y"), disabled: !book.canRedo(), onClick: act(() => book.redo()) },
        "sep",
        { label: t.cut, kbd: mod("X"), onClick: () => menuCopy(true) },
        { label: t.copy, kbd: mod("C"), onClick: () => menuCopy(false) },
        { label: t.paste, kbd: mod("V"), onClick: menuPaste },
        "sep",
        { label: t.fillDown, kbd: mod("D"), onClick: act(() => fillDir(true)) },
        { label: t.fillRight, kbd: mod("R"), onClick: act(() => fillDir(false)) },
        { label: t.clearContents, kbd: "Del", onClick: act(() => clearSel("contents")) },
        { label: t.clearFormats, onClick: act(() => clearSel("formats")) },
        { label: t.clearAll, onClick: act(() => clearSel("all")) },
        "sep",
        { label: t.selectAll, kbd: mod("A"), onClick: act(selectAll) },
        { label: t.find, kbd: mod("F"), onClick: () => openFind("find") },
        { label: t.replace, kbd: mod("H"), onClick: () => openFind("replace") },
        { label: t.goTo, kbd: mod("G"), onClick: () => document.getElementById(nameId)?.focus() },
      ],
    },
    {
      label: t.menuView,
      items: [
        { label: t.freezeTopRow, checked: sheet.freezeR === 1 && sheet.freezeC === 0, onClick: act(() => setFreeze(1, 0)) },
        { label: t.freezeFirstCol, checked: sheet.freezeR === 0 && sheet.freezeC === 1, onClick: act(() => setFreeze(0, 1)) },
        { label: fmt(t.freezeAt, { cell: a1(sel.r, sel.c) }), onClick: act(() => setFreeze(sel.r, sel.c)) },
        { label: t.unfreeze, disabled: !sheet.freezeR && !sheet.freezeC, onClick: act(() => setFreeze(0, 0)) },
        "sep",
        { label: t.gridlines, checked: gridlines, onClick: () => setGridlines((g) => !g) },
        { label: t.formatPanel, kbd: mod("1"), checked: panel, onClick: () => setPanel((p) => !p) },
        { label: fs ? t.exitFullScreen : t.fullScreen, checked: fs, onClick: () => setFs((f) => !f) },
        "sep",
        { label: t.zoomIn, onClick: () => zoomBy(1) },
        { label: t.zoomOut, onClick: () => zoomBy(-1) },
        { label: t.zoomReset, onClick: () => setZoom(1) },
      ],
    },
    {
      label: t.menuInsert,
      items: [
        { label: t.insertRowAbove, onClick: act(() => insertRows(false)) },
        { label: t.insertRowBelow, onClick: act(() => insertRows(true)) },
        { label: t.insertColLeft, onClick: act(() => insertCols(false)) },
        { label: t.insertColRight, onClick: act(() => insertCols(true)) },
        "sep",
        { label: t.deleteRows, onClick: act(deleteRows) },
        { label: t.deleteCols, onClick: act(deleteCols) },
        "sep",
        { label: t.insertSheet, onClick: addSheet },
        { label: t.autoSum, kbd: "Alt+=", onClick: autoSum },
        { label: t.insertFunction, onClick: () => setDialog("functions") },
        { label: t.insertDate, kbd: mod(";"), onClick: act(() => insertNow(false)) },
        { label: t.insertTime, kbd: mod("Shift+;"), onClick: act(() => insertNow(true)) },
      ],
    },
    {
      label: t.menuFormat,
      items: [
        { label: t.bold, kbd: mod("B"), checked: !!st.b, onClick: act(() => toggle("b")) },
        { label: t.italic, kbd: mod("I"), checked: !!st.i, onClick: act(() => toggle("i")) },
        { label: t.underline, kbd: mod("U"), checked: !!st.u, onClick: act(() => toggle("u")) },
        { label: t.strikethrough, kbd: mod("5"), checked: !!st.s, onClick: act(() => toggle("s")) },
        "sep",
        ...NF_PRESETS.slice(0, 8).map((p): MenuItem => ({ label: t["nf_" + p.id], checked: (st.nf ?? "General") === p.nf, onClick: act(() => applyStyle({ nf: p.nf === "General" ? undefined : p.nf })) })),
        "sep",
        { label: t.wrapText, checked: !!st.wrap, onClick: act(() => applyStyle({ wrap: st.wrap ? undefined : true })) },
        merged ? { label: t.unmerge, onClick: act(doUnmerge) } : { label: t.merge, disabled: single, onClick: act(doMerge) },
        { label: t.autoFitCol, onClick: act(() => {
          for (let c = rect.c1; c <= Math.min(rect.c2, rect.c1 + 50); c++) autoFit("col", c);
        }) },
        { label: t.clearFormats, onClick: act(() => clearSel("formats")) },
        "sep",
        { label: t.formatCells, kbd: mod("1"), onClick: () => setPanel(true) },
      ],
    },
    {
      label: t.menuData,
      items: [
        { label: t.sortAsc, onClick: () => sortRange(true) },
        { label: t.sortDesc, onClick: () => sortRange(false) },
        "sep",
        { label: sheet.filter ? t.removeFilter : t.addFilter, kbd: mod("Shift+L"), onClick: act(toggleFilter) },
        { label: t.clearFilterAll, disabled: !sheet.filter || !Object.keys(sheet.filter.crit).length, onClick: act(clearFilterCriteria) },
        "sep",
        { label: t.find, kbd: mod("F"), onClick: () => openFind("find") },
        { label: t.replace, kbd: mod("H"), onClick: () => openFind("replace") },
        { label: t.recalculate, onClick: act(() => book.recalcAll()) },
      ],
    },
    {
      label: t.menuHelp,
      items: [
        { label: t.shortcuts, onClick: () => setDialog("shortcuts") },
        { label: t.functionList, onClick: () => setDialog("functions") },
        { label: t.limitsTitle, onClick: () => setDialog("limits") },
      ],
    },
  ];

  const shortcuts: [string, string][] = [
    [mod("Z"), t.undo],
    [`${mod("Y")} / ${mod("Shift+Z")}`, t.redo],
    [mod("C") + " / " + mod("X") + " / " + mod("V"), t.scClipboard],
    [t.keyArrows, t.scMove],
    [mod(t.keyArrows), t.scEdge],
    ["Shift+" + t.keyArrows, t.scExtend],
    ["Enter / Shift+Enter", t.scEnter],
    ["Tab / Shift+Tab", t.scTab],
    ["F2", t.scF2],
    ["F4", t.scF4],
    ["Esc", t.scEsc],
    ["Alt+Enter", t.scNewline],
    [mod("Enter"), t.scFillSel],
    ["Delete", t.clearContents],
    [mod("A"), t.selectAll],
    [`${mod("Space")} / Shift+Space`, t.scSelColRow],
    [mod("Home") + " / " + mod("End"), t.scHomeEnd],
    [mod("PageUp") + " / " + mod("PageDown"), t.scSheets],
    [mod("B") + " / " + mod("I") + " / " + mod("U"), t.scBiu],
    [mod("D") + " / " + mod("R"), t.scFill],
    [mod(";"), t.insertDate],
    ["Alt+=", t.autoSum],
    [mod("Shift+L"), t.addFilter],
    [mod("F") + " / " + mod("H"), t.scFind],
    [mod("G"), t.goTo],
    [mod("S"), t.downloadXlsx],
    [mod("O"), t.open],
    [mod("1"), t.formatPanel],
  ];

  const fnList = useMemo(() => {
    const q = fnQuery.trim().toUpperCase();
    return Object.keys(SIGS)
      .filter((n) => !q || n.includes(q) || SIGS[n].toUpperCase().includes(q))
      .sort();
  }, [fnQuery]);

  const editorNode =
    edit && edit.sid === sheet.id ? (
      <div className="relative">
        <textarea
          ref={cellInput}
          aria-label={fmt(t.editingCell, { cell: a1(edit.r, edit.c) })}
          value={edit.text}
          autoFocus={edit.where === "cell"}
          onChange={onEditChange}
          onSelect={onEditSelect}
          onKeyDown={onEditKey}
          onFocus={() => editRef.current?.where !== "cell" && editRef.current && setEdit({ ...editRef.current, where: "cell" })}
          spellCheck={false}
          rows={Math.max(1, edit.text.split("\n").length)}
          className="block min-h-full min-w-full resize-none border-2 border-brand-primary bg-surface-card px-1 text-text-primary shadow-elevated outline-none"
          style={{ fontSize: 13 * zoom, lineHeight: `${17 * zoom}px`, width: `${Math.max(4, Math.max(...edit.text.split("\n").map((l) => l.length)) + 2)}ch`, paddingTop: 2 * zoom }}
          dir="auto"
        />
        {edit.where === "cell" && assist()}
      </div>
    ) : null;

  function assist() {
    if (!edit) return null;
    if (!suggestions.length && !sig) return null;
    return (
      <div className="absolute start-0 top-full z-20 mt-1 w-72 max-w-[80vw] overflow-hidden rounded-lg border border-border bg-surface-card text-xs shadow-elevated" dir="ltr">
        {sig && (
          <p className="border-b border-border px-2 py-1.5 font-mono text-text-secondary">
            {renderSig(sig.sig, sig.arg)}
          </p>
        )}
        {suggestions.length > 0 && (
          <ul role="listbox" aria-label={t.functionList}>
            {suggestions.map((n, i) => (
              <li key={n} role="option" aria-selected={i === sugIdx}>
                <button
                  type="button"
                  tabIndex={-1}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    acceptSuggestion(n);
                  }}
                  className={cn("flex w-full items-baseline gap-2 px-2 py-1 text-start", i === sugIdx ? "bg-brand-primary-light text-brand-primary" : "text-text-primary hover:bg-surface-section")}
                >
                  <span className="font-mono font-semibold">{n}</span>
                  <span className="truncate font-mono text-[11px] text-text-tertiary">{SIGS[n]?.replace(/^[A-Z.]+/, "")}</span>
                </button>
              </li>
            ))}
            <li className="border-t border-border px-2 py-1 text-[11px] text-text-tertiary">{t.tabToInsert}</li>
          </ul>
        )}
      </div>
    );
  }

  const sink = (
    <textarea
      data-sink="1"
      aria-label={fmt(t.gridInputLabel, { cell: a1(sel.r, sel.c) })}
      autoCapitalize="off"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      onKeyDown={onSinkKey}
      onInput={onSinkInput}
      onCompositionEnd={onSinkCompositionEnd}
      onCopy={(e) => {
        e.preventDefault();
        const { text, html } = copyData(false);
        e.clipboardData.setData("text/plain", text);
        e.clipboardData.setData("text/html", html);
      }}
      onCut={(e) => {
        e.preventDefault();
        const { text, html } = copyData(true);
        e.clipboardData.setData("text/plain", text);
        e.clipboardData.setData("text/html", html);
      }}
      onPaste={(e) => {
        e.preventDefault();
        pasteText(e.clipboardData.getData("text/plain"));
      }}
      className="h-px w-px"
    />
  );

  const sep = <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-border" />;
  const tb = (label: string, icon: React.ReactNode, onClick: () => void, active?: boolean, disabled?: boolean) => (
    <IconButton label={label} size="sm" active={active} disabled={disabled} onClick={onClick} className="shrink-0">
      {icon}
    </IconButton>
  );
  const [bmenu, setBmenu] = useState<{ x: number; y: number } | null>(null);
  const [fmenu, setFmenu] = useState<{ x: number; y: number } | null>(null);
  const popAt = (e: React.MouseEvent, set: (p: { x: number; y: number }) => void) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    set({ x: r.left, y: r.bottom + 4 });
  };

  const filterVals = filterPop && sheet.filter ? book.columnValues(sheet.id, filterPop.c, sheet.filter.r + 1, sheet.filter.r2) : [];

  return (
    <div
      ref={root}
      className={cn("relative flex flex-col overflow-hidden bg-surface-card", fs ? "fixed inset-0 z-50 bg-surface-page" : "h-[min(80vh,900px)] min-h-[440px] rounded-2xl border border-border")}
      onKeyDown={onRootKey}
      onDragOver={onDragOver}
      onDragLeave={(e) => {
        if (!root.current?.contains(e.relatedTarget as Node)) setDragOver(false);
      }}
      onDrop={onDrop}
    >
      <input
        ref={fileInput}
        type="file"
        accept=".xlsx,.xlsm,.xls,.ods,.csv,.tsv,.txt,.json"
        className="hidden"
        onChange={(e) => {
          const f = record(e.target.files)[0];
          e.target.value = "";
          if (f) guard({ file: f });
        }}
      />
      {/* Menu bar + title */}
      <div className="flex min-w-0 items-center gap-2 border-b border-border bg-surface-card px-1.5 py-1">
        <MenuBar menus={menus} label={t.menuBar} />
        <div className="ms-auto flex min-w-0 items-center gap-2 pe-1">
          <span className="hidden min-w-0 truncate text-[13px] font-medium text-text-primary sm:inline" title={name} dir="auto">
            {name}
          </span>
          {dirty && <span className="size-2 shrink-0 rounded-full bg-semantic-warning" title={t.unsaved} aria-label={t.unsaved} role="img" />}
          {tb(fs ? t.exitFullScreen : t.fullScreen, fs ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />, () => setFs((f) => !f), fs)}
        </div>
      </div>

      {/* Toolbar */}
      <div role="toolbar" aria-label={t.toolbar} className="flex min-w-0 items-center gap-0.5 overflow-x-auto border-b border-border bg-surface-card px-1.5 py-1 [scrollbar-width:thin]">
        {tb(t.undo, <Undo2 aria-hidden="true" />, act(() => book.undo()), false, !book.canUndo())}
        {tb(t.redo, <Redo2 aria-hidden="true" />, act(() => book.redo()), false, !book.canRedo())}
        {sep}
        {tb(t.cut, <Cut aria-hidden="true" />, () => menuCopy(true))}
        {tb(t.copy, <Copy aria-hidden="true" />, () => menuCopy(false))}
        {tb(t.paste, <Paste aria-hidden="true" />, menuPaste)}
        {sep}
        {tb(t.bold, <Bold aria-hidden="true" />, act(() => toggle("b")), !!st.b)}
        {tb(t.italic, <Italic aria-hidden="true" />, act(() => toggle("i")), !!st.i)}
        {tb(t.underline, <Underline aria-hidden="true" />, act(() => toggle("u")), !!st.u)}
        {tb(t.strikethrough, <Strikethrough aria-hidden="true" />, act(() => toggle("s")), !!st.s)}
        <ColorButton label={t.textColor} value={st.color} onChange={(v) => applyStyle({ color: v })} onClear={() => applyStyle({ color: undefined })} clearLabel={t.automatic}>
          <TextColorG />
        </ColorButton>
        <ColorButton label={t.fillColor} value={st.fill} onChange={(v) => applyStyle({ fill: v })} onClear={() => applyStyle({ fill: undefined })} clearLabel={t.noFill}>
          <FillG />
        </ColorButton>
        <IconButton label={t.borders} size="sm" className="shrink-0" onClick={(e) => popAt(e, setBmenu)}>
          <BordersG />
        </IconButton>
        {sep}
        {tb(t.alignLeft, <AlignLeftG />, act(() => applyStyle({ ha: st.ha === "left" ? undefined : "left" })), st.ha === "left")}
        {tb(t.alignCenter, <AlignCenterG />, act(() => applyStyle({ ha: st.ha === "center" ? undefined : "center" })), st.ha === "center")}
        {tb(t.alignRight, <AlignRightG />, act(() => applyStyle({ ha: st.ha === "right" ? undefined : "right" })), st.ha === "right")}
        {tb(t.wrapText, <WrapG />, act(() => applyStyle({ wrap: st.wrap ? undefined : true })), !!st.wrap)}
        {merged ? tb(t.unmerge, <Split aria-hidden="true" />, act(doUnmerge), true) : tb(t.merge, <Merge aria-hidden="true" />, act(doMerge), false, single)}
        {sep}
        {tb(t.nf_currency, <DollarSign aria-hidden="true" />, act(() => applyStyle({ nf: "$#,##0.00" })), st.nf === "$#,##0.00")}
        {tb(t.nf_percent, <Percent aria-hidden="true" />, act(() => applyStyle({ nf: "0%" })), st.nf === "0%")}
        {tb(t.decreaseDecimals, <DecLessG />, act(() => decimals(-1)))}
        {tb(t.increaseDecimals, <DecMoreG />, act(() => decimals(1)))}
        <div className="w-40 shrink-0">
          <Select size="sm" aria-label={t.numberFormat} value={st.nf ?? "General"} options={nfOptions(t, st.nf)} onChange={(v) => applyStyle({ nf: v === "General" ? undefined : v })} />
        </div>
        {sep}
        {tb(t.sortAsc, <SortAsc aria-hidden="true" />, () => sortRange(true))}
        {tb(t.sortDesc, <SortDesc aria-hidden="true" />, () => sortRange(false))}
        {tb(sheet.filter ? t.removeFilter : t.addFilter, <Filter aria-hidden="true" />, act(toggleFilter), !!sheet.filter)}
        {tb(t.autoSum, <SigmaG />, autoSum)}
        <IconButton label={t.freeze} size="sm" className="shrink-0" active={!!(sheet.freezeR || sheet.freezeC)} onClick={(e) => popAt(e, setFmenu)}>
          <FreezeG />
        </IconButton>
        {tb(t.find, <Search aria-hidden="true" />, () => openFind("find"))}
        {sep}
        {tb(t.formatPanel, <PanelRight aria-hidden="true" />, () => setPanel((p) => !p), panel)}
        {tb(t.downloadXlsx, busy ? <Spinner size="sm" /> : <Download aria-hidden="true" />, () => exportAs("xlsx"), false, busy)}
      </div>

      {/* Formula bar */}
      <div className="flex min-w-0 items-start gap-1.5 border-b border-border bg-surface-card px-1.5 py-1">
        <input
          id={nameId}
          aria-label={t.nameBox}
          title={t.nameBoxHint}
          value={nameBox ?? address}
          onFocus={(e) => {
            commit();
            setNameBox(address);
            requestAnimationFrame(() => e.target.select());
          }}
          onChange={(e) => {
            setNameBox(e.target.value);
            setNameErr(false);
          }}
          onBlur={() => {
            setNameBox(null);
            setNameErr(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              goName(nameBox ?? "");
            }
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              setNameBox(null);
              focusGrid();
            }
          }}
          className={cn("field h-8 w-20 shrink-0 px-2 py-0 font-mono text-xs sm:w-28", nameErr && "border-semantic-error")}
          spellCheck={false}
          dir="ltr"
        />
        <span aria-hidden="true" className="grid h-8 w-6 shrink-0 place-items-center text-text-tertiary">
          <FunctionG />
        </span>
        <div className="relative min-w-0 flex-1">
          <textarea
            ref={barInput}
            aria-label={t.formulaBar}
            value={barText}
            rows={1}
            spellCheck={false}
            onFocus={() => {
              const e = editRef.current;
              if (!e) startEdit(null, "bar", "edit");
              else if (e.where !== "bar") setEdit({ ...e, where: "bar", mode: "edit" });
            }}
            onChange={(ev) => {
              if (!editRef.current) startEdit(null, "bar", "edit");
              setText(ev.target.value, ev.target.selectionStart ?? ev.target.value.length);
            }}
            onSelect={onEditSelect}
            onKeyDown={onEditKey}
            className={cn("field block h-8 min-h-8 resize-none overflow-hidden px-2 py-1.5 font-mono text-[13px] leading-[18px] focus:h-auto focus:max-h-40 focus:overflow-auto", barText.includes("\n") && "focus:h-24")}
            dir="auto"
          />
          {edit?.where === "bar" && assist()}
        </div>
      </div>

      {/* Main */}
      <div className="relative flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1">
            <Grid
              ref={grid}
              book={book}
              sheet={sheet}
              version={version}
              zoom={zoom}
              sel={rect}
              active={{ r: sel.r, c: sel.c }}
              copyRect={clip && clip.sid === sheet.id ? clip.rect : null}
              refs={refs}
              gridlines={gridlines}
              handlers={handlers}
              editor={editorNode}
              sink={sink}
              label={fmt(t.gridLabel, { sheet: sheet.name })}
            />
          </div>
          <SheetTabs
            t={t}
            sheets={book.sheets.map((s) => ({ id: s.id, name: s.name }))}
            active={sheet.id}
            onSelect={switchSheet}
            onAdd={addSheet}
            onRename={(id, nm) => nm.trim() === book.sheet(id).name || book.renameSheet(id, nm)}
            onMove={(id, to) => book.moveSheet(id, to)}
            menu={sheetMenu}
          />
        </div>
        {panel && (
          <aside aria-label={t.formatPanel} className="absolute inset-y-0 end-0 z-30 w-[min(300px,88%)] border-s border-border bg-surface-card shadow-elevated lg:static lg:z-auto lg:w-72 lg:shadow-none">
            <FormatPanel
              t={t}
              address={address}
              kind={kind}
              formula={activeCell?.f ?? null}
              value={activeVal}
              style={st}
              apply={applyStyle}
              borders={borders}
              decimals={decimals}
              colWidth={Math.round(sheet.colW.get(sel.c) ?? 100)}
              rowHeight={Math.round(sheet.rowH.get(sel.r) ?? 24)}
              setColWidth={(n) => handlers.onResize("col", sel.c, n)}
              setRowHeight={(n) => handlers.onResize("row", sel.r, n)}
              merged={merged}
              canMerge={!single}
              merge={doMerge}
              unmerge={doUnmerge}
              onClose={() => setPanel(false)}
            />
          </aside>
        )}
      </div>

      {/* Status bar */}
      <div className="flex min-w-0 items-center gap-3 overflow-x-auto whitespace-nowrap border-t border-border bg-surface-section px-3 py-1 text-xs text-text-secondary [scrollbar-width:none]" aria-live="polite">
        <span className="font-medium text-text-primary">{mode}</span>
        {flash && <span className="text-brand-primary">{flash}</span>}
        {book.circular > 0 && <span className="text-semantic-error">{fmt(t.circularWarn, { n: book.circular })}</span>}
        {sheet.filter && <span>{fmt(t.filteredRows, { n: sheet.hidden.size })}</span>}
        <span className="ms-auto" />
        {stats && (
          <>
            {stats.nums > 0 && <span>{fmt(t.statSum, { v: fmtNum(stats.sum) })}</span>}
            {stats.nums > 0 && <span>{fmt(t.statAvg, { v: fmtNum(stats.sum / stats.nums) })}</span>}
            <span>{fmt(t.statCount, { v: stats.count })}</span>
          </>
        )}
        <span className={cn(dirty ? "text-semantic-warning" : "text-text-tertiary")}>{dirty ? t.unsaved : t.allSaved}</span>
        {recState === "saved" && <span className="text-text-tertiary">{t.recoverySaved}</span>}
        {recState === "off" && <span className="text-text-tertiary">{t.recoveryOff}</span>}
        <span className="flex items-center gap-0.5">
          <IconButton label={t.zoomOut} size="sm" onClick={() => zoomBy(-1)} disabled={zoom <= ZOOMS[0]}>
            <Minus aria-hidden="true" />
          </IconButton>
          <button type="button" className="w-11 rounded-sm text-center tabular-nums hover:text-text-primary" onClick={() => setZoom(1)} aria-label={t.zoomReset}>
            {Math.round(zoom * 100)}%
          </button>
          <IconButton label={t.zoomIn} size="sm" onClick={() => zoomBy(1)} disabled={zoom >= ZOOMS[ZOOMS.length - 1]}>
            <Plus aria-hidden="true" />
          </IconButton>
        </span>
      </div>

      {dragOver && (
        <div className="pointer-events-none absolute inset-0 z-40 grid place-items-center border-2 border-dashed border-brand-primary bg-brand-primary-light/70">
          <p className="rounded-xl bg-surface-card px-4 py-2 text-sm font-semibold text-brand-primary shadow-elevated">{t.dropToOpen}</p>
        </div>
      )}

      {ctx && <MenuList items={ctx.items} x={ctx.x} y={ctx.y} label={t.contextMenu} onClose={() => setCtx(null)} />}
      {bmenu && <MenuList items={borderItems(t, borders)} x={bmenu.x} y={bmenu.y} label={t.borders} onClose={() => setBmenu(null)} />}
      {fmenu && (
        <MenuList
          label={t.freeze}
          x={fmenu.x}
          y={fmenu.y}
          onClose={() => setFmenu(null)}
          items={[
            { label: t.freezeTopRow, checked: sheet.freezeR === 1 && sheet.freezeC === 0, onClick: () => setFreeze(1, 0) },
            { label: t.freezeFirstCol, checked: sheet.freezeR === 0 && sheet.freezeC === 1, onClick: () => setFreeze(0, 1) },
            { label: fmt(t.freezeAt, { cell: a1(sel.r, sel.c) }), onClick: () => setFreeze(sel.r, sel.c) },
            { label: t.unfreeze, disabled: !sheet.freezeR && !sheet.freezeC, onClick: () => setFreeze(0, 0) },
          ]}
        />
      )}
      {filterPop && sheet.filter && (
        <FilterPopover
          t={t}
          x={filterPop.x}
          y={filterPop.y}
          values={filterVals}
          selected={sheet.filter.crit[filterPop.c]}
          onClose={() => {
            setFilterPop(null);
            focusGrid();
          }}
          onSort={(asc) => {
            const f = sheet.filter!;
            book.sort(sheet.id, { r1: f.r + 1, r2: f.r2, c1: f.c1, c2: f.c2 }, filterPop.c, asc);
            setFilterPop(null);
            focusGrid();
          }}
          onApply={(allowed) => {
            const f = sheet.filter!;
            const crit = { ...f.crit };
            if (allowed) crit[filterPop.c] = allowed;
            else delete crit[filterPop.c];
            book.setFilter(sheet.id, { ...f, crit });
            setFilterPop(null);
            focusGrid();
          }}
        />
      )}

      {(dialog === "find" || dialog === "replace") && (
        <Dialog
          title={dialog === "find" ? t.find : t.replace}
          closeLabel={c.close ?? t.close}
          onClose={() => {
            setDialog(null);
            focusGrid();
          }}
          footer={
            <>
              {dialog === "find" ? (
                <Button size="sm" variant="ghost" onClick={() => setDialog("replace")}>
                  {t.showReplace}
                </Button>
              ) : (
                <>
                  <Button size="sm" variant="secondary" onClick={replaceAll} disabled={!findOpts.find}>
                    {t.replaceAllBtn}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={replaceOne} disabled={!findOpts.find}>
                    {t.replaceBtn}
                  </Button>
                </>
              )}
              <Button size="sm" variant="secondary" onClick={() => findNext(true)} disabled={!findOpts.find}>
                {t.findPrev}
              </Button>
              <Button size="sm" variant="primary" data-primary onClick={() => findNext(false)} disabled={!findOpts.find}>
                {t.findNext}
              </Button>
            </>
          }
        >
          <FindReplace t={t} opts={findOpts} setOpts={setFindOpts} onNext={findNext} onReplace={replaceOne} onReplaceAll={replaceAll} message={findMsg} showReplace={dialog === "replace"} />
        </Dialog>
      )}

      {dialog === "shortcuts" && (
        <Dialog title={t.shortcuts} closeLabel={t.close} onClose={() => setDialog(null)} wide>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-[13px] sm:grid-cols-2">
            {shortcuts.map(([keys, label]) => (
              <div key={keys + label} className="flex items-center justify-between gap-3 border-b border-border py-1">
                <dt className="text-text-secondary">{label}</dt>
                <dd className="shrink-0" dir="ltr">
                  <Kbd>{keys}</Kbd>
                </dd>
              </div>
            ))}
          </dl>
        </Dialog>
      )}

      {dialog === "functions" && (
        <Dialog title={t.functionList} closeLabel={t.close} onClose={() => setDialog(null)} wide>
          <div className="space-y-3">
            <SearchInput size="sm" value={fnQuery} onChange={setFnQuery} debounceMs={0} placeholder={t.searchFunctions} ariaLabel={t.searchFunctions} autoFocus />
            <p className="text-xs text-text-tertiary">{fmt(t.functionCount, { n: Object.keys(FN).length })}</p>
            <ul className="divide-y divide-border">
              {fnList.map((n) => (
                <li key={n}>
                  <button
                    type="button"
                    className="flex w-full flex-col items-start gap-0.5 rounded-md px-2 py-1.5 text-start hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none"
                    onClick={() => {
                      setDialog(null);
                      startEdit(`=${n}(`, "cell", "enter");
                    }}
                    dir="ltr"
                  >
                    <span className="font-mono text-[13px] font-semibold text-text-primary">{n}</span>
                    <span className="font-mono text-xs text-text-secondary">{SIGS[n]}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </Dialog>
      )}

      {dialog === "limits" && (
        <Dialog title={t.limitsTitle} closeLabel={t.close} onClose={() => setDialog(null)}>
          <ul className="list-disc space-y-1.5 ps-5 text-[13px] text-text-secondary">
            {[t.limit1, t.limit2, t.limit3, t.limit4, t.limit5, t.limit6].map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </Dialog>
      )}

      {dialog === "rename" && renameId !== null && (
        <Dialog
          title={t.renameSheet}
          closeLabel={t.close}
          onClose={() => setDialog(null)}
          footer={
            <>
              <Button size="sm" variant="ghost" onClick={() => setDialog(null)}>
                {t.cancel}
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  if (renameDraft.trim() === book.sheet(renameId).name || book.renameSheet(renameId, renameDraft)) setDialog(null);
                  else setRenameErr(t.badSheetName);
                }}
              >
                {t.rename}
              </Button>
            </>
          }
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (renameDraft.trim() === book.sheet(renameId).name || book.renameSheet(renameId, renameDraft)) setDialog(null);
              else setRenameErr(t.badSheetName);
            }}
          >
            <Input label={t.sheetName} value={renameDraft} onChange={(e) => setRenameDraft(e.target.value)} error={renameErr || undefined} maxLength={31} dir="auto" />
          </form>
        </Dialog>
      )}

      {pendingReplace && (
        <Dialog
          title={t.unsavedTitle}
          closeLabel={t.close}
          onClose={() => setPendingReplace(null)}
          footer={
            <>
              <Button size="sm" variant="ghost" onClick={() => setPendingReplace(null)}>
                {t.cancel}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => exportAs("xlsx")}>
                {t.downloadXlsx}
              </Button>
              <Button
                size="sm"
                variant="primary"
                data-primary
                onClick={() => {
                  const p = pendingReplace;
                  setPendingReplace(null);
                  if (p === "close") onClose();
                  else onReplace(p.file);
                }}
              >
                {t.discardContinue}
              </Button>
            </>
          }
        >
          <p className="text-[13px] text-text-secondary">{t.unsavedBody}</p>
        </Dialog>
      )}
    </div>
  );

  // Rendering helper for the signature hint: bold the argument being typed.
  function renderSig(s: string, arg: number) {
    const open = s.indexOf("(");
    if (open < 0) return s;
    const name = s.slice(0, open);
    const inner = s.slice(open + 1, s.lastIndexOf(")"));
    const parts = inner ? inner.split(/,\s*/) : [];
    const idx = Math.min(arg, parts.length - 1);
    return (
      <>
        {name}(
        {parts.map((p, i) => (
          <span key={i}>
            {i > 0 && ", "}
            <span className={i === idx || (i === parts.length - 1 && p.includes("...") && arg >= i) ? "font-semibold text-text-primary" : undefined}>{p}</span>
          </span>
        ))}
        )
      </>
    );
  }
}

