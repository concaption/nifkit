"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Check, CopyButton, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { LookupBar } from "./_network/ui";
import { cleanDomain, resolve, txtValue, validDomain } from "./_network/doh";
import { COMMON_SELECTORS, inspectDkim, type DkimInfo } from "./_network/dkim";

type Found = { selector: string; name: string; record: string; info: DkimInfo; cname?: string };
const SAMPLE = "v=DKIM1; k=rsa; p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDwIRP/UC3SBsEmGqZ9ZJW3/DkMoGeLnQg1fWn7/zYtIxN2SnFCjxOCKG9v3b4jYfcTNh5ijSsq631uBItLa7od+v/RtdC2UzJ1lWT947qR+Rcac2gbto/NMqJ0fzfVjH4OuKhitdY9tf6mcwGjaNBcWToIMmPSPDdQPNUYckcQ2QIDAQAB";

export default function DkimChecker({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"domain" | "record">("domain");
  const [domain, setDomain] = useState("");
  const [selector, setSelector] = useState("");
  const [tryCommon, setTryCommon] = useState(false);
  const [record, setRecord] = useState("");
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<Found[] | null>(null);
  const [tried, setTried] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);

  const run = async () => {
    const d = cleanDomain(domain);
    if (!validDomain(d)) return setErr(t.invalidDomain);
    const sels = [...new Set([...selector.split(/[\s,]+/).map((s) => s.trim().replace(/\._domainkey.*$/, "")).filter(Boolean), ...(tryCommon || !selector.trim() ? COMMON_SELECTORS : [])])];
    setErr(null);
    setBusy(true);
    setTried(sels);
    try {
      const out: Found[] = [];
      for (let i = 0; i < sels.length; i += 8) {
        const batch = await Promise.all(
          sels.slice(i, i + 8).map(async (s) => {
            const name = `${s}._domainkey.${d}`;
            const r = await resolve(name, "TXT").catch(() => null);
            const txt = r?.answers.filter((a) => a.type === 16).map((a) => txtValue(a.data)) ?? [];
            const rec = txt.find((x) => /(^|;)\s*(v=DKIM1|p=|k=)/i.test(x));
            if (!rec) return null;
            const cname = r?.answers.find((a) => a.type === 5)?.data.replace(/\.$/, "");
            return { selector: s, name, record: rec, info: await inspectDkim(rec), cname } as Found;
          }),
        );
        out.push(...(batch.filter(Boolean) as Found[]));
      }
      setFound(out);
    } catch (e) {
      setErr(fmt(t.failed, { m: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  };
  const [offline, setOffline] = useState<Found | null>(null);
  const checkPasted = async (v: string) => {
    setRecord(v);
    setOffline(v.trim() ? { selector: "", name: "", record: v.trim(), info: await inspectDkim(v.trim().replace(/^"|"$/g, "")) } : null);
  };
  const list = mode === "domain" ? found : offline ? [offline] : null;
  return (
    <div className="space-y-4">
      <Segmented
        value={mode}
        onChange={setMode}
        label={t.mode}
        options={[
          { value: "domain", label: t.byDomain },
          { value: "record", label: t.byRecord },
        ]}
      />
      {mode === "domain" ? (
        <LookupBar t={t} value={domain} onChange={setDomain} onSubmit={run} busy={busy} label={t.domain} service={t.viaDkim}>
          <div className="min-w-0 flex-1 basis-40">
            <Input label={t.selector} value={selector} onChange={(e) => setSelector(e.target.value)} placeholder="google, selector1" dir="ltr" spellCheck={false} />
          </div>
          <Check label={t.tryCommon} v={tryCommon} set={setTryCommon} />
        </LookupBar>
      ) : (
        <Panel className="space-y-2">
          <label className="label" htmlFor="dkim-record">
            {t.recordLabel}
          </label>
          <textarea id="dkim-record" className="code-field min-h-28" value={record} onChange={(e) => checkPasted(e.target.value)} spellCheck={false} dir="ltr" placeholder="v=DKIM1; k=rsa; p=MIIB..." />
          <button type="button" className="text-sm font-medium text-brand-primary hover:underline" onClick={() => checkPasted(SAMPLE)}>
            {t.sample}
          </button>
        </Panel>
      )}
      <p className="text-xs text-text-tertiary">{t.selectorHint}</p>
      <ErrorText msg={err} />
      {mode === "domain" && found && found.length === 0 && <Panel className="text-sm text-semantic-warning">{fmt(t.notFound, { n: tried.length })}</Panel>}
      {list?.map((f) => (
        <div key={f.name || "pasted"} className="space-y-3" aria-live="polite">
          {f.name && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <code dir="ltr" className="font-mono font-semibold text-text-primary">
                {f.name}
              </code>
              {f.cname && <span className="text-text-tertiary">{fmt(t.viaCname, { c: f.cname })}</span>}
            </div>
          )}
          <Stats>
            <Stat label={t.keyType} value={f.info.keyType.toUpperCase()} />
            <Stat label={t.keySize} value={f.info.revoked ? t.revoked : f.info.bits ? fmt(t.bits, { n: f.info.bits }) : "-"} />
            <Stat label={t.testing} value={f.info.testing ? t.yes : t.no} />
            <Stat label={t.hashes} value={f.info.hashes || t.anyHash} />
          </Stats>
          <Panel className="space-y-1.5">
            {f.info.revoked && <p className="text-sm text-semantic-warning">{t.w_revoked}</p>}
            {f.info.errors.map((e) => (
              <p key={e} className="text-sm text-semantic-error">
                {t[`e_${e}`]}
              </p>
            ))}
            {f.info.warnings.map((w) => (
              <p key={w} className="text-sm text-semantic-warning">
                {t[`w_${w}`]}
              </p>
            ))}
            {!f.info.errors.length && !f.info.warnings.length && !f.info.revoked && <p className="text-sm font-medium text-semantic-success">{t.ok}</p>}
          </Panel>
          <Panel className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-text-primary">{t.tags}</h3>
              <CopyButton text={f.record} c={c} />
            </div>
            <dl className="divide-y divide-border text-sm">
              {f.info.tags.map(([k, v], i) => (
                <div key={i} className="grid grid-cols-[4rem_minmax(0,1fr)] gap-3 py-1.5">
                  <dt className="flex flex-col gap-0.5">
                    <code className="font-mono text-[13px] font-semibold">{k}</code>
                  </dt>
                  <dd className="min-w-0">
                    <p className="text-xs text-text-tertiary">{t[`tag_${k}`] ?? t.tag_unknown}</p>
                    <p dir="ltr" className="font-mono text-[12px] text-text-primary [overflow-wrap:anywhere]">
                      {v || <Badge>{t.empty}</Badge>}
                    </p>
                  </dd>
                </div>
              ))}
            </dl>
          </Panel>
        </div>
      ))}
    </div>
  );
}
