"use client";
// Auth settings for a request, folder or collection.
import { useState } from "react";
import { KeyRound } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { ErrorText, Field } from "../kit";
import { clientCredentials, defaultRedirect, pkce } from "./oauth";
import type { Auth, AuthType, OAuth } from "./types";
import { VarInput } from "./VarInput";
import { resolve, type VarScope } from "./vars";

export function AuthEditor({ auth, onChange, t, allowInherit, inherited, scope }: { auth: Auth; onChange: (a: Auth) => void; t: Record<string, string>; allowInherit: boolean; inherited?: string; scope: VarScope }) {
  const set = (p: Partial<Auth>) => onChange({ ...auth, ...p });
  const setO = (p: Partial<OAuth>) => onChange({ ...auth, oauth: { ...auth.oauth, ...p } });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [cancel] = useState({ cancelled: false });

  const types: { value: AuthType; label: string }[] = [
    ...(allowInherit ? [{ value: "inherit" as const, label: t.authInherit }] : []),
    { value: "none", label: t.authNone },
    { value: "bearer", label: t.authBearer },
    { value: "basic", label: t.authBasic },
    { value: "apikey", label: t.authApiKey },
    { value: "oauth2", label: t.authOAuth2 },
  ];
  const o = auth.oauth;

  async function getToken() {
    setErr(null);
    setInfo(null);
    setBusy(true);
    cancel.cancelled = false;
    const r = (s: string) => resolve(s, scope);
    const resolved: OAuth = { ...o, tokenUrl: r(o.tokenUrl), authUrl: r(o.authUrl), clientId: r(o.clientId), clientSecret: r(o.clientSecret), scope: r(o.scope), redirectUri: r(o.redirectUri) };
    try {
      const res = o.grant === "client_credentials" ? await clientCredentials(resolved) : await pkce(resolved, cancel);
      setO({ accessToken: res.accessToken, prefix: res.tokenType && /^bearer$/i.test(res.tokenType) ? "Bearer" : o.prefix });
      setInfo(res.expiresIn ? t.tokenReceivedExpires.replace("{s}", String(res.expiresIn)) : t.tokenReceived);
    } catch (e) {
      const m = (e as Error).message;
      setErr(m === "popup" ? t.oauthPopupBlocked : m === "closed" ? t.oauthClosed : e instanceof TypeError ? t.oauthCors : `${t.oauthFailed}: ${m}`);
    } finally {
      setBusy(false);
    }
  }

  const inp = (label: string, value: string, onC: (v: string) => void, opts: { type?: "password"; placeholder?: string } = {}) => (
    <Field label={label}>
      <VarInput value={value} onChange={onC} label={label} type={opts.type} placeholder={opts.placeholder} />
    </Field>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
      <div className="space-y-2">
        <Select label={t.authType} value={auth.type} onChange={(v) => set({ type: v as AuthType })} options={types} />
        {auth.type === "inherit" && <p className="text-xs text-text-tertiary">{inherited}</p>}
        {auth.type !== "inherit" && auth.type !== "none" && <p className="text-xs text-text-tertiary">{t.authVarsHint}</p>}
      </div>
      <div className="min-w-0 space-y-3">
        {auth.type === "none" && <p className="text-sm text-text-tertiary">{t.authNoneHint}</p>}
        {auth.type === "inherit" && <p className="text-sm text-text-tertiary">{t.authInheritHint}</p>}
        {auth.type === "bearer" && inp(t.token, auth.bearer, (v) => set({ bearer: v }), { placeholder: "{{token}}" })}
        {auth.type === "basic" && (
          <div className="grid gap-3 sm:grid-cols-2">
            {inp(t.username, auth.user, (v) => set({ user: v }))}
            {inp(t.password, auth.pass, (v) => set({ pass: v }), { type: "password" })}
          </div>
        )}
        {auth.type === "apikey" && (
          <div className="grid gap-3 sm:grid-cols-2">
            {inp(t.key, auth.keyName, (v) => set({ keyName: v }))}
            {inp(t.value, auth.keyValue, (v) => set({ keyValue: v }))}
            <Select label={t.addTo} value={auth.keyIn} onChange={(v) => set({ keyIn: v as "header" | "query" })} options={[{ value: "header", label: t.inHeader }, { value: "query", label: t.inQuery }]} />
          </div>
        )}
        {auth.type === "oauth2" && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
              {inp(t.accessToken, o.accessToken, (v) => setO({ accessToken: v }))}
              {inp(t.headerPrefix, o.prefix, (v) => setO({ prefix: v }))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Select label={t.addTo} value={o.addTo} onChange={(v) => setO({ addTo: v as "header" | "query" })} options={[{ value: "header", label: t.inHeader }, { value: "query", label: t.inQueryToken }]} />
              <Select
                label={t.grantType}
                value={o.grant}
                onChange={(v) => setO({ grant: v as OAuth["grant"] })}
                options={[
                  { value: "manual", label: t.grantManual },
                  { value: "client_credentials", label: t.grantClient },
                  { value: "pkce", label: t.grantPkce },
                ]}
              />
            </div>
            {o.grant !== "manual" && (
              <div className="space-y-3 rounded-xl border border-border bg-surface-section p-3">
                <p className="text-xs text-text-tertiary">{t.oauthCorsNote}</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {o.grant === "pkce" && inp(t.authUrl, o.authUrl, (v) => setO({ authUrl: v }), { placeholder: "https://id.example.com/authorize" })}
                  {inp(t.tokenUrl, o.tokenUrl, (v) => setO({ tokenUrl: v }), { placeholder: "https://id.example.com/token" })}
                  {inp(t.clientId, o.clientId, (v) => setO({ clientId: v }))}
                  {inp(t.clientSecret, o.clientSecret, (v) => setO({ clientSecret: v }), { type: "password" })}
                  {inp(t.scope, o.scope, (v) => setO({ scope: v }))}
                  {o.grant === "pkce" && inp(t.redirectUri, o.redirectUri, (v) => setO({ redirectUri: v }), { placeholder: defaultRedirect() })}
                  <Select label={t.clientAuth} value={o.clientAuth} onChange={(v) => setO({ clientAuth: v as "body" | "basic" })} options={[{ value: "body", label: t.clientAuthBody }, { value: "basic", label: t.clientAuthBasic }]} />
                </div>
                {o.grant === "pkce" && <p className="text-xs text-text-tertiary">{t.pkceNote}</p>}
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" isLoading={busy} onClick={getToken} disabled={!o.tokenUrl || (o.grant === "pkce" && !o.authUrl)} className="gap-1.5">
                    <KeyRound size={14} aria-hidden="true" />
                    {t.getToken}
                  </Button>
                  {busy && o.grant === "pkce" && (
                    <Button size="sm" variant="ghost" onClick={() => (cancel.cancelled = true)}>
                      {t.cancel}
                    </Button>
                  )}
                  {info && <span className="text-xs text-semantic-success">{info}</span>}
                </div>
                <ErrorText msg={err} />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
