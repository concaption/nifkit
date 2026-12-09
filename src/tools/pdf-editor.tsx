"use client";
// Full PDF editor: edit existing text, add text/shapes/images/signatures/comments/links,
// highlight and mark up text, redact, fill forms in place, organise pages, find and replace,
// undo/redo, recovery copy, and export. See memory/features/tools-pdf.md.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Circle, Close, Download, EyeOff, ImagePlus, Link, Maximize, Minimize, MessageSquarePlus, MousePointer, Move, PanelLeft, PanelRight, PenLine, PenTool, Redo2, Search, Signature, Square, Strikethrough, Type, Underline, Undo2, ZoomIn, ZoomOut, ChevronDown, ChevronUp, Lightbulb, Lock, SquarePen, ArrowLeftRight, Maximize2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Segmented } from "@/components/ui/Segmented";
import { Spinner } from "@/components/ui/Spinner";
import { Switch } from "@/components/ui/Switch";
import { cn } from "@/lib/utils";
import { Check, ErrorText, baseName, download, fmt, type ToolProps, useRecordFiles } from "./kit";
import { canvasBlob, openPdfjs, pdfBlob } from "./_pdf/core";
import { PasswordError } from "./_pdf/decrypt";
import { PdfDrop, readPdf } from "./_pdf/PdfFile";
import { SignaturePad } from "./_pdf/SignaturePad";
import { buildPdf, type Meta } from "./_pdf-editor/export";
import { EMPTY, fitText, uid, ASCENT, type Box, type DocState, type EdObj, type PageRef } from "./_pdf-editor/model";
import { DRAG_TOOLS, PageView, RUN_TOOLS, type Ctl, type Tool, type Widget } from "./_pdf-editor/Page";
import { Props, type Defaults } from "./_pdf-editor/Props";
import { clearSession, loadSession, pref, saveSession, setPref, useHistory, type Session } from "./_pdf-editor/store";
import { clearTextCache, pageRuns, sampleColors, subBox, type Run, type Source } from "./_pdf-editor/textlayer";
import { Thumbs, clearThumbs } from "./_pdf-editor/Thumbs";
import { Dialog, Glyph, MenuBar, type Menu } from "./_pdf-editor/ui";

type Match = { page: string; box: Box; run: Run; start: number; len: number };
const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
const META0: Meta = { title: "", author: "", subject: "", keywords: "" };
const DEF0: Defaults = { stroke: "#e5484d", fill: null, sw: 2, font: "Helvetica", size: 14, color: "#000000", mark: { highlight: "#facc15", underline: "#2563eb", strike: "#dc2626" }, pen: "#1d4ed8", penW: 2 };

async function fileToDataUrl(f: Blob, max = 2400): Promise<{ src: string; w: number; h: number }> {
  const url = URL.createObjectURL(f);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w0 = img.naturalWidth || 600,
      h0 = img.naturalHeight || 400;
    const s = Math.min(1, max / Math.max(w0, h0));
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(w0 * s));
    cv.height = Math.max(1, Math.round(h0 * s));
    cv.getContext("2d")!.drawImage(img, 0, 0, cv.width, cv.height);
    const png = /png|gif|webp|svg/.test(f.type);
    const blob = await canvasBlob(cv, png ? "image/png" : "image/jpeg", 0.9);
    const src = await new Promise<string>((r) => {
      const fr = new FileReader();
      fr.onload = () => r(fr.result as string);
      fr.readAsDataURL(blob);
    });
    return { src, w: cv.width, h: cv.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Pages, form widgets and initial values of a freshly opened PDF. */
async function describe(js: Source["js"], src: number) {
  const pages: PageRef[] = [];
  const widgets = new Map<number, Widget[]>();
  const init: Record<string, string | boolean> = {};
  for (let i = 0; i < js.numPages; i++) {
    const p = await js.getPage(i + 1);
    const vp = p.getViewport({ scale: 1 });
    pages.push({ id: uid("p"), src, n: i, w: vp.width, h: vp.height, baseRot: p.rotate, rot: 0 });
    if (src !== 0) continue;
    try {
      const anns = (await p.getAnnotations({ intent: "display" })) as Record<string, unknown>[];
      const ws: Widget[] = [];
      for (const a of anns) {
        if (a.subtype !== "Widget" || !a.fieldName) continue;
        const name = String(a.fieldName);
        const r = vp.convertToViewportRectangle(a.rect as number[]);
        const box = { x: Math.min(r[0], r[2]), y: Math.min(r[1], r[3]), w: Math.abs(r[2] - r[0]), h: Math.abs(r[3] - r[1]) };
        const fv = a.fieldValue;
        if (a.fieldType === "Tx") {
          ws.push({ name, type: "text", box, options: [], multiline: !!a.multiLine, readOnly: !!a.readOnly, combo: false });
          init[name] ??= String(fv ?? "");
        } else if (a.fieldType === "Btn" && (a.checkBox || a.radioButton)) {
          const on = String((a.checkBox ? a.exportValue : a.buttonValue) ?? "Yes");
          ws.push({ name, type: a.checkBox ? "check" : "radio", box, on, options: [], multiline: false, readOnly: !!a.readOnly, combo: false });
          if (a.checkBox) init[name] ??= !!fv && fv !== "Off";
          else init[name] ??= fv && fv !== "Off" ? String(fv) : "";
        } else if (a.fieldType === "Ch") {
          const opts = ((a.options as { exportValue: string; displayValue: string }[]) ?? []).map((o) => ({ v: String(o.exportValue), l: String(o.displayValue ?? o.exportValue) }));
          ws.push({ name, type: "choice", box, options: opts, multiline: false, readOnly: !!a.readOnly, combo: !!a.combo });
          init[name] ??= Array.isArray(fv) ? String(fv[0] ?? "") : String(fv ?? "");
        }
      }
      if (ws.length) widgets.set(i, ws);
    } catch {
      /* no annotations */
    }
    p.cleanup();
  }
  return { pages, widgets, init };
}

export default function PdfEditor({ t, c }: ToolProps) {
  const [sources, setSources] = useState<Source[]>([]);
  const srcRef = useRef<Source[]>([]);
  srcRef.current = sources;
  const [name, setName] = useState("");
  const h = useHistory(EMPTY);
  const s = h.state;
  const [saved, setSaved] = useState<DocState>(EMPTY);
  const [widgets, setWidgets] = useState<Map<number, Widget[]>>(new Map());
  const [initForm, setInitForm] = useState<Record<string, string | boolean>>({});
  const [meta, setMeta] = useState<Meta>(META0);
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditingRaw] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [wordMode, setWordMode] = useState<"word" | "line">("word");
  const [zoom, setZoom] = useState(1);
  const [fit, setFit] = useState<"width" | "page" | null>("width");
  const [current, setCurrent] = useState(0);
  const [defaults, setDefaultsRaw] = useState<Defaults>(DEF0);
  const [left, setLeft] = useState(true);
  const [right, setRight] = useState(true);
  // Phones: the side panels are drawers over the page. Start with both closed, open one at a time, tap outside to close.
  const narrow = () => window.innerWidth < 768;
  useEffect(() => {
    if (narrow()) {
      setLeft(false);
      setRight(false);
    }
  }, []);
  const toggleLeft = () => {
    if (!left && narrow()) setRight(false);
    setLeft(!left);
  };
  const toggleRight = () => {
    if (!right && narrow()) setLeft(false);
    setRight(!right);
  };
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState<string>("");
  const [err, setErr] = useState("");
  const [dialog, setDialog] = useState<"" | "sign" | "export" | "props" | "keys" | "close">("");
  const [banner, setBanner] = useState(true);
  const [bannerShown, setBannerShown] = useState(false);
  const [recovery, setRecovery] = useState(true);
  const [recoverySaved, setRecoverySaved] = useState(false);
  const [offer, setOffer] = useState<Session | null>(null);
  const [pw, setPw] = useState<{ file: File; wrong: boolean; value: string } | null>(null);
  const [opts, setOpts] = useState({ flattenForm: false, secureEdits: false });
  // Find and replace
  const [findOpen, setFindOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [repl, setRepl] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [matches, setMatches] = useState<Match[]>([]);
  const [mi, setMi] = useState(0);

  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const fileIn = useRef<HTMLInputElement>(null);
  // The empty-state PdfDrop restores after a reload; the toolbar Open button only records.
  const record = useRecordFiles();
  const addIn = useRef<HTMLInputElement>(null);
  const imgIn = useRef<HTMLInputElement>(null);
  const imgPageIn = useRef<HTMLInputElement>(null);
  const clip = useRef<EdObj[]>([]);

  const loaded = sources.length > 0 || s.pages.length > 0;
  const [metaDirty, setMetaDirty] = useState(false);
  const dirty = s !== saved || metaDirty;

  useEffect(() => {
    setRecovery(pref("recovery", true));
    setBanner(pref("banner", true));
    loadSession().then((x) => x && x.state.pages.length && setOffer(x));
  }, []);

  // ---- Opening ----
  const openBytes = useCallback(
    async (fname: string, bytes: Uint8Array, restore?: { extra: { name: string; bytes: Uint8Array }[]; state: DocState }) => {
      setBusy(t.opening);
      setErr("");
      try {
        for (const x of srcRef.current) x.js.destroy();
        clearTextCache();
        clearThumbs();
        const all = [{ name: fname, bytes }, ...(restore?.extra ?? [])];
        const srcs: Source[] = [];
        for (const a of all) srcs.push({ ...a, js: await openPdfjs(a.bytes) });
        const d = await describe(srcs[0].js, 0);
        let pages = d.pages;
        for (let i = 1; i < srcs.length && !restore; i++) pages = pages.concat((await describe(srcs[i].js, i)).pages);
        const lib = await import("pdf-lib");
        try {
          const pd = await lib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
          setMeta({ title: pd.getTitle() ?? "", author: pd.getAuthor() ?? "", subject: pd.getSubject() ?? "", keywords: pd.getKeywords() ?? "" });
        } catch {
          setMeta(META0);
        }
        setSources(srcs);
        setName(fname);
        setWidgets(d.widgets);
        setInitForm(d.init);
        const st = restore?.state ?? { pages, objs: [], form: {} };
        h.reset(st);
        setSaved(restore ? EMPTY : st);
        setSelected([]);
        setEditingRaw(null);
        setCurrent(0);
        setFit("width");
        setMatches([]);
        setTool("select");
      } catch {
        setErr(t.badPdf);
      }
      setBusy("");
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t],
  );

  const pick = async (f: File, password = "") => {
    if (dirty && loaded && !password && !confirm(t.replaceConfirm)) return;
    try {
      const r = await readPdf(f, password);
      setPw(null);
      await openBytes(f.name, r.bytes);
    } catch (e) {
      if (e instanceof PasswordError) setPw({ file: f, wrong: !!password, value: password });
      else setErr(t.badPdf);
    }
  };

  const newBlank = () => {
    if (dirty && loaded && !confirm(t.replaceConfirm)) return;
    for (const x of srcRef.current) x.js.destroy();
    setSources([]);
    setName(t.untitled + ".pdf");
    setWidgets(new Map());
    setInitForm({});
    setMeta(META0);
    const st: DocState = { pages: [{ id: uid("p"), src: -1, n: 0, w: 595.28, h: 841.89, baseRot: 0, rot: 0 }], objs: [], form: {} };
    h.reset(st);
    setSaved(EMPTY);
    setCurrent(0);
    setFit("width");
  };

  const closeDoc = () => {
    for (const x of srcRef.current) x.js.destroy();
    setSources([]);
    h.reset(EMPTY);
    setSaved(EMPTY);
    setName("");
    setSelected([]);
    setDialog("");
    clearSession();
  };

  // ---- Recovery copy ----
  useEffect(() => {
    if (!recovery || !loaded || !dirty) return;
    setRecoverySaved(false);
    const id = setTimeout(async () => {
      const ok = await saveSession({ name, sources: sources.map((x) => ({ name: x.name, bytes: x.bytes })), state: s, savedAt: Date.now() });
      setRecoverySaved(ok);
    }, 1500);
    return () => clearTimeout(id);
  }, [s, recovery, loaded, dirty, name, sources]);

  useEffect(() => {
    if (!dirty || !loaded) return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [dirty, loaded]);

  // ---- State helpers ----
  const setDefaults = (d: Partial<Defaults>) => setDefaultsRaw((x) => ({ ...x, ...d }));
  const objsBy = useMemo(() => {
    const m = new Map<string, EdObj[]>();
    for (const o of s.objs) m.set(o.page, [...(m.get(o.page) ?? []), o]);
    return m;
  }, [s.objs]);
  const editCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const o of s.objs) m.set(o.page, (m.get(o.page) ?? 0) + 1);
    return m;
  }, [s.objs]);
  const page = s.pages[Math.min(current, s.pages.length - 1)];

  const patchObjs = useCallback(
    (patches: { id: string; p: Partial<EdObj> }[], record = false) => {
      const m = new Map(patches.map((x) => [x.id, x.p]));
      h.set(
        (st) => ({
          ...st,
          objs: st.objs.map((o) => {
            const p = m.get(o.id);
            if (!p) return o;
            const n = { ...o, ...p };
            if (n.kind === "text" && ("text" in p || "size" in p || "font" in p || "bold" in p || "italic" in p || "ls" in p || "lh" in p)) return fitText(n);
            return n;
          }),
        }),
        record,
      );
    },
    [h],
  );

  const removeObjs = useCallback(
    (ids: string[]) => {
      if (!ids.length) return;
      h.set((st) => ({ ...st, objs: st.objs.filter((o) => !ids.includes(o.id)) }));
      setSelected((x) => x.filter((i) => !ids.includes(i)));
    },
    [h],
  );

  const addObjs = useCallback(
    (os: EdObj[], select = true) => {
      h.set((st) => ({ ...st, objs: [...st.objs, ...os] }));
      if (select) setSelected(os.map((o) => o.id));
    },
    [h],
  );

  const setEditing = useCallback(
    (id: string | null) => {
      setEditingRaw((prev) => {
        if (prev && prev !== id) {
          const o = h.get().objs.find((x) => x.id === prev);
          if (o && o.kind === "text" && !o.text?.trim() && !o.cover) setTimeout(() => removeObjs([prev]), 0);
        }
        return id;
      });
    },
    [h, removeObjs],
  );

  const pageById = (id: string) => s.pages.find((p) => p.id === id);

  const editWord = useCallback(
    async (p: PageRef, run: Run, box: Box, str: string) => {
      const existing = h.get().objs.find((o) => o.page === p.id && o.cover && Math.abs(o.cover.x - box.x) < 1.5 && Math.abs(o.cover.y - box.y) < 1.5);
      if (existing) {
        setSelected([existing.id]);
        setEditing(existing.id);
        return;
      }
      const col = await sampleColors(srcRef.current[p.src], p, box);
      const size = Math.round(run.size * 10) / 10;
      const o = fitText({ id: uid(), page: p.id, kind: "text", x: box.x, y: run.base - size * ASCENT, w: box.w, h: size, text: str, orig: str, size, font: run.font, bold: run.bold, italic: run.italic, color: col.ink, bg: col.bg, cover: { x: box.x - 0.6, y: box.y - 0.4, w: box.w + 1.2, h: box.h + 0.8 } });
      addObjs([o]);
      setEditing(o.id);
    },
    [h, addObjs, setEditing],
  );

  const create: Ctl["create"] = useCallback(
    (p, tl, g) => {
      const base = { id: uid(), page: p.id };
      const d = defaults;
      let o: EdObj | null = null;
      if (tl === "text") o = fitText({ ...base, kind: "text", x: g.x, y: g.y - d.size * 0.6, w: 10, h: d.size, text: "", size: d.size, font: d.font, color: d.color });
      else if (tl === "note") o = { ...base, kind: "note", x: g.x - 10, y: g.y - 10, w: 20, h: 20, text: "", color: "#facc15" };
      else if (tl === "rect" || tl === "ellipse") o = { ...base, kind: tl, ...g, stroke: d.stroke, sw: d.sw, fill: d.fill };
      else if (tl === "line" || tl === "arrow") o = { ...base, kind: tl, ...g, stroke: d.stroke, sw: d.sw };
      else if (tl === "link") o = { ...base, kind: "link", ...g, url: "https://" };
      else if (tl === "whiteout") o = { ...base, kind: "rect", role: "whiteout", ...g, fill: "#ffffff" };
      else if (tl === "redact") o = { ...base, kind: "rect", role: "redact", ...g, fill: "#000000" };
      else if ((tl === "pen" || tl === "highlighter") && g.pts) {
        const xs = g.pts.filter((_, i) => i % 2 === 0),
          ys = g.pts.filter((_, i) => i % 2 === 1);
        const x0 = Math.min(...xs),
          y0 = Math.min(...ys);
        const hl = tl === "highlighter";
        o = { ...base, kind: "ink", role: hl ? "highlighter" : undefined, x: x0, y: y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0, pts: g.pts.map((v, i) => v - (i % 2 ? y0 : x0)), stroke: hl ? d.mark.highlight : d.pen, sw: hl ? 12 : d.penW, opacity: hl ? 0.45 : 1 };
      }
      if (!o) return;
      addObjs([o], tl !== "pen" && tl !== "highlighter");
      if (tl === "text") setEditing(o.id);
      if (tl === "link" || tl === "note") setRight(true);
    },
    [defaults, addObjs, setEditing],
  );

  const mark: Ctl["mark"] = useCallback(
    (p, boxes) => {
      const role = tool as "highlight" | "underline" | "strike";
      addObjs(
        boxes.map((b) => ({ id: uid(), page: p.id, kind: "mark" as const, role, ...b, color: defaults.mark[role] })),
        false,
      );
    },
    [tool, defaults, addObjs],
  );

  const scrollToPage = (i: number, smooth = true) => {
    const id = s.pages[i]?.id;
    const el = id && scroller.current?.querySelector(`[data-page="${id}"]`);
    if (el) el.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "auto" });
    setCurrent(i);
  };

  // ---- Zoom ----
  const fitZoom = useCallback(
    (mode: "width" | "page") => {
      const el = scroller.current;
      if (!el || !s.pages.length) return null;
      const maxW = Math.max(...s.pages.map((p) => (p.rot % 180 ? p.h : p.w)));
      const zw = (el.clientWidth - 48) / maxW;
      if (mode === "width") return Math.max(0.2, Math.min(zw, 3));
      const p = s.pages[current] ?? s.pages[0];
      const zh = (el.clientHeight - 48) / (p.rot % 180 ? p.w : p.h);
      return Math.max(0.2, Math.min(zw, zh, 3));
    },
    [s.pages, current],
  );
  useEffect(() => {
    if (!fit) return;
    const run = () => {
      const z = fitZoom(fit);
      if (z) setZoom(Math.round(z * 100) / 100);
    };
    run();
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(run);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit, fitZoom, full, left, right]);
  const zoomTo = (z: number) => {
    setFit(null);
    setZoom(Math.max(0.2, Math.min(4, z)));
  };
  const zoomStep = (dir: 1 | -1) => {
    const next = dir > 0 ? ZOOMS.find((z) => z > zoom + 0.001) : [...ZOOMS].reverse().find((z) => z < zoom - 0.001);
    zoomTo(next ?? zoom);
  };

  // Ctrl/Cmd + wheel zoom
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const f = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setFit(null);
      setZoom((z) => Math.max(0.2, Math.min(4, z * (e.deltaY < 0 ? 1.1 : 1 / 1.1))));
    };
    el.addEventListener("wheel", f, { passive: false });
    return () => el.removeEventListener("wheel", f);
  }, [loaded]);

  // Current page follows scrolling.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let raf = 0;
    const f = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const mid = el.getBoundingClientRect().top + el.clientHeight / 3;
        const nodes = [...el.querySelectorAll<HTMLElement>("[data-page]")];
        let best = 0;
        nodes.forEach((n, i) => {
          if (n.getBoundingClientRect().top <= mid) best = i;
        });
        setCurrent(best);
      });
    };
    el.addEventListener("scroll", f, { passive: true });
    return () => el.removeEventListener("scroll", f);
  }, [loaded]);

  // ---- Pages ----
  const setPages = (f: (p: PageRef[]) => PageRef[]) => h.set((st) => ({ ...st, pages: f(st.pages) }));
  const rotatePage = (d: number, i = current) => setPages((ps) => ps.map((p, j) => (j === i ? { ...p, rot: (((p.rot + d) % 360) + 360) % 360 } : p)));
  const deletePage = (i = current) => {
    if (s.pages.length < 2) return;
    const id = s.pages[i].id;
    h.set((st) => ({ ...st, pages: st.pages.filter((p) => p.id !== id), objs: st.objs.filter((o) => o.page !== id) }));
    setCurrent(Math.max(0, Math.min(i, s.pages.length - 2)));
  };
  const movePage = (a: number, b: number) =>
    setPages((ps) => {
      const n = [...ps];
      const [x] = n.splice(a, 1);
      n.splice(b, 0, x);
      return n;
    });
  const insertBlank = () => {
    const ref = page ?? { w: 595.28, h: 841.89, rot: 0 };
    const w = ref.rot % 180 ? ref.h : ref.w,
      hh = ref.rot % 180 ? ref.w : ref.h;
    const np: PageRef = { id: uid("p"), src: -1, n: 0, w, h: hh, baseRot: 0, rot: 0 };
    setPages((ps) => [...ps.slice(0, current + 1), np, ...ps.slice(current + 1)]);
    setTimeout(() => scrollToPage(current + 1), 50);
  };
  const duplicatePage = () => {
    if (!page) return;
    const np = { ...page, id: uid("p") };
    h.set((st) => ({ ...st, pages: [...st.pages.slice(0, current + 1), np, ...st.pages.slice(current + 1)], objs: [...st.objs, ...st.objs.filter((o) => o.page === page.id).map((o) => ({ ...o, id: uid(), page: np.id }))] }));
  };
  const addPdf = async (f: File) => {
    setBusy(t.opening);
    try {
      const r = await readPdf(f);
      const js = await openPdfjs(r.bytes);
      const idx = sources.length;
      const src: Source = { name: f.name, bytes: r.bytes, js };
      const d = await describe(js, idx === 0 ? 1e6 : idx);
      const pages = d.pages.map((p) => ({ ...p, src: idx }));
      setSources((x) => [...x, src]);
      if (idx === 0) setName(f.name);
      setPages((ps) => [...ps.slice(0, current + 1), ...pages, ...ps.slice(current + 1)]);
    } catch (e) {
      setErr(e instanceof PasswordError ? t.addLocked : t.badPdf);
    }
    setBusy("");
  };
  const imagePage = async (f: File) => {
    const im = await fileToDataUrl(f, 3000);
    const w = 595.28,
      hh = (w * im.h) / im.w;
    const np: PageRef = { id: uid("p"), src: -1, n: 0, w, h: hh, baseRot: 0, rot: 0 };
    h.set((st) => ({ ...st, pages: [...st.pages.slice(0, current + 1), np, ...st.pages.slice(current + 1)], objs: [...st.objs, { id: uid(), page: np.id, kind: "image", x: 0, y: 0, w, h: hh, src: im.src }] }));
  };

  const placeImage = async (src: string, w0: number, h0: number, role?: "sign") => {
    if (!page) return;
    const maxW = Math.min(role ? 180 : 300, page.w * 0.6);
    const w = Math.min(maxW, w0),
      hh = (w * h0) / w0;
    addObjs([{ id: uid(), page: page.id, kind: "image", role, x: (page.w - w) / 2, y: (page.h - hh) / 2, w, h: hh, src }]);
    setTool("select");
  };

  // ---- Clipboard & arrange ----
  const selObjs = s.objs.filter((o) => selected.includes(o.id));
  const copy = () => (clip.current = selObjs.map((o) => ({ ...o })));
  const paste = (offset = 12) => {
    if (!clip.current.length || !page) return;
    const target = clip.current.every((o) => o.page === page.id) ? page.id : page.id;
    const os = clip.current.map((o) => ({ ...o, id: uid(), page: target, x: o.x + offset, y: o.y + offset, cover: o.cover ? null : o.cover }));
    clip.current = os;
    addObjs(os);
  };
  const duplicate = () => {
    copy();
    paste();
  };
  const order = (front: boolean) =>
    h.set((st) => {
      const a = st.objs.filter((o) => selected.includes(o.id)),
        rest = st.objs.filter((o) => !selected.includes(o.id));
      return { ...st, objs: front ? [...rest, ...a] : [...a, ...rest] };
    });

  // ---- Find & replace ----
  const runSearch = useCallback(async () => {
    const q = query;
    if (!q) return setMatches([]);
    const out: Match[] = [];
    const needle = matchCase ? q : q.toLowerCase();
    for (const p of s.pages) {
      const runs = await pageRuns(srcRef.current[p.src], p);
      for (const r of runs) {
        const hay = matchCase ? r.str : r.str.toLowerCase();
        let i = hay.indexOf(needle);
        while (i >= 0) {
          out.push({ page: p.id, run: r, start: i, len: q.length, box: subBox(r, i, q.length) });
          i = hay.indexOf(needle, i + Math.max(1, q.length));
        }
      }
    }
    setMatches(out);
    setMi(0);
  }, [query, matchCase, s.pages]);
  useEffect(() => {
    if (!findOpen) return;
    const id = setTimeout(runSearch, 250);
    return () => clearTimeout(id);
  }, [findOpen, runSearch]);
  const gotoMatch = (i: number) => {
    if (!matches.length) return;
    const k = (i + matches.length) % matches.length;
    setMi(k);
    const pi = s.pages.findIndex((p) => p.id === matches[k].page);
    const el = scroller.current?.querySelector<HTMLElement>(`[data-page="${matches[k].page}"]`);
    if (el && scroller.current) {
      const p = s.pages[pi];
      const off = el.offsetTop + (p.rot ? 0 : matches[k].box.y * zoom) - scroller.current.clientHeight / 3;
      scroller.current.scrollTo({ top: off, behavior: "smooth" });
    }
  };
  const replaceMatches = async (list: Match[]) => {
    const os: EdObj[] = [];
    for (const m of list) {
      const p = pageById(m.page);
      if (!p) continue;
      const col = await sampleColors(srcRef.current[p.src], p, m.box);
      const size = Math.round(m.run.size * 10) / 10;
      os.push(fitText({ id: uid(), page: p.id, kind: "text", x: m.box.x, y: m.run.base - size * ASCENT, w: m.box.w, h: size, text: repl, orig: m.run.str.slice(m.start, m.start + m.len), size, font: m.run.font, bold: m.run.bold, italic: m.run.italic, color: col.ink, bg: col.bg, cover: { x: m.box.x - 0.6, y: m.box.y - 0.4, w: m.box.w + 1.2, h: m.box.h + 0.8 } }));
    }
    if (os.length) addObjs(os, false);
    setMatches((ms) => ms.filter((m) => !list.includes(m)));
  };

  // ---- Export ----
  const exportPdf = async (only?: string[], suffix = "edited") => {
    if (!s.pages.length) return;
    setBusy(t.exporting);
    setErr("");
    try {
      const bytes = await buildPdf(sources, s, { ...opts, meta, only });
      download(pdfBlob(bytes), `${baseName(name || "document.pdf")}-${suffix}.pdf`);
      if (!only) {
        setSaved(s);
        setMetaDirty(false);
        clearSession();
      }
    } catch (e) {
      console.error(e);
      setErr(t.failed);
    }
    setBusy("");
  };
  const exportImages = async () => {
    setBusy(t.exporting);
    try {
      const bytes = await buildPdf(sources, s, { ...opts, meta });
      const js = await openPdfjs(bytes);
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      for (let i = 1; i <= js.numPages; i++) {
        const p = await js.getPage(i);
        const vp = p.getViewport({ scale: 2 });
        const cv = document.createElement("canvas");
        cv.width = Math.ceil(vp.width);
        cv.height = Math.ceil(vp.height);
        const cx = cv.getContext("2d")!;
        cx.fillStyle = "#fff";
        cx.fillRect(0, 0, cv.width, cv.height);
        await p.render({ canvasContext: cx, viewport: vp }).promise;
        zip.file(`page-${String(i).padStart(3, "0")}.png`, await canvasBlob(cv, "image/png"));
        cv.width = cv.height = 0;
      }
      js.destroy();
      download(await zip.generateAsync({ type: "blob" }), `${baseName(name || "document.pdf")}-pages.zip`);
    } catch {
      setErr(t.failed);
    }
    setBusy("");
  };
  const print = async () => {
    setBusy(t.exporting);
    try {
      const bytes = await buildPdf(sources, s, { ...opts, meta });
      const url = URL.createObjectURL(pdfBlob(bytes));
      const fr = document.createElement("iframe");
      fr.style.cssText = "position:fixed;width:0;height:0;border:0;inset-inline-end:0;bottom:0";
      fr.src = url;
      document.body.appendChild(fr);
      fr.onload = () => {
        try {
          fr.contentWindow?.focus();
          fr.contentWindow?.print();
        } catch {
          window.open(url);
        }
        setTimeout(() => (fr.remove(), URL.revokeObjectURL(url)), 60000);
      };
    } catch {
      setErr(t.failed);
    }
    setBusy("");
  };

  // ---- Keyboard ----
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    if (!loaded || dialog) return;
    const el = e.target as HTMLElement;
    const typing = el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && k === "f") return (e.preventDefault(), setFindOpen(true), setTimeout(() => root.current?.querySelector<HTMLInputElement>("#pdfed-find")?.focus(), 0));
    if (mod && k === "s") return (e.preventDefault(), exportPdf());
    if (mod && k === "p") return (e.preventDefault(), print());
    if (mod && k === "o") return (e.preventDefault(), fileIn.current?.click());
    if (mod && (k === "=" || k === "+")) return (e.preventDefault(), zoomStep(1));
    if (mod && k === "-") return (e.preventDefault(), zoomStep(-1));
    if (mod && k === "0") return (e.preventDefault(), setFit("width"));
    if (typing) return;
    if (mod && k === "z") return (e.preventDefault(), e.shiftKey ? h.redo() : h.undo(), setSelected([]));
    if (mod && k === "y") return (e.preventDefault(), h.redo(), setSelected([]));
    if (mod && k === "c") return selObjs.length && (e.preventDefault(), copy());
    if (mod && k === "x") return selObjs.length && (e.preventDefault(), copy(), removeObjs(selected));
    if (mod && k === "d") return (e.preventDefault(), duplicate());
    if (mod && k === "a") return (e.preventDefault(), page && setSelected(s.objs.filter((o) => o.page === page.id).map((o) => o.id)));
    if (e.key === "Delete" || e.key === "Backspace") return selected.length && (e.preventDefault(), removeObjs(selected));
    if (e.key === "Escape") {
      if (selected.length) return setSelected([]);
      if (tool !== "select") return setTool("select");
      if (full) return setFull(false);
      return;
    }
    if (e.key === "Enter" && selObjs.length === 1 && selObjs[0].kind === "text") return (e.preventDefault(), setEditing(selObjs[0].id));
    if (e.key.startsWith("Arrow") && selected.length) {
      e.preventDefault();
      const st = e.shiftKey ? 10 : 1;
      const dx = e.key === "ArrowLeft" ? -st : e.key === "ArrowRight" ? st : 0,
        dy = e.key === "ArrowUp" ? -st : e.key === "ArrowDown" ? st : 0;
      return patchObjs(
        selObjs.map((o) => ({ id: o.id, p: { x: o.x + dx, y: o.y + dy } })),
        true,
      );
    }
    if (e.key === "PageDown") return (e.preventDefault(), scrollToPage(Math.min(s.pages.length - 1, current + 1)));
    if (e.key === "PageUp") return (e.preventDefault(), scrollToPage(Math.max(0, current - 1)));
    if (mod || e.altKey) return;
    const map: Record<string, Tool> = { v: "select", e: "edittext", t: "text", h: "hand", p: "pen", i: "highlighter", r: "rect", o: "ellipse", l: "line", a: "arrow", n: "note", k: "link", w: "whiteout", x: "redact", u: "underline", s: "strike", g: "highlight", d: "eraser" };
    if (map[k]) chooseTool(map[k]);
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);
  // Paste images from the system clipboard.
  useEffect(() => {
    if (!loaded) return;
    const f = async (e: ClipboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") return;
      const file = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
      if (file) {
        e.preventDefault();
        const im = await fileToDataUrl(file);
        placeImage(im.src, im.w, im.h);
      } else if (clip.current.length) {
        e.preventDefault();
        paste();
      }
    };
    window.addEventListener("paste", f);
    return () => window.removeEventListener("paste", f);
  });

  // ---- Tool switching ----
  const chooseTool = (x: Tool) => {
    setTool(x);
    if (x === "edittext") setBannerShown(true);
    setEditing(null);
    if (x !== "select") setSelected([]);
  };

  const ctl: Ctl = {
    tool,
    zoom,
    selected,
    editing,
    wordMode,
    select: setSelected,
    create,
    mark,
    editWord,
    begin: h.begin,
    commit: h.commit,
    patch: (p) => patchObjs(p, false),
    remove: removeObjs,
    setEditing,
    scrollBy: (dx, dy) => scroller.current?.scrollBy(dx, dy),
    formValue: (n) => (n in s.form ? s.form[n] : initForm[n]),
    setForm: (n, v) => h.set((st) => ({ ...st, form: { ...st.form, [n]: v } })),
  };

  const needRuns = RUN_TOOLS.includes(tool);
  const matchesBy = useMemo(() => {
    const m = new Map<string, { box: Box; current: boolean }[]>();
    matches.forEach((x, i) => m.set(x.page, [...(m.get(x.page) ?? []), { box: x.box, current: i === mi }]));
    return m;
  }, [matches, mi]);

  // ---- Menus ----
  const kbd = (k: string) => (typeof navigator !== "undefined" && /Mac/.test(navigator.platform) ? k.replace("Ctrl+", "⌘") : k);
  const menus: Menu[] = [
    {
      label: t.menuFile,
      items: [
        { label: t.open, kbd: kbd("Ctrl+O"), onClick: () => fileIn.current?.click() },
        { label: t.newBlank, onClick: newBlank },
        "sep",
        { label: t.exportPdf, kbd: kbd("Ctrl+S"), onClick: () => exportPdf(), disabled: !loaded },
        { label: t.exportOptions, onClick: () => setDialog("export"), disabled: !loaded },
        { label: t.exportImages, onClick: exportImages, disabled: !loaded },
        { label: t.print, kbd: kbd("Ctrl+P"), onClick: print, disabled: !loaded },
        "sep",
        { label: t.docProps, onClick: () => setDialog("props"), disabled: !loaded },
        { label: t.close, onClick: () => (dirty ? setDialog("close") : closeDoc()), disabled: !loaded },
      ],
    },
    {
      label: t.menuEdit,
      items: [
        { label: t.undo, kbd: kbd("Ctrl+Z"), onClick: h.undo, disabled: !h.canUndo },
        { label: t.redo, kbd: kbd("Ctrl+Shift+Z"), onClick: h.redo, disabled: !h.canRedo },
        "sep",
        { label: t.cut, kbd: kbd("Ctrl+X"), onClick: () => (copy(), removeObjs(selected)), disabled: !selected.length },
        { label: t.copy, kbd: kbd("Ctrl+C"), onClick: copy, disabled: !selected.length },
        { label: t.paste, kbd: kbd("Ctrl+V"), onClick: () => paste() },
        { label: t.duplicate, kbd: kbd("Ctrl+D"), onClick: duplicate, disabled: !selected.length },
        { label: t.delete, kbd: "Del", onClick: () => removeObjs(selected), disabled: !selected.length },
        { label: t.selectAll, kbd: kbd("Ctrl+A"), onClick: () => page && setSelected(s.objs.filter((o) => o.page === page.id).map((o) => o.id)) },
        "sep",
        { label: t.findReplace, kbd: kbd("Ctrl+F"), onClick: () => setFindOpen(true) },
        { label: t.clearPageEdits, onClick: () => page && h.set((st) => ({ ...st, objs: st.objs.filter((o) => o.page !== page.id) })), disabled: !page || !editCount.get(page.id) },
      ],
    },
    {
      label: t.menuView,
      items: [
        { label: t.zoomIn, kbd: kbd("Ctrl++"), onClick: () => zoomStep(1) },
        { label: t.zoomOut, kbd: kbd("Ctrl+-"), onClick: () => zoomStep(-1) },
        { label: t.fitWidth, kbd: kbd("Ctrl+0"), onClick: () => setFit("width"), checked: fit === "width" },
        { label: t.fitPage, onClick: () => setFit("page"), checked: fit === "page" },
        { label: t.actualSize, onClick: () => zoomTo(1), checked: !fit && zoom === 1 },
        "sep",
        { label: t.pagesPanel, onClick: toggleLeft, checked: left },
        { label: t.propsPanel, onClick: toggleRight, checked: right },
        { label: full ? t.exitFull : t.fullScreen, onClick: () => setFull(!full) },
      ],
    },
    {
      label: t.menuPage,
      items: [
        { label: t.insertBlank, onClick: insertBlank, disabled: !loaded },
        { label: t.addFromPdf, onClick: () => addIn.current?.click(), disabled: !loaded },
        { label: t.addImagePage, onClick: () => imgPageIn.current?.click(), disabled: !loaded },
        { label: t.duplicatePage, onClick: duplicatePage, disabled: !page },
        "sep",
        { label: t.rotateLeft, onClick: () => rotatePage(-90), disabled: !page },
        { label: t.rotateRight, onClick: () => rotatePage(90), disabled: !page },
        { label: t.moveUp, onClick: () => current > 0 && (movePage(current, current - 1), setCurrent(current - 1)), disabled: current === 0 },
        { label: t.moveDown, onClick: () => current < s.pages.length - 1 && (movePage(current, current + 1), setCurrent(current + 1)), disabled: current >= s.pages.length - 1 },
        { label: t.deletePage, onClick: () => deletePage(), disabled: s.pages.length < 2 },
        "sep",
        { label: t.extractPage, onClick: () => page && exportPdf([page.id], `page-${current + 1}`), disabled: !page },
      ],
    },
    {
      label: t.menuHelp,
      items: [{ label: t.shortcuts, kbd: "?", onClick: () => setDialog("keys") }],
    },
  ];

  const toolList: { k: Tool; icon: React.ReactNode; key: string }[] = [
    { k: "select", icon: <MousePointer />, key: "V" },
    { k: "edittext", icon: <SquarePen />, key: "E" },
    { k: "text", icon: <Type />, key: "T" },
    { k: "highlight", icon: <PenTool />, key: "G" },
    { k: "underline", icon: <Underline />, key: "U" },
    { k: "strike", icon: <Strikethrough />, key: "S" },
    { k: "pen", icon: <PenLine />, key: "P" },
    { k: "highlighter", icon: <Glyph name="highlighter" />, key: "I" },
    { k: "eraser", icon: <Glyph name="eraser" />, key: "D" },
    { k: "hand", icon: <Move />, key: "H" },
    { k: "rect", icon: <Square />, key: "R" },
    { k: "ellipse", icon: <Circle />, key: "O" },
    { k: "line", icon: <Glyph name="line" />, key: "L" },
    { k: "arrow", icon: <ArrowUpRight />, key: "A" },
    { k: "note", icon: <MessageSquarePlus />, key: "N" },
    { k: "link", icon: <Link />, key: "K" },
    { k: "whiteout", icon: <Glyph name="whiteout" />, key: "W" },
    { k: "redact", icon: <EyeOff />, key: "X" },
  ];

  // ---- Empty state ----
  if (!loaded)
    return (
      <div className="space-y-4">
        {offer && (
          <div className="panel flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium text-text-primary">{t.restoreTitle}</p>
              <p className="text-text-secondary" dir="auto">
                {fmt(t.restoreBody, { name: offer.name, time: new Date(offer.savedAt).toLocaleString() })}
              </p>
            </div>
            <Button size="sm" onClick={() => (openBytes(offer.name, offer.sources[0]?.bytes ?? new Uint8Array(), { extra: offer.sources.slice(1), state: offer.state }), setOffer(null))} disabled={!offer.sources.length}>
              {t.restore}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => (clearSession(), setOffer(null))}>
              {t.discard}
            </Button>
          </div>
        )}
        <PdfDrop c={c} hint={t.dropHint} onFiles={(f) => f[0] && pick(f[0])} />
        <div className="flex flex-wrap items-center justify-center gap-2 text-sm text-text-secondary">
          <span>{t.orStart}</span>
          <Button size="sm" variant="secondary" onClick={newBlank}>
            {t.newBlank}
          </Button>
        </div>
        {pw && (
          <form
            className="panel flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              pick(pw.file, pw.value);
            }}
          >
            <p className="flex w-full items-center gap-2 text-sm text-text-secondary">
              <Lock size={15} aria-hidden="true" />
              {t.needPassword}
            </p>
            <div className="min-w-48 flex-1">
              <Input type="password" label={t.password} value={pw.value} onChange={(e) => setPw({ ...pw, value: e.target.value })} autoComplete="off" autoFocus error={pw.wrong ? t.wrongPassword : undefined} />
            </div>
            <Button type="submit" disabled={!pw.value}>
              {t.unlock}
            </Button>
          </form>
        )}
        {busy && (
          <p className="flex items-center gap-2 text-sm text-text-secondary" aria-live="polite">
            <Spinner size="sm" /> {busy}
          </p>
        )}
        <ErrorText msg={err} />
      </div>
    );

  const toolLabel = t[`tool_${tool}`];
  const toolHint = t[`hint_${tool}`];
  return (
    <div
      ref={root}
      className={cn("flex flex-col overflow-hidden border border-border bg-surface-page text-text-primary", full ? "fixed inset-0 z-50" : "relative h-[min(86vh,960px)] min-h-[560px] rounded-2xl shadow-card")}
      onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
      onDrop={(e) => {
        const f = [...e.dataTransfer.files];
        if (!f.length) return;
        e.preventDefault();
        const pdf = f.find((x) => x.type === "application/pdf" || x.name.toLowerCase().endsWith(".pdf"));
        const img = f.find((x) => x.type.startsWith("image/"));
        if (pdf) (confirm(t.dropAppend) ? addPdf(pdf) : (record([pdf]), pick(pdf)));
        else if (img) fileToDataUrl(img).then((im) => placeImage(im.src, im.w, im.h));
      }}
    >
      <input ref={fileIn} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => (record(e.target.files)[0] && pick(e.target.files![0]), (e.target.value = ""))} />
      <input ref={addIn} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => (e.target.files?.[0] && addPdf(e.target.files[0]), (e.target.value = ""))} />
      <input ref={imgIn} type="file" accept="image/*" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) {
          const im = await fileToDataUrl(f);
          placeImage(im.src, im.w, im.h);
        }
      }} />
      <input ref={imgPageIn} type="file" accept="image/*" hidden onChange={(e) => (e.target.files?.[0] && imagePage(e.target.files[0]), (e.target.value = ""))} />

      {/* Title bar */}
      <div className="flex items-center gap-2 border-b border-border bg-surface-card px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold" dir="auto" title={name}>
            {name || t.untitled}
          </p>
        </div>
        <IconButton label={full ? t.exitFull : t.fullScreen} onClick={() => setFull(!full)}>
          {full ? <Minimize aria-hidden="true" /> : <Maximize aria-hidden="true" />}
        </IconButton>
        <Button size="sm" className="gap-1.5" isLoading={!!busy && busy === t.exporting} onClick={() => exportPdf()}>
          <Download size={16} aria-hidden="true" />
          {t.exportPdf}
        </Button>
      </div>

      {banner && bannerShown && (
        <div className="flex items-start gap-3 border-b border-border bg-brand-primary-light px-4 py-2.5 text-sm text-text-primary" role="note">
          <Lightbulb size={18} className="mt-0.5 flex-shrink-0 text-brand-primary" aria-hidden="true" />
          <p className="flex-1">{t.bannerEdit}</p>
          <IconButton size="sm" label={t.dismiss} onClick={() => (setBanner(false), setPref("banner", false))}>
            <Close aria-hidden="true" />
          </IconButton>
        </div>
      )}

      {/* Menu + quick actions */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-border bg-surface-card px-2 py-1">
        <MenuBar label={t.menu} menus={menus} />
        <span className="mx-1 h-6 w-px flex-shrink-0 bg-border" />
        <IconButton size="sm" label={t.undo} disabled={!h.canUndo} onClick={() => (h.undo(), setSelected([]))}>
          <Undo2 aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.redo} disabled={!h.canRedo} onClick={() => (h.redo(), setSelected([]))}>
          <Redo2 aria-hidden="true" />
        </IconButton>
        <span className="mx-1 h-6 w-px flex-shrink-0 bg-border" />
        <IconButton size="sm" label={t.zoomOut} onClick={() => zoomStep(-1)}>
          <ZoomOut aria-hidden="true" />
        </IconButton>
        <Button type="button" variant="ghost" size="sm" className="w-14 flex-shrink-0 rounded-lg px-0 font-normal tabular-nums text-text-primary" title={t.actualSize} onClick={() => zoomTo(1)} dir="ltr">
          {Math.round(zoom * 100)}%
        </Button>
        <IconButton size="sm" label={t.zoomIn} onClick={() => zoomStep(1)}>
          <ZoomIn aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.fitWidth} active={fit === "width"} onClick={() => setFit("width")}>
          <ArrowLeftRight aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.fitPage} active={fit === "page"} onClick={() => setFit("page")}>
          <Maximize2 aria-hidden="true" />
        </IconButton>
        <span className="mx-1 h-6 w-px flex-shrink-0 bg-border" />
        <IconButton size="sm" label={t.findReplace} active={findOpen} onClick={() => setFindOpen(!findOpen)}>
          <Search aria-hidden="true" />
        </IconButton>
        <span className="flex-1" />
        <IconButton size="sm" label={t.pagesPanel} active={left} onClick={toggleLeft}>
          <PanelLeft aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.propsPanel} active={right} onClick={toggleRight}>
          <PanelRight aria-hidden="true" />
        </IconButton>
      </div>

      {/* Tool strip */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-border bg-surface-card px-2 py-1.5">
        <div role="toolbar" aria-label={t.tools} className="flex flex-shrink-0 items-center gap-0.5">
          {toolList.map(({ k, icon, key }, i) => (
            <span key={k} className="contents">
              {(i === 3 || i === 6 || i === 10 || i === 14 || i === 16) && <span className="mx-1 h-6 w-px bg-border" />}
              <IconButton
                label={`${t[`tool_${k}`]} (${key})`}
                active={tool === k}
                onClick={() => chooseTool(k)}
                className={cn("rounded-lg", tool === k ? "bg-text-primary text-surface-card hover:bg-text-primary hover:text-surface-card" : "text-text-secondary")}
              >
                {icon}
              </IconButton>
            </span>
          ))}
          <span className="mx-1 h-6 w-px bg-border" />
          <IconButton size="md" label={t.tool_image} onClick={() => imgIn.current?.click()}>
            <ImagePlus aria-hidden="true" />
          </IconButton>
          <IconButton size="md" label={t.tool_sign} onClick={() => setDialog("sign")}>
            <Signature aria-hidden="true" />
          </IconButton>
        </div>
        <span className="hidden min-w-0 flex-1 truncate ps-2 text-sm text-text-secondary lg:block" aria-live="polite">
          {toolHint ?? toolLabel}
        </span>
        {tool === "edittext" && <Segmented size="sm" label={t.pickBy} value={wordMode} onChange={setWordMode} options={[{ value: "word", label: t.pickWord }, { value: "line", label: t.pickLine }]} />}
      </div>

      {findOpen && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface-section px-3 py-2">
          <input id="pdfed-find" className="field h-9 w-44 flex-1 sm:flex-none" dir="auto" placeholder={t.find} aria-label={t.find} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), gotoMatch(e.shiftKey ? mi - 1 : mi + 1))} />
          <span className="min-w-16 text-xs tabular-nums text-text-secondary" aria-live="polite">
            {query ? (matches.length ? fmt(t.matchOf, { n: mi + 1, total: matches.length }) : t.noMatches) : ""}
          </span>
          <IconButton size="sm" label={t.prevMatch} disabled={!matches.length} onClick={() => gotoMatch(mi - 1)}>
            <ChevronUp aria-hidden="true" />
          </IconButton>
          <IconButton size="sm" label={t.nextMatch} disabled={!matches.length} onClick={() => gotoMatch(mi + 1)}>
            <ChevronDown aria-hidden="true" />
          </IconButton>
          <Check label={t.matchCase} v={matchCase} set={setMatchCase} />
          <input className="field h-9 w-44 flex-1 sm:flex-none" dir="auto" placeholder={t.replaceWith} aria-label={t.replaceWith} value={repl} onChange={(e) => setRepl(e.target.value)} />
          <Button size="sm" variant="secondary" disabled={!matches.length} onClick={() => replaceMatches([matches[mi]])}>
            {t.replace}
          </Button>
          <Button size="sm" variant="secondary" disabled={!matches.length} onClick={() => replaceMatches(matches)}>
            {t.replaceAll}
          </Button>
          <IconButton size="sm" label={t.closeFind} onClick={() => (setFindOpen(false), setMatches([]))}>
            <Close aria-hidden="true" />
          </IconButton>
        </div>
      )}

      {/* Body */}
      <div className="relative flex min-h-0 flex-1">
        {(left || right) && (
          <div
            aria-hidden="true"
            className="absolute inset-0 z-10 bg-black/25 md:hidden"
            onClick={() => {
              setLeft(false);
              setRight(false);
            }}
          />
        )}
        {left && (
          <aside aria-label={t.pagesPanel} className="absolute inset-y-0 start-0 z-20 w-52 border-e border-border bg-surface-card shadow-elevated md:static md:shadow-none">
            <Thumbs t={t} pages={s.pages} sources={sources} current={current} edits={editCount} onPick={(i) => (scrollToPage(i), window.innerWidth < 768 && setLeft(false))} onMove={(a, b) => (movePage(a, b), setCurrent(b))} onRotate={(d) => rotatePage(d)} onDelete={() => deletePage()} onBlank={insertBlank} onAddPdf={() => addIn.current?.click()} />
          </aside>
        )}
        <div ref={scroller} className="min-w-0 flex-1 overflow-auto bg-surface-section [background-image:radial-gradient(rgb(var(--fx-border))_1px,transparent_1px)] [background-size:16px_16px]" onPointerDown={(e) => e.target === e.currentTarget && setSelected([])}>
          <div className="flex min-w-max flex-col items-center gap-6 p-6">
            {s.pages.map((p, i) => (
              <div key={p.id} className="flex flex-col items-center gap-1.5">
                <PageView page={p} src={p.src >= 0 ? sources[p.src] : undefined} objs={objsBy.get(p.id) ?? []} ctl={ctl} needRuns={needRuns} matches={matchesBy.get(p.id) ?? []} widgets={p.src === 0 ? (widgets.get(p.n) ?? []) : []} label={fmt(t.pageN, { n: i + 1 })} />
                <span className="text-[11px] tabular-nums text-text-tertiary">{fmt(t.pageOf, { n: i + 1, total: s.pages.length })}</span>
              </div>
            ))}
          </div>
        </div>
        {right && (
          <aside aria-label={t.propsPanel} className="absolute inset-y-0 end-0 z-20 w-72 overflow-y-auto border-s border-border bg-surface-card shadow-elevated md:static md:shadow-none">
            <Props
              t={t}
              sel={selObjs}
              pages={s.pages}
              tool={tool}
              defaults={defaults}
              setDefaults={setDefaults}
              patch={(p, record = true) => patchObjs(selObjs.map((o) => ({ id: o.id, p })), record)}
              begin={h.begin}
              commit={h.commit}
              remove={() => removeObjs(selected)}
              duplicate={duplicate}
              order={order}
              edit={() => selObjs[0] && setEditing(selObjs[0].id)}
            />
          </aside>
        )}
        {busy && (
          <div className="absolute inset-0 z-30 grid place-items-center bg-surface-page/60" aria-live="polite">
            <p className="flex items-center gap-2 rounded-xl border border-border bg-surface-card px-4 py-3 text-sm shadow-elevated">
              <Spinner size="sm" /> {busy}
            </p>
          </div>
        )}
      </div>

      {/* Status bar */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border bg-surface-card px-3 py-1.5 text-xs text-text-secondary">
        <span className="flex items-center gap-1">
          <IconButton size="sm" label={t.prevPage} disabled={current === 0} onClick={() => scrollToPage(current - 1)}>
            <ChevronUp aria-hidden="true" />
          </IconButton>
          <span className="tabular-nums">{fmt(t.pageOf, { n: current + 1, total: s.pages.length })}</span>
          <IconButton size="sm" label={t.nextPage} disabled={current >= s.pages.length - 1} onClick={() => scrollToPage(current + 1)}>
            <ChevronDown aria-hidden="true" />
          </IconButton>
        </span>
        <span className="tabular-nums">{fmt(t.zoomN, { n: Math.round(zoom * 100) })}</span>
        <span>{toolLabel}</span>
        {selected.length > 0 && <span>{fmt(t.nSelected, { n: selected.length })}</span>}
        <span className="flex-1" />
        <span className={cn(dirty ? "text-text-primary" : "")}>{dirty ? t.unsaved : t.allSaved}</span>
        <span className="flex items-center gap-2">
          <span className="hidden sm:inline">{recovery ? (recoverySaved && dirty ? t.recoverySaved : t.recoveryOn) : t.recoveryOff}</span>
          <Switch
            size="sm"
            checked={recovery}
            aria-label={t.recoveryToggle}
            title={t.recoveryToggle}
            onChange={(v) => {
              setRecovery(v);
              setPref("recovery", v);
              if (!v) clearSession();
            }}
          />
        </span>
      </div>
      <ErrorText msg={err} />

      {dialog === "sign" && (
        <Dialog title={t.tool_sign} onClose={() => setDialog("")} wide>
          <SignaturePad
            t={t}
            c={c}
            onDone={(sg) => {
              setDialog("");
              placeImage(sg.src, sg.w, sg.h, "sign");
            }}
          />
        </Dialog>
      )}
      {dialog === "export" && (
        <Dialog
          title={t.exportOptions}
          onClose={() => setDialog("")}
          footer={
            <>
              <Button variant="ghost" onClick={() => setDialog("")}>
                {t.cancel}
              </Button>
              <Button onClick={() => (setDialog(""), exportPdf())}>{t.exportPdf}</Button>
            </>
          }
        >
          <Check label={t.optFlattenForm} v={opts.flattenForm} set={(v) => setOpts({ ...opts, flattenForm: v })} />
          <Check label={t.optSecureEdits} v={opts.secureEdits} set={(v) => setOpts({ ...opts, secureEdits: v })} />
          <p className="text-xs leading-relaxed text-text-tertiary">{t.optSecureNote}</p>
        </Dialog>
      )}
      {dialog === "props" && (
        <Dialog title={t.docProps} onClose={() => setDialog("")} footer={<Button onClick={() => setDialog("")}>{t.done}</Button>}>
          {(["title", "author", "subject", "keywords"] as const).map((k) => (
            <Input key={k} label={t[`meta_${k}`]} dir="auto" value={meta[k]} onChange={(e) => (setMeta({ ...meta, [k]: e.target.value }), setMetaDirty(true))} />
          ))}
          <p className="text-xs text-text-tertiary">{fmt(t.docInfo, { pages: s.pages.length, files: sources.length })}</p>
        </Dialog>
      )}
      {dialog === "close" && (
        <Dialog
          title={t.closeTitle}
          onClose={() => setDialog("")}
          footer={
            <>
              <Button variant="ghost" onClick={() => setDialog("")}>
                {t.cancel}
              </Button>
              <Button variant="danger" onClick={closeDoc}>
                {t.closeDiscard}
              </Button>
            </>
          }
        >
          <p className="text-sm text-text-secondary">{t.closeBody}</p>
        </Dialog>
      )}
      {dialog === "keys" && (
        <Dialog title={t.shortcuts} onClose={() => setDialog("")} wide>
          <div className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
            {toolList.map((x) => (
              <div key={x.k} className="flex justify-between gap-3">
                <span>{t[`tool_${x.k}`]}</span>
                <kbd className="rounded-sm border border-border px-1.5 text-xs">{x.key}</kbd>
              </div>
            ))}
            {[
              [t.undo, "Ctrl+Z"],
              [t.redo, "Ctrl+Shift+Z"],
              [t.copy, "Ctrl+C"],
              [t.paste, "Ctrl+V"],
              [t.duplicate, "Ctrl+D"],
              [t.delete, "Del"],
              [t.findReplace, "Ctrl+F"],
              [t.exportPdf, "Ctrl+S"],
              [t.print, "Ctrl+P"],
              [t.zoomIn, "Ctrl+ +"],
              [t.zoomOut, "Ctrl+ -"],
              [t.nudge, "← ↑ → ↓"],
              [t.editSelected, "Enter"],
              [t.panTemp, t.middleDrag],
            ].map(([a, b]) => (
              <div key={a} className="flex justify-between gap-3">
                <span>{a}</span>
                <kbd className="rounded-sm border border-border px-1.5 text-xs" dir="ltr">
                  {kbd(b)}
                </kbd>
              </div>
            ))}
          </div>
        </Dialog>
      )}
    </div>
  );
}

