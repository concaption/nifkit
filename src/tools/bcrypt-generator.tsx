"use client";
import { useState } from "react";
import { Eye, EyeOff } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Slider } from "@/components/ui/Slider";
import { Controls, CopyButton, ErrorText, fmt, Panel, Segmented, type ToolProps } from "./kit";
import { Mono, Rows } from "./_security-2/ui";

type Bcrypt = typeof import("bcryptjs");
let lib: Promise<Bcrypt> | null = null;
const load = () => (lib ??= import("bcryptjs").then((m) => (m as unknown as { default?: Bcrypt }).default ?? (m as Bcrypt)));

const HASH_RE = /^\$(2[abxy]?)\$(\d{2})\$([./A-Za-z0-9]{22})([./A-Za-z0-9]{31})$/;

function byteLen(s: string) {
  return new TextEncoder().encode(s).length;
}

export default function BcryptGenerator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"hash" | "verify">("hash");
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [cost, setCost] = useState(10);
  const [hash, setHash] = useState("");
  const [result, setResult] = useState<{ hash: string; ms: number } | null>(null);
  const [check, setCheck] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [err, setErr] = useState("");

  const bytes = byteLen(pw);
  const parsed = HASH_RE.exec((mode === "verify" ? hash : result?.hash ?? "").trim());

  async function doHash() {
    setErr("");
    setBusy(true);
    setProgress(0);
    try {
      const b = await load();
      const t0 = performance.now();
      const salt = await b.genSalt(cost);
      const h = await new Promise<string>((res, rej) => b.hash(pw, salt, (e, r) => (e || !r ? rej(e ?? new Error("bcrypt")) : res(r)), (p) => setProgress(p)));
      setResult({ hash: h, ms: performance.now() - t0 });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function doVerify() {
    setErr("");
    setCheck(null);
    const h = hash.trim();
    if (!HASH_RE.test(h)) return setErr(t.badHash);
    setBusy(true);
    setProgress(0);
    try {
      const b = await load();
      // $2y$ (PHP) and $2x$ use the same algorithm as $2b$ for normal passwords.
      const norm = h.replace(/^\$2[xy]\$/, "$2b$");
      const ok = await new Promise<boolean>((res, rej) => b.compare(pw, norm, (e, r) => (e ? rej(e) : res(!!r)), (p) => setProgress(p)));
      setCheck(ok);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const pwField = (
    <div className="flex items-end gap-2">
      <div className="min-w-0 flex-1">
        <Input
          label={t.password}
          type={show ? "text" : "password"}
          value={pw}
          onChange={(e) => {
            setPw(e.target.value);
            setCheck(null);
          }}
          autoComplete="off"
          spellCheck={false}
          dir="ltr"
        />
      </div>
      <IconButton label={show ? t.hide : t.show} onClick={() => setShow(!show)} variant="secondary">
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </IconButton>
    </div>
  );

  return (
    <div className="space-y-4">
      <Segmented label={t.mode} value={mode} onChange={(v) => { setMode(v); setErr(""); }} options={[{ value: "hash", label: t.modeHash }, { value: "verify", label: t.modeVerify }]} />
      <Panel className="space-y-4">
        {pwField}
        {bytes > 72 && <p className="text-sm text-semantic-warning">{fmt(t.tooLong, { n: bytes })}</p>}
        {mode === "verify" && <Input label={t.hash} value={hash} onChange={(e) => { setHash(e.target.value); setCheck(null); }} placeholder="$2b$10$..." className="font-mono" dir="ltr" spellCheck={false} />}
      </Panel>
      {mode === "hash" ? (
        <Controls>
          <div className="w-72 max-w-full">
            <Slider label={t.cost} min={4} max={16} value={cost} onChange={setCost} />
            <p className="mt-1 text-xs text-text-tertiary">{fmt(t.costHint, { n: (2 ** cost).toLocaleString() })}</p>
          </div>
          <Button onClick={doHash} isLoading={busy}>
            {t.generate}
          </Button>
        </Controls>
      ) : (
        <Controls>
          <Button onClick={doVerify} isLoading={busy} disabled={!hash.trim()}>
            {t.verify}
          </Button>
          {check === true && <Badge variant="success" className="text-sm">{t.match}</Badge>}
          {check === false && <Badge variant="error" className="text-sm">{t.noMatch}</Badge>}
        </Controls>
      )}
      {busy && (
        <div className="h-1.5 overflow-hidden rounded-full bg-surface-section" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={c.processing}>
          <div className="h-full bg-brand-primary transition-[width]" style={{ width: `${progress * 100}%` }} />
        </div>
      )}
      <ErrorText msg={err} />
      {mode === "hash" && result && (
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-text-primary">{t.result}</span>
            <CopyButton text={result.hash} c={c} />
          </div>
          <p dir="ltr" className="break-all rounded-xl bg-surface-section px-3 py-2 font-mono text-sm text-text-primary">
            {result.hash}
          </p>
          <p className="text-xs text-text-tertiary">{fmt(t.took, { ms: Math.round(result.ms) })}</p>
        </Panel>
      )}
      {parsed && (
        <Rows
          rows={[
            [t.version, <Mono key="v">${parsed[1]}$</Mono>],
            [t.cost, fmt(t.costValue, { c: Number(parsed[2]), n: (2 ** Number(parsed[2])).toLocaleString() })],
            [t.salt, <Mono key="s">{parsed[3]}</Mono>, parsed[3]],
            [t.digest, <Mono key="d">{parsed[4]}</Mono>],
          ]}
          c={c}
        />
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
