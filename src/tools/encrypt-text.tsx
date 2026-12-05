"use client";
import { useState } from "react";
import { Lock, Sparkles, Unlock } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { ErrorText, Output, PaneHeader, Segmented, type ToolProps } from "./kit";
import { CipherFormatError, decryptText, encryptText } from "./_security/cipher";
import { PasswordInput } from "./_security/PasswordInput";

export default function EncryptText({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"enc" | "dec">("enc");
  const [text, setText] = useState("");
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [out, setOut] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const mismatch = mode === "enc" && !!confirm && confirm !== pass;
  const ready = !!text && !!pass && !busy && (mode === "dec" || confirm === pass);

  const run = async () => {
    if (!ready) return;
    setErr("");
    setOut("");
    setBusy(true);
    try {
      setOut(mode === "enc" ? await encryptText(text, pass) : await decryptText(text, pass));
    } catch (e) {
      setErr(mode === "enc" ? c.error : e instanceof CipherFormatError ? t.badFormat : t.wrongPassword);
    }
    setBusy(false);
  };
  const switchMode = (m: "enc" | "dec") => {
    setMode(m);
    setOut("");
    setErr("");
  };

  return (
    <div className="space-y-4">
      <Segmented label={t.mode} value={mode} onChange={switchMode} options={[{ value: "enc", label: t.encrypt }, { value: "dec", label: t.decrypt }]} />
      <div className="panel space-y-4">
        <div>
          <PaneHeader label={mode === "enc" ? t.message : t.encrypted} htmlFor="enc-in">
            {mode === "enc" && !text && (
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => setText(t.sample)}>
                <Sparkles size={15} aria-hidden="true" />
                {t.example}
              </Button>
            )}
            <Button type="button" size="sm" variant="ghost" disabled={!text} onClick={() => (setText(""), setOut(""))}>
              {c.clear}
            </Button>
          </PaneHeader>
          <Textarea id="enc-in" className={mode === "enc" ? "min-h-28 resize-y" : "min-h-28 resize-y break-all font-mono text-[13px] leading-5"} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && (e.preventDefault(), run())} placeholder={mode === "enc" ? t.plainPlaceholder : t.cipherPlaceholder} dir={mode === "enc" ? "auto" : "ltr"} spellCheck={mode === "enc"} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <PasswordInput label={t.password} value={pass} onChange={setPass} show={t.show} hide={t.hide} autoComplete={mode === "enc" ? "new-password" : "current-password"} onEnter={run} />
          {mode === "enc" && (
            <div>
              <PasswordInput label={t.confirm} value={confirm} onChange={setConfirm} show={t.show} hide={t.hide} onEnter={run} />
              <ErrorText msg={mismatch ? t.mismatch : null} />
            </div>
          )}
        </div>
        <Button type="button" variant="primary" className="gap-1.5" disabled={!ready} isLoading={busy} onClick={run}>
          {mode === "enc" ? <Lock size={15} aria-hidden="true" /> : <Unlock size={15} aria-hidden="true" />}
          {busy ? c.processing : mode === "enc" ? t.encrypt : t.decrypt}
        </Button>
        <ErrorText msg={err} />
      </div>
      {out && (
        <div className="panel">
          <Output value={out} c={c} label={mode === "enc" ? t.encrypted : t.message} filename={mode === "enc" ? "encrypted.txt" : "decrypted.txt"} mono={mode === "enc"} />
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
