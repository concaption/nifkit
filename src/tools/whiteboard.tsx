"use client";
// Whiteboard: an infinite hand-drawn canvas (Excalidraw, MIT, loaded on first open) with local boards kept in this
// browser's IndexedDB, starter templates, image and PDF annotation, and PNG / SVG / .excalidraw export. Nothing is
// uploaded and there is no collaboration server.
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { Copy, Download, FileImport, Maximize, Minimize, Plus, Trash2, Duplicate, ImagePlus } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/utils";
import { baseName, Check, Chip, ChipGrid, download, ErrorText, fmt, InspectorSection, MoreOptions, type ToolProps } from "./kit";
import { debouncedWriter } from "./_kit-canvas/idb";
import { useSiteDark, useSiteLang } from "./_kit-canvas/site";
import { createBoard, deleteBoard, listBoards, loadBoard, loadLibrary, nextName, pickAppState, saveBoard, saveLibrary, usedFiles, type BoardData, type BoardMeta } from "./_kit-canvas/whiteboard/boards";
import { TEMPLATE_IDS, templateSkeleton, type TemplateId } from "./_kit-canvas/whiteboard/templates";
import { fileToImages } from "./_kit-canvas/whiteboard/annotate";
import type { HostLabels, InitialScene, XApi, XAppState, XElement, XFiles, XLibraryItem } from "./_kit-canvas/whiteboard/host";

type HostMod = typeof import("./_kit-canvas/whiteboard/host");
type HostComp = ComponentType<{
  initial: InitialScene;
  dark: boolean;
  lang: string;
  labels: HostLabels;
  onApi: (api: XApi) => void;
  onChange: (elements: readonly XElement[], appState: XAppState, files: XFiles) => void;
  onLibraryChange: (items: XLibraryItem[]) => void;
}>;

const ASSET_PATHS = ["/data/fonts/excalidraw/", "https://cdn.jsdelivr.net/npm/@excalidraw/excalidraw@0.18.1/dist/prod/"];
const THUMB_EVERY = 8000;
const SCALES = [1, 2, 3, 4] as const;

type Open = { meta: BoardMeta; data: BoardData };

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });
}

function timeAgo(t: Record<string, string>, ms: number, lang: string): string {
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return t.justNow;
  try {
    const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
    if (s < 3600) return rtf.format(-Math.round(s / 60), "minute");
    if (s < 86400) return rtf.format(-Math.round(s / 3600), "hour");
    return rtf.format(-Math.round(s / 86400), "day");
  } catch {
    return new Date(ms).toLocaleDateString();
  }
}

export default function Whiteboard({ t, c }: ToolProps) {
  const dark = useSiteDark();
  const lang = useSiteLang();
  const [mod, setMod] = useState<HostMod | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [boards, setBoards] = useState<BoardMeta[]>([]);
  const [open, setOpen] = useState<Open | null>(null);
  const [library, setLibrary] = useState<XLibraryItem[]>([]);
  const [status, setStatus] = useState<"saved" | "saving" | "failed">("saved");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [template, setTemplate] = useState<TemplateId>("kanban");
  const [confirmDel, setConfirmDel] = useState(false);
  const [fs, setFs] = useState(false);
  // Export options
  const [bg, setBg] = useState(true);
  const [darkExport, setDarkExport] = useState(false);
  const [embed, setEmbed] = useState(false);
  const [onlySel, setOnlySel] = useState(false);
  const [scale, setScale] = useState<number>(2);

  const apiRef = useRef<XApi | null>(null);
  const openRef = useRef<Open | null>(null);
  openRef.current = open;
  const modRef = useRef<HostMod | null>(null);
  modRef.current = mod;
  const lastVersion = useRef(-1);
  const lastBg = useRef("");
  const lastThumb = useRef(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const labels = useMemo<HostLabels>(() => ({ welcome: t.welcome, welcomeHint: t.welcomeHint }), [t.welcome, t.welcomeHint]);
  const tplLabels = t;

  /* ---------------------------------------------------------------- saving */

  const writer = useMemo(
    () =>
      debouncedWriter<{ meta: BoardMeta; data: BoardData; thumb: boolean }>(async ({ meta, data, thumb }) => {
        const m = modRef.current;
        let next = meta;
        const live = data.elements.filter((e) => !e.isDeleted);
        if (m && thumb) {
          lastThumb.current = Date.now();
          if (!live.length) next = { ...meta, thumb: undefined };
          else
            try {
              const blob = await m.exportToBlob({
                elements: live as never,
                appState: { ...data.appState, exportBackground: true, exportWithDarkMode: false } as never,
                files: data.files as never,
                maxWidthOrHeight: 320,
                mimeType: "image/png",
                exportPadding: 12,
              });
              next = { ...meta, thumb: await blobToDataUrl(blob) };
            } catch {
              /* keep the old thumbnail */
            }
        }
        const ok = await saveBoard(next, data);
        setStatus(ok ? "saved" : "failed");
        setBoards((bs) => [next, ...bs.filter((b) => b.id !== next.id)]);
        if (openRef.current?.meta.id === next.id) openRef.current = { ...openRef.current, meta: next };
      }, 700),
    [],
  );

  const flush = useCallback(async () => {
    await writer.flush();
  }, [writer]);

  const onChange = useCallback(
    (elements: readonly XElement[], appState: XAppState, files: XFiles) => {
      const m = modRef.current;
      const o = openRef.current;
      if (!m || !o) return;
      const v = m.getSceneVersion(elements as never);
      const bgc = String(appState.viewBackgroundColor ?? "");
      if (v === lastVersion.current && bgc === lastBg.current) return;
      const first = lastVersion.current === -1;
      lastVersion.current = v;
      lastBg.current = bgc;
      if (first) return; // the initial render of a freshly opened board is not an edit
      const live = elements.filter((e) => !e.isDeleted);
      const meta: BoardMeta = { ...o.meta, updated: Date.now(), count: live.length };
      openRef.current = { ...o, meta };
      setStatus("saving");
      writer.save({ meta, data: { elements: live as XElement[], appState: pickAppState(appState), files: usedFiles(live, files) }, thumb: Date.now() - lastThumb.current > THUMB_EVERY });
    },
    [writer],
  );

  // Save before the page goes away or is hidden.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
      void flush();
    };
  }, [flush]);

  /* ---------------------------------------------------------------- boards */

  const setUrlBoard = (id: string | null) => {
    const u = new URL(window.location.href);
    u.searchParams.delete("template");
    if (id) u.searchParams.set("board", id);
    else u.searchParams.delete("board");
    window.history.replaceState(window.history.state, "", u);
  };

  const openBoard = useCallback(
    async (meta: BoardMeta, data?: BoardData) => {
      await flush();
      const d = data ?? (await loadBoard(meta.id)) ?? { elements: [], appState: {}, files: {} };
      lastVersion.current = -1;
      lastThumb.current = meta.thumb ? Date.now() : 0;
      apiRef.current = null;
      setConfirmDel(false);
      setErr("");
      setName(meta.name);
      setOpen({ meta, data: d });
      setUrlBoard(meta.id);
    },
    [flush],
  );

  const makeTemplateData = useCallback(
    (m: HostMod, id: TemplateId): BoardData => {
      const sk = templateSkeleton(id, tplLabels);
      const elements = sk.length ? (m.convertToExcalidrawElements(sk as never, { regenerateIds: false }) as unknown as XElement[]) : [];
      return { elements, appState: {}, files: {} };
    },
    [tplLabels],
  );

  const newBoard = useCallback(
    async (id: TemplateId, m = modRef.current, taken = boards.map((b) => b.name)) => {
      if (!m) return;
      const base = id === "blank" ? t.boardBase : t[`tpl_${id}`] || t.boardBase;
      const data = makeTemplateData(m, id);
      const meta = await createBoard(nextName(base, taken), data);
      setBoards((bs) => [meta, ...bs]);
      await openBoard(meta, data);
    },
    [boards, makeTemplateData, openBoard, t],
  );

  // First load: the canvas module, the board list and the shared library, then the board to open.
  useEffect(() => {
    let alive = true;
    (window as unknown as { EXCALIDRAW_ASSET_PATH: string[] }).EXCALIDRAW_ASSET_PATH = ASSET_PATHS;
    (async () => {
      try {
        const [m, list, lib] = await Promise.all([import("./_kit-canvas/whiteboard/host"), listBoards(), loadLibrary()]);
        if (!alive) return;
        modRef.current = m;
        setMod(m);
        setLibrary(lib ?? []);
        setBoards(list);
        const q = new URLSearchParams(window.location.search);
        const want = q.get("board");
        const tpl = q.get("template") as TemplateId | null;
        const hit = want ? list.find((b) => b.id === want) : undefined;
        if (hit) await openBoard(hit);
        else if (tpl && TEMPLATE_IDS.includes(tpl)) await newBoard(tpl, m, list.map((b) => b.name));
        else if (list.length) await openBoard(list[0]);
        else await newBoard("blank", m, []);
      } catch (e) {
        if (alive) setLoadErr(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      alive = false;
    };
    // Runs once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rename = async (n: string) => {
    const o = openRef.current;
    const v = n.trim();
    if (!o || !v || v === o.meta.name) return setName(o?.meta.name ?? "");
    const meta = { ...o.meta, name: v.slice(0, 80) };
    openRef.current = { ...o, meta };
    setOpen({ ...o, meta });
    await saveBoard(meta);
    setBoards((bs) => bs.map((b) => (b.id === meta.id ? meta : b)));
  };

  const duplicate = async () => {
    const o = openRef.current;
    const api = apiRef.current;
    if (!o || !api) return;
    await flush();
    const live = api.getSceneElements();
    const data: BoardData = { elements: live.map((e) => ({ ...e })) as XElement[], appState: pickAppState(api.getAppState()), files: usedFiles(live, api.getFiles()) };
    const meta = await createBoard(fmt(t.copyOf, { name: o.meta.name }), data);
    setBoards((bs) => [meta, ...bs]);
    await openBoard(meta, data);
  };

  const remove = async () => {
    const o = openRef.current;
    if (!o) return;
    if (!confirmDel) return setConfirmDel(true);
    await writer.flush();
    await deleteBoard(o.meta.id);
    const rest = boards.filter((b) => b.id !== o.meta.id);
    setBoards(rest);
    setOpen(null);
    if (rest.length) await openBoard(rest[0]);
    else await newBoard("blank", modRef.current, []);
  };

  const onLibraryChange = useCallback((items: XLibraryItem[]) => {
    setLibrary(items);
    void saveLibrary(items);
  }, []);

  /* ---------------------------------------------------------------- import */

  const importFile = async (file: File) => {
    const m = modRef.current;
    if (!m) return;
    setErr("");
    setBusy("import");
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith(".excalidrawlib")) {
        const items = await m.loadLibraryFromBlob(file);
        await apiRef.current?.updateLibrary({ libraryItems: items as unknown as XLibraryItem[], merge: true, openLibraryMenu: true });
        return;
      }
      // A scene file, or a PNG/SVG that carries an embedded scene.
      if (/\.(excalidraw|json|png|svg)$/.test(lower) || file.type === "application/json") {
        try {
          const scene = (await m.loadFromBlob(file, null, null)) as unknown as { elements: XElement[]; appState: XAppState; files: XFiles };
          const live = scene.elements.filter((e) => !e.isDeleted);
          const data: BoardData = { elements: live, appState: pickAppState(scene.appState ?? {}), files: usedFiles(live, scene.files ?? {}) };
          const meta = await createBoard(baseName(file.name) || t.boardBase, data);
          setBoards((bs) => [meta, ...bs]);
          await openBoard(meta, data);
          return;
        } catch {
          if (/\.(excalidraw|json)$/.test(lower)) throw new Error(t.errScene);
          // A plain image: fall through to annotation.
        }
      }
      const imgs = await fileToImages(file, (n, total) => setBusy(fmt(t.renderingPage, { n, total })));
      if (!imgs.length) throw new Error(t.errFormat);
      const files: XFiles = {};
      const sk: Record<string, unknown>[] = [];
      let y = 0;
      imgs.forEach((im, i) => {
        const fid = `f${Date.now().toString(36)}${i}`;
        files[fid] = { id: fid, mimeType: im.mime, dataURL: im.dataURL, created: Date.now() };
        sk.push({ type: "image", id: `img-${fid}`, fileId: fid, x: 0, y, width: im.width, height: im.height, locked: true });
        y += im.height + 40;
      });
      const elements = m.convertToExcalidrawElements(sk as never, { regenerateIds: false }) as unknown as XElement[];
      const data: BoardData = { elements, appState: {}, files };
      const meta = await createBoard(fmt(t.annotateName, { name: baseName(file.name) }), data);
      setBoards((bs) => [meta, ...bs]);
      await openBoard(meta, data);
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : t.errFormat);
    } finally {
      setBusy(null);
    }
  };

  /* ---------------------------------------------------------------- export */

  const exportInput = () => {
    const api = apiRef.current;
    if (!api) return null;
    const appState = api.getAppState();
    let elements = api.getSceneElements();
    if (onlySel) {
      const sel = appState.selectedElementIds ?? {};
      const picked = elements.filter((e) => sel[e.id]);
      if (picked.length) elements = picked;
    }
    if (!elements.length) {
      setErr(t.errEmpty);
      return null;
    }
    setErr("");
    return {
      elements: elements as never,
      appState: { ...appState, exportBackground: bg, exportWithDarkMode: darkExport, exportEmbedScene: embed } as never,
      files: api.getFiles() as never,
      exportPadding: 24,
    };
  };

  const fileBase = () => (openRef.current?.meta.name || t.boardBase).replace(/[\\/:*?"<>|]+/g, "-");

  const pngBlob = async () => {
    const m = modRef.current;
    const inp = exportInput();
    if (!m || !inp) return null;
    return m.exportToBlob({ ...inp, mimeType: "image/png", getDimensions: (w: number, h: number) => ({ width: w * scale, height: h * scale, scale }) });
  };

  const run = async (id: string, fn: () => Promise<void>) => {
    setBusy(id);
    try {
      await fn();
    } catch {
      setErr(t.errExport);
    } finally {
      setBusy(null);
    }
  };

  const exportPng = () =>
    run("png", async () => {
      const b = await pngBlob();
      if (b) download(b, `${fileBase()}.png`);
    });

  const exportSvg = () =>
    run("svg", async () => {
      const m = modRef.current;
      const inp = exportInput();
      if (!m || !inp) return;
      const svg = await m.exportToSvg(inp);
      download(new Blob([svg.outerHTML], { type: "image/svg+xml" }), `${fileBase()}.svg`, "image/svg+xml");
    });

  const exportScene = () =>
    run("scene", async () => {
      const m = modRef.current;
      const api = apiRef.current;
      if (!m || !api) return;
      const json = m.serializeAsJSON(api.getSceneElements() as never, api.getAppState() as never, api.getFiles() as never, "local");
      download(new Blob([json], { type: "application/json" }), `${fileBase()}.excalidraw`, "application/json");
    });

  const copyPng = () =>
    run("copy", async () => {
      if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) throw new Error("clipboard");
      const p = pngBlob().then((b) => {
        if (!b) throw new Error("empty");
        return b;
      });
      await navigator.clipboard.write([new ClipboardItem({ "image/png": p })]);
      setBusy("copied");
      await new Promise((r) => setTimeout(r, 1200));
    });

  /* ---------------------------------------------------------------- fullscreen */

  useEffect(() => {
    const on = () => setFs(document.fullscreenElement === wrapRef.current && !!wrapRef.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  const toggleFs = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void wrapRef.current?.requestFullscreen?.().catch(() => {});
  };
  const canFs = typeof document !== "undefined" && !!document.fullscreenEnabled;

  /* ---------------------------------------------------------------- render */

  const Host = mod?.default as HostComp | undefined;
  const initial = useMemo<InitialScene | null>(() => (open ? { elements: open.data.elements, appState: open.data.appState, files: open.data.files, libraryItems: library } : null), [open?.meta.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const statusText = status === "failed" ? t.saveFailed : status === "saving" ? t.saving : t.savedLocally;

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 basis-48">
          <Input
            aria-label={t.boardName}
            dir="auto"
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            onBlur={(e) => void rename(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            disabled={!open}
          />
        </div>
        <span aria-live="polite" className={cn("text-xs", status === "failed" ? "text-semantic-error" : "text-text-tertiary")}>
          {statusText}
        </span>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()} isLoading={busy === "import"} disabled={!mod}>
            <FileImport size={16} aria-hidden="true" />
            {t.open}
          </Button>
          <Button variant="ghost" size="sm" onClick={copyPng} disabled={!open || !!busy} isLoading={busy === "copy"}>
            <Copy size={16} aria-hidden="true" />
            {busy === "copied" ? c.copied : t.copyImage}
          </Button>
          <Button variant="primary" size="sm" onClick={exportPng} disabled={!open || !!busy} isLoading={busy === "png"}>
            <Download size={16} aria-hidden="true" />
            PNG
          </Button>
          <Button variant="secondary" size="sm" onClick={exportSvg} disabled={!open || !!busy} isLoading={busy === "svg"}>
            SVG
          </Button>
          <Button variant="secondary" size="sm" onClick={exportScene} disabled={!open || !!busy} isLoading={busy === "scene"} title={t.sceneHint}>
            .excalidraw
          </Button>
          {canFs && (
            <IconButton label={fs ? t.exitFullscreen : t.fullscreen} variant="ghost" size="sm" onClick={toggleFs}>
              {fs ? <Minimize size={16} /> : <Maximize size={16} />}
            </IconButton>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          hidden
          accept=".excalidraw,.excalidrawlib,.json,.png,.jpg,.jpeg,.webp,.gif,.svg,.pdf,application/json,image/*,application/pdf"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void importFile(f);
          }}
        />
      </div>

      <MoreOptions c={c} more={t.exportOptions}>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Check label={t.optBackground} v={bg} set={setBg} />
          <Check label={t.optDark} v={darkExport} set={setDarkExport} />
          <Check label={t.optSelection} v={onlySel} set={setOnlySel} />
          <Check label={t.optEmbed} v={embed} set={setEmbed} />
          <div className="w-56">
            <ChipGrid label={t.optScale} showLabel value={scale} onChange={setScale} options={SCALES.map((s) => ({ value: s, label: `${s}x`, dir: "ltr" as const }))} />
          </div>
        </div>
      </MoreOptions>

      {(err || loadErr || (busy && busy.length > 8)) && (
        <div aria-live="polite">
          {busy && busy.length > 8 && <p className="text-sm text-text-secondary">{busy}</p>}
          <ErrorText msg={err || (loadErr ? fmt(t.errLoad, { msg: loadErr }) : "")} />
        </div>
      )}

      <div
        ref={wrapRef}
        dir="ltr"
        className={cn("kit-canvas-wb relative overflow-hidden border border-border bg-surface-card", fs ? "rounded-none" : "rounded-2xl shadow-card")}
        style={{ height: fs ? "100dvh" : "min(78dvh, 820px)", minHeight: 420 }}
      >
        {Host && open && initial ? (
          <Host
            key={open.meta.id}
            initial={initial}
            dark={dark}
            lang={lang}
            labels={labels}
            onApi={(api) => (apiRef.current = api)}
            onChange={onChange}
            onLibraryChange={onLibraryChange}
          />
        ) : (
          <div className="grid h-full place-items-center text-sm text-text-tertiary">
            {loadErr ? null : (
              <span className="inline-flex items-center gap-2">
                <Spinner size="sm" />
                {t.loading}
              </span>
            )}
          </div>
        )}
      </div>

      <section className="panel space-y-4" aria-label={t.yourBoards}>
        <InspectorSection
          label={fmt(t.boardsCount, { n: boards.length })}
          collapsible={false}
          action={
            <span className="inline-flex gap-1">
              <IconButton label={t.duplicate} variant="ghost" size="sm" onClick={() => void duplicate()} disabled={!open}>
                <Duplicate size={16} />
              </IconButton>
              <Button variant={confirmDel ? "danger" : "ghost"} size="sm" onClick={() => void remove()} disabled={!open} onBlur={() => setConfirmDel(false)}>
                <Trash2 size={16} aria-hidden="true" />
                {confirmDel ? t.confirmDelete : t.delete}
              </Button>
            </span>
          }
        >
          <ul className="flex gap-3 overflow-x-auto pb-1" role="list">
            {boards.map((b) => {
              const on = b.id === open?.meta.id;
              return (
                <li key={b.id} className="w-40 shrink-0">
                  <button
                    type="button"
                    onClick={() => !on && void openBoard(b)}
                    aria-current={on ? "true" : undefined}
                    className={cn(
                      "block w-full overflow-hidden rounded-xl border text-start transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                      on ? "border-brand-primary ring-1 ring-brand-primary" : "border-border hover:border-border-hover",
                    )}
                  >
                    <span className="block h-24 bg-white">
                      {b.thumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={b.thumb} alt="" className="h-full w-full object-contain p-1" />
                      ) : (
                        <span className="grid h-full place-items-center text-xs text-neutral-400">{t.emptyThumb}</span>
                      )}
                    </span>
                    <span className="block border-t border-border bg-surface-card px-2 py-1.5">
                      <span dir="auto" className="block truncate text-sm font-medium text-text-primary">
                        {b.name}
                      </span>
                      <span className="block text-xs text-text-tertiary">
                        {fmt(t.itemsAgo, { n: b.count, ago: timeAgo(t, b.updated, lang) })}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </InspectorSection>

        <InspectorSection label={t.newBoard} collapsible={false}>
          <div className="flex flex-wrap items-center gap-2">
            {TEMPLATE_IDS.map((id) => (
              <Chip key={id} active={template === id} onClick={() => setTemplate(id)}>
                {t[`tpl_${id}`]}
              </Chip>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button variant="secondary" size="sm" onClick={() => void newBoard(template)} disabled={!mod}>
              <Plus size={16} aria-hidden="true" />
              {fmt(t.createFrom, { name: t[`tpl_${template}`] })}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => fileRef.current?.click()} disabled={!mod}>
              <ImagePlus size={16} aria-hidden="true" />
              {t.annotate}
            </Button>
          </div>
          <p className="text-xs text-text-tertiary">{t.storageNote}</p>
        </InspectorSection>
      </section>
    </div>
  );
}
