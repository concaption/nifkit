"use client";
// The user's own Gemini API key: now a thin wrapper over the shared key vault (src/lib/key-vault.ts, entry "gemini"),
// so the tk-ai tools get the vault's storage modes, passphrase lock, host allowlist and "Remove all keys".
// The old format (localStorage nifkit:gemini:key + IndexedDB nifkit-ai/gemini-wrap) is migrated on first use
// without asking for the key again. Model choice stays here (not secret).
import { migrateLegacyGemini, VAULT_EVENT, VaultError, vaultHas, vaultRemove, vaultReveal, vaultSave, type VaultMode } from "@/lib/key-vault";

const LS_MODEL = "nifkit:gemini:model";
const LS_MODELS = "nifkit:gemini:models";
/** Fired on any vault change (and model change). */
export const KEY_EVENT = VAULT_EVENT;
export const AI_STUDIO_URL = "https://aistudio.google.com/apikey";

/** Default model: a current fast, low-cost Gemini model. The user can pick another from the list their key can use. */
export const DEFAULT_MODEL = "gemini-2.5-flash";
/** Preferred defaults, first available wins, when the key's model list does not include DEFAULT_MODEL. */
const PREFER = [DEFAULT_MODEL, "gemini-flash-latest", "gemini-2.5-flash-lite", "gemini-2.0-flash"];

function ls(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function lsSet(k: string, v: string | null) {
  try {
    if (v == null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {}
}
function notify() {
  try {
    window.dispatchEvent(new Event(KEY_EVENT));
  } catch {}
}

/** True when a Gemini key is saved (it may be passphrase-locked). */
export const hasStoredKey = () => vaultHas("gemini");

export async function saveKey(key: string, mode: VaultMode = "device"): Promise<void> {
  await vaultSave("gemini", key, { mode });
}

/** The decrypted key, or null when none is saved. Throws VaultError("locked") when the vault is locked. */
export async function loadKey(): Promise<string | null> {
  await migrateLegacyGemini();
  try {
    return await vaultReveal("gemini");
  } catch (e) {
    if (e instanceof VaultError && e.kind === "locked") throw e;
    return null;
  }
}

export async function removeKey(): Promise<void> {
  lsSet(LS_MODELS, null);
  await vaultRemove("gemini");
}

export function getModels(): string[] {
  try {
    const v = JSON.parse(ls(LS_MODELS) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
export function setModels(list: string[]) {
  lsSet(LS_MODELS, JSON.stringify(list));
}

export function pickDefault(list: string[]): string {
  for (const m of PREFER) if (list.includes(m)) return m;
  return list.find((m) => /flash/.test(m) && !/(image|tts|audio|live|thinking|exp)/.test(m)) ?? list[0] ?? DEFAULT_MODEL;
}

export function getModel(): string {
  const m = ls(LS_MODEL);
  return m && /^[a-z0-9.\-]+$/i.test(m) ? m : pickDefault(getModels());
}
export function setModel(m: string) {
  lsSet(LS_MODEL, m);
  notify();
}
