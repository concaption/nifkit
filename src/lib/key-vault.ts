// Key vault: the one place bring-your-own-key secrets live, and the only code that attaches them to requests.
// Threat model and design: memory/features/key-vault.md. No React here (node-tested), UI is src/tools/kit-vault.tsx.
//
// Modes per entry:
//   session     JS memory of this tab only, never written anywhere
//   device      AES-GCM 256 under a non-extractable WebCrypto key kept in IndexedDB (scripts can use it, never export it)
//   passphrase  AES-GCM 256 under the vault master key, held in memory only while unlocked; auto-locks after idle
//   passkey     same master key and ciphertext as passphrase entries; the mode only records how the user chose to lock
// The master key is 32 random bytes, stored only wrapped (AES-GCM) by each unlock method: the passphrase
// (PBKDF2-SHA-256, 600k) and every registered passkey (WebAuthn PRF output, HKDF-SHA-256). Several passkeys and the
// passphrase coexist; adding one needs an existing one. Vaults from before 2026-12-06 used the PBKDF2 key directly:
// those bits become the master key on the next unlock, so nothing is re-encrypted.
// Ciphertext lives in IndexedDB "nifkit-vault" (not localStorage, which browsers and extensions copy around more).
// localStorage "nifkit:vault" keeps only non-secret metadata (provider, host, last 4 characters, times).

export type VaultMode = "session" | "device" | "passphrase" | "passkey";
/** Locked under the vault master key (passphrase or passkey). */
export const isLockMode = (m: VaultMode | string) => m === "passphrase" || m === "passkey";
export type AuthStyle =
  | { kind: "bearer"; optional?: boolean }
  | { kind: "header"; name: string; prefix?: string }
  | { kind: "query"; name: string }
  | { kind: "url" } // the secret is the whole URL (a webhook)
  | { kind: "none" };

export type Provider = {
  id: string;
  name: string;
  /** Exact origins the secret may be sent to. Empty for custom endpoints: the entry's base URL origin is used. */
  origins: string[];
  auth: AuthStyle;
  /** Headers every request to this provider gets (never secret). */
  headers?: Record<string, string>;
  /** Where to create a key. */
  keyUrl?: string;
  /** Placeholder for the key input, e.g. "sk-..." */
  placeholder?: string;
  /** User-set base URL (Ollama, LM Studio, custom OpenAI-compatible servers). */
  custom?: { defaultBase: string };
  /** .env variable names that hold this provider's key in an import file. */
  env: string[];
};

const P = (p: Provider) => p;
export const PROVIDERS: Record<string, Provider> = {
  openai: P({ id: "openai", name: "OpenAI", origins: ["https://api.openai.com"], auth: { kind: "bearer" }, keyUrl: "https://platform.openai.com/api-keys", placeholder: "sk-...", env: ["OPENAI_API_KEY"] }),
  anthropic: P({
    id: "anthropic",
    name: "Anthropic",
    origins: ["https://api.anthropic.com"],
    auth: { kind: "header", name: "x-api-key" },
    headers: { "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
    keyUrl: "https://console.anthropic.com/settings/keys",
    placeholder: "sk-ant-...",
    env: ["ANTHROPIC_API_KEY", "CLAUDE_API_KEY"],
  }),
  gemini: P({ id: "gemini", name: "Google Gemini", origins: ["https://generativelanguage.googleapis.com"], auth: { kind: "header", name: "x-goog-api-key" }, keyUrl: "https://aistudio.google.com/apikey", placeholder: "AIza...", env: ["GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY"] }),
  groq: P({ id: "groq", name: "Groq", origins: ["https://api.groq.com"], auth: { kind: "bearer" }, keyUrl: "https://console.groq.com/keys", placeholder: "gsk_...", env: ["GROQ_API_KEY"] }),
  mistral: P({ id: "mistral", name: "Mistral", origins: ["https://api.mistral.ai"], auth: { kind: "bearer" }, keyUrl: "https://console.mistral.ai/api-keys", env: ["MISTRAL_API_KEY"] }),
  deepseek: P({ id: "deepseek", name: "DeepSeek", origins: ["https://api.deepseek.com"], auth: { kind: "bearer" }, keyUrl: "https://platform.deepseek.com/api_keys", placeholder: "sk-...", env: ["DEEPSEEK_API_KEY"] }),
  xai: P({ id: "xai", name: "xAI", origins: ["https://api.x.ai"], auth: { kind: "bearer" }, keyUrl: "https://console.x.ai", placeholder: "xai-...", env: ["XAI_API_KEY", "GROK_API_KEY"] }),
  perplexity: P({ id: "perplexity", name: "Perplexity", origins: ["https://api.perplexity.ai"], auth: { kind: "bearer" }, keyUrl: "https://www.perplexity.ai/settings/api", placeholder: "pplx-...", env: ["PERPLEXITY_API_KEY", "PPLX_API_KEY"] }),
  openrouter: P({ id: "openrouter", name: "OpenRouter", origins: ["https://openrouter.ai"], auth: { kind: "bearer" }, headers: { "X-Title": "Nifkit" }, keyUrl: "https://openrouter.ai/settings/keys", placeholder: "sk-or-...", env: ["OPENROUTER_API_KEY"] }),
  ollama: P({ id: "ollama", name: "Ollama", origins: [], auth: { kind: "none" }, custom: { defaultBase: "http://localhost:11434" }, env: ["OLLAMA_HOST", "OLLAMA_BASE_URL"] }),
  lmstudio: P({ id: "lmstudio", name: "LM Studio", origins: [], auth: { kind: "bearer", optional: true }, custom: { defaultBase: "http://localhost:1234" }, env: ["LMSTUDIO_BASE_URL"] }),
  custom: P({ id: "custom", name: "OpenAI-compatible", origins: [], auth: { kind: "bearer", optional: true }, custom: { defaultBase: "https://" }, env: ["OPENAI_COMPATIBLE_BASE_URL"] }),
  giphy: P({ id: "giphy", name: "Giphy", origins: ["https://api.giphy.com"], auth: { kind: "query", name: "api_key" }, keyUrl: "https://developers.giphy.com/dashboard/", env: ["GIPHY_API_KEY"] }),
  tenor: P({ id: "tenor", name: "Tenor", origins: ["https://tenor.googleapis.com"], auth: { kind: "query", name: "key" }, keyUrl: "https://developers.google.com/tenor/guides/quickstart", placeholder: "AIza...", env: ["TENOR_API_KEY"] }),
  unsplash: P({ id: "unsplash", name: "Unsplash", origins: ["https://api.unsplash.com"], auth: { kind: "header", name: "Authorization", prefix: "Client-ID " }, headers: { "Accept-Version": "v1" }, keyUrl: "https://unsplash.com/oauth/applications", env: ["UNSPLASH_ACCESS_KEY", "UNSPLASH_API_KEY"] }),
  pexels: P({ id: "pexels", name: "Pexels", origins: ["https://api.pexels.com"], auth: { kind: "header", name: "Authorization" }, keyUrl: "https://www.pexels.com/api/new/", env: ["PEXELS_API_KEY"] }),
  bitly: P({ id: "bitly", name: "Bitly", origins: ["https://api-ssl.bitly.com"], auth: { kind: "bearer" }, keyUrl: "https://app.bitly.com/settings/api/", env: ["BITLY_TOKEN", "BITLY_ACCESS_TOKEN", "BITLY_API_KEY"] }),
  stability: P({ id: "stability", name: "Stability AI", origins: ["https://api.stability.ai"], auth: { kind: "bearer" }, keyUrl: "https://platform.stability.ai/account/keys", placeholder: "sk-...", env: ["STABILITY_API_KEY"] }),
  elevenlabs: P({ id: "elevenlabs", name: "ElevenLabs", origins: ["https://api.elevenlabs.io"], auth: { kind: "header", name: "xi-api-key" }, keyUrl: "https://elevenlabs.io/app/settings/api-keys", placeholder: "sk_...", env: ["ELEVENLABS_API_KEY", "XI_API_KEY"] }),
  firecrawl: P({ id: "firecrawl", name: "Firecrawl", origins: ["https://api.firecrawl.dev"], auth: { kind: "bearer" }, keyUrl: "https://www.firecrawl.dev/app/api-keys", placeholder: "fc-...", env: ["FIRECRAWL_API_KEY"] }),
  exa: P({ id: "exa", name: "Exa", origins: ["https://api.exa.ai"], auth: { kind: "header", name: "x-api-key" }, keyUrl: "https://dashboard.exa.ai/api-keys", env: ["EXA_API_KEY"] }),
  finnhub: P({ id: "finnhub", name: "Finnhub", origins: ["https://finnhub.io"], auth: { kind: "query", name: "token" }, keyUrl: "https://finnhub.io/dashboard", env: ["FINNHUB_API_KEY", "FINNHUB_TOKEN"] }),
  twelvedata: P({ id: "twelvedata", name: "Twelve Data", origins: ["https://api.twelvedata.com"], auth: { kind: "query", name: "apikey" }, keyUrl: "https://twelvedata.com/account/api-keys", env: ["TWELVEDATA_API_KEY", "TWELVE_DATA_API_KEY"] }),
  discord: P({
    id: "discord",
    name: "Discord webhook",
    origins: ["https://discord.com", "https://discordapp.com", "https://ptb.discord.com", "https://canary.discord.com"],
    auth: { kind: "url" },
    placeholder: "https://discord.com/api/webhooks/...",
    env: ["DISCORD_WEBHOOK_URL"],
  }),
};

export const providerOf = (id: string): Provider | undefined => PROVIDERS[id.split(":")[0]];
/** Entry id: the provider id, or provider:label for providers that hold several secrets (webhooks, custom servers). */
export const entryId = (provider: string, label?: string) => (label ? `${provider}:${label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "1"}` : provider);

export const DISCORD_WEBHOOK_RE = /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api(?:\/v\d+)?\/webhooks\/\d{5,30}\/[A-Za-z0-9_-]{20,120}$/;

/** passkey: no PRF from this authenticator; cancelled: the user closed the passkey prompt; exists: this passkey is already added; last: removing it would leave no way to unlock. */
export type VaultErrorKind = "missing" | "locked" | "host" | "crypto" | "wrongPass" | "storage" | "invalid" | "passkey" | "cancelled" | "exists" | "last";
export class VaultError extends Error {
  constructor(
    public kind: VaultErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "VaultError";
  }
}

export type EntryMeta = {
  id: string;
  provider: string;
  label?: string;
  mode: VaultMode;
  /** Last 4 characters only, never more. */
  hint: string;
  savedAt: number;
  lastUsed?: number;
  /** Custom endpoints only. Not secret. */
  baseUrl?: string;
};
type Wrap = { iv: string; ct: string };
/** A registered passkey. `salt` is the PRF input (not secret); `wrap` is the master key sealed under its PRF key. */
export type PasskeyMeta = { id: string; name: string; salt: string; wrap: Wrap; rpId: string; kind: "device" | "key" | "phone" | ""; created: number; lastUsed?: number };
type Lock = { check: Wrap; pass: { salt: string; iter: number; wrap: Wrap } | null; passkeys: PasskeyMeta[] };
type Index = {
  v: 1;
  entries: Record<string, EntryMeta>;
  /** Before 2026-12-06: entries encrypted directly under the PBKDF2 key. Migrated to `lock` on the next unlock. */
  pass: { salt: string; iter: number; check: Wrap } | null;
  lock: Lock | null;
  idleMin: number;
};

const LS = "nifkit:vault";
const DB = "nifkit-vault";
export const VAULT_EVENT = "nifkit:vault";
export const PBKDF2_ITER = 600_000;
const CHECK = "nifkit-vault-check";
const aad = (id: string) => new TextEncoder().encode(`nifkit-vault:v1:${id}`);
export const PASSKEY_INFO = "nifkit-vault:v1:passkey";

// ---------- small storage helpers ----------
function lsGet(k: string): string | null {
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
    window.dispatchEvent(new Event(VAULT_EVENT));
  } catch {}
}
const b64 = (u: Uint8Array) => {
  let s = "";
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0));
const b64url = (u: Uint8Array) => b64(u).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function readIndex(): Index {
  try {
    const j = JSON.parse(lsGet(LS) || "null") as Index | null;
    if (j && j.v === 1 && j.entries) return { v: 1, entries: j.entries, pass: j.pass ?? null, lock: j.lock ?? null, idleMin: j.idleMin || 15 };
  } catch {}
  return { v: 1, entries: {}, pass: null, lock: null, idleMin: 15 };
}
function writeIndex(ix: Index) {
  lsSet(LS, JSON.stringify(ix));
}

function idbOpen(name: string, stores: string[]): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => {
      for (const s of stores) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s);
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idb<T>(store: string, op: "get" | "put" | "delete" | "clear", key?: string, val?: unknown): Promise<T | undefined> {
  const db = await idbOpen(DB, ["wrap", "items"]);
  try {
    return await new Promise<T | undefined>((res, rej) => {
      const tx = db.transaction(store, op === "get" ? "readonly" : "readwrite");
      const os = tx.objectStore(store);
      const r = op === "get" ? os.get(key!) : op === "put" ? os.put(val, key) : op === "delete" ? os.delete(key!) : os.clear();
      let out: T | undefined;
      r.onsuccess = () => (out = r.result as T);
      tx.oncomplete = () => res(out);
      tx.onerror = () => rej(tx.error);
    });
  } finally {
    db.close();
  }
}

// ---------- keys ----------
let deviceKey: CryptoKey | null = null;
async function getDeviceKey(create: boolean): Promise<CryptoKey | null> {
  if (deviceKey) return deviceKey;
  const k = await idb<CryptoKey>("wrap", "get", "device");
  if (k) return (deviceKey = k);
  if (!create) return null;
  const fresh = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  await idb("wrap", "put", "device", fresh);
  return (deviceKey = fresh);
}

export async function deriveKey(pass: string, salt: Uint8Array, iter = PBKDF2_ITER): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: iter }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function seal(key: CryptoKey, text: string, id: string): Promise<{ iv: Uint8Array; ct: ArrayBuffer }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource, additionalData: aad(id) as BufferSource }, key, new TextEncoder().encode(text));
  return { iv, ct };
}
export async function open(key: CryptoKey, blob: { iv: Uint8Array; ct: ArrayBuffer }, id: string): Promise<string> {
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: blob.iv as BufferSource, additionalData: aad(id) as BufferSource }, key, blob.ct);
  return new TextDecoder().decode(pt);
}
async function sealWrap(key: CryptoKey, raw: Uint8Array, id: string): Promise<Wrap> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource, additionalData: aad(id) as BufferSource }, key, raw as BufferSource);
  return { iv: b64(iv), ct: b64(new Uint8Array(ct)) };
}
async function openWrap(key: CryptoKey, w: Wrap, id: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(w.iv) as BufferSource, additionalData: aad(id) as BufferSource }, key, unb64(w.ct) as BufferSource));
}
/** AES-GCM key from WebAuthn PRF output (32 bytes) with HKDF-SHA-256. */
export async function prfKey(prf: Uint8Array, salt: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", prf as BufferSource, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: new TextEncoder().encode(PASSKEY_INFO) }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

// ---------- session state ----------
const session = new Map<string, { meta: EntryMeta; secret: string }>();
/** The unlocked vault master key: non-extractable, memory only, dropped by vaultLock() and idle auto-lock. */
let passKey: CryptoKey | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;

function touchIdle() {
  if (!passKey) return;
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => vaultLock(), readIndex().idleMin * 60_000);
}

// ---------- legacy migration (tk-ai Gemini key, 2026-12-06) ----------
let migrated: Promise<void> | null = null;
export function migrateLegacyGemini(): Promise<void> {
  if (migrated) return migrated;
  migrated = (async () => {
    const raw = lsGet("nifkit:gemini:key");
    if (!raw) return;
    try {
      const { iv, ct } = JSON.parse(raw) as { iv: string; ct: string };
      const db = await idbOpen("nifkit-ai", ["keys"]);
      const wk = await new Promise<CryptoKey | undefined>((res, rej) => {
        const r = db.transaction("keys", "readonly").objectStore("keys").get("gemini-wrap");
        r.onsuccess = () => res(r.result as CryptoKey | undefined);
        r.onerror = () => rej(r.error);
      });
      if (wk) {
        const pt = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) as BufferSource }, wk, unb64(ct) as BufferSource));
        if (pt && !session.has("gemini") && !readIndex().entries.gemini) await vaultSave("gemini", pt, { mode: "device" });
      }
      await new Promise<void>((res) => {
        const tx = db.transaction("keys", "readwrite");
        tx.objectStore("keys").delete("gemini-wrap");
        tx.oncomplete = tx.onerror = () => res();
      });
      db.close();
    } catch {}
    lsSet("nifkit:gemini:key", null);
  })();
  return migrated;
}

// ---------- public API ----------
export function vaultList(): EntryMeta[] {
  const ix = readIndex();
  const out = new Map<string, EntryMeta>();
  for (const m of Object.values(ix.entries)) out.set(m.id, m);
  for (const { meta } of session.values()) out.set(meta.id, meta);
  return [...out.values()].sort((a, b) => a.id.localeCompare(b.id));
}
/** Sync check, safe in render: a saved (maybe locked) or session secret exists. Counts the not-yet-migrated Gemini key. */
export function vaultHas(id: string): boolean {
  return session.has(id) || !!readIndex().entries[id] || (id === "gemini" && !!lsGet("nifkit:gemini:key"));
}
export function vaultMeta(id: string): EntryMeta | undefined {
  return session.get(id)?.meta ?? readIndex().entries[id];
}
/** Entries of one provider (id or id:label). */
export function vaultOf(provider: string): EntryMeta[] {
  return vaultList().filter((m) => m.provider === provider);
}

export const hintOf = (secret: string) => {
  const s = secret.trim();
  return s.length <= 8 ? "" : s.slice(-4);
};

/** Validates a base URL for custom endpoints: https anywhere, http only on this machine. Returns its origin. */
export function customOrigin(base: string): string {
  let u: URL;
  try {
    u = new URL(base);
  } catch {
    throw new VaultError("invalid", "base url");
  }
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname);
  if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) throw new VaultError("invalid", "base url must be https, or http on localhost");
  if (u.username || u.password) throw new VaultError("invalid", "no credentials in base url");
  return u.origin;
}

export async function vaultSave(id: string, secret: string, opts: { mode?: VaultMode; label?: string; baseUrl?: string } = {}): Promise<EntryMeta> {
  const provider = id.split(":")[0];
  const p = PROVIDERS[provider];
  if (!p) throw new VaultError("invalid", "provider");
  const value = secret.trim();
  if (p.auth.kind === "url" && provider === "discord" && !DISCORD_WEBHOOK_RE.test(value)) throw new VaultError("invalid", "webhook url");
  if (!value && !(p.auth.kind === "none" || (p.auth.kind === "bearer" && p.auth.optional))) throw new VaultError("invalid", "empty");
  if (/[\r\n]/.test(value)) throw new VaultError("invalid", "newline");
  const baseUrl = p.custom ? (customOrigin(opts.baseUrl || p.custom.defaultBase), (opts.baseUrl || p.custom.defaultBase).replace(/\/+$/, "")) : undefined;
  const mode: VaultMode = opts.mode ?? "device";
  const meta: EntryMeta = { id, provider, label: opts.label, mode, hint: p.auth.kind === "url" ? hintOf(value.split("/").pop() ?? "") : hintOf(value), savedAt: Date.now(), baseUrl };
  // Never remove before the new copy is written: a failed step must leave the old copy in place.
  if (mode === "session") {
    session.set(id, { meta, secret: value });
    const ix = readIndex();
    if (ix.entries[id]) {
      delete ix.entries[id];
      writeIndex(ix);
    }
    try {
      await idb("items", "delete", id);
    } catch {}
    if (id === "gemini") lsSet("nifkit:gemini:key", null);
  } else {
    let key: CryptoKey | null;
    if (isLockMode(mode)) {
      if (!vaultHasLock()) throw new VaultError("locked", "no lock set");
      if (!passKey) throw new VaultError("locked", "locked");
      key = passKey;
      touchIdle();
    } else key = await getDeviceKey(true);
    if (!key) throw new VaultError("crypto", "no key");
    const blob = await seal(key, value, id);
    try {
      await idb("items", "put", id, { ...blob, alg: isLockMode(mode) ? "pass" : "device" }); // put replaces the old blob in one step
    } catch {
      throw new VaultError("storage", "write failed");
    }
    const ix = readIndex();
    ix.entries[id] = meta;
    writeIndex(ix);
    session.delete(id);
  }
  notify();
  return meta;
}

export async function vaultRemove(id: string, fire = true): Promise<void> {
  session.delete(id);
  const ix = readIndex();
  if (ix.entries[id]) {
    delete ix.entries[id];
    writeIndex(ix);
  }
  try {
    await idb("items", "delete", id);
  } catch {}
  if (id === "gemini") lsSet("nifkit:gemini:key", null);
  if (fire) notify();
}

/**
 * Deletes every secret and the lock (passphrase and passkeys). The device wrapping key stays (it protects nothing by itself) so data a
 * tool encrypted with it, such as chat history, stays readable. Erase everything deletes the whole database.
 */
export async function vaultRemoveAll(): Promise<void> {
  session.clear();
  passKey = null;
  const ix = readIndex();
  lsSet(LS, JSON.stringify({ v: 1, entries: {}, pass: null, idleMin: ix.idleMin }));
  lsSet("nifkit:gemini:key", null);
  try {
    await idb("items", "clear");
  } catch {}
  notify();
}

/** Moves one entry to another storage mode: decrypt, write the new copy over the old one, then drop the old place. */
export async function vaultSetMode(id: string, mode: VaultMode): Promise<EntryMeta> {
  const meta = vaultMeta(id);
  if (!meta) throw new VaultError("missing", id);
  if (meta.mode === mode || (isLockMode(meta.mode) && isLockMode(mode))) {
    if (meta.mode !== mode) {
      const ix = readIndex();
      if (ix.entries[id]) ix.entries[id] = { ...ix.entries[id], mode };
      writeIndex(ix);
      notify();
    }
    return vaultMeta(id)!;
  }
  const secret = await vaultReveal(id);
  const next = await vaultSave(id, secret, { mode, label: meta.label, baseUrl: meta.baseUrl });
  const ix = readIndex();
  if (ix.entries[id]) {
    ix.entries[id] = { ...ix.entries[id], savedAt: meta.savedAt, lastUsed: meta.lastUsed };
    writeIndex(ix);
  }
  return next;
}

/** The secret in plain text. Only vaultFetch and the legacy Gemini wrapper call this; never render it. */
export async function vaultReveal(id: string): Promise<string> {
  if (id === "gemini") await migrateLegacyGemini();
  const s = session.get(id);
  if (s) return s.secret;
  const meta = readIndex().entries[id];
  if (!meta) throw new VaultError("missing", id);
  const blob = await idb<{ iv: Uint8Array; ct: ArrayBuffer; alg: "device" | "pass" }>("items", "get", id);
  if (!blob) throw new VaultError("missing", id);
  let key: CryptoKey | null;
  if (blob.alg === "pass") {
    if (!passKey) throw new VaultError("locked", "locked");
    key = passKey;
    touchIdle();
  } else key = await getDeviceKey(false);
  if (!key) throw new VaultError("crypto", "device key missing");
  try {
    return await open(key, blob, id);
  } catch {
    throw new VaultError("crypto", "decrypt failed");
  }
}

function markUsed(id: string) {
  const s = session.get(id);
  if (s) s.meta.lastUsed = Date.now();
  const ix = readIndex();
  if (ix.entries[id]) {
    ix.entries[id].lastUsed = Date.now();
    writeIndex(ix);
  }
  notify();
}

/** Origins a secret of this entry may go to. */
export function allowedOrigins(id: string): string[] {
  const p = providerOf(id);
  if (!p) return [];
  if (p.custom) {
    const base = vaultMeta(id)?.baseUrl ?? p.custom.defaultBase;
    try {
      return [customOrigin(base)];
    } catch {
      return [];
    }
  }
  return p.origins;
}

/** The host a tool should show next to a key ("Sent only to api.openai.com"). */
export function hostOf(id: string): string {
  return allowedOrigins(id).map((o) => o.replace(/^https?:\/\//, "")).join(", ");
}

/**
 * The only way a tool sends a secret. `url` must be absolute and on the provider's allowlist (exact origin), or this
 * throws VaultError("host") before anything is sent. Redirects are refused, cookies and the referrer are not sent.
 * For a webhook provider, pass url = "" and the stored URL is used.
 */
export async function vaultFetch(id: string, url: string, init: RequestInit = {}): Promise<Response> {
  const p = providerOf(id);
  if (!p) throw new VaultError("invalid", "provider");
  const secret = p.auth.kind === "none" ? "" : await vaultReveal(id).catch((e) => {
    if (p.auth.kind === "bearer" && p.auth.optional && e instanceof VaultError && e.kind === "missing") return "";
    throw e;
  });
  const target = new URL(p.auth.kind === "url" ? secret + (url || "") : url);
  if (p.auth.kind === "url" && p.id === "discord" && !DISCORD_WEBHOOK_RE.test(secret)) throw new VaultError("host", "webhook url");
  if (!allowedOrigins(id).includes(target.origin)) throw new VaultError("host", `refused to send a ${p.name} key to ${target.origin}`);
  const headers = new Headers(init.headers);
  for (const [k, v] of Object.entries(p.headers ?? {})) if (!headers.has(k)) headers.set(k, v);
  const a = p.auth;
  if (a.kind === "bearer" && secret) headers.set("Authorization", `Bearer ${secret}`);
  else if (a.kind === "header") headers.set(a.name, (a.prefix ?? "") + secret);
  else if (a.kind === "query") target.searchParams.set(a.name, secret);
  try {
    const res = await fetch(target.toString(), { ...init, headers, credentials: "omit", referrerPolicy: "no-referrer", redirect: "error", cache: "no-store" });
    markUsed(id);
    return res;
  } catch (e) {
    if ((e as { name?: string })?.name === "AbortError") throw e;
    const msg = scrub(e instanceof Error ? e.message : String(e));
    throw new TypeError(secret.length > 6 ? msg.split(secret).join("[key]") : msg);
  }
}

/** Plain URL without credentials for a custom entry (e.g. "http://localhost:11434"). */
export function baseUrlOf(id: string): string {
  const p = providerOf(id);
  return (vaultMeta(id)?.baseUrl ?? p?.custom?.defaultBase ?? p?.origins[0] ?? "").replace(/\/+$/, "");
}

// ---------- encrypting tool data with the vault's keys (chat history, saved prompts) ----------
export type SealedData = { iv: Uint8Array; ct: ArrayBuffer; alg: "device" | "pass" };
/** Encrypt tool data (not a secret for a provider) under the device key or the passphrase key. `id` binds it (AAD). */
export async function vaultSealData(mode: "device" | "passphrase" | "passkey", id: string, text: string): Promise<SealedData> {
  let key: CryptoKey | null;
  if (isLockMode(mode)) {
    if (!passKey) throw new VaultError("locked", "locked");
    key = passKey;
    touchIdle();
  } else key = await getDeviceKey(true);
  if (!key) throw new VaultError("crypto", "no key");
  return { ...(await seal(key, text, "data:" + id)), alg: isLockMode(mode) ? "pass" : "device" };
}
export async function vaultOpenData(blob: SealedData, id: string): Promise<string> {
  let key: CryptoKey | null;
  if (blob.alg === "pass") {
    if (!passKey) throw new VaultError("locked", "locked");
    key = passKey;
    touchIdle();
  } else key = await getDeviceKey(false);
  if (!key) throw new VaultError("crypto", "device key missing");
  try {
    return await open(key, blob, "data:" + id);
  } catch {
    throw new VaultError("crypto", "decrypt failed");
  }
}

// ---------- the lock: master key wrapped by a passphrase and/or passkeys ----------
// Entries in "passphrase" and "passkey" mode are sealed under one random master key (MK). Each unlock method stores
// MK wrapped under its own key. Unlocking unwraps MK into a non-extractable CryptoKey and zeroes the raw bytes.
// Adding an unlock method to an existing lock needs proof with an existing one (the passphrase or a passkey), so
// someone at an unlocked, unattended computer cannot add their own passkey for later.

/** Proof of an existing unlock method, needed to add or change one. */
export type LockProof = { pass: string } | { passkey: true };

/** A lock exists (passphrase and/or passkeys, or a not yet migrated pre-2026-12-06 passphrase). */
export const vaultHasLock = () => {
  const ix = readIndex();
  return !!ix.lock || !!ix.pass;
};
export const vaultHasPassphrase = () => {
  const ix = readIndex();
  return !!ix.lock?.pass || !!ix.pass;
};
/** Registered passkeys, without their wrapped keys. */
export function vaultPasskeys(): Omit<PasskeyMeta, "wrap" | "salt">[] {
  return (readIndex().lock?.passkeys ?? []).map(({ wrap: _w, salt: _s, ...rest }) => rest);
}
export const vaultLocked = () => vaultHasLock() && !passKey;
export function vaultIdleMin() {
  return readIndex().idleMin;
}
export function vaultSetIdle(min: number) {
  const ix = readIndex();
  ix.idleMin = Math.max(1, Math.min(240, Math.round(min)));
  writeIndex(ix);
  touchIdle();
  notify();
}

async function importMaster(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", raw as BufferSource, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function checkOk(key: CryptoKey, check: Wrap): Promise<boolean> {
  try {
    return (await open(key, { iv: unb64(check.iv), ct: unb64(check.ct).buffer as ArrayBuffer }, "check")) === CHECK;
  } catch {
    return false;
  }
}
async function newCheck(key: CryptoKey): Promise<Wrap> {
  const c = await seal(key, CHECK, "check");
  return { iv: b64(c.iv), ct: b64(new Uint8Array(c.ct)) };
}
async function passWrap(pass: string, raw: Uint8Array): Promise<NonNullable<Lock["pass"]>> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const kek = await deriveKey(pass, salt);
  return { salt: b64(salt), iter: PBKDF2_ITER, wrap: await sealWrap(kek, raw, "wrap:pass") };
}

/** Raw master key from the passphrase. Handles the pre-2026-12-06 format, where the PBKDF2 bits are the master key. */
async function rawFromPass(pass: string): Promise<Uint8Array> {
  const ix = readIndex();
  if (ix.lock?.pass) {
    const kek = await deriveKey(pass, unb64(ix.lock.pass.salt), ix.lock.pass.iter);
    try {
      return await openWrap(kek, ix.lock.pass.wrap, "wrap:pass");
    } catch {
      throw new VaultError("wrongPass", "wrong passphrase");
    }
  }
  if (ix.pass) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
    const raw = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64(ix.pass.salt) as BufferSource, iterations: ix.pass.iter }, base, 256));
    if (!(await checkOk(await importMaster(raw), ix.pass.check))) throw new VaultError("wrongPass", "wrong passphrase");
    return raw;
  }
  throw new VaultError("missing", "no passphrase");
}

/** Moves a pre-2026-12-06 passphrase vault to the wrapped-master-key format. Same master key, so no entry changes. */
async function migrateLegacyLock(raw: Uint8Array, pass: string): Promise<void> {
  const ix = readIndex();
  if (!ix.pass || ix.lock) return;
  ix.lock = { check: ix.pass.check, pass: await passWrap(pass, raw), passkeys: [] };
  ix.pass = null;
  writeIndex(ix);
}

// ----- WebAuthn (passkeys with the PRF extension) -----
type PrfOut = { results?: { first?: ArrayBuffer | ArrayBufferView }; enabled?: boolean };
type PkCred = PublicKeyCredential & { response: AuthenticatorAttestationResponse & { getTransports?: () => string[] } };
const asBytes = (x: ArrayBuffer | ArrayBufferView) => (x instanceof ArrayBuffer ? new Uint8Array(x) : new Uint8Array(x.buffer, x.byteOffset, x.byteLength));

/** rpId: nifkit.com on the live site and its subdomains, the page host elsewhere (localhost in dev). */
export function passkeyRpId(): string {
  const h = location.hostname;
  return h === "nifkit.com" || h.endsWith(".nifkit.com") ? "nifkit.com" : h;
}

/**
 * Can this browser lock the vault with a passkey? "yes" when the browser reports PRF support, "maybe" when it cannot
 * say (we try and handle a missing result), "no" without WebAuthn, outside a secure context, or when PRF is reported
 * unsupported. Even "yes" is a hint: some password managers report PRF and return nothing.
 */
export async function passkeySupport(): Promise<"yes" | "maybe" | "no"> {
  try {
    if (typeof window === "undefined" || !window.isSecureContext || typeof PublicKeyCredential === "undefined" || !navigator.credentials) return "no";
    const pkc = PublicKeyCredential as unknown as { getClientCapabilities?: () => Promise<Record<string, boolean | undefined>> };
    if (!pkc.getClientCapabilities) return "maybe";
    const caps = await pkc.getClientCapabilities();
    if (caps["extension:prf"] === true) return "yes";
    if (caps["extension:prf"] === false) return "no";
    return "maybe";
  } catch {
    return "maybe";
  }
}

function webauthnError(e: unknown): never {
  if (e instanceof VaultError) throw e;
  const name = (e as { name?: string })?.name;
  if (name === "NotAllowedError" || name === "AbortError") throw new VaultError("cancelled", "passkey prompt closed");
  if (name === "InvalidStateError") throw new VaultError("exists", "this passkey is already added");
  if (name === "NotSupportedError" || name === "SecurityError") throw new VaultError("passkey", "passkeys not available here");
  throw new VaultError("passkey", e instanceof Error ? e.message : String(e));
}

/** One passkey prompt for any registered passkey; returns the passkey used and its PRF output. */
async function passkeyGet(list: PasskeyMeta[]): Promise<{ pk: PasskeyMeta; prf: Uint8Array }> {
  if (!list.length) throw new VaultError("missing", "no passkey");
  let cred: PublicKeyCredential | null;
  try {
    cred = (await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rpId: list[0].rpId,
        allowCredentials: list.map((p) => ({ type: "public-key" as const, id: unb64(p.id) as BufferSource })),
        userVerification: "required",
        timeout: 120_000,
        extensions: { prf: { evalByCredential: Object.fromEntries(list.map((p) => [p.id, { first: unb64(p.salt) as BufferSource }])) } } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;
  } catch (e) {
    webauthnError(e);
  }
  if (!cred) throw new VaultError("cancelled", "no credential");
  const id = b64url(new Uint8Array(cred.rawId));
  const pk = list.find((p) => p.id === id);
  if (!pk) throw new VaultError("wrongPass", "unknown passkey");
  const first = (cred.getClientExtensionResults() as { prf?: PrfOut }).prf?.results?.first;
  if (!first) throw new VaultError("passkey", "no prf result");
  return { pk, prf: asBytes(first) };
}

async function rawFromPasskey(): Promise<Uint8Array> {
  const lock = readIndex().lock;
  if (!lock?.passkeys.length) throw new VaultError("missing", "no passkey");
  const { pk, prf } = await passkeyGet(lock.passkeys);
  const kek = await prfKey(prf, unb64(pk.salt));
  prf.fill(0);
  let raw: Uint8Array;
  try {
    raw = await openWrap(kek, pk.wrap, "wrap:pk:" + pk.id);
  } catch {
    throw new VaultError("wrongPass", "passkey did not unlock");
  }
  const ix = readIndex();
  const hit = ix.lock?.passkeys.find((p) => p.id === pk.id);
  if (hit) {
    hit.lastUsed = Date.now();
    writeIndex(ix);
  }
  return raw;
}

async function rawFromProof(proof: LockProof | undefined): Promise<Uint8Array> {
  if (!proof) throw new VaultError("locked", "confirm with your passphrase or a passkey");
  return "pass" in proof ? rawFromPass(proof.pass) : rawFromPasskey();
}

async function useMaster(raw: Uint8Array) {
  passKey = await importMaster(raw);
  raw.fill(0);
  touchIdle();
}

/** Unlock with the passphrase. A pre-2026-12-06 vault is moved to the new format on the way (same master key). */
export async function vaultUnlock(pass: string): Promise<void> {
  if (!vaultHasPassphrase()) throw new VaultError("missing", "no passphrase");
  const raw = await rawFromPass(pass);
  await migrateLegacyLock(raw, pass);
  await useMaster(raw);
  notify();
}

/** Unlock with any registered passkey (one browser prompt). */
export async function vaultUnlockPasskey(): Promise<void> {
  await useMaster(await rawFromPasskey());
  notify();
}

/**
 * Sets the passphrase. Without a lock, this creates one. With a lock, `proof` (the current passphrase or a passkey)
 * is required; the master key stays the same, so entries are not re-encrypted.
 */
export async function vaultSetPassphrase(pass: string, proof?: LockProof): Promise<void> {
  if (pass.length < 8) throw new VaultError("invalid", "passphrase too short");
  const ix = readIndex();
  let raw: Uint8Array;
  if (!ix.lock && !ix.pass) {
    raw = crypto.getRandomValues(new Uint8Array(32));
    const key = await importMaster(raw);
    const next = readIndex();
    next.lock = { check: await newCheck(key), pass: await passWrap(pass, raw), passkeys: [] };
    writeIndex(next);
  } else {
    raw = await rawFromProof(proof);
    if (readIndex().pass && proof && "pass" in proof) await migrateLegacyLock(raw, proof.pass);
    const next = readIndex();
    if (!next.lock) throw new VaultError("locked", "unlock first");
    next.lock.pass = await passWrap(pass, raw);
    writeIndex(next);
  }
  await useMaster(raw);
  notify();
}

/** Removes the passphrase. Only allowed while unlocked and when a passkey still unlocks the vault. */
export async function vaultRemovePassphrase(): Promise<void> {
  const ix = readIndex();
  if (!ix.lock?.pass) return;
  if (!passKey) throw new VaultError("locked", "unlock first");
  if (!ix.lock.passkeys.length) throw new VaultError("last", "no other way to unlock");
  ix.lock.pass = null;
  writeIndex(ix);
  notify();
}

/**
 * Registers a passkey that unlocks the vault. Without a lock, this creates the lock (the first passkey). With a lock,
 * `proof` is required (the passphrase, or `{ passkey: true }` to confirm with an existing passkey first).
 * Nothing is written unless the new passkey returned a working PRF result.
 */
export async function vaultAddPasskey(opts: { name?: string; proof?: LockProof } = {}): Promise<Omit<PasskeyMeta, "wrap" | "salt">> {
  const ix0 = readIndex();
  const fresh = !ix0.lock && !ix0.pass;
  const raw = fresh ? crypto.getRandomValues(new Uint8Array(32)) : await rawFromProof(opts.proof);
  try {
    if (!fresh && ix0.pass && opts.proof && "pass" in opts.proof) await migrateLegacyLock(raw, opts.proof.pass);
    const existing = readIndex().lock?.passkeys ?? [];
    const rpId = passkeyRpId();
    const salt = crypto.getRandomValues(new Uint8Array(32));
    let cred: PkCred | null;
    try {
      cred = (await navigator.credentials.create({
        publicKey: {
          rp: { id: rpId, name: "Nifkit" },
          // A distinct user handle per passkey: the same handle would make a platform provider replace the first passkey.
          user: { id: crypto.getRandomValues(new Uint8Array(16)) as BufferSource, name: "Nifkit key vault", displayName: "Nifkit key vault" },
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          pubKeyCredParams: [
            { type: "public-key", alg: -7 },
            { type: "public-key", alg: -257 },
          ],
          authenticatorSelection: { userVerification: "required", residentKey: "discouraged", requireResidentKey: false },
          excludeCredentials: existing.map((p) => ({ type: "public-key" as const, id: unb64(p.id) as BufferSource })),
          attestation: "none",
          timeout: 120_000,
          extensions: { prf: { eval: { first: salt as BufferSource } } } as AuthenticationExtensionsClientInputs,
        },
      })) as PkCred | null;
    } catch (e) {
      webauthnError(e);
    }
    if (!cred) throw new VaultError("cancelled", "no credential");
    const id = b64url(new Uint8Array(cred.rawId));
    const out = (cred.getClientExtensionResults() as { prf?: PrfOut }).prf;
    const transports = cred.response.getTransports?.() ?? [];
    const attach = (cred as PublicKeyCredential & { authenticatorAttachment?: string }).authenticatorAttachment;
    const kind: PasskeyMeta["kind"] = transports.includes("hybrid") ? "phone" : attach === "platform" || transports.includes("internal") ? "device" : transports.some((t) => t === "usb" || t === "nfc" || t === "ble") ? "key" : "";
    const draft: PasskeyMeta = { id, name: (opts.name || "").trim().slice(0, 40), salt: b64(salt), wrap: { iv: "", ct: "" }, rpId, kind, created: Date.now() };
    let prf: Uint8Array | null = out?.results?.first ? asBytes(out.results.first) : null;
    if (!prf) {
      // Most authenticators only answer PRF on get. enabled === false means it never will.
      const unusable = () => {
        const sig = PublicKeyCredential as unknown as { signalUnknownCredential?: (o: { rpId: string; credentialId: string }) => Promise<void> };
        sig.signalUnknownCredential?.({ rpId, credentialId: id }).catch(() => {});
        return new VaultError("passkey", "this passkey cannot unlock the vault (no PRF)");
      };
      if (out?.enabled === false) throw unusable();
      try {
        prf = (await passkeyGet([draft])).prf;
      } catch (e) {
        if (e instanceof VaultError && e.kind === "passkey") throw unusable();
        throw e;
      }
    }
    const kek = await prfKey(prf, salt);
    prf.fill(0);
    const pk: PasskeyMeta = { ...draft, wrap: await sealWrap(kek, raw, "wrap:pk:" + id) };
    // Prove the round trip before trusting it: unwrap must give the same master key.
    const back = await openWrap(kek, pk.wrap, "wrap:pk:" + id);
    if (back.length !== raw.length || back.some((b, i) => b !== raw[i])) throw new VaultError("crypto", "wrap check failed");
    back.fill(0);
    const ix = readIndex();
    if (fresh) {
      if (ix.lock || ix.pass) throw new VaultError("exists", "a lock was created meanwhile");
      ix.lock = { check: await newCheck(await importMaster(raw)), pass: null, passkeys: [pk] };
    } else {
      if (!ix.lock) throw new VaultError("locked", "unlock first");
      ix.lock.passkeys.push(pk);
    }
    writeIndex(ix);
    const { wrap: _w, salt: _s, ...pub } = pk;
    await useMaster(raw);
    notify();
    return pub;
  } finally {
    raw.fill(0);
  }
}

/** Removes one passkey. Allowed only while unlocked, and never the last way to unlock (use vaultResetPassphrase). */
export async function vaultRemovePasskey(id: string): Promise<void> {
  const ix = readIndex();
  if (!ix.lock) return;
  if (!passKey) throw new VaultError("locked", "unlock first");
  const rest = ix.lock.passkeys.filter((p) => p.id !== id);
  if (rest.length === ix.lock.passkeys.length) return;
  if (!rest.length && !ix.lock.pass) throw new VaultError("last", "no other way to unlock");
  ix.lock.passkeys = rest;
  writeIndex(ix);
  notify();
}

export function vaultRenamePasskey(id: string, name: string) {
  const ix = readIndex();
  const p = ix.lock?.passkeys.find((x) => x.id === id);
  if (!p) return;
  p.name = name.trim().slice(0, 40);
  writeIndex(ix);
  notify();
}

export function vaultLock() {
  passKey = null;
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = null;
  notify();
}

/** Forgets the lock (passphrase and passkeys) and every entry locked with it: for a forgotten passphrase or a lost passkey. */
export async function vaultResetPassphrase(): Promise<void> {
  const ix = readIndex();
  for (const m of Object.values(ix.entries)) if (isLockMode(m.mode)) await vaultRemove(m.id, false);
  const after = readIndex();
  after.pass = null;
  after.lock = null;
  writeIndex(after);
  passKey = null;
  notify();
}

// ---------- hygiene ----------
/** Removes any known secret, plus bearer tokens and key=... query values, from a string (error messages, logs). */
export function scrub(text: string): string {
  let out = String(text);
  for (const { secret } of session.values()) if (secret.length > 6) out = out.split(secret).join("[key]");
  return out
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, "$1[key]")
    .replace(/([?&](?:api_key|key|token|apikey|client_id)=)[^&\s"']+/gi, "$1[key]")
    .replace(/\b(sk-(?:ant-|or-|proj-)?|gsk_|xai-|pplx-|fc-|AIza)[A-Za-z0-9_-]{8,}/g, "[key]")
    .replace(/(discord(?:app)?\.com\/api(?:\/v\d+)?\/webhooks\/\d+\/)[A-Za-z0-9_-]+/g, "$1[key]");
}

/** Reads KEY=value lines (.env) or a JSON object; returns provider ids with the value found. Nothing leaves the page. */
export function parseEnvFile(text: string): { provider: string; name: string; value: string; baseUrl?: string }[] {
  const pairs: [string, string][] = [];
  const trimmed = text.trim();
  if (trimmed.startsWith("{")) {
    try {
      for (const [k, v] of Object.entries(JSON.parse(trimmed) as Record<string, unknown>)) if (typeof v === "string") pairs.push([k, v]);
    } catch {}
  } else {
    for (const line of text.split(/\r?\n/)) {
      const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
      if (!m) continue;
      let v = m[2];
      if (/^(['"]).*\1$/.test(v)) v = v.slice(1, -1);
      else v = v.replace(/\s+#.*$/, "");
      pairs.push([m[1], v]);
    }
  }
  const out: { provider: string; name: string; value: string; baseUrl?: string }[] = [];
  const seen = new Set<string>();
  for (const [name, value] of pairs) {
    if (!value) continue;
    const p = Object.values(PROVIDERS).find((x) => x.id === name.toLowerCase() || x.env.includes(name.toUpperCase()));
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id);
    if (p.custom) {
      const base = /^https?:\/\//.test(value) ? value : `http://${value}`;
      out.push({ provider: p.id, name, value: "", baseUrl: base.replace(/\/+$/, "") });
    } else out.push({ provider: p.id, name, value });
  }
  return out;
}
