"use client";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle, Info, XCircle } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { Check, Controls, ErrorText, fmt, Panel, PaneHeader, CopyButton, type ToolProps } from "./kit";
import { b64ToBytes } from "./_security-2/asn1";
import { keyKind, parseJwt, verifyJws, type Jwt } from "./_security-2/jwt";

const SAMPLE_TOKEN =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyXzgyNDEiLCJuYW1lIjoiQWRhIExvdmVsYWNlIiwiaXNzIjoiaHR0cHM6Ly9hdXRoLmV4YW1wbGUuY29tIiwiYXVkIjoiYXBpLmV4YW1wbGUuY29tIiwiaWF0IjoxNzY0OTAwMDAwLCJleHAiOjQxMDI0NDQ4MDB9.4jBLBc_vNdKbN6vS8HqNPYei8Gg4BV9YdkiSDOwwRO8";
const SAMPLE_SECRET = "nifkit-sample-secret-at-least-32-bytes!";

type Status = "pass" | "fail" | "warn" | "info";
type Item = { status: Status; label: string; detail?: string };
const ICON = { pass: CheckCircle, fail: XCircle, warn: AlertTriangle, info: Info };
const TONE = { pass: "text-semantic-success", fail: "text-semantic-error", warn: "text-semantic-warning", info: "text-text-tertiary" };

export default function JwtVerifier({ t, c }: ToolProps) {
  const [token, setToken] = useState("");
  const [key, setKey] = useState("");
  const [b64, setB64] = useState(false);
  const [algs, setAlgs] = useState("");
  const [iss, setIss] = useState("");
  const [aud, setAud] = useState("");
  const [skew, setSkew] = useState<number | null>(60);
  const [sig, setSig] = useState<{ ok?: boolean; err?: string; kid?: string } | null>(null);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 5000);
    return () => clearInterval(id);
  }, []);

  const parsed = useMemo((): { jwt: Jwt | null; err: string } => {
    if (!token.trim()) return { jwt: null, err: "" };
    try {
      return { jwt: parseJwt(token), err: "" };
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      return { jwt: null, err: code === "JWE" ? t.errJwe : t.errFormat };
    }
  }, [token, t.errJwe, t.errFormat]);
  const jwt = parsed.jwt;

  useEffect(() => {
    let live = true;
    setSig(null);
    if (!jwt || !key.trim()) return;
    const id = setTimeout(() => {
      verifyJws(jwt, key, b64)
        .then((r) => live && setSig({ ok: r.ok, kid: r.usedKid }))
        .catch((e) => live && setSig({ err: t[`e_${e instanceof Error ? e.message : ""}`] ?? `${c.error}: ${e instanceof Error ? e.message : String(e)}` }));
    }, 150);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [jwt, key, b64, t, c.error]);

  const items: Item[] = [];
  if (jwt) {
    const alg = String(jwt.header.alg ?? "");
    const p = jwt.payload ?? {};
    const sk = skew ?? 0;
    if (alg.toLowerCase() === "none") items.push({ status: "fail", label: t.cAlgNone });
    const allowed = algs.split(/[\s,]+/).filter(Boolean);
    if (allowed.length) items.push(allowed.includes(alg) ? { status: "pass", label: fmt(t.cAlgOk, { alg }) } : { status: "fail", label: fmt(t.cAlgBad, { alg, list: allowed.join(", ") }) });
    else items.push({ status: "info", label: fmt(t.cAlgAny, { alg }) });
    if (!key.trim()) items.push({ status: "info", label: t.cNoKey });
    else if (sig?.err) items.push({ status: "fail", label: t.cSig, detail: sig.err });
    else if (sig) items.push(sig.ok ? { status: "pass", label: t.cSigOk, detail: sig.kid ? fmt(t.usedKid, { kid: sig.kid }) : undefined } : { status: "fail", label: t.cSigBad });
    if (alg.startsWith("HS") && keyKind(key) === "secret" && key) {
      const len = b64 ? b64ToBytes(key.trim()).length : new TextEncoder().encode(key).length;
      const need = Number(alg.slice(2)) / 8;
      if (len < need) items.push({ status: "warn", label: fmt(t.cWeakSecret, { n: len, need }) });
    }
    if (Array.isArray(jwt.header.crit) && jwt.header.crit.length) items.push({ status: "warn", label: fmt(t.cCrit, { list: (jwt.header.crit as string[]).join(", ") }) });
    if (typeof jwt.header.jku === "string" || typeof jwt.header.x5u === "string") items.push({ status: "warn", label: t.cJku });
    if (!jwt.payload) items.push({ status: "warn", label: t.cNotJson });
    const exp = typeof p.exp === "number" ? p.exp : undefined;
    const nbf = typeof p.nbf === "number" ? p.nbf : undefined;
    const iat = typeof p.iat === "number" ? p.iat : undefined;
    const when = (s: number) => new Date(s * 1000).toLocaleString();
    if (exp === undefined) items.push({ status: "warn", label: t.cNoExp });
    else if (now > exp + sk) items.push({ status: "fail", label: fmt(t.cExpired, { when: when(exp) }) });
    else items.push({ status: "pass", label: fmt(t.cExpOk, { when: when(exp) }) });
    if (nbf !== undefined) items.push(now + sk < nbf ? { status: "fail", label: fmt(t.cNbfBad, { when: when(nbf) }) } : { status: "pass", label: fmt(t.cNbfOk, { when: when(nbf) }) });
    if (iat !== undefined && iat > now + sk) items.push({ status: "warn", label: fmt(t.cIatFuture, { when: when(iat) }) });
    if (iss.trim()) items.push(p.iss === iss.trim() ? { status: "pass", label: t.cIssOk } : { status: "fail", label: fmt(t.cIssBad, { got: String(p.iss ?? "-") }) });
    if (aud.trim()) {
      const a = Array.isArray(p.aud) ? (p.aud as string[]) : p.aud !== undefined ? [String(p.aud)] : [];
      items.push(a.includes(aud.trim()) ? { status: "pass", label: t.cAudOk } : { status: "fail", label: fmt(t.cAudBad, { got: a.join(", ") || "-" }) });
    }
  }
  const failed = items.some((i) => i.status === "fail");
  const verified = !!jwt && !failed && sig?.ok === true;
  const kind = keyKind(key);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.token} htmlFor="jwt-tok" />
          <textarea id="jwt-tok" className="code-field min-h-40 break-all" dir="ltr" value={token} onChange={(e) => setToken(e.target.value)} placeholder="eyJhbGciOi..." spellCheck={false} />
          <ErrorText msg={parsed.err} />
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.key} htmlFor="jwt-key">
            {!token && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setToken(SAMPLE_TOKEN);
                  setKey(SAMPLE_SECRET);
                  setB64(false);
                  setIss("https://auth.example.com");
                  setAud("api.example.com");
                }}
              >
                {c.trySample}
              </Button>
            )}
            {kind !== "none" && <Badge>{t[`kind_${kind}`]}</Badge>}
          </PaneHeader>
          <textarea id="jwt-key" className="code-field min-h-40" dir="ltr" value={key} onChange={(e) => setKey(e.target.value)} placeholder={t.keyPh} spellCheck={false} />
          {kind === "secret" && <Check label={t.b64} v={b64} set={setB64} />}
        </div>
      </div>
      <Controls>
        <div className="w-56">
          <Input label={t.algs} value={algs} onChange={(e) => setAlgs(e.target.value)} placeholder="RS256, ES256" dir="ltr" />
        </div>
        <div className="w-64">
          <Input label={t.iss} value={iss} onChange={(e) => setIss(e.target.value)} placeholder="https://auth.example.com" dir="ltr" />
        </div>
        <div className="w-56">
          <Input label={t.aud} value={aud} onChange={(e) => setAud(e.target.value)} placeholder="api.example.com" dir="ltr" />
        </div>
        <div className="w-40">
          <NumberField label={t.skew} value={skew} onChange={setSkew} min={0} max={3600} step={30} suffix="s" />
        </div>
      </Controls>
      {jwt && (
        <>
          <Panel className={cn("flex items-center gap-3", verified ? "border-semantic-success" : failed ? "border-semantic-error" : "")}>
            {verified ? <CheckCircle size={22} className="text-semantic-success" /> : failed ? <XCircle size={22} className="text-semantic-error" /> : <Info size={22} className="text-text-tertiary" />}
            <p className="font-semibold text-text-primary" aria-live="polite">
              {verified ? t.verdictOk : failed ? t.verdictBad : t.verdictPending}
            </p>
          </Panel>
          <Panel>
            <ul className="space-y-2">
              {items.map((it, i) => {
                const Icon = ICON[it.status];
                return (
                  <li key={i} className="flex gap-2 text-sm">
                    <Icon size={16} className={cn("mt-0.5 shrink-0", TONE[it.status])} aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="text-text-primary">{it.label}</span>
                      {it.detail && <span className="block text-xs text-text-tertiary">{it.detail}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Panel>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="min-w-0">
              <PaneHeader label={t.header}>
                <CopyButton text={JSON.stringify(jwt.header, null, 2)} c={c} />
              </PaneHeader>
              <pre dir="ltr" className="overflow-auto rounded-xl border border-border bg-surface-section p-3 font-mono text-[13px] text-text-primary">{JSON.stringify(jwt.header, null, 2)}</pre>
            </div>
            <div className="min-w-0">
              <PaneHeader label={t.payload}>
                <CopyButton text={jwt.payload ? JSON.stringify(jwt.payload, null, 2) : jwt.payloadText} c={c} />
              </PaneHeader>
              <pre dir="ltr" className="overflow-auto rounded-xl border border-border bg-surface-section p-3 font-mono text-[13px] text-text-primary">{jwt.payload ? JSON.stringify(jwt.payload, null, 2) : jwt.payloadText}</pre>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
