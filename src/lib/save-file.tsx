"use client";
// How a tool result reaches the user's disk. Every tool goes through download() in src/tools/kit.tsx, which calls
// saveBlob() here, so the Settings > Downloads switches apply site-wide:
// - File names (prefs.fileNames): keep the name, or add the tool name or today's date before the extension.
// - Ask where to save (prefs.askSave): the browser's save dialog (File System Access API) where it exists; otherwise,
//   or when the dialog is not allowed (no recent click, e.g. after a long conversion), a small rename prompt and then
//   a normal <a download>. Cancelling either one cancels the download quietly.
// Nothing leaves the browser: the file is written straight from memory.
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import Modal from "@/components/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { getPrefs, KEYS, type Prefs } from "@/lib/prefs";

export type FileNamePattern = Prefs["fileNames"];

/** Strings for the rename prompt. The Settings page stores the visitor's language (ui.saveDialog); English otherwise. */
export const SAVE_DIALOG_EN = { title: "Save as", name: "File name", save: "Save", cancel: "Cancel" };
export type SaveDialogStrings = typeof SAVE_DIALOG_EN;
function dialogStrings(): SaveDialogStrings {
  try {
    return { ...SAVE_DIALOG_EN, ...JSON.parse(localStorage.getItem(KEYS.saveStrings) || "{}") };
  } catch {
    return SAVE_DIALOG_EN;
  }
}
export function storeDialogStrings(s: Partial<SaveDialogStrings> | undefined) {
  if (!s) return;
  try {
    localStorage.setItem(KEYS.saveStrings, JSON.stringify(s));
  } catch {}
}

/** Split "photo.final.png" into ["photo.final", ".png"]. Dotfiles and names without an extension keep "" as the extension. */
function splitExt(name: string): [string, string] {
  const m = /^(.+?)((?:\.tar)?\.[a-z0-9]{1,8})$/i.exec(name);
  return m ? [m[1], m[2]] : [name, ""];
}

/** Apply the file name pattern: "report.pdf" -> "report-merge-pdf.pdf" or "report-2026-12-06.pdf". */
export function applyNamePattern(name: string, pattern: FileNamePattern, tool?: string): string {
  if (pattern === "original" || !name) return name;
  const [stem, ext] = splitExt(name);
  let add: string;
  if (pattern === "tool") add = tool || "nifkit";
  else {
    const d = new Date();
    add = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  return stem.endsWith(`-${add}`) ? name : `${stem}-${add}${ext}`;
}

function anchorDownload(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

type SavePicker = (o: { suggestedName?: string; types?: { description?: string; accept: Record<string, string[]> }[] }) => Promise<{
  createWritable(): Promise<{ write(b: Blob): Promise<void>; close(): Promise<void> }>;
}>;

/** "saved", "cancelled", or "blocked" (no picker, or the browser refused it, e.g. no recent click). */
async function pickerSave(blob: Blob, name: string): Promise<"saved" | "cancelled" | "blocked"> {
  const pick = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  if (typeof pick !== "function") return "blocked";
  const mime = blob.type.split(";")[0].trim().toLowerCase();
  const ext = splitExt(name)[1].toLowerCase();
  const types = /^[a-z]+\/[a-z0-9.+-]+$/.test(mime) && ext ? [{ accept: { [mime]: [ext] } }] : undefined;
  let handle;
  try {
    handle = await pick({ suggestedName: name, types });
  } catch (e) {
    const n = (e as DOMException)?.name;
    if (n === "AbortError") return "cancelled";
    if (n === "TypeError" && types) {
      // The browser rejected the type filter; try once more without it.
      try {
        handle = await pick({ suggestedName: name });
      } catch (e2) {
        return (e2 as DOMException)?.name === "AbortError" ? "cancelled" : "blocked";
      }
    } else return "blocked";
  }
  try {
    const w = await handle.createWritable();
    await w.write(blob);
    await w.close();
    return "saved";
  } catch {
    // Writing failed (disk, permissions): fall back to a normal download with the chosen name.
    return "blocked";
  }
}

function RenamePrompt({ name, s, done }: { name: string; s: SaveDialogStrings; done: (v: string | null) => void }) {
  const [value, setValue] = useState(name);
  const [open, setOpen] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  const finish = (v: string | null) => {
    setOpen(false);
    done(v);
  };
  useEffect(() => {
    // Select the name without its extension, like a desktop save dialog.
    const id = requestAnimationFrame(() => input.current?.setSelectionRange(0, splitExt(name)[0].length));
    return () => cancelAnimationFrame(id);
  }, [name]);
  const ok = value.trim().length > 0;
  return (
    <Modal
      open={open}
      onClose={() => finish(null)}
      title={s.title}
      closeLabel={s.cancel}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={() => finish(null)}>
            {s.cancel}
          </Button>
          <Button variant="primary" size="sm" disabled={!ok} type="submit" form="nifkit-save-as">
            {s.save}
          </Button>
        </>
      }
    >
      <form
        id="nifkit-save-as"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) finish(value.trim().replace(/[\\/:*?"<>|]/g, "-"));
        }}
      >
        <Input ref={input} label={s.name} value={value} onChange={(e) => setValue(e.target.value)} dir="auto" spellCheck={false} autoComplete="off" />
      </form>
    </Modal>
  );
}

/** Show the rename prompt; resolves with the chosen name, or null when cancelled. */
function askName(name: string): Promise<string | null> {
  return new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    root.render(
      <RenamePrompt
        name={name}
        s={dialogStrings()}
        done={(v) => {
          resolve(v);
          // Let Modal restore focus before unmounting.
          setTimeout(() => {
            root.unmount();
            host.remove();
          }, 0);
        }}
      />,
    );
  });
}

// One save at a time, so several downloads in a row (a "download all" loop) ask one after another.
let queue: Promise<unknown> = Promise.resolve();

/** Save a blob with the user's download settings. Resolves true when saved, false when the user cancelled. */
export function saveBlob(blob: Blob, filename: string, tool?: string): Promise<boolean> {
  const prefs = getPrefs();
  const name = applyNamePattern(filename, prefs.fileNames, tool);
  if (!prefs.askSave) {
    anchorDownload(blob, name);
    return Promise.resolve(true);
  }
  const run = async () => {
    const r = await pickerSave(blob, name);
    if (r === "saved") return true;
    if (r === "cancelled") return false;
    const chosen = await askName(name);
    if (!chosen) return false;
    anchorDownload(blob, chosen);
    return true;
  };
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}
