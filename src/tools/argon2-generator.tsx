"use client";
import { useState } from "react";
import { Eye, EyeOff } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Controls, CopyButton, ErrorText, fmt, Panel, Segmented, type ToolProps } from "./kit";
import { b64ToBytes, hex, hexToBytes } from "./_security-2/asn1";
import { Mono, Rows } from "./_security-2/ui";

type Variant = "argon2id" | "argon2i" | "argon2d";
const PRESETS: Record<string, { m: number; t: number; p: number }> = {
  owasp: { m: 19456, t: 2, p: 1 },
  owasp2: { m: 47104, t: 1, p: 1 },
  rfc2: { m: 65536, t: 3, p: 4 },
  light: { m: 4096, t: 3, p: 1 },
};
const PHC = /^\$(argon2(?:id|i|d))\$v=(\d+)\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

export default function Argon2Generator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"hash" | "verify">("hash");
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [variant, setVariant] = useState<Variant>("argon2id");
  const [preset, setPreset] = useState("owasp");
  const [m, setM] = useState<number | null>(19456);
  const [it, setIt] = useState<number | null>(2);
  const [p, setP] = useState<number | null>(1);
  const [len, setLen] = useState<number | null>(32);
  const [saltMode, setSaltMode] = useState<"random" | "custom">("random");
  const [salt, setSalt] = useState("");
  const [secret, setSecret] = useState("");
  const [encoded, setEncoded] = useState("");
  const [res, setRes] = useState<{ encoded: string; hex: string; ms: number } | null>(null);
  const [check, setCheck] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  function applyPreset(k: string) {
    setPreset(k);
    const v = PRESETS[k];
    if (v) {
      setM(v.m);
      setIt(v.t);
      setP(v.p);
    }
  }

  function saltBytes(): Uint8Array {
    if (saltMode === "random") return crypto.getRandomValues(new Uint8Array(16));
    const s = salt.trim();
    const b = /^[0-9a-f]+$/i.test(s) && s.length % 2 === 0 ? hexToBytes(s) : new TextEncoder().encode(s);
    if (b.length < 8) throw new Error(t.saltShort);
    return b;
  }

  async function doHash() {
    setErr("");
    setBusy(true);
    try {
      const w = await import("hash-wasm");
      const fn = variant === "argon2id" ? w.argon2id : variant === "argon2i" ? w.argon2i : w.argon2d;
      const s = saltBytes();
      const opts = { password: pw, salt: s, iterations: it ?? 2, parallelism: p ?? 1, memorySize: m ?? 19456, hashLength: len ?? 32, ...(secret ? { secret } : {}) };
      if (opts.memorySize < 8 * opts.parallelism) throw new Error(fmt(t.memMin, { n: 8 * opts.parallelism }));
      const t0 = performance.now();
      const enc = await fn({ ...opts, outputType: "encoded" });
      const raw = await fn({ ...opts, outputType: "binary" });
      setRes({ encoded: enc, hex: hex(raw), ms: performance.now() - t0 });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function doVerify() {
    setErr("");
    setCheck(null);
    if (!PHC.test(encoded.trim())) return setErr(t.badHash);
    setBusy(true);
    try {
      const w = await import("hash-wasm");
      setCheck(await w.argon2Verify({ password: pw, hash: encoded.trim(), ...(secret ? { secret } : {}) }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const ph = PHC.exec((mode === "verify" ? encoded : res?.encoded ?? "").trim());
  return (
    <div className="space-y-4">
      <Segmented label={t.mode} value={mode} onChange={(v) => { setMode(v); setErr(""); }} options={[{ value: "hash", label: t.modeHash }, { value: "verify", label: t.modeVerify }]} />
      <Panel className="space-y-4">
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <Input label={t.password} type={show ? "text" : "password"} value={pw} onChange={(e) => { setPw(e.target.value); setCheck(null); }} autoComplete="off" spellCheck={false} dir="ltr" />
          </div>
          <IconButton label={show ? t.hide : t.show} onClick={() => setShow(!show)} variant="secondary">
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </IconButton>
        </div>
        {mode === "verify" && <Input label={t.hash} value={encoded} onChange={(e) => { setEncoded(e.target.value); setCheck(null); }} placeholder="$argon2id$v=19$m=19456,t=2,p=1$..." className="font-mono" dir="ltr" spellCheck={false} />}
        <Input label={t.secret} value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={t.secretPh} dir="ltr" spellCheck={false} />
      </Panel>
      {mode === "hash" ? (
        <>
          <Controls>
            <Select label={t.variant} value={variant} onChange={(v) => setVariant(v as Variant)} containerClassName="w-40" options={[{ value: "argon2id", label: "Argon2id" }, { value: "argon2i", label: "Argon2i" }, { value: "argon2d", label: "Argon2d" }]} />
            <Select
              label={t.preset}
              value={preset}
              onChange={applyPreset}
              containerClassName="w-72"
              options={[
                { value: "owasp", label: t.pOwasp },
                { value: "owasp2", label: t.pOwasp2 },
                { value: "rfc2", label: t.pRfc },
                { value: "light", label: t.pLight },
                { value: "custom", label: t.pCustom },
              ]}
            />
            <div className="w-44">
              <NumberField label={t.memory} value={m} onChange={(v) => { setM(v); setPreset("custom"); }} min={8} max={1048576} step={1024} suffix="KiB" />
            </div>
            <div className="w-36">
              <NumberField label={t.iterations} value={it} onChange={(v) => { setIt(v); setPreset("custom"); }} min={1} max={100} />
            </div>
            <div className="w-36">
              <NumberField label={t.parallelism} value={p} onChange={(v) => { setP(v); setPreset("custom"); }} min={1} max={16} />
            </div>
            <div className="w-36">
              <NumberField label={t.length} value={len} onChange={setLen} min={4} max={128} suffix="B" />
            </div>
          </Controls>
          <Controls>
            <Segmented label={t.salt} showLabel value={saltMode} onChange={setSaltMode} options={[{ value: "random", label: t.saltRandom }, { value: "custom", label: t.saltCustom }]} />
            {saltMode === "custom" && (
              <div className="w-72 max-w-full">
                <Input aria-label={t.salt} value={salt} onChange={(e) => setSalt(e.target.value)} placeholder={t.saltPh} dir="ltr" spellCheck={false} />
              </div>
            )}
            <Button onClick={doHash} isLoading={busy}>
              {t.generate}
            </Button>
          </Controls>
          <p className="text-xs text-text-tertiary">{fmt(t.memNote, { mb: ((m ?? 0) / 1024).toFixed(1) })}</p>
        </>
      ) : (
        <Controls>
          <Button onClick={doVerify} isLoading={busy} disabled={!encoded.trim()}>
            {t.verify}
          </Button>
          {check === true && <Badge variant="success" className="text-sm">{t.match}</Badge>}
          {check === false && <Badge variant="error" className="text-sm">{t.noMatch}</Badge>}
        </Controls>
      )}
      <ErrorText msg={err} />
      {mode === "hash" && res && (
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-text-primary">{t.encoded}</span>
            <CopyButton text={res.encoded} c={c} />
          </div>
          <p dir="ltr" className="break-all rounded-xl bg-surface-section px-3 py-2 font-mono text-sm text-text-primary">
            {res.encoded}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-text-primary">{t.rawHex}</span>
            <CopyButton text={res.hex} c={c} />
          </div>
          <p dir="ltr" className="break-all rounded-xl bg-surface-section px-3 py-2 font-mono text-sm text-text-primary">
            {res.hex}
          </p>
          <p className="text-xs text-text-tertiary">{fmt(t.took, { ms: Math.round(res.ms / 2) })}</p>
        </Panel>
      )}
      {ph && (
        <Rows
          c={c}
          rows={[
            [t.variant, ph[1]],
            [t.version, `${ph[2]} (0x${Number(ph[2]).toString(16)})`],
            [t.memory, `${Number(ph[3]).toLocaleString()} KiB (${(Number(ph[3]) / 1024).toFixed(1)} MiB)`],
            [t.iterations, ph[4]],
            [t.parallelism, ph[5]],
            [t.saltB64, <Mono key="s">{ph[6]} ({b64ToBytes(ph[6]).length} B)</Mono>, ph[6]],
            [t.hashB64, <Mono key="h">{ph[7]} ({b64ToBytes(ph[7]).length} B)</Mono>, ph[7]],
          ]}
        />
      )}
    </div>
  );
}
