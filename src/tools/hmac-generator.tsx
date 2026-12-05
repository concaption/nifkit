"use client";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Key } from "@/components/icons";
import { Controls, CopyButton, ErrorText, Field, FileDrop, Panel, Segmented, fmt, formatBytes, type ToolProps } from "./kit";
import { fromB64, fromHex, sameBytes, toB64, toHex, utf8 } from "./_security-3/bytes";

const ALGOS = ["SHA-256", "SHA-512", "SHA-384", "SHA-1"] as const;
type Algo = (typeof ALGOS)[number];
type Enc = "text" | "hex" | "base64";
type Out = "hex" | "HEX" | "base64" | "base64url";

async function hmac(a: Algo, key: Uint8Array, data: Uint8Array) {
  // Web Crypto refuses a zero-length key; one zero byte is equivalent after HMAC's zero padding.
  const k = await crypto.subtle.importKey("raw", (key.length ? key : new Uint8Array(1)) as BufferSource, { name: "HMAC", hash: a }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data as BufferSource));
}

function decode(s: string, enc: Enc) {
  return enc === "text" ? utf8(s) : enc === "hex" ? fromHex(s) : fromB64(s);
}

/** Reads a pasted signature: strips "sha256=" style prefixes, then tries hex and base64. */
function parseSig(s: string): Uint8Array[] {
  const v = s.trim().replace(/^(sha(1|256|384|512)|hmac-?sha-?\d+|v\d+)\s*[=:]\s*/i, "");
  if (!v) return [];
  const out: Uint8Array[] = [];
  const h = fromHex(v);
  if (h) out.push(h);
  const b = fromB64(v);
  if (b && b.length) out.push(b);
  return out;
}

export default function HmacGenerator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"text" | "file">("text");
  const [msg, setMsg] = useState('{"event":"order.paid","id":1042}');
  const [file, setFile] = useState<File | null>(null);
  const [key, setKey] = useState("my-webhook-secret");
  const [keyEnc, setKeyEnc] = useState<Enc>("text");
  const [msgEnc, setMsgEnc] = useState<Enc>("text");
  const [out, setOut] = useState<Out>("hex");
  const [sig, setSig] = useState("");
  const [res, setRes] = useState<Partial<Record<Algo, Uint8Array>>>({});
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      setErr(null);
      const k = decode(key, keyEnc);
      if (!k) return live && (setErr(keyEnc === "hex" ? t.badKeyHex : t.badKeyB64), setRes({}));
      let data: Uint8Array | null;
      if (mode === "file") {
        if (!file) return live && setRes({});
        data = new Uint8Array(await file.arrayBuffer());
      } else data = decode(msg, msgEnc);
      if (!data) return live && (setErr(msgEnc === "hex" ? t.badMsgHex : t.badMsgB64), setRes({}));
      const r: Partial<Record<Algo, Uint8Array>> = {};
      for (const a of ALGOS) r[a] = await hmac(a, k, data);
      if (live) setRes(r);
    })().catch(() => live && setErr(c.error));
    return () => {
      live = false;
    };
  }, [mode, msg, file, key, keyEnc, msgEnc, t, c.error]);

  const show = (b?: Uint8Array) => (!b ? "" : out === "hex" ? toHex(b) : out === "HEX" ? toHex(b, true) : toB64(b, out === "base64url"));
  const candidates = parseSig(sig);
  const matched = sig.trim() ? ALGOS.filter((a) => res[a] && candidates.some((cnd) => sameBytes(cnd, res[a]!))) : [];

  const randomKey = () => {
    const b = crypto.getRandomValues(new Uint8Array(32));
    setKeyEnc("hex");
    setKey(toHex(b));
  };

  const encOptions = [
    { value: "text", label: t.encText },
    { value: "hex", label: "Hex" },
    { value: "base64", label: "Base64" },
  ];

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.message}>
          <Segmented value={mode} onChange={setMode} label={t.message} options={[{ value: "text", label: t.text }, { value: "file", label: t.file }]} />
        </Field>
        <Select
          label={t.output}
          containerClassName="w-48"
          value={out}
          onChange={(v) => setOut(v as Out)}
          options={[
            { value: "hex", label: t.hexLower },
            { value: "HEX", label: t.hexUpper },
            { value: "base64", label: "Base64" },
            { value: "base64url", label: "Base64URL" },
          ]}
        />
      </Controls>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1">
              <Input label={t.key} value={key} onChange={(e) => setKey(e.target.value)} dir="ltr" className="font-mono" autoComplete="off" spellCheck={false} />
            </div>
            <Button variant="secondary" className="mb-0.5 gap-1.5" onClick={randomKey}>
              <Key size={15} aria-hidden="true" />
              {t.randomKey}
            </Button>
          </div>
          <Field label={t.keyAs}>
            <Segmented value={keyEnc} onChange={setKeyEnc} label={t.keyAs} options={encOptions as { value: Enc; label: string }[]} />
          </Field>
          {mode === "text" ? (
            <>
              <Field label={t.messageText}>
                <textarea className="field min-h-36 resize-y font-mono text-[13px]" dir="auto" value={msg} onChange={(e) => setMsg(e.target.value)} aria-label={t.messageText} spellCheck={false} />
              </Field>
              <Field label={t.messageAs}>
                <Segmented value={msgEnc} onChange={setMsgEnc} label={t.messageAs} options={encOptions as { value: Enc; label: string }[]} />
              </Field>
            </>
          ) : (
            <>
              <FileDrop c={c} onFiles={(f) => setFile(f[0])} compact={!!file} />
              {file && (
                <p className="text-sm text-text-secondary">
                  {file.name} · {formatBytes(file.size)}
                </p>
              )}
            </>
          )}
          <ErrorText msg={err} />
        </Panel>

        <div className="space-y-2">
          {ALGOS.map((a) => {
            const v = show(res[a]);
            const m = matched.includes(a);
            return (
              <div key={a} className={`flex min-w-0 items-center gap-3 rounded-xl border bg-surface-card p-3 shadow-xs ${m ? "border-semantic-success" : "border-border"}`}>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs text-text-secondary">
                    HMAC-{a}
                    {m && <Badge variant="success">{t.match}</Badge>}
                  </div>
                  <div className="break-all font-mono text-[13px] text-text-primary" dir="ltr">
                    {v || <span className="text-text-muted">-</span>}
                  </div>
                </div>
                <CopyButton text={v} c={c} />
              </div>
            );
          })}
          <Panel className="space-y-2">
            <Input label={t.verify} value={sig} onChange={(e) => setSig(e.target.value)} placeholder="sha256=5d1f..." dir="ltr" className="font-mono" spellCheck={false} />
            {sig.trim() ? (
              <p className={`text-sm ${matched.length ? "text-semantic-success" : "text-semantic-error"}`} aria-live="polite">
                {matched.length ? fmt(t.verifyOk, { algo: matched.map((a) => `HMAC-${a}`).join(", ") }) : candidates.length ? t.verifyNo : t.verifyBad}
              </p>
            ) : (
              <p className="text-xs text-text-tertiary">{t.verifyHint}</p>
            )}
          </Panel>
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
