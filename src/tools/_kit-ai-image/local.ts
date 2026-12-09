// Shared helpers for the local AI image tools (segment anything, chat with image): what the device can run, and
// whether a model is already downloaded to this browser. Weights live in the private file system (OPFS) under the
// same folder as the open language models (see _open-model/resumable.ts), one subfolder per Hugging Face repo, and
// a zero-byte "ready-<rev>-<variant>" marker is written once a model has loaded successfully.
import { ROOT } from "../_open-model/models";

export type Hw = { webgpu: boolean; f16: boolean };
export type Device = "webgpu" | "wasm";

const repoDir = (repo: string) => repo.replace(/[^\w.-]+/g, "__");
export const readyName = (rev: string, variant: string) => `ready-${rev.slice(0, 12)}-${variant}`;

let hw: Promise<Hw> | null = null;
/** WebGPU support and half-precision shaders (needed for the fp16 weights). Probed once per page. */
export function probeHw(): Promise<Hw> {
  hw ??= (async () => {
    try {
      const gpu = (navigator as unknown as { gpu?: { requestAdapter(o?: object): Promise<{ features: Set<string> } | null> } }).gpu;
      const a = await gpu?.requestAdapter({ powerPreference: "high-performance" });
      return { webgpu: !!a, f16: !!a?.features.has("shader-f16") };
    } catch {
      return { webgpu: false, f16: false };
    }
  })();
  return hw;
}

async function dir(repo: string, create = false) {
  const root = await navigator.storage.getDirectory();
  return (await root.getDirectoryHandle(ROOT, { create })).getDirectoryHandle(repoDir(repo), { create });
}

/** Has this model (repo + revision + variant) loaded fully on this device before? Then it needs no network. */
export async function isReady(repo: string, rev: string, variant: string): Promise<boolean> {
  try {
    await (await dir(repo)).getFileHandle(readyName(rev, variant));
    return true;
  } catch {
    return false;
  }
}

/** Worker side: note that the model loaded. */
export async function markReady(repo: string, rev: string, variant: string) {
  try {
    // Creating the handle creates the (empty) file.
    await (await dir(repo, true)).getFileHandle(readyName(rev, variant), { create: true });
  } catch {
    // Only a hint for the page; loading still works without it.
  }
}

/** Delete every downloaded file of these repos (frees the disk space). */
export async function removeRepos(repos: string[]) {
  const root = await navigator.storage.getDirectory();
  const base = await root.getDirectoryHandle(ROOT, { create: true });
  for (const r of repos) await base.removeEntry(repoDir(r), { recursive: true }).catch(() => {});
}

export type ErrKind = "network" | "memory" | "space" | "paused" | "other";
export function errKind(e: unknown, aborted: boolean): ErrKind {
  const m = String((e as Error)?.message ?? e) + String((e as Error)?.name ?? "");
  if (aborted && /abort|paused/i.test(m)) return "paused";
  if (/QuotaExceeded|quota|no space/i.test(m)) return "space";
  if (/out of memory|allocation|Array buffer|OOM|device (was )?lost|createBuffer|std::bad_alloc/i.test(m)) return "memory";
  if (/fetch|network|Failed to load|HTTP \d|ERR_/i.test(m)) return "network";
  return "other";
}
