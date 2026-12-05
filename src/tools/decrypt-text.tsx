"use client";
import { useState } from "react";
import { Sparkles, Unlock } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { ErrorText, Output, PaneHeader, type ToolProps } from "./kit";
import { CipherFormatError, decryptText, encryptText, parseCipher } from "./_security/cipher";
import { PasswordInput } from "./_security/PasswordInput";

export default function DecryptText({ t, c }: ToolProps) {
  const [cipher, setCipher] = useState("");
  const [pass, setPass] = useState("");
  const [out, setOut] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  // Instant format check, before the slow key derivation.
  let formatErr = "";
  if (cipher.trim()) {
    try {
      parseCipher(cipher);
    } catch (e) {
      formatErr = e instanceof CipherFormatError && e.message === "short" ? t.tooShort : t.badFormat;
    }
  }
  const ready = !!cipher.trim() && !!pass && !formatErr && !busy;

  const run = async () => {
    if (!ready) return;
    setErr("");
    setOut("");
    setBusy(true);
    try {
      setOut(await decryptText(cipher, pass));
    } catch (e) {
      setErr(e instanceof CipherFormatError ? t.badFormat : t.wrongPassword);
    }
    setBusy(false);
  };

  // Example: encrypt a sample on the fly so the format always matches Encrypt Text.
  const EXAMPLE_PASS = "maple-river-42";
  const tryExample = async () => {
    setErr("");
    setOut("");
    setCipher(await encryptText(t.sample, EXAMPLE_PASS));
    setPass(EXAMPLE_PASS);
  };

  return (
    <div className="space-y-4">
      <div className="panel space-y-4">
        <div>
          <PaneHeader label={t.encrypted} htmlFor="dec-in">
            {!cipher && (
              <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={tryExample}>
                <Sparkles size={15} aria-hidden="true" />
                {t.example}
              </Button>
            )}
            <Button type="button" size="sm" variant="ghost" disabled={!cipher} onClick={() => (setCipher(""), setOut(""), setErr(""))}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="dec-in" className="code-field min-h-28" value={cipher} onChange={(e) => (setCipher(e.target.value), setOut(""), setErr(""))} onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && (e.preventDefault(), run())} placeholder={t.cipherPlaceholder} dir="ltr" spellCheck={false} />
          <ErrorText msg={formatErr} />
        </div>
        <div className="sm:w-1/2">
          <PasswordInput label={t.password} value={pass} onChange={(v) => (setPass(v), setErr(""))} show={t.show} hide={t.hide} autoComplete="current-password" onEnter={run} />
        </div>
        <Button type="button" variant="primary" className="gap-1.5" disabled={!ready} isLoading={busy} onClick={run}>
          <Unlock size={15} aria-hidden="true" />
          {busy ? c.processing : t.decrypt}
        </Button>
        <ErrorText msg={err} />
      </div>
      {out && (
        <div className="panel">
          <Output value={out} c={c} label={t.message} filename="decrypted.txt" mono={false} rows={10} />
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
