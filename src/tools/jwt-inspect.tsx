"use client";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle, ShieldCheck, Sparkles, XCircle } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { Check, CopyButton, DataTable, ErrorText, fmt, PaneHeader, Segmented, type ToolProps } from "./kit";
import { JwtError, SAMPLE_SECRET, parseJwt, sampleJwt, span, verifyJwt } from "./_security/jwt";

const TIME_CLAIMS = ["exp", "nbf", "iat", "auth_time", "updated_at"];
const KNOWN = ["iss", "sub", "aud", "exp", "nbf", "iat", "jti", "azp", "scope", "scp", "roles", "auth_time", "nonce", "sid", "email", "name", "updated_at"];

type Status = "valid" | "expired" | "notYet" | "noExp";

export default function JwtInspect({ t, c }: ToolProps) {
  const [token, setToken] = useState("");
  const [skew, setSkew] = useState<number | null>(0);
  const [iss, setIss] = useState("");
  const [aud, setAud] = useState("");
  const [now, setNow] = useState(() => Date.now() / 1000);
  const [keyText, setKeyText] = useState("");
  const [b64Secret, setB64Secret] = useState(false);
  const [verify, setVerify] = useState<"" | "ok" | "bad">("");
  const [verifyErr, setVerifyErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"claims" | "json">("claims");

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    setVerify("");
    setVerifyErr("");
  }, [token, keyText, b64Secret]);

  const parsed = useMemo(() => {
    if (!token.trim()) return { p: null, err: "" };
    try {
      return { p: parseJwt(token), err: "" };
    } catch (e) {
      const code = e instanceof JwtError ? e.message : "parts";
      return { p: null, err: t["err_" + code] ?? t.err_parts };
    }
  }, [token, t]);
  const p = parsed.p;
  const pl = p?.payload ?? {};
  const num = (k: string) => (typeof pl[k] === "number" ? (pl[k] as number) : undefined);
  const exp = num("exp"),
    nbf = num("nbf"),
    iat = num("iat");
  const s = skew ?? 0;
  const status: Status = exp === undefined ? (nbf !== undefined && now + s < nbf ? "notYet" : "noExp") : now - s >= exp ? "expired" : nbf !== undefined && now + s < nbf ? "notYet" : "valid";
  const alg = String(p?.header.alg ?? "");

  const warnings: string[] = [];
  const checks: { ok: boolean; label: string }[] = [];
  if (p) {
    if (alg === "none") warnings.push(t.warnNone);
    if (exp === undefined) warnings.push(t.warnNoExp);
    if (iat !== undefined && iat > now + 60) warnings.push(t.warnIatFuture);
    if (exp !== undefined && iat !== undefined && exp - iat > 30 * 86400) warnings.push(fmt(t.warnLong, { d: Math.round((exp - iat) / 86400) }));
    if (!p.payload) warnings.push(t.warnNotJson);
    for (const k of TIME_CLAIMS) if (k in pl && typeof pl[k] !== "number") warnings.push(fmt(t.warnTimeType, { k }));
    if (exp !== undefined && exp > 1e11) warnings.push(t.warnMillis);
    if (iss.trim()) checks.push({ ok: pl.iss === iss.trim(), label: fmt(t.checkIss, { v: iss.trim() }) });
    if (aud.trim()) {
      const a = pl.aud;
      const ok = Array.isArray(a) ? a.includes(aud.trim()) : a === aud.trim();
      checks.push({ ok, label: fmt(t.checkAud, { v: aud.trim() }) });
    }
  }

  const when = (sec: number) => {
    const d = new Date(sec * 1000);
    if (isNaN(d.getTime())) return "";
    return `${d.toLocaleString()} · ${d.toISOString().replace(".000", "")}`;
  };
  const rel = (sec: number) => (sec > now ? fmt(t.inTime, { t: span(sec - now) }) : fmt(t.agoTime, { t: span(now - sec) }));

  const runVerify = async () => {
    if (!p) return;
    setBusy(true);
    setVerifyErr("");
    try {
      setVerify((await verifyJwt(p, keyText, b64Secret)) ? "ok" : "bad");
    } catch (e) {
      const code = e instanceof JwtError ? e.message : "key";
      setVerifyErr(t["verr_" + code] ?? t.verr_key);
      setVerify("");
    }
    setBusy(false);
  };

  const statusUi: Record<Status, { tone: string; icon: typeof CheckCircle; title: string; detail: string }> = {
    valid: { tone: "border-semantic-success/40 bg-semantic-success-muted text-semantic-success-muted-foreground", icon: CheckCircle, title: t.statusValid, detail: exp ? fmt(t.expiresIn, { t: span(exp - now) }) : "" },
    expired: { tone: "border-semantic-error/40 bg-semantic-error-muted text-semantic-error-muted-foreground", icon: XCircle, title: t.statusExpired, detail: exp ? fmt(t.expiredAgo, { t: span(now - exp) }) : "" },
    notYet: { tone: "border-semantic-warning/40 bg-semantic-warning-muted text-semantic-warning-muted-foreground", icon: AlertTriangle, title: t.statusNotYet, detail: nbf ? fmt(t.validIn, { t: span(nbf - now) }) : "" },
    noExp: { tone: "border-semantic-warning/40 bg-semantic-warning-muted text-semantic-warning-muted-foreground", icon: AlertTriangle, title: t.statusNoExp, detail: t.statusNoExpDetail },
  };
  const st = statusUi[status];
  const lifetime = exp !== undefined && iat !== undefined ? exp - iat : undefined;
  const elapsed = lifetime && iat !== undefined ? Math.min(1, Math.max(0, (now - iat) / lifetime)) : undefined;

  return (
    <div className="space-y-4">
      <div className="panel">
        <PaneHeader label={t.token} htmlFor="jwt-in">
          {!token && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="gap-1.5"
              onClick={async () => {
                setToken(await sampleJwt());
                setKeyText(SAMPLE_SECRET);
                setB64Secret(false);
              }}
            >
              <Sparkles size={15} aria-hidden="true" />
              {t.example}
            </Button>
          )}
          <Button type="button" size="sm" variant="ghost" disabled={!token} onClick={() => setToken("")}>
            {c.clear}
          </Button>
        </PaneHeader>
        <textarea id="jwt-in" className="code-field min-h-28 break-all" value={token} onChange={(e) => setToken(e.target.value)} placeholder={t.placeholder} spellCheck={false} dir="ltr" />
        <ErrorText msg={parsed.err} />
      </div>

      {p && (
        <>
          <div className={cn("flex items-start gap-3 rounded-2xl border p-4", st.tone)} role="status">
            <st.icon size={22} aria-hidden="true" className="mt-0.5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{st.title}</p>
              {st.detail && <p className="text-sm">{st.detail}</p>}
              {elapsed !== undefined && (
                <div className="mt-2">
                  <div className="h-1.5 overflow-hidden rounded-full bg-surface-card/60">
                    <div className="h-full rounded-full bg-current" style={{ width: `${elapsed * 100}%` }} />
                  </div>
                  <p className="mt-1 text-xs">{fmt(t.lifetime, { t: span(lifetime!), p: Math.round(elapsed * 100) })}</p>
                </div>
              )}
            </div>
            <Badge variant={alg === "none" ? "error" : "default"}>{alg || "?"}</Badge>
          </div>

          {(warnings.length > 0 || checks.length > 0) && (
            <ul className="panel space-y-2 text-sm">
              {checks.map((x, i) => (
                <li key={"c" + i} className="flex items-start gap-2">
                  {x.ok ? <CheckCircle size={16} className="mt-0.5 shrink-0 text-semantic-success" aria-hidden="true" /> : <XCircle size={16} className="mt-0.5 shrink-0 text-semantic-error" aria-hidden="true" />}
                  <span className="text-text-primary">
                    {x.label}: {x.ok ? t.pass : t.fail}
                  </span>
                </li>
              ))}
              {warnings.map((w, i) => (
                <li key={"w" + i} className="flex items-start gap-2">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0 text-semantic-warning" aria-hidden="true" />
                  <span className="text-text-primary">{w}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="panel space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Segmented label={t.view} value={view} onChange={setView} options={[{ value: "claims", label: t.claims }, { value: "json", label: "JSON" }]} />
            </div>
            {view === "claims" ? (
              <DataTable
                hideHeader
                rowHeader
                framed={false}
                maxHeight={null}
                caption={t.claims}
                className="rounded-xl border border-border"
                rows={Object.entries(pl)}
                rowKey={([k]) => k}
                columns={[
                  {
                    key: "k",
                    header: "",
                    width: "10rem",
                    className: "bg-surface-section",
                    render: ([k]) => (
                      <>
                        <span className="font-mono" dir="ltr">{k}</span>
                        {KNOWN.includes(k) && t["claim_" + k] && <span className="block font-sans text-xs font-normal text-text-tertiary">{t["claim_" + k]}</span>}
                      </>
                    ),
                  },
                  {
                    key: "v",
                    header: "",
                    wrap: true,
                    render: ([k, v]) => (
                      <>
                        <span className="break-all font-mono" dir="ltr">
                          {typeof v === "string" ? v : JSON.stringify(v)}
                        </span>
                        {TIME_CLAIMS.includes(k) && typeof v === "number" && (
                          <span className="mt-0.5 block text-xs text-text-secondary">
                            {when(v)} ({rel(v)})
                          </span>
                        )}
                      </>
                    ),
                  },
                ]}
              />
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                <JsonPane label={t.header} value={JSON.stringify(p.header, null, 2)} c={c} />
                <JsonPane label={t.payload} value={p.payload ? JSON.stringify(p.payload, null, 2) : p.payloadText} c={c} />
              </div>
            )}
            {view === "claims" && (
              <div className="flex flex-wrap gap-2 text-xs text-text-secondary">
                {Object.entries(p.header).map(([k, v]) => (
                  <Badge key={k}>
                    <span dir="ltr">
                      {k}: {typeof v === "string" ? v : JSON.stringify(v)}
                    </span>
                  </Badge>
                ))}
              </div>
            )}
          </div>

          <div className="panel space-y-4">
            <p className="text-sm font-medium text-text-primary">{t.expectations}</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <Input label={t.expectedIss} value={iss} onChange={(e) => setIss(e.target.value)} dir="ltr" spellCheck={false} />
              <Input label={t.expectedAud} value={aud} onChange={(e) => setAud(e.target.value)} dir="ltr" spellCheck={false} />
              <NumberField label={t.skew} value={skew} onChange={setSkew} min={0} max={3600} suffix="s" />
            </div>
          </div>

          <div className="panel space-y-3">
            <PaneHeader label={alg.startsWith("HS") ? t.secret : t.publicKey} htmlFor="jwt-key" />
            <textarea id="jwt-key" className="code-field min-h-24" value={keyText} onChange={(e) => setKeyText(e.target.value)} placeholder={alg.startsWith("HS") ? t.secretPlaceholder : t.keyPlaceholder} spellCheck={false} dir="ltr" />
            <div className="flex flex-wrap items-center gap-3">
              {alg.startsWith("HS") && <Check label={t.secretB64} v={b64Secret} set={setB64Secret} />}
              <Button type="button" variant="primary" className="gap-1.5" disabled={!keyText || alg === "none"} isLoading={busy} onClick={runVerify}>
                <ShieldCheck size={15} aria-hidden="true" />
                {t.verify}
              </Button>
              {verify === "ok" && <Badge variant="success">{t.sigValid}</Badge>}
              {verify === "bad" && <Badge variant="error">{t.sigInvalid}</Badge>}
            </div>
            <ErrorText msg={verifyErr} />
            <p className="text-xs text-text-tertiary">{t.verifyNote}</p>
          </div>
        </>
      )}
    </div>
  );
}

function JsonPane({ label, value, c }: { label: string; value: string; c: ToolProps["c"] }) {
  return (
    <div className="min-w-0">
      <PaneHeader label={label}>
        <CopyButton text={value} c={c} />
      </PaneHeader>
      <pre className="max-h-96 overflow-auto rounded-xl border border-border bg-surface-section p-3 font-mono text-[13px] leading-5 text-text-primary" dir="ltr">
        {value}
      </pre>
    </div>
  );
}
