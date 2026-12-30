"use client";
// Shared building blocks for every tool. Built on FoxReach's components (src/components/ui)
// and icons (@/components/icons). Prefer these over hand-rolled markup so all tools match.
import { currentTool, track } from "@/lib/analytics";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AlertCircle, Check as CheckIcon, ChevronDown, Copy, Download, File as FileIcon, Sparkles, Upload, Wand2 } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Segmented as FxSegmented } from "@/components/ui/Segmented";
import { StatCard } from "@/components/ui/StatCard";
import { cn } from "@/lib/utils";
import { accepts, getCopy, recordFiles, restorableFiles, useRecentFiles } from "@/lib/recent-files";
import { saveBlob } from "@/lib/save-file";
import { getPrefs } from "@/lib/prefs";
import { play } from "@/lib/ui-sound";
import { repairJson } from "./kit-json";

// Shared parts added by the UI consistency pass (2026-12-06). Split out to keep this file readable; import them
// from "./kit" (or "../kit") like everything else.
export { Chip, ChipGroup, chipClass, type ChipProps, type ChipOption, type ChipGroupProps, type ChipSize } from "./kit-chips";
export { DataTable, KeyValue, ResultHero, ProgressBar, MiniStats, ScoreStrip, type DataColumn, type DataTableProps, type KeyValueItem } from "./kit-data";
export { EmptyState, SettingsCard, SettingsGroup, Disclosure, ColorField, normalizeHex, cssColorToHex, Stage, STAGE_CHECKER, type ColorFieldProps } from "./kit-layout";
export { useUrlState, type UrlField, type UrlStateOptions } from "./kit-url";
export { usePresets, Presets, PresetCards, type Preset, type PresetBindings, type PresetsCtl, type UsePresetsOptions } from "./kit-presets";
// Inspector/editor parts (design-kit, 2026-12-06). See design-system/README.md "Inspector kit".
export { ValueSlider, type ValueSliderProps } from "@/components/ui/ValueSlider";
export { ChipGrid, InspectorSection, InspectorAction, InspectorHint, EditorLayout, CanvasToolbar, ToolbarButton, ToolbarDivider, PairedNumber, SwatchRow, HexField, PresetGallery, AngleDial, thumbnail, useIsPhone, type ChipGridOption, type GalleryItem } from "./kit-inspector";
export { useUndo, modKey, type UndoCtl, type UndoOptions } from "./kit-undo";
export { ExportPanel, ColoursFromPhoto, type ExportFormat, type ExportCode } from "./kit-export";
export { HeaderActions, HeaderButton, Hint, useShortcuts, openHelp, type Shortcut } from "./kit-chrome";

export type Common = Record<string, string>;
export type ToolProps = { t: Record<string, string>; c: Common };

/** Fill {name} placeholders. */
export function fmt(s: string | undefined, vars: Record<string, string | number>) {
  return (s ?? "").replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));
}

/**
 * Pick the plural form of a counted string and fill it: `fmtCount(t, "summary", 3, { size })`. Looks up
 * `<key>_<category>` (CLDR category for the page language: zero, one, two, few, many, other), then `<key>_other`,
 * then `<key>` itself, so a string without plural keys keeps working. `{n}` is filled with the count, formatted for
 * the page locale unless `vars.n` is given.
 */
export function fmtCount(t: Record<string, string | undefined>, key: string, n: number, vars: Record<string, string | number> = {}) {
  const lang = typeof document !== "undefined" ? document.documentElement.lang || "en" : "en";
  let cat: string = "other";
  try {
    cat = new Intl.PluralRules(lang).select(n);
  } catch {}
  const s = t[`${key}_${cat}`] ?? t[`${key}_other`] ?? t[key];
  return fmt(s, { n: n.toLocaleString(lang), ...vars });
}

/** "1 file", "3 files" (common.filesCount_*), plural-aware. */
export function fileCount(c: Common, n: number) {
  return fmtCount(c, "filesCount", n);
}

/** A file size rendered as an isolated left-to-right run (`<bdi dir="ltr">`), so it reads "107 KB" in ar/ur. */
export function Bytes({ n, className }: { n: number; className?: string }) {
  return (
    <bdi dir="ltr" className={className}>
      {formatBytes(n).replace(/[\u2066\u2069]/g, "")}
    </bdi>
  );
}

/**
 * "107 KB". On RTL pages (ar, ur) the result is wrapped in Unicode isolates (U+2066 ... U+2069) so it still
 * reads "107 KB" inside right-to-left text, including inside fmt() sentences. LTR output is plain.
 */
export function formatBytes(n: number) {
  let out: string;
  if (n < 1024) out = `${n} B`;
  else {
    const u = ["KB", "MB", "GB"];
    let i = -1;
    do {
      n /= 1024;
      i++;
    } while (n >= 1024 && i < u.length - 1);
    out = `${n.toFixed(n < 10 ? 1 : 0)} ${u[i]}`;
  }
  return isRtlPage() ? `\u2066${out}\u2069` : out;
}

function isRtlPage() {
  return typeof document !== "undefined" && document.documentElement.dir === "rtl";
}

/**
 * Save a tool result. Goes through saveBlob() (src/lib/save-file.tsx), so the Settings > Downloads choices (ask where
 * to save, file name pattern) apply to every tool that uses this helper. Fire and forget; a cancelled save dialog
 * simply does nothing. Call saveBlob() directly to learn whether the file was saved.
 */
export function download(data: Blob | string, filename: string, type = "text/plain;charset=utf-8"): void {
  const blob = typeof data === "string" ? new Blob([data], { type }) : data;
  const tool = currentTool();
  saveBlob(blob, filename, tool)
    .then((saved) => {
      // Only the tool and the file extension: never the name or contents.
      if (saved) play("done");
      if (saved) track("Result Downloaded", { tool, format: /\.([a-z0-9]{1,8})$/i.exec(filename)?.[1]?.toLowerCase() });
    })
    .catch(() => {});
}

export function baseName(name: string) {
  return name.replace(/\.[^.]+$/, "");
}

export async function copyText(text: string) {
  track("Result Copied", { tool: currentTool() });
  play("copy");
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
}

/** Copy button. `className` is kept for old call sites; size "sm" for pane headers; `label` replaces "Copy". */
export function CopyButton({ text, c, className, size = "sm", variant = "secondary", label }: { text: string; c: Common; className?: string; size?: "sm" | "md"; variant?: "secondary" | "primary" | "ghost"; label?: ReactNode }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button"
      size={size}
      variant={variant}
      disabled={!text}
      className={cn("gap-1.5", className?.includes("btn") ? undefined : className)}
      onClick={async () => {
        await copyText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? <CheckIcon size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
      {done ? c.copied : (label ?? c.copy)}
    </Button>
  );
}

/** Download button for text or a Blob. */
export function DownloadButton({ data, filename, type, c, label, size = "sm", variant = "secondary", disabled }: { data: Blob | string | null | undefined; filename: string; type?: string; c: Common; label?: string; size?: "sm" | "md"; variant?: "secondary" | "primary"; disabled?: boolean }) {
  return (
    <Button type="button" size={size} variant={variant} className="gap-1.5" disabled={disabled || !data} onClick={() => data && download(data, filename, type)}>
      <Download size={15} aria-hidden="true" />
      {label ?? c.download}
    </Button>
  );
}

/** Short labels for an `accept` list: ".pdf" -> "PDF", "image/*" -> "Images". At most 6, then "+N". */
function formatChips(accept: string | undefined, c: Common) {
  if (!accept) return [];
  const out: string[] = [];
  for (const raw of accept.split(",")) {
    const a = raw.trim().toLowerCase();
    if (!a) continue;
    let label = "";
    if (a === "image/*") label = c.fmtImages;
    else if (a === "video/*") label = c.fmtVideo;
    else if (a === "audio/*") label = c.fmtAudio;
    else if (a.startsWith(".")) label = a.slice(1).toUpperCase();
    else if (a.includes("/") && !a.endsWith("*")) label = a.split("/")[1].replace(/^x-/, "").replace(/\+.*$/, "").toUpperCase();
    if (label === "JPEG") label = "JPG";
    if (label === "PLAIN") label = "TXT";
    if (label === "WEBP") label = "WebP";
    if (label && label.length <= 12 && !out.includes(label)) out.push(label);
  }
  return out.length > 6 ? [...out.slice(0, 6), `+${out.length - 6}`] : out;
}

// Only the first drop zone on a page listens for pasted files.
let pasteOwner: symbol | null = null;

/**
 * The file picker every file tool starts with. Click, drop or paste (Ctrl/Cmd+V) files. Shows which formats are
 * accepted, an optional "Try a sample" button (`sample` returns the files to load) or any other action (`action`, e.g.
 * a custom sample menu; clicks inside it do not open the file picker), and chips to reopen files saved from earlier
 * visits (Settings > Keep copies).
 */
export function FileDrop({
  accept,
  multiple,
  onFiles,
  c,
  hint,
  compact,
  sample,
  sampleLabel,
  action,
  variant = "zone",
  title,
  buttonLabel,
}: {
  accept?: string;
  multiple?: boolean;
  onFiles: (f: File[]) => void;
  c: Common;
  hint?: string;
  compact?: boolean;
  /** Makes or loads example files. Shows a "Try a sample" button inside the zone. */
  sample?: () => File[] | Promise<File[]>;
  sampleLabel?: string;
  /** Extra controls inside the zone, under the sample button (a custom sample action, a "paste text" link). */
  action?: ReactNode;
  /**
   * "zone" (default): the dashed drop box. "surface": the empty-canvas look for editors (a dotted-grid area that fills
   * its parent, one big sentence, one primary pill button, "Try a sample" as a quiet link), meant for the canvas side
   * of an EditorLayout so the inspector stays usable before a file is chosen.
   */
  variant?: "zone" | "surface";
  /** Surface only: the big sentence ("Drop a photo to compress"). Default `c.dropFile` / `c.dropFiles`. */
  title?: string;
  /** Surface only: the pill label. Default `c.chooseFile`. */
  buttonLabel?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tool, setTool] = useState("");
  useEffect(() => setTool(/^\/[a-z]{2,3}\/([a-z0-9-]+)\/$/.exec(location.pathname)?.[1] ?? ""), []);
  const take = useCallback(
    (list: FileList | File[] | null) => {
      if (!list?.length) return;
      const files = Array.from(list);
      const chosen = multiple ? files : files.slice(0, 1);
      play("drop");
      onFiles(chosen);
      recordFiles(chosen, tool).catch(() => {});
    },
    [onFiles, tool, multiple],
  );
  // Paste files from the clipboard (screenshots, copied files), unless the user is typing in a field.
  useEffect(() => {
    const me = Symbol();
    if (pasteOwner) return;
    pasteOwner = me;
    const onPaste = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, [contenteditable=true]")) return;
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length) {
        e.preventDefault();
        take(files);
      }
    };
    document.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("paste", onPaste);
      if (pasteOwner === me) pasteOwner = null;
    };
  }, [take]);
  // Saved copies of files opened in this tool before (only when "keep copies" is on in Settings).
  const recent = useRecentFiles()
    .filter((r) => r.stored && r.tool === tool && accepts(accept, r))
    .slice(0, 4);
  const reopen = useCallback(
    (id: string) =>
      getCopy(id).then((f) => {
        if (f) onFiles([f]);
      }),
    [onFiles],
  );
  const reopened = useRef(false);
  // A home-page link (/<locale>/<tool>/?reopen=<id>) opens that saved file once, in the first drop zone on the page.
  useEffect(() => {
    if (!tool || reopenTaken) return;
    const params = new URLSearchParams(location.search);
    const id = params.get("reopen");
    if (!id) return;
    reopenTaken = true;
    reopened.current = true;
    params.delete("reopen");
    history.replaceState(null, "", location.pathname + (params.size ? `?${params}` : "") + location.hash);
    reopen(id);
  }, [tool, reopen]);
  // Settings > "Remember my inputs after reload": after a reload, the first drop zone reopens the files it had.
  useEffect(() => {
    if (!tool || reopened.current || restoreTaken.has(location.pathname) || !getPrefs().restoreInputs) return;
    restoreTaken.add(location.pathname);
    restorableFiles(tool, accept)
      .then((files) => {
        if (files.length) onFiles(multiple ? files : files.slice(0, 1));
      })
      .catch(() => {});
    // Once per page load; later prop changes must not restore again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool]);
  async function loadSample(e: React.MouseEvent) {
    e.stopPropagation();
    if (!sample || busy) return;
    setBusy(true);
    try {
      const files = await sample();
      if (files.length) onFiles(multiple ? files : files.slice(0, 1));
    } finally {
      setBusy(false);
    }
  }
  const chips = compact ? [] : formatChips(accept, c);
  const fileInput = (
    <input
      ref={input}
      type="file"
      hidden
      accept={accept}
      multiple={multiple}
      onChange={(e) => {
        take(e.target.files);
        e.target.value = "";
      }}
    />
  );
  if (variant === "surface")
    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer.files);
        }}
        className={cn(
          "flex h-full min-h-56 w-full flex-col items-center justify-center gap-3 rounded-2xl px-6 py-10 text-center transition-[background-color,box-shadow] duration-150",
          over && "bg-brand-primary-light/50 shadow-[inset_0_0_0_2px_rgb(var(--fx-brand-primary))]",
        )}
        style={{ backgroundImage: "radial-gradient(rgb(var(--fx-text-primary) / 0.09) 1px, transparent 1.2px)", backgroundSize: "16px 16px" }}
      >
        <p className="max-w-md text-balance text-xl font-semibold tracking-tight text-text-primary sm:text-2xl">{title ?? (multiple ? c.dropFiles : c.dropFile)}</p>
        <p className="max-w-sm text-sm text-text-tertiary">{hint ?? c.stays ?? c.orBrowse}</p>
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="mt-2 inline-flex h-11 items-center gap-2 rounded-full bg-text-primary px-6 text-[15px] font-medium text-surface-card shadow-card transition-[transform,opacity] hover:opacity-90 focus-visible:shadow-focus focus-visible:outline-none active:scale-[0.98] touch:h-12"
        >
          <Upload size={16} aria-hidden="true" />
          {buttonLabel ?? c.chooseFile ?? c.openFile}
        </button>
        {chips.length > 0 && (
          <span className="flex max-w-md flex-wrap justify-center gap-1" dir="ltr">
            {chips.map((f) => (
              <span key={f} className="rounded-md px-1 text-[11px] font-medium tracking-wide text-text-muted">
                {f}
              </span>
            ))}
          </span>
        )}
        {sample && (
          <button type="button" onClick={loadSample} disabled={busy} className="rounded-md px-2 py-1 text-[13px] text-text-tertiary underline-offset-4 transition-colors hover:text-text-primary hover:underline focus-visible:shadow-focus focus-visible:outline-none disabled:opacity-60 touch:min-h-11">
            {sampleLabel ?? c.trySample}
          </button>
        )}
        {action && <div className="flex flex-wrap items-center justify-center gap-2">{action}</div>}
        {recent.length > 0 && (
          <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5">
            <span className="me-0.5 text-xs text-text-tertiary">{c.recentFiles}</span>
            {recent.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => reopen(r.id)}
                title={r.name}
                className="inline-flex max-w-[200px] items-center gap-1.5 rounded-lg border border-border bg-surface-card px-2 py-1 text-xs font-medium text-text-primary shadow-xs hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none"
              >
                <span className="truncate" dir="auto">{r.name}</span>
              </button>
            ))}
          </div>
        )}
        {fileInput}
      </div>
    );
  return (
    <>
    <div
      role="button"
      tabIndex={0}
      // Named explicitly so the sample button inside is not read as part of the zone's name.
      aria-label={[multiple ? c.dropFiles : c.dropFile, typeof hint === "string" ? hint : c.orBrowse].join(". ")}
      onClick={() => input.current?.click()}
      onKeyDown={(e) => e.target === e.currentTarget && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), input.current?.click())}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files);
      }}
      className={cn(
        "file-drop group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed text-center transition-[background-color,border-color,box-shadow] duration-150 focus-visible:shadow-focus focus-visible:outline-none",
        compact ? "px-4 py-5" : "px-6 py-10 sm:py-14",
        over ? "border-brand-primary bg-brand-primary-light/60" : "border-border bg-surface-card hover:border-brand-primary/50 hover:bg-brand-primary-light/25",
      )}
    >
      <span
        className={cn(
          "grid place-items-center rounded-2xl bg-brand-primary-light text-brand-primary transition-transform duration-200 group-hover:-translate-y-0.5",
          compact ? "h-9 w-9" : "h-12 w-12",
          over && "-translate-y-0.5",
        )}
      >
        <Upload size={compact ? 18 : 22} aria-hidden="true" />
      </span>
      <span className={cn("font-semibold text-text-primary", compact ? "text-sm" : "text-[15px]")}>{multiple ? c.dropFiles : c.dropFile}</span>
      <span className="text-xs text-text-tertiary">{hint ?? c.orBrowse}</span>
      {chips.length > 0 && (
        <span className="mt-1 flex max-w-md flex-wrap justify-center gap-1" dir="ltr">
          {chips.map((f) => (
            <span key={f} className="rounded-md border border-border bg-surface-section px-1.5 py-0.5 text-[12px] font-medium tracking-wide text-text-secondary">
              {f}
            </span>
          ))}
        </span>
      )}
      {sample && (
        <button
          type="button"
          onClick={loadSample}
          disabled={busy}
          className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-brand-primary transition-colors hover:bg-brand-primary-light focus-visible:shadow-focus focus-visible:outline-none disabled:opacity-60 touch:min-h-11"
        >
          <Sparkles size={14} aria-hidden="true" />
          {sampleLabel ?? c.trySample}
        </button>
      )}
      {action && (
        // Clicks and keys inside the slot belong to its own controls, not to the drop zone.
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          {action}
        </div>
      )}
      {fileInput}
    </div>
    {recent.length > 0 && (
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="me-0.5 text-xs text-text-tertiary">{c.recentFiles}</span>
        {recent.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => reopen(r.id)}
            title={r.name}
            className="inline-flex max-w-[220px] items-center gap-1.5 rounded-lg border border-border bg-surface-card py-1 pe-2 ps-1 text-xs font-medium text-text-primary shadow-xs transition-colors hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none"
          >
            {r.thumb ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={r.thumb} alt="" className="h-5 w-5 shrink-0 rounded object-cover" />
            ) : (
              <FileIcon size={14} aria-hidden="true" className="ms-0.5 shrink-0 text-text-secondary" />
            )}
            <span className="truncate" dir="auto">{r.name}</span>
          </button>
        ))}
      </div>
    )}
    </>
  );
}
let reopenTaken = false;
// Pages whose first drop zone already ran the after-reload restore (once per page per load).
const restoreTaken = new Set<string>();

/** The tool slug of the current page ("" outside a tool page). */
function toolSlug() {
  return /^\/[a-z]{2,3}\/([a-z0-9-]+)\/$/.exec(location.pathname)?.[1] ?? "";
}

/**
 * Recent files for tools that keep their own `<input type="file">` (an editor's Open button, a text pane's "Open
 * file") instead of FileDrop. Call the returned function with the picked files: they are recorded like FileDrop's, so
 * they show on the home page and in Settings. With `restore`, the tool also gets, once per page load, the file a
 * home-page `?reopen=` link points to, or (Settings > Remember my inputs) the files it had open before a reload.
 * Use it only for the tool's main input, not for a logo or cover picked beside it. Returns the files as an array.
 */
export function useRecordFiles({ accept, multiple = false, restore }: { accept?: string; multiple?: boolean; restore?: (files: File[]) => void } = {}) {
  const restoreRef = useRef(restore);
  restoreRef.current = restore;
  const hasRestore = !!restore;
  useEffect(() => {
    const tool = toolSlug();
    if (!tool || !hasRestore) return;
    const give = (files: File[]) => files.length && restoreRef.current?.(multiple ? files : files.slice(0, 1));
    const params = new URLSearchParams(location.search);
    const id = params.get("reopen");
    if (id && !reopenTaken) {
      reopenTaken = true;
      restoreTaken.add(location.pathname);
      params.delete("reopen");
      history.replaceState(null, "", location.pathname + (params.size ? `?${params}` : "") + location.hash);
      getCopy(id)
        .then((f) => f && give([f]))
        .catch(() => {});
      return;
    }
    if (restoreTaken.has(location.pathname) || !getPrefs().restoreInputs) return;
    restoreTaken.add(location.pathname);
    restorableFiles(tool, accept).then(give).catch(() => {});
    // Once per page load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasRestore]);
  return useCallback((list: FileList | File[] | null | undefined): File[] => {
    const files = list ? Array.from(list) : [];
    const tool = toolSlug();
    if (files.length && tool) recordFiles(files, tool).catch(() => {});
    return files;
  }, []);
}

export function Field({ label, children, htmlFor, hint, className }: { label: ReactNode; children: ReactNode; htmlFor?: string; hint?: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <label className="label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-text-tertiary">{hint}</p>}
    </div>
  );
}

/**
 * "Fix it for me" button for under a JSON parse error (comments, trailing commas, single quotes, unquoted keys,
 * Python literals). Renders nothing when the text cannot be repaired. `onFix` gets the repaired text.
 */
export function JsonFixButton({ input, onFix, c, label, className = "mt-2" }: { input: string; onFix: (fixed: string) => void; c: Common; label?: string; className?: string }) {
  const fixed = input.trim() ? repairJson(input) : null;
  if (!fixed || fixed === input) return null;
  return (
    <Button type="button" size="sm" variant="primary" className={cn("gap-1.5", className)} onClick={() => onFix(fixed)}>
      <Wand2 size={15} aria-hidden="true" />
      {label ?? c.fixJson}
    </Button>
  );
}

/**
 * Error message (role=alert). `text` (default): one red line under the field or pane that failed.
 * `panel`: a blocking error shown in place of the output (file could not be read, nothing to convert): a tinted
 * card with an icon and an optional bold `title` line. Renders nothing without `msg`.
 */
export function ErrorText({ msg, variant = "text", title, className }: { msg?: ReactNode; variant?: "text" | "panel"; title?: ReactNode; className?: string }) {
  if (msg == null || msg === false || msg === "") return null;
  if (variant === "panel")
    return (
      <div role="alert" className={cn("flex items-start gap-2.5 rounded-2xl border border-semantic-error/25 bg-semantic-error-muted p-4 text-sm text-semantic-error-muted-foreground", className)}>
        <AlertCircle size={18} aria-hidden="true" className="mt-px shrink-0 text-semantic-error" />
        <div className="min-w-0 [overflow-wrap:anywhere]">
          {title != null && <p className="font-semibold">{title}</p>}
          <div className={cn(title != null && "mt-0.5")}>{msg}</div>
        </div>
      </div>
    );
  return (
    <p role="alert" className={cn("mt-2 text-sm text-semantic-error", className)}>
      {msg}
    </p>
  );
}

/** Card surface for controls or results. */
export function Panel({ children, className, ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cn("panel", className)}>
      {children}
    </div>
  );
}

/**
 * Lines up a wrapping row of controls: anything with a visible label (a <label>, `.label`, or a labelled Slider)
 * aligns to the top so the labels sit on one line whatever the control's height (Segmented, Select, Input,
 * NumberField, Slider with its value bubble); label-less items (checkboxes, buttons, a bare Segmented) align to the
 * bottom so they sit level with the inputs.
 */
const ROW_ALIGN = "items-start [&>*:not(:has(label,.label,[role=slider]))]:self-end";

/** A row of controls that wraps; labels line up at the top (see ROW_ALIGN). */
export function Controls({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("panel flex flex-wrap gap-4", ROW_ALIGN, className)}>{children}</div>;
}

/** Labelled checkbox (FoxReach Checkbox + text). */
export function Check({ label, v, set, disabled }: { label: ReactNode; v: boolean; set: (b: boolean) => void; disabled?: boolean }) {
  return (
    <label className={cn("check-row inline-flex cursor-pointer select-none items-center gap-2 text-sm text-text-primary", disabled && "cursor-not-allowed opacity-50")}>
      <Checkbox wrapper="span" checked={v} onChange={set} disabled={disabled} />
      {label}
    </label>
  );
}

/** Header row over a pane: label at start, actions at end. */
export function PaneHeader({ label, children, htmlFor }: { label: ReactNode; children?: ReactNode; htmlFor?: string }) {
  return (
    <div className="mb-2 flex min-h-8 flex-wrap items-center justify-between gap-2">
      <label className="text-sm font-medium text-text-primary" htmlFor={htmlFor}>
        {label}
      </label>
      {children && <div className="flex flex-wrap items-center gap-1.5">{children}</div>}
    </div>
  );
}

/** Read-only output box with copy (and optional download). */
export function Output({ value, c, label, filename, rows = 8, mono = true }: { value: string; c: Common; label?: ReactNode; filename?: string; rows?: number; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <PaneHeader label={label ?? c.output}>
        {filename && <DownloadButton data={value} filename={filename} c={c} />}
        <CopyButton text={value} c={c} />
      </PaneHeader>
      <textarea readOnly value={value} rows={rows} spellCheck={false} dir="auto" aria-label={typeof label === "string" ? label : c.output} className={cn("field resize-y bg-surface-section", mono && "font-mono text-[13px] leading-5")} />
    </div>
  );
}

/**
 * Labelled textarea with Open file + Clear, drop-a-file-onto-it, and an optional "Try a sample" button while empty.
 * `openLabel` defaults to `c.openFile`; `exampleLabel` to `c.trySample`. Records opened files as recent files.
 */
export function TextInput({
  value,
  set,
  c,
  label,
  openLabel,
  placeholder,
  accept = ".txt,.md,.markdown,.csv,.html,.htm,.json,.xml,.log,text/*",
  className,
  mono,
  id = "text-in",
  example,
  exampleLabel,
  rows,
  spellCheck = false,
  textareaRef,
}: {
  value: string;
  set: (s: string) => void;
  c: Common;
  label?: string;
  openLabel?: string;
  placeholder?: string;
  accept?: string;
  className?: string;
  mono?: boolean;
  id?: string;
  /** Sample text offered by a "Try a sample" button while the box is empty. */
  example?: string;
  exampleLabel?: string;
  rows?: number;
  /** Let the browser underline misspellings. */
  spellCheck?: boolean;
  textareaRef?: React.Ref<HTMLTextAreaElement>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const read = async (f?: File) => f && set(await f.text());
  const record = useRecordFiles({ accept, restore: (fs) => void read(fs[0]) });
  return (
    <div className="min-w-0">
      <PaneHeader label={label ?? c.input} htmlFor={id}>
        {example && !value && (
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => set(example)}>
            <Sparkles size={15} aria-hidden="true" />
            {exampleLabel ?? c.trySample}
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => input.current?.click()}>
          <Upload size={15} aria-hidden="true" />
          {openLabel ?? c.openFile}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={!value} onClick={() => set("")}>
          {c.clear}
        </Button>
      </PaneHeader>
      <textarea
        id={id}
        className={cn(
          // Both grow with their content (field-sizing), so a short example does not sit in a giant empty box.
          mono ? "code-field" : "field min-h-40 max-h-[70vh] resize-y text-[15px] leading-6 [field-sizing:content]",
          over && "border-brand-primary shadow-focus",
          className,
        )}
        value={value}
        onChange={(e) => set(e.target.value)}
        // While the example is showing, the first click selects it all, so typing or pasting replaces it.
        onFocus={(e) => {
          if (example && value === example) {
            const el = e.currentTarget;
            requestAnimationFrame(() => el.select());
          }
        }}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setOver(true);
          }
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          setOver(false);
          read(record(e.dataTransfer.files)[0]);
        }}
        spellCheck={spellCheck}
        ref={textareaRef}
        dir="auto"
        rows={rows}
        placeholder={placeholder}
      />
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        onChange={(e) => {
          read(record(e.target.files)[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}

/**
 * Two-pane input -> output tool. transform may throw; the message is shown. Large inputs are debounced.
 * With `example` or `openLabel` the input pane gains Open file / drop a file and a "Try a sample" button while empty
 * (and starts on the example when `initial` is not given). `summary(input, output)` shows a short note over the
 * output ("3 duplicates removed"). `mono={false}` uses the prose text box for the input.
 */
export function TextTransform({
  c,
  transform,
  initial,
  inputLabel,
  outputLabel,
  controls,
  outName = "output.txt",
  placeholder,
  example,
  exampleLabel,
  openLabel,
  accept,
  summary,
  mono = true,
}: {
  c: Common;
  transform: (s: string) => string;
  initial?: string;
  inputLabel?: string;
  outputLabel?: string;
  controls?: ReactNode;
  outName?: string;
  placeholder?: string;
  /** Sample input: offered by a "Try a sample" button while empty, and the starting text when `initial` is unset. */
  example?: string;
  /** Defaults to `c.trySample`. */
  exampleLabel?: string;
  /** Label for the Open file button (defaults to `c.openFile`); giving it turns on the file-aware input pane. */
  openLabel?: string;
  accept?: string;
  summary?: (input: string, output: string) => ReactNode;
  mono?: boolean;
}) {
  const start = initial ?? example ?? "";
  const [input, setInput] = useState(start);
  const [deferred, setDeferred] = useState(start);
  useEffect(() => {
    if (input.length < 200_000) return setDeferred(input);
    const id = setTimeout(() => setDeferred(input), 250);
    return () => clearTimeout(id);
  }, [input]);
  let output = "";
  let error: string | null = null;
  try {
    output = deferred ? transform(deferred) : "";
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const note = deferred && !error ? summary?.(deferred, output) : null;
  const rich = example !== undefined || openLabel !== undefined;
  return (
    <div className="space-y-4">
      {controls && <Controls>{controls}</Controls>}
      <div className="grid gap-4 lg:grid-cols-2">
        {rich ? (
          <TextInput id="tt-in" value={input} set={setInput} c={c} label={inputLabel} openLabel={openLabel} placeholder={placeholder} example={example} exampleLabel={exampleLabel} accept={accept} mono={mono} />
        ) : (
          <div className="min-w-0">
            <PaneHeader label={inputLabel ?? c.input}>
              <Button type="button" size="sm" variant="ghost" disabled={!input} onClick={() => setInput("")}>
                {c.clear}
              </Button>
            </PaneHeader>
            <textarea className={mono ? "code-field" : "field min-h-40 max-h-[70vh] resize-y text-[15px] leading-6 [field-sizing:content]"} value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} dir="auto" placeholder={placeholder} aria-label={inputLabel ?? c.input} />
          </div>
        )}
        <div className="min-w-0">
          <PaneHeader label={outputLabel ?? c.output} htmlFor="tt-out">
            <DownloadButton data={output} filename={outName} c={c} />
            <CopyButton text={output} c={c} />
          </PaneHeader>
          <textarea id="tt-out" className="code-field bg-surface-section" value={output} readOnly spellCheck={false} dir="auto" />
          {summary && (
            <div className="mt-2 min-h-6" aria-live="polite">
              {note ? <Badge variant="brand">{note}</Badge> : null}
            </div>
          )}
          <ErrorText msg={error} />
        </div>
      </div>
    </div>
  );
}

/**
 * FoxReach Segmented; `label` is the accessible name. Scrolls inside its own box when the row is too narrow (390 px
 * phones). With `showLabel` it sits in a labelled field row, so it uses the 42 px `field` size and lines up with
 * Input and Select; pass `size` to override.
 */
export function Segmented<T extends string>({ value, options, onChange, label = "", showLabel = false, size }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label?: string; showLabel?: boolean; size?: "sm" | "md" | "field" }) {
  const box = (
    <div className="max-w-full min-w-0 overflow-x-auto [scrollbar-width:none]">
      <FxSegmented value={value} options={options} onChange={onChange} label={label} size={size ?? (showLabel && label ? "field" : "md")} />
    </div>
  );
  if (!showLabel || !label) return box;
  // Visible label above the scroll box (the radiogroup keeps its aria-label).
  return (
    <div className="min-w-0">
      <span className="label" aria-hidden="true">
        {label}
      </span>
      {box}
    </div>
  );
}

export function Stat({ label, value, hint, className, live }: { label: ReactNode; value: ReactNode; hint?: ReactNode; className?: string; live?: boolean }) {
  const card = <StatCard label={label} value={value} hint={hint} className={cn("min-w-0 [&_.tabular-nums]:max-w-full [&_.tabular-nums]:[overflow-wrap:anywhere]", className)} />;
  return live ? (
    <div aria-live="polite" className="min-w-0">
      {card}
    </div>
  ) : (
    card
  );
}

/**
 * Deprecated: `Stat`/`StatCard` already shrink numbers on phones (22 px, 28 px from sm) and wrap long ones, so the
 * old per-pack `statFit` className is not needed. Kept as an empty string so a pack can re-export it
 * (`export { statFit } from "../kit"`) without touching every call site; remove the className when you edit a tool.
 */
export const statFit = "";

/** Grid of stat cards. */
export function Stats({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4", className)}>{children}</div>;
}

/**
 * The "More options" / "Fewer options" button on its own, for packs that keep the open state themselves and show the
 * extra settings somewhere else. Labels come from `c` (moreOptions / fewerOptions) unless `more` / `fewer` are given;
 * `icon` replaces the chevron.
 */
export function MoreToggle({ open, onToggle, c, more, fewer, icon, className }: { open: boolean; onToggle: (open: boolean) => void; c?: Common; more?: ReactNode; fewer?: ReactNode; icon?: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={() => onToggle(!open)}
      className={cn(
        "inline-flex items-center gap-1 rounded-lg py-1 text-[13px] font-medium text-text-secondary transition-colors hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none touch:min-h-11",
        className,
      )}
    >
      {icon ?? <ChevronDown size={15} aria-hidden="true" className={cn("transition-transform duration-200", open && "rotate-180")} />}
      {open ? (fewer ?? c?.fewerOptions) : (more ?? c?.moreOptions)}
    </button>
  );
}

/** "More options" disclosure for settings most people never change. Closed by default. */
export function MoreOptions({ c, children, defaultOpen = false, className, more, fewer }: { c?: Common; children: ReactNode; defaultOpen?: boolean; className?: string; more?: ReactNode; fewer?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={cn("more-options min-w-0", className)}>
      <MoreToggle open={open} onToggle={setOpen} c={c} more={more} fewer={fewer} />
      {/* Phones: one control per row at full width, so selects and sliders are not squeezed side by side. */}
      {open && <div className={cn("more-options-body animate-dropdown-in mt-3 flex flex-wrap gap-4 max-sm:flex-col max-sm:items-stretch max-sm:gap-3 max-sm:[&>*]:max-w-none max-sm:[&>*]:self-stretch!", ROW_ALIGN)}>{children}</div>}
    </div>
  );
}

/**
 * The finished file of a file tool: name, before -> after size (with the % saved when smaller) and a primary
 * download button. Put it where the result appears; it reserves no space until there is a blob.
 */
const ContinueWith = lazy(() => import("./kit-continue"));

/**
 * A result card for tools that make one file: `show(blob, name)` instead of downloading straight away, and render
 * `card` where the result belongs. The card clears when any `reset` value changes (a new input file, usually), and
 * scrolls into view when it appears. The person still gets size, Download and "Continue with".
 */
export function useResultCard(c: Common, reset: unknown[] = [], before?: number) {
  const [res, setRes] = useState<{ blob: Blob; name: string } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setRes(null), reset);
  useEffect(() => {
    if (res) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [res]);
  const show = useCallback((blob: Blob, name: string) => setRes({ blob, name }), []);
  const card = <div ref={ref}>{res && <FileResult c={c} blob={res.blob} filename={res.name} before={before} />}</div>;
  return { show, card, result: res };
}

export function FileResult({ c, blob, filename, before, extra, className, next = true }: { c: Common; blob: Blob | null | undefined; filename: string; before?: number; extra?: ReactNode; className?: string; next?: boolean }) {
  if (!blob) return null;
  const after = blob.size;
  const saved = before && after < before ? Math.round((1 - after / before) * 100) : 0;
  const grew = before && after > before ? Math.round((after / before - 1) * 100) : 0;
  return (
    <div aria-live="polite" className={cn("panel flex flex-wrap items-center gap-x-4 gap-y-3", className)}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-semantic-success-muted text-semantic-success-muted-foreground">
        <CheckIcon size={20} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 basis-40">
        <p className="truncate text-sm font-medium text-text-primary" dir="auto" title={filename}>
          {filename}
        </p>
        <p className="whitespace-nowrap text-[13px] text-text-secondary" dir="ltr">
          {before ? (
            <>
              {formatBytes(before)} → <span className="font-semibold text-text-primary">{formatBytes(after)}</span>
              {saved > 0 && <span className="ms-2 font-medium text-semantic-success">−{saved}%</span>}
              {grew > 0 && <span className="ms-2 font-medium text-text-tertiary">+{grew}%</span>}
            </>
          ) : (
            formatBytes(after)
          )}
        </p>
      </div>
      {extra}
      <DownloadButton data={blob} filename={filename} c={c} variant="primary" size="md" />
      {next && c.continueWith && (
        <Suspense fallback={null}>
          <ContinueWith blob={blob} filename={filename} label={c.continueWith} />
        </Suspense>
      )}
    </div>
  );
}
