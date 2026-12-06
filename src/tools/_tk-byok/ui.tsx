"use client";
// Shared UI for the bring-your-own-key tools: the key gate (set up a key, or a one-line "key saved" summary with a
// Manage toggle), friendly errors, and the local-server setup steps.
import { useState, type ReactNode } from "react";
import { ChevronDown, KeyRound } from "@/components/icons";
import { hostOf, PROVIDERS, VaultError } from "@/lib/key-vault";
import { cn } from "@/lib/utils";
import { useVault, vaultErrorText, VaultKeyPanel, vaultStrings, type VaultKeyPanelProps } from "../kit-vault";
import { LlmError } from "./llm";

const f = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

/** True when the entry can be used right now (saved and not locked; keyless local servers always can). */
export function useKeyReady(id: string): { ready: boolean; has: boolean; locked: boolean; vaultReady: boolean } {
  const v = useVault();
  const p = PROVIDERS[id.split(":")[0]];
  const keyless = p?.auth.kind === "none";
  const has = v.has(id);
  const locked = v.needsUnlock(id);
  return { ready: (has || keyless) && !locked, has, locked, vaultReady: v.ready };
}

/**
 * Shows the key panel until a key is saved (or when locked), then a compact line: "OpenAI key ...ab12, sent only to
 * api.openai.com" with a toggle that reopens the panel (replace, remove, storage mode).
 */
export function KeyGate({ c, providers, value, onChange, entry, verify, intro, savedExtra, className, children }: VaultKeyPanelProps & { children?: ReactNode }) {
  const s = vaultStrings(c);
  const v = useVault();
  const provider = value ?? providers[0];
  const id = entry ?? provider;
  const k = useKeyReady(id);
  const [open, setOpen] = useState(false);
  const p = PROVIDERS[provider];
  const keyless = p?.auth.kind === "none";
  if (!v.ready) return <div className={cn("min-h-10", className)} aria-hidden="true" />;
  if ((!k.has && !keyless) || k.locked || open)
    return (
      <div className={cn("space-y-2", className)}>
        <VaultKeyPanel c={c} providers={providers} value={provider} onChange={onChange} entry={entry} verify={verify} intro={intro} savedExtra={savedExtra} hidePicker />
        {children}
        {open && (
          <button type="button" className="text-xs text-text-tertiary underline-offset-2 hover:underline" onClick={() => setOpen(false)}>
            {s.vaultCancel}
          </button>
        )}
      </div>
    );
  const meta = v.meta(id);
  return (
    <p className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-tertiary", className)}>
      <KeyRound size={13} aria-hidden="true" className="shrink-0 text-semantic-success" />
      <span>
        {p?.name}
        {meta?.hint && (
          <span dir="ltr" className="ms-1 font-mono">
            ...{meta.hint}
          </span>
        )}
      </span>
      <span>{f(s.vaultSentTo, { host: "⁨" + hostOf(id) + "⁩" })}</span>
      <button type="button" aria-expanded={open} onClick={() => setOpen(true)} className="inline-flex items-center gap-0.5 font-medium text-brand-primary underline-offset-2 hover:underline">
        {s.vaultManage}
        <ChevronDown size={12} aria-hidden="true" />
      </button>
    </p>
  );
}

/** Friendly message for any BYOK error; null when the user stopped it. */
export function byokErrorText(e: unknown, c: Record<string, string> | undefined, provider: string, extra?: Partial<Record<LlmError["kind"], string>>): string | null {
  const s = vaultStrings(c);
  const name = PROVIDERS[provider.split(":")[0]]?.name ?? provider;
  if ((e as { name?: string })?.name === "AbortError") return null;
  if (e instanceof VaultError) return e.kind === "missing" ? f(s.vaultErrMissing, { name }) : vaultErrorText(e, s, name);
  if (e instanceof LlmError) {
    if (extra?.[e.kind]) return extra[e.kind]!;
    switch (e.kind) {
      case "aborted":
        return null;
      case "badKey":
        return f(s.vaultErrBadKey, { name });
      case "quota":
        return f(s.vaultErrQuota, { name });
      case "network":
        return f(s.vaultErrNetwork, { name });
      case "local":
        return f(s.vaultErrLocal, { host: hostOf(provider) });
      case "locked":
        return s.vaultErrLocked;
      case "missing":
        return f(s.vaultErrMissing, { name });
      case "host":
        return s.vaultErrHost;
      default:
        return f(s.vaultErrOther, { name, msg: e.message });
    }
  }
  if (e instanceof TypeError) return f(s.vaultErrNetwork, { name });
  return f(s.vaultErrOther, { name, msg: e instanceof Error ? e.message : String(e) });
}

export { httpError, netError } from "./http";
