"use client";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Check, CopyButton, ErrorText, PaneHeader, fmt, type ToolProps } from "./kit";
import { b64decode } from "./base64";
import { b64ToBytes } from "./_developer/b64";
import { Table, td } from "./_developer/ui";

const SAMPLE = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkFkYSBMb3ZlbGFjZSIsImlhdCI6MTUxNjIzOTAyMiwiZXhwIjo0MTAyNDQ0ODAwfQ.Q5pO8IofftDsYBZ50PQyUMILVU0sc6PlT99n6qwy-fE";
const TIME_CLAIMS = ["exp", "nbf", "iat", "auth_time", "updated_at"];
const KNOWN = ["iss", "sub", "aud", "exp", "nbf", "iat", "jti"];

type Verify = { state: "idle" | "ok" | "bad" | "error" | "unsupported"; msg?: string };

function pemToDer(pem: string) {
  const b = pem.replace(/-----[^-]+-----/g, "").replace(/\s/g, "");
  return b64ToBytes(b);
}

function algParams(alg: string): { kind: "hmac" | "rsa" | "pss" | "ec"; hash: string; curve?: string; sLen?: number } | null {
  const m = /^(HS|RS|PS|ES)(256|384|512)$/.exec(alg);
  if (!m) return null;
  const hash = `SHA-${m[2]}`;
  if (m[1] === "HS") return { kind: "hmac", hash };
  if (m[1] === "RS") return { kind: "rsa", hash };
  if (m[1] === "PS") return { kind: "pss", hash, sLen: Number(m[2]) / 8 };
  return { kind: "ec", hash, curve: m[2] === "512" ? "P-521" : `P-${m[2]}` };
}

async function verifyJwt(token: string, alg: string, secret: string, secretB64: boolean): Promise<boolean> {
  const p = algParams(alg);
  if (!p) throw new Error("unsupported");
  const [h, pl, s] = token.split(".");
  const data = new TextEncoder().encode(`${h}.${pl}`);
  const sig = b64ToBytes(s);
  if (p.kind === "hmac") {
    const raw = secretB64 ? b64ToBytes(secret) : new TextEncoder().encode(secret);
    const key = await crypto.subtle.importKey("raw", (raw.length ? raw : new Uint8Array(1)) as BufferSource, { name: "HMAC", hash: p.hash }, false, ["verify"]);
    return crypto.subtle.verify("HMAC", key, sig as BufferSource, data);
  }
  const algo = p.kind === "ec" ? { name: "ECDSA", namedCurve: p.curve! } : { name: p.kind === "rsa" ? "RSASSA-PKCS1-v1_5" : "RSA-PSS", hash: p.hash };
  const trimmed = secret.trim();
  const key = trimmed.startsWith("{")
    ? await crypto.subtle.importKey("jwk", JSON.parse(trimmed), algo, false, ["verify"])
    : await crypto.subtle.importKey("spki", pemToDer(trimmed) as BufferSource, algo, false, ["verify"]);
  const vp = p.kind === "ec" ? { name: "ECDSA", hash: p.hash } : p.kind === "pss" ? { name: "RSA-PSS", saltLength: p.sLen! } : { name: "RSASSA-PKCS1-v1_5" };
  return crypto.subtle.verify(vp, key, sig as BufferSource, data);
}

export default function JwtDecoder({ t, c }: ToolProps) {
  const [s, setS] = useState(SAMPLE);
  const [secret, setSecret] = useState("");
  const [secretB64, setSecretB64] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [verify, setVerify] = useState<Verify>({ state: "idle" });
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const token = s.trim().replace(/^Bearer\s+/i, "");
  const parsed = useMemo(() => {
    if (!token) return null;
    try {
      const parts = token.split(".");
      if (parts.length === 5) return { error: t.jwe };
      if (parts.length !== 3) throw new Error();
      const h = JSON.parse(b64decode(parts[0]));
      const p = JSON.parse(b64decode(parts[1]));
      return { h, p, sig: parts[2] };
    } catch {
      return { error: t.invalid };
    }
  }, [token, t.invalid, t.jwe]);

  const ok = parsed && "h" in parsed ? parsed : null;
  const alg: string = ok?.h?.alg ?? "";
  const params = useMemo(() => algParams(alg), [alg]);

  useEffect(() => {
    if (!ok || !secret.trim() || !params) return setVerify({ state: !ok ? "idle" : alg === "none" ? "unsupported" : params ? "idle" : "unsupported" });
    let live = true;
    verifyJwt(token, alg, secret, secretB64)
      .then((r) => live && setVerify({ state: r ? "ok" : "bad" }))
      .catch((e) => live && setVerify({ state: "error", msg: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
  }, [ok, token, alg, secret, secretB64, params]);

  const p = ok?.p ?? {};
  const expired = typeof p.exp === "number" && p.exp * 1000 < now;
  const notYet = typeof p.nbf === "number" && p.nbf * 1000 > now;
  const header = ok ? JSON.stringify(ok.h, null, 2) : "";
  const payload = ok ? JSON.stringify(ok.p, null, 2) : "";

  return (
    <div className="space-y-4">
      <div>
        <PaneHeader label={t.token} htmlFor="jwt">
          <Button type="button" size="sm" variant="ghost" disabled={!s} onClick={() => setS("")}>
            {c.clear}
          </Button>
        </PaneHeader>
        <textarea id="jwt" className="code-field min-h-28 break-all" value={s} onChange={(e) => setS(e.target.value)} placeholder="eyJhbGciOi..." spellCheck={false} dir="ltr" />
        <ErrorText msg={parsed && "error" in parsed ? parsed.error : null} />
      </div>
      {ok && (
        <div className="flex flex-wrap items-center gap-2">
          {alg && <Badge variant="info">{fmt(t.algorithm, { alg })}</Badge>}
          {typeof p.exp === "number" ? (
            <Badge variant={expired ? "error" : "success"}>{fmt(expired ? t.expiredAt : t.validUntil, { date: new Date(p.exp * 1000).toLocaleString() })}</Badge>
          ) : (
            <Badge>{t.noExpiry}</Badge>
          )}
          {notYet && <Badge variant="warning">{fmt(t.notYet, { date: new Date(p.nbf * 1000).toLocaleString() })}</Badge>}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.header}>
            <CopyButton text={header} c={c} />
          </PaneHeader>
          <pre className="panel min-h-32 overflow-auto bg-surface-section font-mono text-[13px] text-text-primary" dir="ltr">
            {header}
          </pre>
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.payload}>
            <CopyButton text={payload} c={c} />
          </PaneHeader>
          <pre className="panel min-h-32 overflow-auto bg-surface-section font-mono text-[13px] text-text-primary" dir="ltr">
            {payload}
          </pre>
        </div>
      </div>
      {ok && Object.keys(p).length > 0 && (
        <Table head={[t.claim, t.value, t.meaning]}>
          {Object.entries(p).map(([k, v]) => (
            <tr key={k}>
              <td className={`${td} font-mono`} dir="ltr">
                {k}
              </td>
              <td className={`${td} break-all font-mono`} dir="ltr">
                {typeof v === "object" ? JSON.stringify(v) : String(v)}
                {TIME_CLAIMS.includes(k) && typeof v === "number" && <div className="font-sans text-xs text-text-tertiary">{new Date(v * 1000).toLocaleString()}</div>}
              </td>
              <td className={`${td} text-text-secondary`}>{KNOWN.includes(k) ? t[`c_${k}`] : ""}</td>
            </tr>
          ))}
        </Table>
      )}
      {ok && (
        <div className="panel space-y-3">
          <PaneHeader label={params?.kind === "hmac" || !params ? t.secret : t.publicKey} htmlFor="jwt-secret">
            {params?.kind === "hmac" && <Check label={t.secretB64} v={secretB64} set={setSecretB64} />}
          </PaneHeader>
          <textarea
            id="jwt-secret"
            className="code-field min-h-20"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            placeholder={params?.kind === "hmac" ? t.secretPlaceholder : "-----BEGIN PUBLIC KEY-----"}
            spellCheck={false}
            dir="ltr"
            disabled={!params}
          />
          {verify.state === "ok" && <p className="text-sm font-medium text-semantic-success">{t.sigOk}</p>}
          {verify.state === "bad" && <p className="text-sm font-medium text-semantic-error">{t.sigBad}</p>}
          {verify.state === "error" && <ErrorText msg={fmt(t.sigError, { msg: verify.msg ?? "" })} />}
          {verify.state === "unsupported" && <p className="text-sm text-text-tertiary">{fmt(t.sigUnsupported, { alg: alg || "?" })}</p>}
          {verify.state === "idle" && params && <p className="text-sm text-text-tertiary">{params.kind === "hmac" ? t.sigHintHmac : t.sigHintKey}</p>}
        </div>
      )}
    </div>
  );
}
