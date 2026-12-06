"use client";
import { useRef, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle, Eye, EyeOff, ShieldCheck } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { ErrorText, fmt, type ToolProps } from "./kit";
import { digestHex, findInRange } from "./_tk-dev-security/keys";

type Result = { hash: string; count: number; rows: number };
const API = "https://api.pwnedpasswords.com/range/";

export default function PwnedPasswordCheck({ t }: ToolProps) {
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [err, setErr] = useState("");
  const run = useRef(0);

  async function check(e?: FormEvent) {
    e?.preventDefault();
    if (!pw || busy) return;
    const id = ++run.current;
    setBusy(true);
    setErr("");
    setRes(null);
    try {
      const hash = (await digestHex("SHA-1", pw)).toUpperCase();
      // Only the first 5 hex characters leave the browser. Add-Padding makes every response a similar size.
      const r = await fetch(API + hash.slice(0, 5), { headers: { "Add-Padding": "true" }, cache: "no-store", referrerPolicy: "no-referrer" });
      if (!r.ok) throw new Error(String(r.status));
      const body = await r.text();
      if (id !== run.current) return;
      setRes({ hash, count: findInRange(body, hash.slice(5)), rows: body.split("\n").filter((l) => l.trim() && !l.trim().endsWith(":0")).length });
    } catch {
      if (id === run.current) setErr(t.netError);
    } finally {
      if (id === run.current) setBusy(false);
    }
  }

  const found = res && res.count > 0;
  return (
    <div className="space-y-4">
      <form className="panel space-y-3" onSubmit={check}>
        <label htmlFor="pw" className="label">
          {t.password}
        </label>
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-0 flex-1 basis-60">
            <input
              id="pw"
              type={show ? "text" : "password"}
              className="field pe-11 font-mono"
              value={pw}
              onChange={(e) => {
                setPw(e.target.value);
                setRes(null);
                setErr("");
              }}
              autoComplete="new-password"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              dir="ltr"
              placeholder={t.placeholder}
            />
            <IconButton label={show ? t.hide : t.show} variant="ghost" size="sm" className="absolute end-1 top-1/2 -translate-y-1/2" onClick={() => setShow((s) => !s)}>
              {show ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
            </IconButton>
          </div>
          <Button type="submit" variant="primary" isLoading={busy} disabled={!pw}>
            {t.check}
          </Button>
        </div>
        <p className="text-xs text-text-tertiary">{t.privacy}</p>
      </form>

      <ErrorText msg={err} variant="panel" />

      <div aria-live="polite">
        {res && (
          <div className="space-y-3">
            <div className={cn("panel flex items-start gap-3", found ? "border-semantic-error/40" : "border-semantic-success/40")}>
              {found ? <AlertCircle size={22} className="mt-0.5 shrink-0 text-semantic-error" aria-hidden="true" /> : <CheckCircle size={22} className="mt-0.5 shrink-0 text-semantic-success" aria-hidden="true" />}
              <div className="min-w-0">
                <p className="text-lg font-semibold text-text-primary">{found ? fmt(t.found, { n: res.count.toLocaleString() }) : t.notFound}</p>
                <p className="text-sm text-text-secondary">{found ? t.foundAdvice : t.notFoundAdvice}</p>
              </div>
            </div>
            <div className="panel space-y-2 text-sm">
              <div className="flex items-center gap-2 font-medium text-text-primary">
                <ShieldCheck size={16} aria-hidden="true" />
                {t.sentTitle}
              </div>
              <dl className="grid gap-x-4 gap-y-1.5 sm:grid-cols-[10rem_minmax(0,1fr)]">
                <dt className="text-text-tertiary">{t.hashLabel}</dt>
                <dd className="break-all font-mono text-[13px]" dir="ltr">
                  <mark className="rounded bg-brand-primary-light px-0.5 text-text-primary">{res.hash.slice(0, 5)}</mark>
                  <span className="text-text-secondary">{res.hash.slice(5)}</span>
                </dd>
                <dt className="text-text-tertiary">{t.sentLabel}</dt>
                <dd className="break-all font-mono text-[13px]" dir="ltr">
                  GET {API}
                  <strong>{res.hash.slice(0, 5)}</strong>
                </dd>
                <dt className="text-text-tertiary">{t.replyLabel}</dt>
                <dd>{fmt(t.replyRows, { n: res.rows.toLocaleString() })}</dd>
              </dl>
            </div>
          </div>
        )}
      </div>

      <div className="panel space-y-2">
        <h2 className="text-sm font-medium text-text-primary">{t.howTitle}</h2>
        <ol className="list-decimal space-y-1 ps-5 text-sm text-text-secondary">
          <li>{t.how1}</li>
          <li>{t.how2}</li>
          <li>{t.how3}</li>
        </ol>
      </div>
    </div>
  );
}
