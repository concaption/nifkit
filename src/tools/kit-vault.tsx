"use client";
// Kit UI for the key vault (src/lib/key-vault.ts): add, use, lock and remove bring-your-own-key secrets.
// Strings: common.vault* (src/messages/en.json); VAULT_EN below is the English fallback for places without `c`
// (Settings, the tk-ai key panel). Keep the two in sync. Design: memory/features/key-vault.md.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ExternalLink, Eye, KeyRound, Lock, Passkey, Plus, ShieldCheck, Trash2, Unlock, Upload } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { pageIntlLocale } from "@/lib/i18n";
import {
  hostOf,
  isLockMode,
  parseEnvFile,
  passkeySupport,
  PROVIDERS,
  providerOf,
  VAULT_EVENT,
  VaultError,
  vaultAddPasskey,
  vaultHas,
  vaultHasLock,
  vaultHasPassphrase,
  vaultIdleMin,
  vaultList,
  vaultLock,
  vaultLocked,
  vaultMeta,
  vaultPasskeys,
  vaultRemove,
  vaultRemoveAll,
  vaultRemovePasskey,
  vaultRemovePassphrase,
  vaultResetPassphrase,
  vaultSave,
  vaultSetIdle,
  vaultSetMode,
  vaultSetPassphrase,
  vaultUnlock,
  vaultUnlockPasskey,
  type EntryMeta,
  type LockProof,
  type VaultMode,
} from "@/lib/key-vault";
import { cn } from "@/lib/utils";
import { ChipGroup } from "./kit-chips";

export const VAULT_EN: Record<string, string> = {
  vaultGetKey: "Get a {name} key",
  vaultKeyLabel: "{name} key",
  vaultReveal: "Hold to show",
  vaultBaseUrl: "Server address",
  vaultSave: "Save key",
  vaultMode: "Keep it",
  vaultModeSession: "This session only",
  vaultModeDevice: "On this device",
  vaultModePass: "Locked with a passphrase",
  vaultModeSessionHint: "Kept in this tab's memory only. Gone when you close or reload the tab.",
  vaultModeDeviceHint: "Encrypted in this browser with a key that scripts cannot export. Good for your own computer.",
  vaultModePassHint: "Encrypted with your passphrase. Asked once per visit, locks itself after {min} minutes idle. Best on shared computers.",
  vaultNewPass: "Choose a passphrase",
  vaultConfirmPass: "Repeat the passphrase",
  vaultPassMismatch: "The two passphrases do not match.",
  vaultPassShort: "Use at least 8 characters.",
  vaultUnlockTitle: "Your saved keys are locked",
  vaultPassphrase: "Passphrase",
  vaultUnlock: "Unlock",
  vaultWrongPass: "That passphrase is not right. Try again.",
  vaultForgot: "Lost your passphrase or passkey? Remove the locked keys",
  vaultLockNow: "Lock now",
  vaultSaved: "{name} key saved",
  vaultSentTo: "Sent only to {host}, straight from your browser. Never to Nifkit.",
  vaultLastUsed: "Last used {when}",
  vaultNeverUsed: "Not used yet",
  vaultRemove: "Remove",
  vaultRemoveAll: "Remove all keys",
  vaultRemoveAllConfirm: "Remove every saved key from this browser?",
  vaultConfirm: "Yes, remove",
  vaultCancel: "Cancel",
  vaultImport: "Import from a .env or JSON file",
  vaultImportFound: "Found {n} keys. Tick the ones to save:",
  vaultImportNone: "No known keys in that file. Use names like OPENAI_API_KEY or GROQ_API_KEY.",
  vaultImportSave: "Save selected",
  vaultImportNote: "The file is read in your browser and never uploaded.",
  vaultEnvNote: "Self-hosting? Never put keys in NEXT_PUBLIC_ variables: Next.js copies them into the public JavaScript.",
  vaultKeys: "Your API keys",
  vaultNone: "No keys saved yet.",
  vaultIdle: "Lock after",
  vaultMin: "{n} min",
  vaultErrInvalid: "That does not look right. Check the value and try again.",
  vaultErrWebhook: "Paste a Discord webhook URL: https://discord.com/api/webhooks/...",
  vaultErrBase: "Use an https:// address, or http:// on localhost.",
  vaultErrStorage: "This browser would not store the key (a private window, or storage is blocked). Choose This session only.",
  vaultErrLocked: "Unlock your keys first.",
  vaultErrVerify: "{name} did not accept this key: {msg}",
  vaultErrHost: "Blocked: a key may only be sent to its own provider.",
  vaultLabel: "Name",
  vaultLocked: "Locked",
  vaultNoKeyNeeded: "No key needed for a local server. Optional for LM Studio and custom servers.",
  vaultAddAnother: "Add another",
  vaultChange: "Replace",
  vaultWhy: "How your key is kept",
  vaultManage: "Key",
  vaultErrBadKey: "{name} did not accept your key. Check it, or replace it.",
  vaultErrQuota: "{name} says you hit a rate limit or ran out of credit. Wait a moment, or check your plan.",
  vaultErrNetwork: "Could not reach {name}. Check your connection or an ad blocker, then try again.",
  vaultErrLocal: "Could not reach your server at {host}. Is it running, and does it allow this site (see the setup steps)?",
  vaultErrOther: "{name} answered with an error: {msg}",
  vaultErrMissing: "Add your {name} key first.",
  vaultModeKey: "Locked with a passkey",
  vaultModeKeyHint: "Unlock with Face ID, fingerprint, Windows Hello or a security key; keys can't be read without it. Locks itself after {min} minutes idle.",
  vaultKeyLoss: "If you lose this passkey, the keys locked with it are gone for good, unless you also add a backup passkey or a passphrase. Nifkit cannot recover them.",
  vaultKeyNo: "This browser cannot lock keys with a passkey. It needs passkey PRF support: a recent Chrome, Edge, Safari or Firefox.",
  vaultKeyMaybe: "Your browser will ask for Face ID, fingerprint, Windows Hello or a security key.",
  vaultKeyCreate: "Create passkey and save",
  vaultUnlockKey: "Unlock with passkey",
  vaultOr: "or",
  vaultPasskeys: "Passkeys",
  vaultLockTitle: "Unlocking locked keys",
  vaultLockNone: "Nothing is locked yet. Lock keys with a passkey or a passphrase to need Face ID, a fingerprint, a security key or your passphrase before they can be used.",
  vaultAddKey: "Add a passkey",
  vaultAddBackup: "Add a backup passkey",
  vaultKeyName: "Passkey name (optional)",
  vaultKeyDefault: "Passkey {n}",
  vaultKindDevice: "built into a device",
  vaultKindKey: "security key",
  vaultKindPhone: "phone",
  vaultAdded: "Added {date}",
  vaultProofTitle: "Confirm it's you first",
  vaultProofKey: "Confirm with a passkey",
  vaultProofKeyNote: "Your browser asks for an existing passkey first, then for the new one.",
  vaultProofPass: "Confirm with the passphrase",
  vaultCurrentPass: "Current passphrase",
  vaultPassSet: "Passphrase",
  vaultPassOn: "A passphrase also unlocks your keys.",
  vaultPassOff: "No passphrase. Add one as a backup in case a passkey is lost.",
  vaultAddPass: "Add a passphrase",
  vaultChangePass: "Change passphrase",
  vaultRemovePass: "Remove passphrase",
  vaultBackupTip: "Only one way to unlock. Add a backup passkey (another device or a security key) or a passphrase, or a lost passkey means lost keys.",
  vaultKeyDone: "Passkey added.",
  vaultErrCancelled: "The passkey prompt was closed or timed out. Nothing changed.",
  vaultErrNoPrf: "This passkey cannot lock keys: its provider does not support it. Try your device's built-in passkey or a security key.",
  vaultErrExists: "That passkey is already added. Use another device or security key for the backup.",
  vaultErrLast: "This is the only way left to unlock. Add another passkey or a passphrase first.",
  vaultErrUnlockKey: "That passkey did not unlock your keys. Try another one, or the passphrase.",
  vaultMoveTo: "Keep it",
};

/** Vault strings: the tool's common strings over the English fallback. */
export function vaultStrings(c?: Record<string, string>): Record<string, string> {
  if (!c) return VAULT_EN;
  const out = { ...VAULT_EN };
  for (const k in VAULT_EN) if (c[k]) out[k] = c[k];
  return out;
}
const f = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

/** Friendly text for any vault error. */
export function vaultErrorText(e: unknown, s: Record<string, string>, name = ""): string {
  if (e instanceof VaultError) {
    if (e.kind === "locked") return s.vaultErrLocked;
    if (e.kind === "wrongPass") return /passkey/.test(e.message) ? s.vaultErrUnlockKey : s.vaultWrongPass;
    if (e.kind === "host") return s.vaultErrHost;
    if (e.kind === "storage" || e.kind === "crypto") return s.vaultErrStorage;
    if (e.kind === "invalid") return /webhook/.test(e.message) ? s.vaultErrWebhook : /base/.test(e.message) ? s.vaultErrBase : s.vaultErrInvalid;
    if (e.kind === "missing") return f(s.vaultKeyLabel, { name });
    if (e.kind === "cancelled") return s.vaultErrCancelled;
    if (e.kind === "passkey") return s.vaultErrNoPrf;
    if (e.kind === "exists") return s.vaultErrExists;
    if (e.kind === "last") return s.vaultErrLast;
  }
  return s.vaultErrStorage;
}

/** Re-renders on any vault change (this tab or another). */
export function useVault() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    const onStorage = (e: StorageEvent) => (e.key === "nifkit:vault" || e.key === null) && bump();
    window.addEventListener(VAULT_EVENT, bump);
    window.addEventListener("storage", onStorage);
    bump();
    return () => {
      window.removeEventListener(VAULT_EVENT, bump);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  // tick 0 = server render / first paint: report nothing saved so SSR and hydration agree.
  return {
    ready: tick > 0,
    list: tick > 0 ? vaultList() : [],
    has: (id: string) => tick > 0 && vaultHas(id),
    meta: (id: string) => (tick > 0 ? vaultMeta(id) : undefined),
    locked: tick > 0 && vaultLocked(),
    /** A lock exists (passphrase and/or passkeys). Kept under this name for the tools that predate passkeys. */
    hasPass: tick > 0 && vaultHasLock(),
    hasLock: tick > 0 && vaultHasLock(),
    /** A passphrase is one of the unlock methods. */
    passphrase: tick > 0 && vaultHasPassphrase(),
    passkeys: tick > 0 ? vaultPasskeys() : [],
    /** True when this entry needs an unlock before use. */
    needsUnlock: (id: string) => tick > 0 && isLockMode(vaultMeta(id)?.mode ?? "") && vaultLocked(),
  };
}

function when(ts: number | undefined, s: Record<string, string>): string {
  if (!ts) return s.vaultNeverUsed;
  const sec = Math.round((ts - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(pageIntlLocale(), { numeric: "auto" });
  const a = Math.abs(sec);
  const v = a < 60 ? rtf.format(sec, "second") : a < 3600 ? rtf.format(Math.round(sec / 60), "minute") : a < 86400 ? rtf.format(Math.round(sec / 3600), "hour") : rtf.format(Math.round(sec / 86400), "day");
  return f(s.vaultLastUsed, { when: v });
}

/** Password input with a hold-to-reveal button (pointer or Space/Enter held). Hides again on release or blur. */
export function SecretInput({ label, value, onChange, name, placeholder, s, autoFocus }: { label: string; value: string; onChange: (v: string) => void; name: string; placeholder?: string; s: Record<string, string>; autoFocus?: boolean }) {
  const [show, setShow] = useState(false);
  const hide = () => setShow(false);
  return (
    <div className="relative min-w-0 flex-1 basis-60">
      <Input
        label={label}
        type={show ? "text" : "password"}
        name={name}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        dir="ltr"
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        onBlur={hide}
        className="pe-11"
        data-private=""
        data-mp-no-track=""
        data-hj-suppress=""
      />
      <IconButton
        type="button"
        label={s.vaultReveal}
        title={s.vaultReveal}
        size="sm"
        className="absolute bottom-1.5 end-1.5"
        onPointerDown={() => setShow(true)}
        onPointerUp={hide}
        onPointerLeave={hide}
        onPointerCancel={hide}
        onKeyDown={(e) => {
          if (e.key === " " || e.key === "Enter") {
            e.preventDefault();
            setShow(true);
          }
        }}
        onKeyUp={hide}
        onBlur={hide}
      >
        <Eye size={15} aria-hidden="true" />
      </IconButton>
    </div>
  );
}

/** Passkey support in this browser: null while checking. See passkeySupport() in key-vault.ts. */
export function usePasskeySupport(): "yes" | "maybe" | "no" | null {
  const [v, setV] = useState<"yes" | "maybe" | "no" | null>(null);
  useEffect(() => {
    let live = true;
    passkeySupport().then((x) => live && setV(x));
    return () => {
      live = false;
    };
  }, []);
  return v;
}

/** Unlock the locked keys: with a passkey (one browser prompt) and/or the passphrase, whichever the vault has. */
export function UnlockForm({ s, className }: { s: Record<string, string>; className?: string }) {
  const v = useVault();
  const [p, setP] = useState("");
  const [busy, setBusy] = useState<"" | "pass" | "key">("");
  const [err, setErr] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const withKey = v.passkeys.length > 0;
  const withPass = v.passphrase;
  const unlockKey = async () => {
    setBusy("key");
    setErr(null);
    try {
      await vaultUnlockPasskey();
    } catch (x) {
      setErr(vaultErrorText(x, s));
    } finally {
      setBusy("");
    }
  };
  return (
    <form
      className={cn("space-y-2 rounded-2xl border border-border bg-surface-section px-4 py-3", className)}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!p) return;
        setBusy("pass");
        setErr(null);
        try {
          await vaultUnlock(p);
          setP("");
        } catch (x) {
          setErr(vaultErrorText(x, s));
        } finally {
          setBusy("");
        }
      }}
    >
      <p className="flex items-center gap-2 text-sm font-medium text-text-primary">
        <Lock size={15} aria-hidden="true" className="shrink-0 text-brand-primary" />
        {s.vaultUnlockTitle}
      </p>
      {withKey && (
        <Button type="button" variant={withPass ? "secondary" : "primary"} isLoading={busy === "key"} disabled={!!busy} className="gap-1.5" onClick={unlockKey}>
          <Passkey size={15} aria-hidden="true" />
          {s.vaultUnlockKey}
        </Button>
      )}
      {withKey && withPass && <p className="text-xs text-text-tertiary">{s.vaultOr}</p>}
      {withPass && (
        <div className="flex flex-wrap items-end gap-2">
          <SecretInput label={s.vaultPassphrase} name="nifkit-vault-passphrase" value={p} onChange={setP} s={s} />
          <Button type="submit" variant="primary" isLoading={busy === "pass"} disabled={!p || !!busy} className="gap-1.5">
            <Unlock size={15} aria-hidden="true" />
            {s.vaultUnlock}
          </Button>
        </div>
      )}
      {err && (
        <p role="alert" className="text-sm text-semantic-error">
          {err}
        </p>
      )}
      {forgot ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Button type="button" size="sm" variant="danger" onClick={() => vaultResetPassphrase().then(() => setForgot(false))}>
            {s.vaultConfirm}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setForgot(false)}>
            {s.vaultCancel}
          </Button>
        </div>
      ) : (
        <button type="button" className="text-xs text-text-tertiary underline-offset-2 hover:underline" onClick={() => setForgot(true)}>
          {s.vaultForgot}
        </button>
      )}
    </form>
  );
}

export type VaultKeyPanelProps = {
  c?: Record<string, string>;
  /** Providers this tool can use, in display order. */
  providers: string[];
  /** Selected provider (controlled). Defaults to the first saved one, else the first in the list. */
  value?: string;
  onChange?: (provider: string) => void;
  /** Entry id inside the provider (webhooks, several servers). Default: the provider id itself. */
  entry?: string;
  /** Called with the plain key before saving; throw to refuse it (e.g. a free "list models" call). */
  verify?: (provider: string, secret: string, baseUrl?: string) => Promise<void>;
  /** Shown above the form, e.g. what the key is for. */
  intro?: ReactNode;
  /** Extra content shown inside the saved row (e.g. a model picker). */
  savedExtra?: ReactNode;
  className?: string;
  /** Hide the provider chips even when there are several providers (the tool shows its own picker). */
  hidePicker?: boolean;
};

/**
 * Set up, use and remove one provider's key. Compact once saved: provider, last 4 characters, exact host, last used,
 * storage mode, Remove. Locked passphrase entries show the unlock form.
 */
export function VaultKeyPanel({ c, providers, value, onChange, entry, verify, intro, savedExtra, className, hidePicker }: VaultKeyPanelProps) {
  const s = vaultStrings(c);
  const v = useVault();
  const [own, setOwn] = useState<string | null>(null);
  const firstSaved = providers.find((p) => v.has(p));
  const provider = value ?? own ?? firstSaved ?? providers[0];
  const pick = (p: string) => {
    setOwn(p);
    onChange?.(p);
  };
  const id = entry ?? provider;
  const p = PROVIDERS[provider];
  const meta = v.meta(id);
  const [replace, setReplace] = useState(false);
  useEffect(() => setReplace(false), [id]);

  return (
    <div className={cn("space-y-3", className)}>
      {providers.length > 1 && !hidePicker && (
        <ChipGroup
          label={s.vaultKeys}
          size="sm"
          value={provider}
          onChange={pick}
          options={providers.map((x) => ({ value: x, label: PROVIDERS[x]?.name ?? x, dir: "ltr" as const, icon: v.has(x) ? <KeyRound size={13} aria-hidden="true" className="text-semantic-success" /> : undefined }))}
        />
      )}
      {p && meta && !replace ? (
        v.needsUnlock(id) ? (
          <UnlockForm s={s} />
        ) : (
          <SavedRow meta={meta} s={s} extra={savedExtra} onReplace={() => setReplace(true)} />
        )
      ) : p ? (
        <AddKeyForm key={id} id={id} s={s} verify={verify} intro={intro} onDone={() => setReplace(false)} onCancel={meta ? () => setReplace(false) : undefined} />
      ) : null}
    </div>
  );
}

function modeLabel(m: VaultMode, s: Record<string, string>) {
  return m === "session" ? s.vaultModeSession : m === "passphrase" ? s.vaultModePass : m === "passkey" ? s.vaultModeKey : s.vaultModeDevice;
}

function SavedRow({ meta, s, extra, onReplace }: { meta: EntryMeta; s: Record<string, string>; extra?: ReactNode; onReplace: () => void }) {
  const p = providerOf(meta.id)!;
  const name = p.name + (meta.label ? ` (${meta.label})` : "");
  return (
    <div className="flex flex-wrap items-end gap-x-3 gap-y-2 rounded-2xl border border-border bg-surface-section px-4 py-3">
      <div className="min-w-0 flex-1 basis-60 text-[13px]">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium text-text-primary">
          <KeyRound size={15} aria-hidden="true" className="shrink-0 text-semantic-success" />
          {f(s.vaultSaved, { name })}
          {meta.hint && (
            <span dir="ltr" className="font-mono text-xs text-text-tertiary">
              ...{meta.hint}
            </span>
          )}
          <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-normal text-text-secondary">{modeLabel(meta.mode, s)}</span>
        </p>
        <p className="mt-0.5 text-xs text-text-tertiary">
          {f(s.vaultSentTo, { host: "⁨" + hostOf(meta.id) + "⁩" })} {when(meta.lastUsed, s)}.
        </p>
      </div>
      {extra}
      <div className="flex gap-1">
        <Button type="button" size="sm" variant="ghost" onClick={onReplace}>
          {s.vaultChange}
        </Button>
        <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => vaultRemove(meta.id)}>
          <Trash2 size={14} aria-hidden="true" />
          {s.vaultRemove}
        </Button>
      </div>
    </div>
  );
}

function AddKeyForm({ id, s, verify, intro, onDone, onCancel }: { id: string; s: Record<string, string>; verify?: VaultKeyPanelProps["verify"]; intro?: ReactNode; onDone: () => void; onCancel?: () => void }) {
  const p = providerOf(id)!;
  const v = useVault();
  const support = usePasskeySupport();
  const [secret, setSecret] = useState("");
  const [base, setBase] = useState(p.custom?.defaultBase ?? "");
  const [mode, setMode] = useState<VaultMode>("device");
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [cur, setCur] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const keyless = p.auth.kind === "none" || (p.auth.kind === "bearer" && p.auth.optional);
  const idle = vaultIdleMin();
  // What this save has to set up first.
  const newPass = mode === "passphrase" && !v.passphrase; // a passphrase, proven with a passkey when a lock exists
  const firstKey = mode === "passkey" && v.passkeys.length === 0; // a passkey, proven with the passphrase when a lock exists
  const keyProof = firstKey && v.hasLock;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (newPass) {
      if (p1.length < 8) return setErr(s.vaultPassShort);
      if (p1 !== p2) return setErr(s.vaultPassMismatch);
    }
    if (keyProof && !cur) return setErr(s.vaultErrLocked);
    setBusy(true);
    try {
      if (verify) {
        try {
          await verify(p.id, secret.trim(), p.custom ? base : undefined);
        } catch (x) {
          const msg = x instanceof Error ? x.message : String(x);
          throw new Error(f(s.vaultErrVerify, { name: p.name, msg }));
        }
      }
      if (newPass) await vaultSetPassphrase(p1, vaultHasLock() ? { passkey: true } : undefined);
      if (firstKey) await vaultAddPasskey({ name: f(s.vaultKeyDefault, { n: 1 }), proof: keyProof ? { pass: cur } : undefined });
      await vaultSave(id, secret, { mode, baseUrl: p.custom ? base : undefined, label: id.includes(":") ? id.split(":")[1] : undefined });
      setSecret("");
      setP1("");
      setP2("");
      setCur("");
      onDone();
    } catch (x) {
      setErr(x instanceof VaultError ? vaultErrorText(x, s, p.name) : x instanceof Error ? x.message : String(x));
    } finally {
      setBusy(false);
    }
  }

  const modes = (
    <ChipGroup label={s.vaultMode} showLabel="inline" size="sm" value={mode} onChange={setMode} options={modeOptions(s, support)} />
  );
  if (isLockMode(mode) && v.hasLock && v.locked)
    return (
      <div className="space-y-2">
        <UnlockForm s={s} />
        {modes}
      </div>
    );

  return (
    <form className="panel space-y-3" onSubmit={save} autoComplete="off">
      {intro && <div className="text-sm text-text-secondary">{intro}</div>}
      {p.keyUrl && (
        <a href={p.keyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-brand-primary underline-offset-2 hover:underline">
          {f(s.vaultGetKey, { name: p.name })}
          <ExternalLink size={13} aria-hidden="true" />
        </a>
      )}
      {p.custom && <Input label={s.vaultBaseUrl} dir="ltr" value={base} onChange={(e) => setBase(e.target.value)} spellCheck={false} autoComplete="off" />}
      <div className="flex flex-wrap items-end gap-2">
        {p.auth.kind !== "none" && <SecretInput label={f(s.vaultKeyLabel, { name: p.name })} name={`${p.id}-api-key`} value={secret} onChange={setSecret} placeholder={p.placeholder} s={s} />}
        <Button type="submit" variant="primary" isLoading={busy} disabled={busy || (!keyless && !secret.trim())} className="gap-1.5">
          {firstKey && <Passkey size={15} aria-hidden="true" />}
          {firstKey ? s.vaultKeyCreate : s.vaultSave}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            {s.vaultCancel}
          </Button>
        )}
      </div>
      {keyless && <p className="text-xs text-text-tertiary">{s.vaultNoKeyNeeded}</p>}
      <div className="space-y-1.5">
        {modes}
        <p className="flex items-start gap-1.5 text-xs text-text-tertiary">
          <ShieldCheck size={13} aria-hidden="true" className="mt-0.5 shrink-0" />
          {mode === "session" ? s.vaultModeSessionHint : mode === "passphrase" ? f(s.vaultModePassHint, { min: idle }) : mode === "passkey" ? f(s.vaultModeKeyHint, { min: idle }) : s.vaultModeDeviceHint}
        </p>
        {support === "no" && <p className="text-xs text-text-tertiary">{s.vaultKeyNo}</p>}
      </div>
      {firstKey && (
        <div role="note" className="space-y-1 rounded-xl border border-semantic-warning/40 bg-semantic-warning/5 px-3 py-2 text-xs text-text-secondary">
          <p className="font-medium text-text-primary">{s.vaultKeyLoss}</p>
          <p>{s.vaultKeyMaybe}</p>
        </div>
      )}
      {keyProof && (
        <div className="space-y-1">
          <p className="text-xs text-text-secondary">{s.vaultProofTitle}</p>
          <SecretInput label={s.vaultCurrentPass} name="nifkit-vault-current-passphrase" value={cur} onChange={setCur} s={s} />
        </div>
      )}
      {newPass && (
        <div className="flex flex-wrap gap-2">
          <SecretInput label={s.vaultNewPass} name="nifkit-vault-new-passphrase" value={p1} onChange={setP1} s={s} />
          <SecretInput label={s.vaultConfirmPass} name="nifkit-vault-confirm-passphrase" value={p2} onChange={setP2} s={s} />
        </div>
      )}
      {err && (
        <p role="alert" className="text-sm text-semantic-error">
          {err}
        </p>
      )}
      <p className="text-xs text-text-tertiary">{f(s.vaultSentTo, { host: "\u2068" + (p.custom ? base.replace(/^https?:\/\//, "") : hostOf(p.id)) + "\u2069" })}</p>
    </form>
  );
}

function modeOptions(s: Record<string, string>, support?: "yes" | "maybe" | "no" | null) {
  return [
    { value: "session" as const, label: s.vaultModeSession },
    { value: "device" as const, label: s.vaultModeDevice },
    { value: "passphrase" as const, label: s.vaultModePass },
    { value: "passkey" as const, label: s.vaultModeKey, disabled: support === "no", title: support === "no" ? s.vaultKeyNo : undefined },
  ];
}

/** Import keys from a local .env or JSON file. Parsed in the browser; shows hints only. */
export function VaultImport({ s }: { s: Record<string, string> }) {
  const input = useRef<HTMLInputElement>(null);
  const [found, setFound] = useState<ReturnType<typeof parseEnvFile> | null>(null);
  const [pickd, setPicked] = useState<string[]>([]);
  const [mode, setMode] = useState<VaultMode>("device");
  const [err, setErr] = useState<string | null>(null);
  const onFile = useCallback(async (file: File) => {
    setErr(null);
    const list = parseEnvFile(await file.text());
    setFound(list);
    setPicked(list.map((x) => x.provider));
  }, []);
  return (
    <div className="space-y-2">
      <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => input.current?.click()}>
        <Upload size={14} aria-hidden="true" />
        {s.vaultImport}
      </Button>
      <input
        ref={input}
        type="file"
        accept=".env,.json,.txt,text/plain,application/json"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onFile(file);
        }}
      />
      <p className="text-xs text-text-tertiary">
        {s.vaultImportNote} {s.vaultEnvNote}
      </p>
      {found &&
        (found.length ? (
          <div className="space-y-2 rounded-2xl border border-border bg-surface-section px-4 py-3">
            <p className="text-sm text-text-primary">{f(s.vaultImportFound, { n: found.length })}</p>
            <ChipGroup
              label={s.vaultImport}
              multi
              size="sm"
              value={pickd}
              onChange={setPicked}
              options={found.map((x) => ({ value: x.provider, dir: "ltr" as const, label: `${PROVIDERS[x.provider].name}${x.value.length > 8 ? " ..." + x.value.slice(-4) : x.baseUrl ? " " + x.baseUrl : ""}` }))}
            />
            <ChipGroup label={s.vaultMode} showLabel="inline" size="sm" value={mode} onChange={setMode} options={modeOptions(s).filter((o) => !isLockMode(o.value) || (vaultHasLock() && !vaultLocked()))} />
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={!pickd.length}
              onClick={async () => {
                try {
                  for (const x of found) if (pickd.includes(x.provider)) await vaultSave(x.provider, x.value, { mode, baseUrl: x.baseUrl });
                  setFound(null);
                } catch (e) {
                  setErr(vaultErrorText(e, s));
                }
              }}
            >
              {s.vaultImportSave}
            </Button>
          </div>
        ) : (
          <p className="text-sm text-text-secondary">{s.vaultImportNone}</p>
        ))}
      {err && (
        <p role="alert" className="text-sm text-semantic-error">
          {err}
        </p>
      )}
    </div>
  );
}

/** Every saved key: remove one or all, lock, idle time, import. For Settings and a tool's "Your API keys" section. */
export function VaultManager({ c, className }: { c?: Record<string, string>; className?: string }) {
  const s = vaultStrings(c);
  const v = useVault();
  const [confirm, setConfirm] = useState(false);
  const [moving, setMoving] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className={cn("space-y-3", className)}>
      {v.locked && <UnlockForm s={s} />}
      {err && (
        <p role="alert" className="text-sm text-semantic-error">
          {err}
        </p>
      )}
      {v.list.length ? (
        <ul className="divide-y divide-border rounded-2xl border border-border">
          {v.list.map((m) => {
            const p = providerOf(m.id);
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-[13px]">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="flex flex-wrap items-center gap-2 font-medium text-text-primary">
                    {p?.name ?? m.provider}
                    {m.label && <span className="text-text-secondary">{m.label}</span>}
                    {m.hint && (
                      <span dir="ltr" className="font-mono text-xs text-text-tertiary">
                        ...{m.hint}
                      </span>
                    )}
                    <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-normal text-text-secondary">{modeLabel(m.mode, s)}</span>
                  </p>
                  <p className="text-xs text-text-tertiary">
                    <span dir="ltr">{hostOf(m.id)}</span> · {when(m.lastUsed, s)}
                  </p>
                </div>
                <Select
                  size="sm"
                  aria-label={`${s.vaultMoveTo}: ${p?.name ?? m.provider}`}
                  value={m.mode}
                  disabled={!!moving}
                  onChange={async (x) => {
                    setMoving(m.id);
                    setErr(null);
                    try {
                      await vaultSetMode(m.id, x as VaultMode);
                    } catch (e) {
                      setErr(vaultErrorText(e, s, p?.name));
                    } finally {
                      setMoving(null);
                    }
                  }}
                  options={modeOptions(s).map((o) => ({ value: o.value, label: o.label, disabled: isLockMode(o.value) && (!v.hasLock || v.locked) && !isLockMode(m.mode) }))}
                  containerClassName="w-52"
                />
                <IconButton label={`${s.vaultRemove} ${p?.name ?? ""}`} size="sm" onClick={() => vaultRemove(m.id)}>
                  <Trash2 size={14} aria-hidden="true" />
                </IconButton>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-text-secondary">{s.vaultNone}</p>
      )}
      <div className="flex flex-wrap items-end gap-2">
        {v.hasPass && !v.locked && (
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => vaultLock()}>
            <Lock size={14} aria-hidden="true" />
            {s.vaultLockNow}
          </Button>
        )}
        {v.hasPass && (
          <Select
            size="sm"
            label={s.vaultIdle}
            value={String(vaultIdleMin())}
            onChange={(x) => vaultSetIdle(Number(x))}
            options={[5, 15, 60].map((n) => ({ value: String(n), label: f(s.vaultMin, { n }) }))}
            containerClassName="w-32"
          />
        )}
        {(v.list.length > 0 || v.hasPass) &&
          (confirm ? (
            <span className="flex flex-wrap items-center gap-2 text-sm text-text-primary">
              {s.vaultRemoveAllConfirm}
              <Button type="button" size="sm" variant="danger" onClick={() => vaultRemoveAll().then(() => setConfirm(false))}>
                {s.vaultConfirm}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setConfirm(false)}>
                {s.vaultCancel}
              </Button>
            </span>
          ) : (
            <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => setConfirm(true)}>
              <Trash2 size={14} aria-hidden="true" />
              {s.vaultRemoveAll}
            </Button>
          ))}
      </div>
      {!v.locked && <LockSettings s={s} />}
      <VaultImport s={s} />
    </div>
  );
}

/** Passkeys and passphrase that unlock the locked keys: add a (backup) passkey, remove one, add/change/remove the passphrase. */
export function LockSettings({ s }: { s: Record<string, string> }) {
  const v = useVault();
  const support = usePasskeySupport();
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [cur, setCur] = useState("");
  const [passForm, setPassForm] = useState(false);
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const methods = v.passkeys.length + (v.passphrase ? 1 : 0);
  const proveWithKey = v.passkeys.length > 0;
  const needCur = v.hasLock && !proveWithKey; // only a passphrase exists: prove with it
  const run = async (tag: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(tag);
    setErr(null);
    setDone(null);
    try {
      await fn();
      if (ok) setDone(ok);
      return true;
    } catch (e) {
      setErr(vaultErrorText(e, s));
      return false;
    } finally {
      setBusy("");
    }
  };
  const proof = (): LockProof | undefined => (!v.hasLock ? undefined : proveWithKey ? { passkey: true } : { pass: cur });
  const kindLabel = (k: string) => (k === "device" ? s.vaultKindDevice : k === "key" ? s.vaultKindKey : k === "phone" ? s.vaultKindPhone : "");
  const dateFmt = (ts: number) => new Intl.DateTimeFormat(pageIntlLocale(), { dateStyle: "medium" }).format(ts);

  return (
    <section className="space-y-2.5 rounded-2xl border border-border px-4 py-3" aria-label={s.vaultLockTitle}>
      <p className="flex items-center gap-2 text-sm font-medium text-text-primary">
        <Passkey size={15} aria-hidden="true" className="shrink-0 text-brand-primary" />
        {s.vaultLockTitle}
      </p>
      {!v.hasLock && <p className="text-xs text-text-secondary">{s.vaultLockNone}</p>}
      {v.hasLock && methods === 1 && <p className="text-xs text-semantic-warning">{s.vaultBackupTip}</p>}
      {v.passkeys.length > 0 && (
        <ul className="divide-y divide-border rounded-xl border border-border" aria-label={s.vaultPasskeys}>
          {v.passkeys.map((k, i) => (
            <li key={k.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[13px]">
              <div className="min-w-0 flex-1 basis-48">
                <p className="font-medium text-text-primary">{k.name || f(s.vaultKeyDefault, { n: i + 1 })}</p>
                <p className="text-xs text-text-tertiary">
                  {[kindLabel(k.kind), f(s.vaultAdded, { date: dateFmt(k.created) }), when(k.lastUsed, s)].filter(Boolean).join(" · ")}
                </p>
              </div>
              <IconButton label={`${s.vaultRemove} ${k.name || f(s.vaultKeyDefault, { n: i + 1 })}`} size="sm" disabled={!!busy || methods <= 1} title={methods <= 1 ? s.vaultErrLast : undefined} onClick={() => run("rm" + k.id, () => vaultRemovePasskey(k.id))}>
                <Trash2 size={14} aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      {support === "no" ? (
        <p className="text-xs text-text-tertiary">{s.vaultKeyNo}</p>
      ) : (
        <div className="space-y-2">
          {!v.hasLock && <p className="text-xs text-text-secondary">{s.vaultKeyLoss}</p>}
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 basis-48">
              <Input label={s.vaultKeyName} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="off" />
            </div>
            {needCur && <SecretInput label={s.vaultCurrentPass} name="nifkit-vault-current-passphrase" value={cur} onChange={setCur} s={s} />}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="gap-1.5"
              isLoading={busy === "add"}
              disabled={!!busy || (needCur && !cur)}
              onClick={async () => {
                if (await run("add", () => vaultAddPasskey({ name: name || f(s.vaultKeyDefault, { n: v.passkeys.length + 1 }), proof: proof() }), s.vaultKeyDone)) {
                  setName("");
                  setCur("");
                }
              }}
            >
              <Plus size={14} aria-hidden="true" />
              {v.passkeys.length ? s.vaultAddBackup : s.vaultAddKey}
            </Button>
          </div>
          {proveWithKey && <p className="text-xs text-text-tertiary">{s.vaultProofKeyNote}</p>}
        </div>
      )}
      <div className="space-y-2 border-t border-border pt-2.5">
        <p className="text-xs text-text-secondary">{v.passphrase ? s.vaultPassOn : v.hasLock ? s.vaultPassOff : ""}</p>
        {passForm ? (
          <form
            className="space-y-2"
            autoComplete="off"
            onSubmit={async (e) => {
              e.preventDefault();
              if (p1.length < 8) return setErr(s.vaultPassShort);
              if (p1 !== p2) return setErr(s.vaultPassMismatch);
              const pr: LockProof | undefined = !v.hasLock ? undefined : v.passphrase ? { pass: cur } : { passkey: true };
              if (await run("pass", () => vaultSetPassphrase(p1, pr))) {
                setPassForm(false);
                setP1("");
                setP2("");
                setCur("");
              }
            }}
          >
            <div className="flex flex-wrap gap-2">
              {v.passphrase && <SecretInput label={s.vaultCurrentPass} name="nifkit-vault-current-passphrase" value={cur} onChange={setCur} s={s} />}
              <SecretInput label={s.vaultNewPass} name="nifkit-vault-new-passphrase" value={p1} onChange={setP1} s={s} />
              <SecretInput label={s.vaultConfirmPass} name="nifkit-vault-confirm-passphrase" value={p2} onChange={setP2} s={s} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" variant="primary" isLoading={busy === "pass"} disabled={!!busy || !p1 || (v.passphrase && !cur)}>
                {v.passphrase ? s.vaultChangePass : s.vaultAddPass}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setPassForm(false)}>
                {s.vaultCancel}
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => setPassForm(true)}>
              <Lock size={14} aria-hidden="true" />
              {v.passphrase ? s.vaultChangePass : s.vaultAddPass}
            </Button>
            {v.passphrase && v.passkeys.length > 0 && (
              <Button type="button" size="sm" variant="ghost" className="gap-1.5" disabled={!!busy} onClick={() => run("rmpass", () => vaultRemovePassphrase())}>
                <Trash2 size={14} aria-hidden="true" />
                {s.vaultRemovePass}
              </Button>
            )}
          </div>
        )}
      </div>
      {err && (
        <p role="alert" className="text-sm text-semantic-error">
          {err}
        </p>
      )}
      {done && (
        <p role="status" className="text-sm text-semantic-success">
          {done}
        </p>
      )}
    </section>
  );
}
