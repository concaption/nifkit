"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Download, FilePlus, FileText, Image as ImageIcon, Play, Star, Trash2, Upload, ZoomIn, ZoomOut } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, ErrorText, Panel, Segmented, download, fmt, formatBytes, type ToolProps } from "./kit";
import { pdfBlob } from "./pdf";
import { ENGINE_BYTES, FORMAT_BYTES, TexEngine, parseLog, type LogIssue } from "./_latex/engine";
import { loadProject, saveProject, type StoredFile } from "./_latex/idb";
import { PdfView } from "./_latex/PdfView";
import { TEMPLATES, type TemplateId } from "./_latex/templates";

type CM = typeof import("./_ed-code-editor/cm");
type View = InstanceType<CM["EditorView"]>;
type State = InstanceType<CM["EditorView"]>["state"];

const TEXT_EXT = /\.(tex|bib|cls|sty|bst|txt|md|csv|dat|def|cfg|clo|ltx|bbx|cbx|lbx)$/i;
const MAX_FILE = 20 * 1024 * 1024;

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

let engineSingleton: TexEngine | null = null;

export default function LatexEditor({ t, c }: ToolProps) {
  const [files, setFiles] = useState<StoredFile[]>(() => TEMPLATES.article.files.map((f) => ({ ...f })));
  const [main, setMain] = useState("main.tex");
  const [active, setActive] = useState("main.tex");
  const [loaded, setLoaded] = useState(false);
  const [phase, setPhase] = useState<"idle" | "engine" | "compile">("idle");
  const [engineProgress, setEngineProgress] = useState(0);
  const [pass, setPass] = useState(0);
  const [engineReady, setEngineReady] = useState(false);
  const [pdf, setPdf] = useState<Uint8Array | null>(null);
  const [log, setLog] = useState("");
  const [issues, setIssues] = useState<LogIssue[]>([]);
  const [lastOk, setLastOk] = useState<boolean | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pane, setPane] = useState<"pdf" | "log">("pdf");
  const [auto, setAuto] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [newName, setNewName] = useState("");
  const [tpl, setTpl] = useState<TemplateId>("article");
  const [elapsed, setElapsed] = useState<number | null>(null);
  const [gen, setGen] = useState(0);
  const dark = useDarkTheme();

  const host = useRef<HTMLDivElement>(null);
  const cmRef = useRef<CM | null>(null);
  const viewRef = useRef<View | null>(null);
  const states = useRef(new Map<string, State>());
  // Paths whose editor state must be rebuilt (file replaced); the effect cleanup must not save them back.
  const stale = useRef(new Set<string>());
  const filesRef = useRef(files);
  filesRef.current = files;
  const activeRef = useRef(active);
  activeRef.current = active;
  const upload = useRef<HTMLInputElement>(null);
  const autoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const compileRef = useRef<() => void>(() => undefined);
  const autoRef = useRef(auto);
  autoRef.current = auto;
  const readyRef = useRef(engineReady);
  readyRef.current = engineReady;

  const activeFile = files.find((f) => f.path === active) ?? files[0];
  const isText = (f?: StoredFile) => !!f && typeof f.data === "string";

  // Restore the project from IndexedDB.
  useEffect(() => {
    loadProject().then((p) => {
      if (p?.files?.length) {
        setFiles(p.files);
        setMain(p.main);
        setActive(p.files.some((f) => f.path === p.active) ? p.active : p.files[0].path);
      }
      setLoaded(true);
    });
  }, []);

  const persist = useCallback((fs: StoredFile[], m: string, a: string) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void saveProject({ files: fs, main: m, active: a, updated: Date.now() }), 400);
  }, []);
  useEffect(() => {
    if (loaded) persist(files, main, active);
  }, [files, main, active, loaded, persist]);

  // Text edits go straight into the file list (no re-render of CodeMirror itself).
  const onDocChange = useCallback((path: string, text: string) => {
    setFiles((fs) => fs.map((f) => (f.path === path ? { ...f, data: text } : f)));
    if (autoRef.current && readyRef.current) {
      if (autoTimer.current) clearTimeout(autoTimer.current);
      autoTimer.current = setTimeout(() => compileRef.current(), 1500);
    }
  }, []);

  const makeState = useCallback(
    async (cm: CM, f: StoredFile) => {
      const { latexLanguage } = await import("./_latex/stex");
      const lang = f.path.endsWith(".tex") || f.path.endsWith(".sty") || f.path.endsWith(".cls") || f.path.endsWith(".bib") ? latexLanguage() : [];
      const path = f.path;
      const listener = (u: { docChanged: boolean; state: State }) => {
        if (u.docChanged) onDocChange(path, u.state.doc.toString());
      };
      const keys = cm.keymap.of([
        {
          key: "Mod-Enter",
          run: () => {
            compileRef.current();
            return true;
          },
        },
        {
          key: "Mod-s",
          run: () => {
            compileRef.current();
            return true;
          },
        },
      ]);
      return cm.createState(typeof f.data === "string" ? f.data : "", lang, { dark, wrap: true, tabSize: 2, useTabs: false }, {}, listener as never, keys);
    },
    [dark, onDocChange],
  );

  // Show the active text file in the single editor view (each file keeps its own undo history).
  useEffect(() => {
    if (!loaded) return;
    let live = true;
    (async () => {
      const cm = cmRef.current ?? (cmRef.current = await import("./_ed-code-editor/cm"));
      if (!live || !host.current) return;
      const f = filesRef.current.find((x) => x.path === active);
      if (!f || typeof f.data !== "string") return;
      if (!viewRef.current) viewRef.current = new cm.EditorView({ parent: host.current });
      const view = viewRef.current;
      let st = states.current.get(active);
      if (!st) {
        st = await makeState(cm, f);
        states.current.set(active, st);
      }
      if (!live) return;
      view.setState(st);
      view.dispatch({ effects: cm.settingsEffects({ dark, wrap: true, tabSize: 2, useTabs: false }) });
    })();
    return () => {
      live = false;
      const v = viewRef.current;
      if (v && !stale.current.has(active)) states.current.set(active, v.state);
      stale.current.clear();
    };
  }, [active, loaded, dark, makeState, gen]);
  useEffect(() => () => viewRef.current?.destroy(), []);

  const gotoLine = (path: string | null, line: number | null) => {
    if (path && files.some((f) => f.path === path) && path !== active) setActive(path);
    if (!line) return;
    setTimeout(() => {
      const v = viewRef.current;
      if (!v) return;
      const ln = v.state.doc.line(Math.max(1, Math.min(v.state.doc.lines, line)));
      v.dispatch({ selection: { anchor: ln.from, head: ln.to }, scrollIntoView: true });
      v.focus();
    }, path && path !== active ? 120 : 0);
  };

  async function compile() {
    if (phase !== "idle") return;
    setErr(null);
    try {
      if (!engineSingleton) engineSingleton = new TexEngine();
      if (!engineSingleton.ready) {
        setPhase("engine");
        await engineSingleton.load(setEngineProgress);
        setEngineReady(true);
      }
      setPhase("compile");
      const t0 = performance.now();
      const res = await engineSingleton.compile(filesRef.current, main, setPass);
      setElapsed(Math.round(performance.now() - t0));
      setLog(res.log);
      const iss = parseLog(res.log);
      setIssues(iss);
      setLastOk(res.ok);
      if (res.ok && res.pdf) setPdf(res.pdf);
      else setPane("log");
      if (!engineSingleton.ready) setEngineReady(false);
    } catch (e) {
      setErr(fmt(t.engineError, { msg: e instanceof Error ? e.message : String(e) }));
      engineSingleton?.terminate();
      engineSingleton = null;
      setEngineReady(false);
    } finally {
      setPhase("idle");
      setPass(0);
    }
  }
  compileRef.current = () => void compile();

  function addFile() {
    const name = newName.trim().replace(/^\/+/, "");
    if (!name || files.some((f) => f.path === name)) return;
    const path = /\.[a-z0-9]+$/i.test(name) ? name : name + ".tex";
    setFiles((fs) => [...fs, { path, data: path.endsWith(".bib") ? "" : "% " + path + "\n" }]);
    setActive(path);
    setNewName("");
  }

  async function onUpload(list: FileList | null) {
    if (!list) return;
    const added: StoredFile[] = [];
    for (const file of Array.from(list)) {
      if (file.size > MAX_FILE) continue;
      const path = file.name.replace(/[^\w.\-]/g, "_");
      if (TEXT_EXT.test(path)) added.push({ path, data: await file.text() });
      else added.push({ path, data: new Uint8Array(await file.arrayBuffer()) });
    }
    if (!added.length) return;
    setFiles((fs) => [...fs.filter((f) => !added.some((a) => a.path === f.path)), ...added]);
    for (const a of added) {
      states.current.delete(a.path);
      stale.current.add(a.path);
    }
    setGen((g) => g + 1);
    const firstText = added.find((a) => typeof a.data === "string");
    if (firstText) setActive(firstText.path);
  }

  function remove(path: string) {
    if (files.length <= 1 || path === main) return;
    states.current.delete(path);
    setFiles((fs) => fs.filter((f) => f.path !== path));
    if (active === path) setActive(main);
  }

  function useTemplate() {
    if (!confirm(t.replaceConfirm)) return;
    const fs = TEMPLATES[tpl].files.map((f) => ({ ...f }));
    states.current.clear();
    viewRef.current?.destroy();
    viewRef.current = null;
    if (host.current) host.current.replaceChildren();
    setFiles(fs);
    setMain("main.tex");
    setActive("main.tex");
    setPdf(null);
    setLog("");
    setIssues([]);
    setGen((g) => g + 1);
  }

  async function downloadZip() {
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    for (const f of filesRef.current) zip.file(f.path, f.data);
    if (pdf) zip.file(main.replace(/\.tex$/, ".pdf"), pdf);
    download(await zip.generateAsync({ type: "blob" }), "latex-project.zip", "application/zip");
  }

  const errors = issues.filter((i) => i.kind === "error");
  const warnings = issues.filter((i) => i.kind === "warning");
  const busyLabel = phase === "engine" ? fmt(t.downloadingEngine, { pct: Math.round(engineProgress * 100) }) : phase === "compile" ? (pass > 1 ? fmt(t.compilingPass, { n: pass }) : t.compiling) : "";
  const imgUrl = useMemo(() => {
    if (!activeFile || typeof activeFile.data === "string" || !/\.(png|jpe?g|gif|svg|webp)$/i.test(activeFile.path)) return null;
    return URL.createObjectURL(new Blob([activeFile.data as BlobPart], { type: activeFile.path.endsWith(".svg") ? "image/svg+xml" : "image/" + activeFile.path.split(".").pop()!.replace("jpg", "jpeg") }));
  }, [activeFile]);
  useEffect(() => () => void (imgUrl && URL.revokeObjectURL(imgUrl)), [imgUrl]);

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-3">
        <Button type="button" variant="primary" className="gap-1.5" isLoading={phase !== "idle"} onClick={() => void compile()}>
          <Play size={15} aria-hidden="true" />
          {t.compile}
        </Button>
        <Check label={t.autoCompile} v={auto} set={setAuto} />
        <Button type="button" variant="secondary" className="gap-1.5" disabled={!pdf} onClick={() => pdf && download(pdfBlob(pdf), main.replace(/\.tex$/, "") + ".pdf", "application/pdf")}>
          <Download size={15} aria-hidden="true" />
          PDF
        </Button>
        <Button type="button" variant="secondary" className="gap-1.5" onClick={() => void downloadZip()}>
          <Download size={15} aria-hidden="true" />
          {t.zip}
        </Button>
        <div className="ms-auto flex flex-wrap items-end gap-2">
          <Select label={t.template} value={tpl} onChange={(v) => setTpl(v as TemplateId)} containerClassName="w-44" options={(Object.keys(TEMPLATES) as TemplateId[]).map((k) => ({ value: k, label: t["tpl_" + k] ?? k }))} />
          <Button type="button" variant="ghost" onClick={useTemplate}>
            {t.useTemplate}
          </Button>
        </div>
      </div>

      {!engineReady && phase === "idle" && <p className="text-xs text-text-tertiary">{fmt(t.engineNote, { engine: formatBytes(ENGINE_BYTES), format: formatBytes(FORMAT_BYTES) })}</p>}
      {busyLabel && (
        <p className="text-sm text-text-secondary" aria-live="polite">
          {busyLabel}
        </p>
      )}
      <ErrorText msg={err} />

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label={t.files}>
            {files.map((f) => (
              <span key={f.path} className={cn("inline-flex items-center rounded-lg border text-sm", f.path === active ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border text-text-secondary")}>
                <button type="button" role="tab" aria-selected={f.path === active} onClick={() => setActive(f.path)} className="inline-flex items-center gap-1.5 py-1 ps-2 pe-1" dir="ltr">
                  {typeof f.data === "string" ? <FileText size={14} aria-hidden="true" /> : <ImageIcon size={14} aria-hidden="true" />}
                  {f.path}
                  {f.path === main && <Star size={12} aria-label={t.mainFile} />}
                </button>
                {f.path !== main && (
                  <IconButton label={fmt(t.removeFile, { name: f.path })} size="sm" variant="ghost" onClick={() => remove(f.path)}>
                    <Trash2 size={13} aria-hidden="true" />
                  </IconButton>
                )}
              </span>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-40">
              <Input aria-label={t.newFileName} placeholder="chapter1.tex" value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addFile()} dir="ltr" />
            </div>
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={addFile} disabled={!newName.trim()}>
              <FilePlus size={15} aria-hidden="true" />
              {t.newFile}
            </Button>
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => upload.current?.click()}>
              <Upload size={15} aria-hidden="true" />
              {t.upload}
            </Button>
            <input ref={upload} type="file" multiple hidden onChange={(e) => (void onUpload(e.target.files), (e.target.value = ""))} />
            {isText(activeFile) && activeFile.path.endsWith(".tex") && activeFile.path !== main && (
              <Button type="button" size="sm" variant="ghost" onClick={() => setMain(activeFile.path)}>
                {t.setMain}
              </Button>
            )}
          </div>
          <div className="h-[60vh] min-h-80 overflow-hidden rounded-2xl border border-border bg-surface-card" dir="ltr">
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
          <p className="text-xs text-text-tertiary">{t.editorHint}</p>
        </div>

        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented
              label={t.output}
              value={pane}
              onChange={setPane}
              options={[
                { value: "pdf", label: "PDF" },
                { value: "log", label: fmt(t.logTab, { e: errors.length, w: warnings.length }) },
              ]}
            />
            {pane === "pdf" && (
              <div className="flex items-center gap-1">
                <IconButton label={t.zoomOut} size="sm" variant="secondary" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}>
                  <ZoomOut size={15} aria-hidden="true" />
                </IconButton>
                <span className="w-12 text-center text-xs tabular-nums text-text-secondary">{Math.round(zoom * 100)}%</span>
                <IconButton label={t.zoomIn} size="sm" variant="secondary" onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}>
                  <ZoomIn size={15} aria-hidden="true" />
                </IconButton>
              </div>
            )}
          </div>
          {lastOk !== null && (
            <p className={cn("text-xs", lastOk ? "text-semantic-success" : "text-semantic-error")} aria-live="polite">
              {lastOk ? fmt(t.compiledIn, { s: ((elapsed ?? 0) / 1000).toFixed(1) }) : t.compileFailed}
            </p>
          )}
          <div className={cn("h-[60vh] min-h-80 overflow-hidden rounded-2xl border border-border bg-surface-section", pane !== "pdf" && "hidden")}>
            {pdf ? <PdfView bytes={pdf} label={t.pdfPreview} zoom={zoom} /> : <p className="p-6 text-sm text-text-tertiary">{t.noPdf}</p>}
          </div>
          {pane === "log" && (
            <Panel className="h-[60vh] min-h-80 space-y-3 overflow-auto">
              {issues.length === 0 && <p className="text-sm text-text-tertiary">{log ? t.noIssues : t.noLog}</p>}
              <ul className="space-y-1.5">
                {issues
                  .filter((i) => i.kind !== "badbox")
                  .map((i, n) => (
                    <li key={n}>
                      <button type="button" onClick={() => gotoLine(i.file && files.some((f) => f.path === i.file) ? i.file : main, i.line)} className="w-full rounded-lg border border-border px-3 py-2 text-start text-sm hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none">
                        <span className={cn("me-2 font-medium", i.kind === "error" ? "text-semantic-error" : "text-semantic-warning")}>{i.kind === "error" ? t.error : t.warning}</span>
                        {i.line != null && <span className="me-2 font-mono text-xs text-text-tertiary" dir="ltr">{fmt(t.lineN, { n: i.line })}</span>}
                        <span className="text-text-primary" dir="ltr">
                          {i.message}
                        </span>
                      </button>
                    </li>
                  ))}
              </ul>
              {log && (
                <details>
                  <summary className="cursor-pointer text-sm text-text-secondary">{t.rawLog}</summary>
                  <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-surface-section p-2 font-mono text-xs text-text-secondary" dir="ltr">
                    {log}
                  </pre>
                </details>
              )}
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
