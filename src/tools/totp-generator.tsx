"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Link, Refresh } from "@/components/icons";
import { Controls, CopyButton, DownloadButton, ErrorText, Field, Panel, Segmented, fmt, type ToolProps } from "./kit";
import { KVList, MoreToggle } from "./_developer-3/ui";
import { fromBase32, randomBytes, toBase32 } from "./_developer-3/bytes";

type Hash = "SHA-1" | "SHA-256" | "SHA-512";
type Cfg = { secret: string; hash: Hash; digits: number; period: number; type: "totp" | "hotp"; counter: number; issuer: string; account: string };

const HASH_PARAM: Record<Hash, string> = { "SHA-1": "SHA1", "SHA-256": "SHA256", "SHA-512": "SHA512" };

async function hotp(key: Uint8Array, counter: number, hash: Hash, digits: number) {
  const k = await crypto.subtle.importKey("raw", key as BufferSource, { name: "HMAC", hash }, false, ["sign"]);
  const msg = new Uint8Array(8);
  let c = counter;
  for (let i = 7; i >= 0; i--) {
    msg[i] = c & 255;
    c = Math.floor(c / 256);
  }
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", k, msg));
  const o = mac[mac.length - 1] & 15;
  const bin = ((mac[o] & 0x7f) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3];
  return String(bin % 10 ** digits).padStart(digits, "0");
}

function parseUri(s: string): Partial<Cfg> | null {
  try {
    const u = new URL(s.trim());
    if (u.protocol !== "otpauth:") return null;
    const p = u.searchParams;
    const label = decodeURIComponent(u.pathname.replace(/^\/+/, ""));
    const [iss, acc] = label.includes(":") ? label.split(/:(.*)/s) : ["", label];
    const alg = (p.get("algorithm") || "SHA1").toUpperCase();
    return {
      type: u.hostname === "hotp" ? "hotp" : "totp",
      secret: p.get("secret") ?? "",
      issuer: p.get("issuer") ?? iss ?? "",
      account: (acc ?? "").trim(),
      hash: alg === "SHA256" ? "SHA-256" : alg === "SHA512" ? "SHA-512" : "SHA-1",
      digits: +(p.get("digits") || 6),
      period: +(p.get("period") || 30),
      counter: +(p.get("counter") || 0),
    };
  } catch {
    return null;
  }
}

function buildUri(c: Cfg) {
  const label = encodeURIComponent(c.issuer ? `${c.issuer}:${c.account}` : c.account || "account").replace(/%3A/, ":");
  const p = new URLSearchParams({ secret: c.secret.replace(/[\s=]/g, "").toUpperCase() });
  if (c.issuer) p.set("issuer", c.issuer);
  if (c.hash !== "SHA-1") p.set("algorithm", HASH_PARAM[c.hash]);
  if (c.digits !== 6) p.set("digits", String(c.digits));
  if (c.type === "totp" && c.period !== 30) p.set("period", String(c.period));
  if (c.type === "hotp") p.set("counter", String(c.counter));
  return `otpauth://${c.type}/${label}?${p.toString()}`;
}

export default function TotpGenerator({ t, c }: ToolProps) {
  const [cfg, setCfg] = useState<Cfg>({ secret: "JBSWY3DPEHPK3PXP", hash: "SHA-1", digits: 6, period: 30, type: "totp", counter: 0, issuer: "Example", account: "you@example.com" });
  const [uri, setUri] = useState("");
  const [uriErr, setUriErr] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [codes, setCodes] = useState<{ prev: string; cur: string; next: string } | null>(null);
  const [qr, setQr] = useState("");
  const set = <K extends keyof Cfg>(k: K, v: Cfg[K]) => setCfg((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  const [showImport, setShowImport] = useState(false);
  const key = useMemo(() => fromBase32(cfg.secret), [cfg.secret]);
  const step = cfg.type === "totp" ? Math.floor(now / 1000 / cfg.period) : cfg.counter;
  const remaining = cfg.period - (Math.floor(now / 1000) % cfg.period);

  useEffect(() => {
    let live = true;
    if (!key?.length) return setCodes(null);
    Promise.all([hotp(key, Math.max(0, step - 1), cfg.hash, cfg.digits), hotp(key, step, cfg.hash, cfg.digits), hotp(key, step + 1, cfg.hash, cfg.digits)])
      .then(([prev, cur, next]) => live && setCodes({ prev, cur, next }))
      .catch(() => live && setCodes(null));
    return () => {
      live = false;
    };
  }, [key, step, cfg.hash, cfg.digits]);

  const otpauth = buildUri(cfg);
  useEffect(() => {
    let live = true;
    if (!key?.length) return setQr("");
    import("qrcode").then((Q) => Q.toDataURL(otpauth, { margin: 2, width: 512, errorCorrectionLevel: "M" })).then((u) => live && setQr(u));
    return () => {
      live = false;
    };
  }, [otpauth, key]);

  const group = (s: string) => (s.length === 6 ? `${s.slice(0, 3)} ${s.slice(3)}` : s.length === 8 ? `${s.slice(0, 4)} ${s.slice(4)}` : s);

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-0 flex-[2] basis-64">
          <Input label={t.secret} value={cfg.secret} onChange={(e) => set("secret", e.target.value)} dir="ltr" className="font-mono" spellCheck={false} autoComplete="off" error={cfg.secret && !key?.length ? t.badSecret : undefined} />
        </div>
        <Button variant="secondary" className="gap-1.5" onClick={() => set("secret", toBase32(randomBytes(20)))}>
          <Refresh size={15} aria-hidden="true" />
          {t.newSecret}
        </Button>
        <MoreToggle open={showImport} set={setShowImport} more={t.importUri} fewer={t.importUri} icon={<Link size={15} aria-hidden="true" />} />
      </Controls>
      {showImport && (
        <Panel className="space-y-2">
        <Field label={t.importUri} hint={t.importHint}>
          <div className="flex gap-2">
            <Input value={uri} onChange={(e) => setUri(e.target.value)} placeholder="otpauth://totp/Issuer:account?secret=..." dir="ltr" spellCheck={false} />
            <Button
              variant="secondary"
              disabled={!uri.trim()}
              onClick={() => {
                const p = parseUri(uri);
                if (!p || !p.secret) return setUriErr(t.badUri);
                setUriErr("");
                setCfg((x) => ({ ...x, ...p }));
              }}
            >
              {t.load}
            </Button>
          </div>
        </Field>
        <ErrorText msg={uriErr} />
      </Panel>
      )}
      {codes && (
        <Panel className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs text-text-tertiary">{t.current}</div>
            <div dir="ltr" className="font-mono text-4xl font-semibold tracking-wider tabular-nums text-text-primary">
              {group(codes.cur)}
            </div>
            {cfg.type === "totp" ? (
              <div className="mt-2 flex items-center gap-2">
                <div className="h-1.5 w-40 overflow-hidden rounded-full bg-surface-section">
                  <div className={remaining <= 5 ? "h-full bg-semantic-warning" : "h-full bg-brand-primary"} style={{ width: `${(remaining / cfg.period) * 100}%` }} />
                </div>
                <span className="text-xs tabular-nums text-text-secondary">{fmt(t.expires, { n: remaining })}</span>
              </div>
            ) : (
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => set("counter", cfg.counter + 1)}>
                  {t.nextCounter}
                </Button>
              </div>
            )}
          </div>
          <div className="flex flex-col items-end gap-2">
            <CopyButton text={codes.cur} c={c} size="md" variant="primary" />
            <div className="text-xs text-text-tertiary">
              {t.previous} <bdi className="font-mono">{codes.prev}</bdi> · {t.next} <bdi className="font-mono">{codes.next}</bdi>
            </div>
          </div>
        </Panel>
      )}
      <Controls>
        <Field label={t.type}>
          <Segmented
            value={cfg.type}
            onChange={(v) => set("type", v)}
            label={t.type}
            options={[
              { value: "totp", label: t.totp },
              { value: "hotp", label: t.hotp },
            ]}
          />
        </Field>
        <Select label={t.algorithm} value={cfg.hash} onChange={(v) => set("hash", v as Hash)} containerClassName="w-36" options={(["SHA-1", "SHA-256", "SHA-512"] as Hash[]).map((h) => ({ value: h, label: h }))} />
        <Select label={t.digits} value={String(cfg.digits)} onChange={(v) => set("digits", +v)} containerClassName="w-28" options={["6", "7", "8"].map((d) => ({ value: d, label: d }))} />
        {cfg.type === "totp" ? (
          <Select label={t.period} value={String(cfg.period)} onChange={(v) => set("period", +v)} containerClassName="w-44" options={["15", "30", "60", "90"].map((p) => ({ value: p, label: fmt(t.seconds, { n: p }) }))} />
        ) : (
          <NumberField label={t.counter} value={cfg.counter} onChange={(v) => set("counter", Math.max(0, v ?? 0))} min={0} className="w-36" />
        )}
      </Controls>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-text-primary">{t.setupTitle}</h2>
        <Controls>
          <div className="min-w-48 flex-1">
            <Input label={t.issuer} value={cfg.issuer} onChange={(e) => set("issuer", e.target.value)} />
          </div>
          <div className="min-w-48 flex-1">
            <Input label={t.account} value={cfg.account} onChange={(e) => set("account", e.target.value)} />
          </div>
        </Controls>
        <div className="grid gap-4 md:grid-cols-[auto_1fr]">
          {qr && (
            <div className="space-y-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} alt={t.qrAlt} width={220} height={220} className="rounded-xl border border-border bg-white" />
              <DownloadButton data={dataUrlBlob(qr)} filename="2fa-qr.png" c={c} />
            </div>
          )}
          <KVList
            c={c}
            rows={[
              { label: t.uri, value: otpauth },
              { label: t.secret, value: cfg.secret.replace(/[\s=]/g, "").toUpperCase().replace(/(.{4})(?!$)/g, "$1 ") },
            ]}
          />
        </div>
      </section>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}

function dataUrlBlob(u: string) {
  const [head, data] = u.split(",");
  const bin = atob(data);
  return new Blob([Uint8Array.from(bin, (x) => x.charCodeAt(0))], { type: head.slice(5).split(";")[0] });
}
