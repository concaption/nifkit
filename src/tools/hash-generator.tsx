"use client";
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Badge } from "@/components/ui/Badge";
import { Check, CopyButton, Field, FileDrop, Segmented, formatBytes, type ToolProps } from "./kit";
import { bytesToB64 } from "./_developer/b64";
import { toHex, utf8 } from "./_developer/bytes";
import { hmacMd5, md5 } from "./_developer/md5";

const ALGOS = ["MD5", "SHA-1", "SHA-256", "SHA-384", "SHA-512"] as const;
type Algo = (typeof ALGOS)[number];

async function digest(a: Algo, data: Uint8Array, key: Uint8Array | null): Promise<Uint8Array> {
  if (a === "MD5") return key ? hmacMd5(key, data) : md5(data);
  if (!key) return new Uint8Array(await crypto.subtle.digest(a, data as BufferSource));
  const k = await crypto.subtle.importKey("raw", (key.length ? key : new Uint8Array(1)) as BufferSource, { name: "HMAC", hash: a }, false, ["sign"]);
  // An empty HMAC key is legal; Web Crypto refuses zero-length keys, and a single zero byte is equivalent after padding.
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data as BufferSource));
}

export default function HashGenerator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"text" | "file">("text");
  const [text, setText] = useState("Hello, world!");
  const [file, setFile] = useState<File | null>(null);
  const [useHmac, setUseHmac] = useState(false);
  const [key, setKey] = useState("");
  const [format, setFormat] = useState<"hex" | "HEX" | "b64">("hex");
  const [expected, setExpected] = useState("");
  const [out, setOut] = useState<Partial<Record<Algo, Uint8Array>>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      if (mode === "text" ? !text : !file) return setOut({});
      setBusy(true);
      const data = mode === "text" ? utf8(text) : new Uint8Array(await file!.arrayBuffer());
      const k = useHmac ? utf8(key) : null;
      const r: Partial<Record<Algo, Uint8Array>> = {};
      for (const a of ALGOS) r[a] = await digest(a, data, k);
      if (live) {
        setOut(r);
        setBusy(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [mode, text, file, useHmac, key]);

  const show = (b?: Uint8Array) => (!b ? "" : format === "b64" ? bytesToB64(b) : toHex(b, format === "HEX"));
  const exp = expected.trim().toLowerCase();

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-4">
        <Field label={t.source}>
          <Segmented value={mode} onChange={setMode} options={[{ value: "text", label: t.text }, { value: "file", label: t.file }]} label={t.source} />
        </Field>
        <Select
          label={t.format}
          containerClassName="w-56"
          value={format}
          onChange={(v) => setFormat(v as typeof format)}
          options={[
            { value: "hex", label: t.hexLower },
            { value: "HEX", label: t.hexUpper },
            { value: "b64", label: "Base64" },
          ]}
        />
        <Check label={t.hmac} v={useHmac} set={setUseHmac} />
        {useHmac && (
          <div className="w-64">
            <Input label={t.key} value={key} onChange={(e) => setKey(e.target.value)} placeholder={t.keyPlaceholder} dir="ltr" />
          </div>
        )}
      </div>
      {mode === "text" ? (
        <textarea className="field min-h-40 resize-y" dir="auto" value={text} onChange={(e) => setText(e.target.value)} placeholder={t.placeholder} aria-label={c.input} />
      ) : (
        <>
          <FileDrop c={c} onFiles={(f) => setFile(f[0])} compact={!!file} />
          {file && (
            <p className="text-sm text-text-secondary">
              {file.name} · {formatBytes(file.size)} {busy && `· ${c.processing}`}
            </p>
          )}
        </>
      )}
      <div className="space-y-2">
        {ALGOS.map((a) => {
          const v = show(out[a]);
          const match = exp && v && v.toLowerCase() === exp;
          return (
            <div key={a} className={`flex min-w-0 items-center gap-3 rounded-xl border bg-surface-card p-3 shadow-xs ${match ? "border-semantic-success" : "border-border"}`}>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-xs text-text-secondary">
                  {useHmac ? `HMAC-${a}` : a}
                  {match && <Badge variant="success">{t.match}</Badge>}
                </div>
                <div className="break-all font-mono text-[13px] text-text-primary" dir="ltr">
                  {v || <span className="text-text-muted">-</span>}
                </div>
              </div>
              <CopyButton text={v} c={c} />
            </div>
          );
        })}
      </div>
      <div className="panel">
        <Input label={t.compare} value={expected} onChange={(e) => setExpected(e.target.value)} placeholder={t.comparePlaceholder} dir="ltr" className="font-mono" />
        {exp && Object.keys(out).length > 0 && (
          <p className={`mt-2 text-sm ${ALGOS.some((a) => show(out[a]).toLowerCase() === exp) ? "text-semantic-success" : "text-semantic-error"}`}>
            {ALGOS.some((a) => show(out[a]).toLowerCase() === exp) ? t.compareOk : t.compareNo}
          </p>
        )}
      </div>
      <p className="text-xs text-text-tertiary">{t.md5Note}</p>
    </div>
  );
}
