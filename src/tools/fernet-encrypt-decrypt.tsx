"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { RefreshCw } from "@/components/icons";
import { Check, Controls, CopyButton, ErrorText, Field, PaneHeader, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { FernetFail, decrypt, encrypt, generateKey, inspect, parseKey, type TokenInfo } from "./_hashes-crypto/fernet";
import { toHex } from "./_hashes-crypto/hashers";

type Mode = "encrypt" | "decrypt";

function fmtDate(sec: number) {
  const d = new Date(sec * 1000);
  return isNaN(d.getTime()) ? String(sec) : d.toISOString().replace("T", " ").replace(".000Z", " UTC");
}

function ago(t: Record<string, string>, sec: number) {
  const diff = Math.round(Date.now() / 1000 - sec);
  const abs = Math.abs(diff);
  const v = abs < 120 ? fmt(t.seconds, { n: abs }) : abs < 7200 ? fmt(t.minutes, { n: Math.round(abs / 60) }) : abs < 172800 ? fmt(t.hours, { n: Math.round(abs / 3600) }) : fmt(t.days, { n: Math.round(abs / 86400) });
  return diff >= 0 ? fmt(t.ago, { v }) : fmt(t.fromNow, { v });
}

export default function FernetEncryptDecrypt({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("encrypt");
  const [key, setKey] = useState("");
  const [plain, setPlain] = useState(t.sample);
  const [token, setToken] = useState("");
  const [encOut, setEncOut] = useState("");
  const [decOut, setDecOut] = useState<{ text: string; utf8: boolean; hex: string } | null>(null);
  const [info, setInfo] = useState<TokenInfo | null>(null);
  const [useTtl, setUseTtl] = useState(false);
  const [ttl, setTtl] = useState<number | null>(3600);
  const [err, setErr] = useState<string | null>(null);
  const run = useRef(0);

  useEffect(() => setKey((k) => k || generateKey()), []);

  const errMsg = (e: unknown) => {
    const code = e instanceof FernetFail ? e.code : "";
    return t["err_" + code] ?? c.error;
  };

  let keyErr: string | null = null;
  if (key.trim()) {
    try {
      parseKey(key);
    } catch {
      keyErr = t.err_key;
    }
  }

  useEffect(() => {
    const id = ++run.current;
    const live = () => id === run.current;
    setErr(null);
    if (!key.trim() || keyErr) return;
    const h = setTimeout(async () => {
      try {
        if (mode === "encrypt") {
          const tok = await encrypt(key.trim(), new TextEncoder().encode(plain));
          if (live()) setEncOut(tok);
        } else {
          if (!token.trim()) {
            setDecOut(null);
            setInfo(null);
            return;
          }
          let i: TokenInfo | null = null;
          try {
            i = inspect(token);
          } catch {
            /* reported by decrypt */
          }
          if (live()) setInfo(i);
          const r = await decrypt(key.trim(), token, { ttl: useTtl ? ttl ?? 0 : null });
          if (!live()) return;
          let text = "";
          let utf8 = true;
          try {
            text = new TextDecoder("utf-8", { fatal: true }).decode(r.data);
          } catch {
            utf8 = false;
          }
          setDecOut({ text, utf8, hex: toHex(r.data) });
        }
      } catch (e) {
        if (!live()) return;
        setDecOut(null);
        setErr(errMsg(e));
      }
    }, 150);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, key, plain, token, useTtl, ttl, keyErr]);

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.mode}>
          <Segmented value={mode} onChange={setMode} options={[{ value: "encrypt", label: t.encrypt }, { value: "decrypt", label: t.decrypt }]} label={t.mode} />
        </Field>
        <div className="min-w-0 flex-[2] basis-72">
          <Input label={t.key} value={key} onChange={(e) => setKey(e.target.value)} error={keyErr ?? undefined} dir="ltr" className="font-mono" spellCheck={false} autoComplete="off" />
        </div>
        <div className="flex gap-1.5">
          <Button variant="secondary" size="sm" onClick={() => setKey(generateKey())} className="gap-1.5">
            <RefreshCw size={14} aria-hidden="true" />
            {t.newKey}
          </Button>
          <CopyButton text={key} c={c} label={t.copyKey} />
        </div>
      </Controls>

      {mode === "encrypt" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="min-w-0">
            <PaneHeader label={t.plaintext} htmlFor="fernet-plain" />
            <textarea id="fernet-plain" className="field min-h-48 resize-y" dir="auto" value={plain} onChange={(e) => setPlain(e.target.value)} placeholder={t.plainPlaceholder} />
          </div>
          <div className="min-w-0">
            <PaneHeader label={t.token}>
              {encOut && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setToken(encOut);
                    setMode("decrypt");
                  }}
                >
                  {t.toDecrypt}
                </Button>
              )}
              <CopyButton text={encOut} c={c} />
            </PaneHeader>
            <textarea readOnly className="field min-h-48 resize-y break-all bg-surface-section font-mono text-[13px]" dir="ltr" value={key && !keyErr ? encOut : ""} aria-label={t.token} />
            <p className="mt-1 text-xs text-text-tertiary">{t.encryptHint}</p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <PaneHeader label={t.token} htmlFor="fernet-token" />
            <textarea id="fernet-token" className="field min-h-28 resize-y break-all font-mono text-[13px]" dir="ltr" value={token} onChange={(e) => setToken(e.target.value)} placeholder="gAAAAA..." spellCheck={false} />
          </div>
          <div className="panel flex flex-wrap items-end gap-4">
            <Check label={t.checkTtl} v={useTtl} set={setUseTtl} />
            {useTtl && <NumberField label={t.ttl} value={ttl} onChange={setTtl} min={0} step={60} suffix={t.sec} className="w-48" />}
          </div>
          {decOut && (
            <div className="min-w-0">
              <PaneHeader label={t.plaintext}>
                <CopyButton text={decOut.utf8 ? decOut.text : decOut.hex} c={c} />
              </PaneHeader>
              <textarea readOnly className="field min-h-36 resize-y bg-surface-section" dir="auto" value={decOut.utf8 ? decOut.text : decOut.hex} aria-label={t.plaintext} />
              {!decOut.utf8 && <p className="mt-1 text-xs text-text-tertiary">{t.binaryHint}</p>}
              <p className="mt-1 text-sm text-semantic-success">{t.verified}</p>
            </div>
          )}
          {info && (
            <Stats>
              <Stat label={t.created} value={<span dir="ltr">{fmtDate(info.time)}</span>} hint={ago(t, info.time)} />
              <Stat label={t.version} value={<span dir="ltr">0x{info.version.toString(16)}</span>} />
              <Stat label={t.payload} value={fmt(t.bytes, { n: info.ciphertext.length })} hint={t.payloadHint} />
              <Stat label="IV" value={<span className="break-all font-mono text-xs" dir="ltr">{toHex(info.iv)}</span>} />
            </Stats>
          )}
        </div>
      )}

      <ErrorText msg={err} />
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
