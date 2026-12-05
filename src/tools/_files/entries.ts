// Collect files (with their relative paths) from a folder drop, a folder picker or a file picker.

export type Entry = { file: File; path: string };

type FsEntry = {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
  file?: (ok: (f: File) => void, err: (e: unknown) => void) => void;
  createReader?: () => { readEntries: (ok: (list: FsEntry[]) => void, err: (e: unknown) => void) => void };
};

function readAll(dir: FsEntry): Promise<FsEntry[]> {
  const reader = dir.createReader!();
  const out: FsEntry[] = [];
  return new Promise((resolve, reject) => {
    // readEntries returns batches (about 100 at a time in Chrome) until an empty batch.
    const next = () =>
      reader.readEntries((batch) => {
        if (!batch.length) return resolve(out);
        out.push(...batch);
        next();
      }, reject);
    next();
  });
}

function fileOf(e: FsEntry): Promise<File> {
  return new Promise((resolve, reject) => e.file!(resolve, reject));
}

async function walk(e: FsEntry, prefix: string, out: Entry[]) {
  if (e.isFile) {
    try {
      out.push({ file: await fileOf(e), path: prefix + e.name });
    } catch {
      /* unreadable file (permissions, vanished): skip */
    }
  } else if (e.isDirectory) {
    let kids: FsEntry[] = [];
    try {
      kids = await readAll(e);
    } catch {
      return;
    }
    for (const k of kids) await walk(k, prefix + e.name + "/", out);
  }
}

/**
 * Must be called synchronously from the drop handler: DataTransferItems are only valid
 * during the event, so we grab the entries first and walk them afterwards.
 */
export function entriesFromDrop(dt: DataTransfer): Promise<Entry[]> {
  const roots: FsEntry[] = [];
  const loose: File[] = [];
  const items = dt.items ? Array.from(dt.items) : [];
  for (const it of items) {
    if (it.kind !== "file") continue;
    const getter = (it as DataTransferItem & { webkitGetAsEntry?: () => FsEntry | null }).webkitGetAsEntry;
    const en = getter ? getter.call(it) : null;
    if (en) roots.push(en);
    else {
      const f = it.getAsFile();
      if (f) loose.push(f);
    }
  }
  if (!items.length) loose.push(...Array.from(dt.files));
  return (async () => {
    const out: Entry[] = loose.map((file) => ({ file, path: file.name }));
    for (const r of roots) await walk(r, "", out);
    return out;
  })();
}

/** From <input type=file> (with or without webkitdirectory). */
export function entriesFromInput(list: FileList | null): Entry[] {
  if (!list) return [];
  return Array.from(list).map((file) => ({ file, path: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name }));
}

export function extOf(name: string) {
  const base = name.split("/").pop() ?? name;
  const i = base.lastIndexOf(".");
  return i > 0 ? base.slice(i + 1).toLowerCase() : "";
}

export function dirOf(path: string) {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}

export function fileNameOf(path: string) {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** Yield to the event loop so long loops keep the tab responsive. */
export const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/** Quote a value for CSV. */
export function csvCell(v: string | number) {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: (string | number)[][]) {
  return rows.map((r) => r.map(csvCell).join(",")).join("\n");
}
