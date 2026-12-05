"use client";
import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Slider } from "@/components/ui/Slider";
import { Controls, Output, Panel, PaneHeader, CopyButton, Segmented, type ToolProps } from "./kit";
import { bytesToB64url } from "./_security-2/asn1";

const UNRESERVED = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";

function randomString(len: number) {
  const out: string[] = [];
  // rejection sampling to avoid modulo bias (66 symbols)
  while (out.length < len) {
    for (const b of crypto.getRandomValues(new Uint8Array(len * 2))) {
      if (b < 66 * 3) out.push(UNRESERVED[b % 66]);
      if (out.length === len) break;
    }
  }
  return out.join("");
}
async function s256(v: string) {
  return bytesToB64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v))));
}
const VALID = /^[A-Za-z0-9\-._~]{43,128}$/;

function Value({ label, value, c }: { label: string; value: string; c: ToolProps["c"] }) {
  return (
    <div className="min-w-0">
      <PaneHeader label={label}>
        <CopyButton text={value} c={c} />
      </PaneHeader>
      <p dir="ltr" className="break-all rounded-xl bg-surface-section px-3 py-2 font-mono text-sm text-text-primary">
        {value || "-"}
      </p>
    </div>
  );
}

export default function PkceGenerator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"generate" | "check">("generate");
  const [len, setLen] = useState(64);
  const [method, setMethod] = useState<"S256" | "plain">("S256");
  const [verifier, setVerifier] = useState("");
  const [challenge, setChallenge] = useState("");
  const [state, setState] = useState("");
  const [nonce, setNonce] = useState("");
  const [authUrl, setAuthUrl] = useState("https://auth.example.com/oauth2/authorize");
  const [tokenUrl, setTokenUrl] = useState("https://auth.example.com/oauth2/token");
  const [clientId, setClientId] = useState("my-client-id");
  const [redirect, setRedirect] = useState("https://app.example.com/callback");
  const [scope, setScope] = useState("openid profile email");
  const [cv, setCv] = useState("");
  const [cc, setCc] = useState("");
  const [check, setCheck] = useState<boolean | null>(null);

  const regen = useCallback(() => {
    setVerifier(randomString(len));
    setState(randomString(32));
    setNonce(randomString(32));
  }, [len]);
  useEffect(() => regen(), [regen]);
  useEffect(() => {
    let live = true;
    if (method === "plain") setChallenge(verifier);
    else s256(verifier).then((x) => live && setChallenge(x));
    return () => {
      live = false;
    };
  }, [verifier, method]);
  useEffect(() => {
    let live = true;
    setCheck(null);
    if (!cv.trim() || !cc.trim()) return;
    s256(cv.trim()).then((x) => live && setCheck(x === cc.trim() || cv.trim() === cc.trim()));
    return () => {
      live = false;
    };
  }, [cv, cc]);

  const q = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: redirect, scope, state, code_challenge: challenge, code_challenge_method: method, ...(scope.split(/\s+/).includes("openid") ? { nonce } : {}) });
  const url = `${authUrl}${authUrl.includes("?") ? "&" : "?"}${q.toString()}`;
  const curl = `curl -X POST '${tokenUrl}' \\\n  -H 'Content-Type: application/x-www-form-urlencoded' \\\n  -d grant_type=authorization_code \\\n  -d 'code=AUTHORIZATION_CODE' \\\n  -d 'redirect_uri=${redirect}' \\\n  -d 'client_id=${clientId}' \\\n  -d 'code_verifier=${verifier}'`;

  return (
    <div className="space-y-4">
      <Segmented label={t.mode} value={mode} onChange={setMode} options={[{ value: "generate", label: t.modeGen }, { value: "check", label: t.modeCheck }]} />
      {mode === "generate" ? (
        <>
          <Controls>
            <div className="w-72 max-w-full">
              <Slider label={t.length} min={43} max={128} value={len} onChange={setLen} />
            </div>
            <Segmented label={t.method} showLabel value={method} onChange={setMethod} options={[{ value: "S256", label: "S256" }, { value: "plain", label: "plain" }]} />
            <Button className="gap-1.5" onClick={regen}>
              <RefreshCw size={15} aria-hidden="true" />
              {t.regen}
            </Button>
          </Controls>
          {method === "plain" && <p className="text-sm text-semantic-warning">{t.plainWarn}</p>}
          <Panel className="space-y-4">
            <Value label={t.verifier} value={verifier} c={c} />
            <Value label={t.challenge} value={challenge} c={c} />
            <div className="grid gap-4 lg:grid-cols-2">
              <Value label={t.state} value={state} c={c} />
              <Value label={t.nonce} value={nonce} c={c} />
            </div>
          </Panel>
          <Panel className="space-y-4">
            <h2 className="text-base font-semibold text-text-primary">{t.urlTitle}</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label={t.authUrl} value={authUrl} onChange={(e) => setAuthUrl(e.target.value)} dir="ltr" />
              <Input label={t.tokenUrl} value={tokenUrl} onChange={(e) => setTokenUrl(e.target.value)} dir="ltr" />
              <Input label={t.clientId} value={clientId} onChange={(e) => setClientId(e.target.value)} dir="ltr" />
              <Input label={t.redirect} value={redirect} onChange={(e) => setRedirect(e.target.value)} dir="ltr" />
              <Input label={t.scope} value={scope} onChange={(e) => setScope(e.target.value)} dir="ltr" />
            </div>
            <Output value={url} c={c} label={t.authRequest} rows={4} />
            <Output value={curl} c={c} label={t.tokenRequest} rows={7} />
          </Panel>
        </>
      ) : (
        <Panel className="space-y-4">
          <Input label={t.verifier} value={cv} onChange={(e) => setCv(e.target.value)} dir="ltr" className="font-mono" spellCheck={false} />
          <Input label={t.challenge} value={cc} onChange={(e) => setCc(e.target.value)} dir="ltr" className="font-mono" spellCheck={false} />
          {cv.trim() && !VALID.test(cv.trim()) && <p className="text-sm text-semantic-warning">{t.badVerifier}</p>}
          {check === true && <Badge variant="success" className="text-sm">{t.match}</Badge>}
          {check === false && <Badge variant="error" className="text-sm">{t.noMatch}</Badge>}
        </Panel>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
