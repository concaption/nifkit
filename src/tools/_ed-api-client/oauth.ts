// OAuth 2.0 token flows run from the browser: client credentials and authorization code with PKCE.
// Both need the token endpoint to allow CORS from this site; many identity providers do for PKCE (public clients).
import { b64 } from "./prepare";
import type { OAuth } from "./types";

export type TokenResult = { accessToken: string; tokenType?: string; expiresIn?: number; refreshToken?: string; raw: unknown };

function b64url(bytes: Uint8Array) {
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function tokenRequest(o: OAuth, params: Record<string, string>): Promise<TokenResult> {
  const body = new URLSearchParams(params);
  const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" };
  if (o.clientSecret && o.clientAuth === "basic") headers.Authorization = `Basic ${b64(`${encodeURIComponent(o.clientId)}:${encodeURIComponent(o.clientSecret)}`)}`;
  else {
    body.set("client_id", o.clientId);
    if (o.clientSecret) body.set("client_secret", o.clientSecret);
  }
  const res = await fetch(o.tokenUrl, { method: "POST", headers, body, credentials: "omit" });
  const text = await res.text();
  let j: Record<string, unknown> = {};
  try {
    j = JSON.parse(text);
  } catch {
    j = Object.fromEntries(new URLSearchParams(text));
  }
  if (!res.ok || !j.access_token) throw new Error(String(j.error_description ?? j.error ?? `HTTP ${res.status}`));
  return { accessToken: String(j.access_token), tokenType: j.token_type as string, expiresIn: Number(j.expires_in) || undefined, refreshToken: j.refresh_token as string, raw: j };
}

export function clientCredentials(o: OAuth) {
  const p: Record<string, string> = { grant_type: "client_credentials" };
  if (o.scope) p.scope = o.scope;
  return tokenRequest(o, p);
}

export const defaultRedirect = () => (typeof location !== "undefined" ? location.origin + location.pathname : "");

/** Opens the provider's login in a popup, waits for it to come back to the redirect URI, then swaps the code for a token. */
export async function pkce(o: OAuth, signal: { cancelled: boolean }): Promise<TokenResult> {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const redirect = o.redirectUri || defaultRedirect();
  const u = new URL(o.authUrl);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", o.clientId);
  u.searchParams.set("redirect_uri", redirect);
  if (o.scope) u.searchParams.set("scope", o.scope);
  u.searchParams.set("state", state);
  u.searchParams.set("code_challenge", challenge);
  u.searchParams.set("code_challenge_method", "S256");
  const popup = window.open(u.href, "nifkit-oauth", "width=520,height=700");
  if (!popup) throw new Error("popup");
  const code = await new Promise<string>((res, rej) => {
    const started = Date.now();
    const iv = setInterval(() => {
      if (signal.cancelled || popup.closed || Date.now() - started > 5 * 60_000) {
        clearInterval(iv);
        try {
          popup.close();
        } catch {}
        rej(new Error(signal.cancelled || popup.closed ? "closed" : "timeout"));
        return;
      }
      let href = "";
      try {
        href = popup.location.href;
      } catch {
        return; // still on the provider's origin
      }
      if (!href || href === "about:blank" || !href.startsWith(redirect.split("?")[0])) return;
      clearInterval(iv);
      const back = new URL(href);
      popup.close();
      const err = back.searchParams.get("error");
      if (err) return rej(new Error(back.searchParams.get("error_description") ?? err));
      if (back.searchParams.get("state") !== state) return rej(new Error("state mismatch"));
      const c = back.searchParams.get("code");
      if (!c) return rej(new Error("no code"));
      res(c);
    }, 300);
  });
  return tokenRequest(o, { grant_type: "authorization_code", code, redirect_uri: redirect, code_verifier: verifier });
}
