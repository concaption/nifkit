"use client";
import { useEffect, useRef, useState } from "react";
import { Key, Refresh } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, ErrorText, Field, Output, PaneHeader, Segmented, fmt, type ToolProps } from "./kit";
import { ALGS, fromB64, fromHex, generatePair, isHmac, randomSecret, sign, type Alg } from "./_developer-2/jwt";

type Enc = "text" | "base64" | "hex";

function initialPayload() {
  const now = Math.floor(Date.now() / 1000);
  return JSON.stringify({ sub: "1234567890", name: "Ada Lovelace", role: "admin", iat: now, exp: now + 3600 }, null, 2);
}

export default function JwtGenerator({ t, c }: ToolProps) {
  const [alg, setAlg] = useState<Alg>("HS256");
  const [payload, setPayload] = useState(initialPayload);
  const [typ, setTyp] = useState(true);
  const [kid, setKid] = useState("");
  const [secret, setSecret] = useState("your-256-bit-secret");
  const [enc, setEnc] = useState<Enc>("text");
  const [priv, setPriv] = useState("");
  const [pub, setPub] = useState<{ pem: string; jwk: string } | null>(null);
  const [rsaBits, setRsaBits] = useState("2048");
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const header: Record<string, string> = { alg };
  if (typ) header.typ = "JWT";
  if (kid.trim()) header.kid = kid.trim();
  const headerJson = JSON.stringify(header);

  let parsed: Record<string, unknown> | null = null;
  let payloadErr: string | null = null;
  try {
    const p = JSON.parse(payload);
    if (p && typeof p === "object" && !Array.isArray(p)) parsed = p;
    else payloadErr = t.payloadObject;
  } catch {
    payloadErr = t.badJson;
  }

  let secretBytes: Uint8Array<ArrayBuffer> | null = null;
  let secretErr: string | null = null;
  try {
    secretBytes = enc === "text" ? new TextEncoder().encode(secret) : enc === "hex" ? fromHex(secret) : fromB64(secret);
  } catch {
    secretErr = t.badSecret;
  }
  const minBytes = Number(alg.slice(2)) / 8;

  useEffect(() => {
    let live = true;
    const id = setTimeout(async () => {
      if (payloadErr || (isHmac(alg) && secretErr)) {
        setToken("");
        return;
      }
      try {
        const tok = await sign(alg, JSON.parse(headerJson), JSON.stringify(JSON.parse(payload)), secretBytes, priv);
        if (live) {
          setToken(tok);
          setErr(null);
        }
      } catch (e) {
        if (!live) return;
        setToken("");
        const m = e instanceof Error ? e.message : "";
        setErr(m === "empty" ? t.needKey : m === "type" ? t.publicGiven : m === "unsupported" ? t.edUnsupported : t.badKey);
      }
    }, 200);
    return () => {
      live = false;
      clearTimeout(id);
    };
    // secretBytes is derived from secret + enc
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alg, headerJson, payload, secret, enc, priv, payloadErr, secretErr]);

  function claim(k: string, v: unknown) {
    if (!parsed) return;
    setPayload(JSON.stringify({ ...parsed, [k]: v }, null, 2));
  }
  const now = () => Math.floor(Date.now() / 1000);

  const genId = useRef(0);
  async function gen(a: Alg = alg) {
    const id = ++genId.current;
    setBusy(true);
    setErr(null);
    try {
      const p = await generatePair(a, Number(rsaBits));
      if (id !== genId.current) return; // a newer request (another algorithm) won
      setPriv(p.privatePem);
      setPub({ pem: p.publicPem, jwk: p.publicJwk });
    } catch {
      setErr(a === "EdDSA" ? t.edUnsupported : t.genFailed);
    } finally {
      setBusy(false);
    }
  }

  const [h, p, s] = token.split(".");
  const dates = parsed ? (["iat", "nbf", "exp"] as const).filter((k) => typeof parsed![k] === "number").map((k) => `${k}: ${new Date((parsed![k] as number) * 1000).toLocaleString()}`) : [];

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-4">
        <div className="w-40">
          <Select
            label={t.alg}
            value={alg}
            onChange={(v) => {
              setAlg(v as Alg);
              setPub(null);
              // Asymmetric algorithms need a key: make a fresh pair so a token appears right away.
              if (!isHmac(v as Alg)) {
                setPriv("");
                gen(v as Alg);
              }
            }}
            options={ALGS.map((a) => ({ value: a, label: a, description: t[`a_${a.slice(0, 2)}`] }))}
          />
        </div>
        <Field label={t.kid} className="w-48">
          <input className="field font-mono text-[13px]" dir="ltr" value={kid} onChange={(e) => setKid(e.target.value)} placeholder="key-2026-01" />
        </Field>
        <Check label={t.typ} v={typ} set={setTyp} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="panel min-w-0 space-y-3">
          <PaneHeader label={t.payload} htmlFor="jwt-payload" />
          <textarea id="jwt-payload" className="code-field min-h-56" dir="ltr" value={payload} onChange={(e) => setPayload(e.target.value)} spellCheck={false} />
          <ErrorText msg={payloadErr} />
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" size="sm" variant="secondary" disabled={!parsed} onClick={() => claim("iat", now())}>iat = {t.now}</Button>
            <Button type="button" size="sm" variant="secondary" disabled={!parsed} onClick={() => claim("nbf", now())}>nbf = {t.now}</Button>
            <Button type="button" size="sm" variant="secondary" disabled={!parsed} onClick={() => claim("exp", now() + 3600)}>exp +1h</Button>
            <Button type="button" size="sm" variant="secondary" disabled={!parsed} onClick={() => claim("exp", now() + 86400)}>exp +1d</Button>
            <Button type="button" size="sm" variant="secondary" disabled={!parsed} onClick={() => claim("exp", now() + 30 * 86400)}>exp +30d</Button>
            <Button type="button" size="sm" variant="secondary" disabled={!parsed} onClick={() => claim("jti", crypto.randomUUID())}>jti</Button>
          </div>
          {dates.length > 0 && <p className="text-xs text-text-tertiary" dir="ltr">{dates.join("  |  ")}</p>}
        </div>

        <div className="panel min-w-0 space-y-3">
          {isHmac(alg) ? (
            <>
              <PaneHeader label={t.secret} htmlFor="jwt-secret">
                <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => { setSecret(randomSecret(minBytes)); setEnc("base64"); }}>
                  <Refresh size={14} aria-hidden="true" />
                  {t.randomSecret}
                </Button>
              </PaneHeader>
              <textarea id="jwt-secret" className="code-field min-h-24" dir="ltr" value={secret} onChange={(e) => setSecret(e.target.value)} spellCheck={false} autoComplete="off" />
              <Segmented label={t.encoding} value={enc} onChange={setEnc} options={[{ value: "text", label: t.text }, { value: "base64", label: "Base64 / Base64url" }, { value: "hex", label: "Hex" }]} />
              <ErrorText msg={secretErr} />
              {secretBytes && secretBytes.length < minBytes && <p className="text-xs text-semantic-warning">{fmt(t.shortSecret, { n: minBytes, have: secretBytes.length, alg })}</p>}
            </>
          ) : (
            <>
              <PaneHeader label={t.privateKey} htmlFor="jwt-key">
                {(alg.startsWith("RS") || alg.startsWith("PS")) && (
                  <div className="w-28">
                    <Select size="sm" aria-label={t.keySize} value={rsaBits} onChange={setRsaBits} options={[{ value: "2048", label: "2048 bit" }, { value: "3072", label: "3072 bit" }, { value: "4096", label: "4096 bit" }]} />
                  </div>
                )}
                <Button type="button" size="sm" variant="secondary" className="gap-1.5" isLoading={busy} onClick={() => gen()}>
                  <Key size={14} aria-hidden="true" />
                  {t.generate}
                </Button>
              </PaneHeader>
              <textarea id="jwt-key" className="code-field min-h-56" dir="ltr" value={priv} onChange={(e) => setPriv(e.target.value)} spellCheck={false} placeholder={"-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"} autoComplete="off" />
              <p className="text-xs text-text-tertiary">{t.keyHint}</p>
            </>
          )}
        </div>
      </div>

      <ErrorText msg={err} />
      <div className="panel space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-text-primary">{t.token}</span>
          <CopyButton text={token} c={c} variant="primary" />
        </div>
        <p dir="ltr" className="break-all rounded-xl border border-border bg-surface-section p-4 font-mono text-[13px] leading-5">
          {token ? (
            <>
              <span className="text-semantic-error">{h}</span>.<span className="text-brand-primary">{p}</span>.<span className="text-semantic-success">{s}</span>
            </>
          ) : (
            <span className="text-text-muted">-</span>
          )}
        </p>
        <p className="text-xs text-text-tertiary" dir="ltr">{t.header}: {headerJson}</p>
      </div>
      {pub && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Output value={pub.pem} c={c} label={t.publicPem} rows={8} filename="public.pem" />
          <Output value={pub.jwk} c={c} label={t.publicJwk} rows={8} filename="public.jwk.json" />
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
