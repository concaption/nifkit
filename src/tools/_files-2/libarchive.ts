// libarchive.js (WASM build of libarchive) loaded from jsDelivr only when the user opens an archive.
// The worker is a module worker created from a tiny blob that imports the pinned CDN bundle, so the
// bundle's import.meta.url (and therefore libarchive.wasm) resolves to the CDN.
export const LIBARCHIVE_VERSION = "2.0.2";
const BASE = `https://cdn.jsdelivr.net/npm/libarchive.js@${LIBARCHIVE_VERSION}/dist`;
/** Approximate download on first use: worker bundle + WASM. */
export const LIBARCHIVE_SIZE = "1.1 MB";

export type LaFile = { name: string; size: number; extract: () => Promise<File> };
export type LaArchive = {
  hasEncryptedData: () => Promise<boolean | null>;
  usePassword: (p: string) => Promise<void>;
  getFilesArray: () => Promise<{ file: LaFile; path: string }[]>;
  close: () => Promise<void>;
};
type LaModule = { Archive: { init: (o: Record<string, unknown>) => unknown; open: (f: File) => Promise<LaArchive> } };

let mod: Promise<LaModule> | null = null;
let workerUrl: string | null = null;

export function loadLibarchive(): Promise<LaModule> {
  if (!mod) {
    mod = (import(/* webpackIgnore: true */ `${BASE}/libarchive.js`) as Promise<LaModule>).then((m) => {
      workerUrl ??= URL.createObjectURL(new Blob([`import "${BASE}/worker-bundle.js";`], { type: "text/javascript" }));
      m.Archive.init({ getWorker: () => new Worker(workerUrl!, { type: "module" }) });
      return m;
    });
    mod.catch(() => (mod = null));
  }
  return mod;
}

export type Entry = { path: string; size: number; file: LaFile };

/** Open an archive and list its files. Throws "encrypted" when a password is needed and none (or a wrong one) was given. */
export async function openArchive(file: File, password?: string): Promise<{ arc: LaArchive; entries: Entry[]; encrypted: boolean }> {
  const { Archive } = await loadLibarchive();
  const arc = await Archive.open(file);
  const encrypted = !!(await arc.hasEncryptedData());
  if (encrypted && password) await arc.usePassword(password);
  const list = await arc.getFilesArray();
  const entries = list.map(({ file: f, path }) => ({ path: path + f.name, size: f.size, file: f }));
  return { arc, entries, encrypted };
}
