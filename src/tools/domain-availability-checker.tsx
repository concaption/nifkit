"use client";
// Domain availability across TLDs, in bulk, with name ideas. Research and spec: memory/discovery/tool-research/domain-availability-checker.md.
// Registry RDAP from the IANA bootstrap (direct, no proxy); DNS-over-HTTPS for TLDs without RDAP.
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { Textarea } from "@/components/ui/Textarea";
import { Close, Download, Search, Sparkles } from "@/components/icons";
import { pageIntlLocale } from "@/lib/i18n";
import { Chip, CopyButton, ErrorText, MiniStats, ProgressBar, download, fmt, useUrlState, type ToolProps } from "./kit";
import { getJson } from "./_tk-rc-life/net";
import { BOOTSTRAP, POPULAR_TLDS, check, entries, parseBootstrap, suggestions, type Bootstrap, type Result, type State } from "./_tk-rc-life/domains";
import { pool, toCsv } from "./_tk-rc-life/wayback";

const DEFAULT_TLDS = ["com", "net", "org", "io", "ai", "co", "dev", "app"];
const MAX = 100;
const BADGE: Record<State, "success" | "error" | "warning" | "default" | "info"> = { available: "success", nodns: "info", taken: "error", hasdns: "error", limited: "warning", unsupported: "default", error: "default" };

const unicode = (d: string) => d.split(".").map((p) => (p.startsWith("xn--") ? decodePuny(p.slice(4)) : p)).join(".");
/** Minimal RFC 3492 punycode decoder for display only. */
function decodePuny(input: string): string {
  const base = 36, tMin = 1, tMax = 26, skew = 38, damp = 700;
  const out: number[] = [];
  let i = 0, n = 128, bias = 72;
  const b = input.lastIndexOf("-");
  for (let j = 0; j < Math.max(0, b); j++) out.push(input.charCodeAt(j));
  const adapt = (delta: number, num: number, first: boolean) => {
    delta = first ? Math.floor(delta / damp) : delta >> 1;
    delta += Math.floor(delta / num);
    let k = 0;
    for (; delta > ((base - tMin) * tMax) >> 1; k += base) delta = Math.floor(delta / (base - tMin));
    return Math.floor(k + ((base - tMin + 1) * delta) / (delta + skew));
  };
  for (let idx = b > 0 ? b + 1 : 0; idx < input.length; ) {
    const old = i;
    for (let w = 1, k = base; ; k += base) {
      const c = input.charCodeAt(idx++);
      const digit = c - 48 < 10 ? c - 22 : c - 65 < 26 ? c - 65 : c - 97 < 26 ? c - 97 : base;
      if (digit >= base) return input;
      i += digit * w;
      const tt = k <= bias ? tMin : k >= bias + tMax ? tMax : k - bias;
      if (digit < tt) break;
      w *= base - tt;
      if (idx >= input.length + 1) return input;
    }
    bias = adapt(i - old, out.length + 1, old === 0);
    n += Math.floor(i / (out.length + 1));
    i %= out.length + 1;
    out.splice(i++, 0, n);
  }
  return String.fromCodePoint(...out) || input;
}

export default function DomainAvailabilityChecker({ t, c }: ToolProps) {
  const [text, setText] = useState("");
  const [tlds, setTlds] = useState<string[]>(DEFAULT_TLDS);
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [bootErr, setBootErr] = useState(false);
  const [results, setResults] = useState<Record<string, Result | null>>({});
  const [order, setOrder] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [ideasFor, setIdeasFor] = useState("");
  const ctl = useRef<AbortController | null>(null);

  useUrlState({
    q: { value: text, default: "", maxLen: 400, set: setText },
    tlds: { value: tlds.join(","), default: DEFAULT_TLDS.join(","), maxLen: 200, set: (v: string) => { const l = v.split(",").map((x) => x.trim().toLowerCase()).filter((x) => /^[a-z0-9-]{2,63}(\.[a-z]{2,})?$/.test(x)); if (l.length) setTlds([...new Set(l)].slice(0, 30)); } },
  });

  useEffect(() => {
    getJson<{ services: [string[], string[]][] }>(BOOTSTRAP, { ttl: Infinity, timeout: 20_000 })
      .then((j) => setBoot(parseBootstrap(j)))
      .catch(() => {
        setBootErr(true);
        setBoot(new Map());
      });
    return () => ctl.current?.abort();
  }, []);

  const parsed = useMemo(() => entries(text, tlds, MAX), [text, tlds]);
  const allTlds = useMemo(() => {
    const s = new Set<string>([...POPULAR_TLDS, ...(boot ? [...boot.keys()] : []), "io", "co", "me", "de", "us", "eu", "tv", "gg", "sh", "so", "ac", "cx", "ws"]);
    return [...s].filter((x) => !x.includes(".") || x.split(".").length === 2).sort();
  }, [boot]);

  const run = async (domains: string[]) => {
    if (!boot || !domains.length) return;
    ctl.current?.abort();
    const ac = new AbortController();
    ctl.current = ac;
    setOrder(domains);
    setResults(Object.fromEntries(domains.map((d) => [d, null])));
    setDone(0);
    setBusy(true);
    await pool(
      domains,
      4,
      async (d) => {
        let r = await check(d, boot, ac.signal);
        if (r.state === "limited" && !ac.signal.aborted) {
          await new Promise((res) => setTimeout(res, 2500));
          r = await check(d, boot, ac.signal);
        }
        return r;
      },
      (i, r) => {
        if (ac.signal.aborted) return;
        setResults((m) => ({ ...m, [domains[i]]: r ?? { domain: domains[i], state: "error", via: "none" } }));
        setDone((x) => x + 1);
      },
      ac.signal,
    );
    if (!ac.signal.aborted) setBusy(false);
  };

  const ideas = (label: string) => {
    setIdeasFor(label);
    const extra = tlds.find((x) => x !== "com");
    const list = suggestions(label).flatMap((s) => [`${s}.com`, ...(extra ? [`${s}.${extra}`] : [])]);
    void run(list.slice(0, MAX));
  };

  const rows = order.map((d) => results[d] ?? { domain: d, state: null as State | null, via: "none" as const });
  const count = (s: State[]) => rows.filter((r) => r.state && s.includes(r.state)).length;
  const available = rows.filter((r) => r.state === "available" || r.state === "nodns").map((r) => r.domain);
  const labels = [...new Set(order.map((d) => d.slice(0, d.indexOf("."))))];
  const loc = pageIntlLocale();
  const day = (iso?: string) => (iso ? new Intl.DateTimeFormat(loc, { dateStyle: "medium" }).format(new Date(iso)) : "");
  const stateLabel = (s: State | null) => (s ? t[`st_${s}`] : t.checking);

  const csv = () => toCsv([["domain", "unicode", "state", "source", "registrar", "registered", "expires"], ...rows.map((r) => [r.domain, unicode(r.domain), r.state ?? "", "server" in r && r.server ? r.server : r.via, ("registrar" in r && r.registrar) || "", ("created" in r && r.created) || "", ("expires" in r && r.expires) || ""])]);

  return (
    <div className="space-y-4">
      <form
        className="panel space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setIdeasFor("");
          void run(parsed.list.map((x) => x.domain));
        }}
      >
        <Textarea label={t.namesLabel} value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder={t.namesPlaceholder} spellCheck={false} autoComplete="off" dir="auto" />
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-text-secondary">{t.tlds}</span>
            {tlds.map((x) => (
              <Chip key={x} size="sm" active onClick={() => setTlds((l) => (l.length > 1 ? l.filter((y) => y !== x) : l))} aria-label={fmt(t.removeTld, { tld: x })}>
                <span dir="ltr">.{x}</span>
                <Close size={12} aria-hidden="true" />
              </Chip>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            {POPULAR_TLDS.filter((x) => !tlds.includes(x)).slice(0, 8).map((x) => (
              <Chip key={x} size="sm" onClick={() => setTlds((l) => [...l, x].slice(0, 30))}>
                <span dir="ltr">+ .{x}</span>
              </Chip>
            ))}
            <Select
              aria-label={t.addTld}
              size="sm"
              value=""
              placeholder={fmt(t.addTldN, { n: allTlds.length })}
              onChange={(v) => v && setTlds((l) => (l.includes(v) ? l : [...l, v].slice(0, 30)))}
              options={allTlds.filter((x) => !tlds.includes(x)).map((x) => ({ value: x, label: `.${x}`, description: boot?.has(x) ? undefined : t.dnsOnly }))}
              searchable
              containerClassName="w-44"
            />
          </div>
        </div>
        {parsed.invalid.length > 0 && <ErrorText msg={fmt(t.invalid, { list: parsed.invalid.slice(0, 5).join(", ") })} />}
        {parsed.capped && <p className="text-xs text-text-tertiary">{fmt(t.capped, { n: MAX })}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" className="gap-1.5" disabled={!boot || !parsed.list.length || busy}>
            {!boot ? <Spinner size="sm" label={t.loadingTlds} /> : <Search size={15} aria-hidden="true" />}
            {parsed.list.length ? fmt(t.checkN, { n: parsed.list.length }) : t.check}
          </Button>
          {busy && (
            <Button
              variant="secondary"
              onClick={() => {
                ctl.current?.abort();
                setBusy(false);
              }}
            >
              {t.stop}
            </Button>
          )}
          {!text && (
            <Button
              variant="ghost"
              onClick={() => {
                setText("nifkit\nlaunchpad studio.dev");
              }}
            >
              {c.trySample}
            </Button>
          )}
        </div>
        {bootErr && <ErrorText msg={t.bootFailed} />}
      </form>

      {order.length > 0 && (
        <>
          {busy && <ProgressBar value={done} max={order.length} label={fmt(t.progress, { done, total: order.length })} size="sm" />}
          <MiniStats
            items={[
              [t.sum_available, count(["available"])],
              [t.sum_maybe, count(["nodns"])],
              [t.sum_taken, count(["taken", "hasdns"])],
              [t.sum_unknown, count(["limited", "unsupported", "error"])],
            ]}
          />
          <div className="flex flex-wrap items-center gap-2">
            <span className="me-auto text-sm text-text-secondary">{ideasFor ? fmt(t.ideasHeading, { label: ideasFor }) : t.resultsHeading}</span>
            {available.length > 0 && (
              <>
                <span className="text-sm text-text-secondary">{fmt(t.copyAvailable, { n: available.length })}</span>
                <CopyButton text={available.map(unicode).join("\n")} c={c} />
              </>
            )}
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(csv(), "domain-availability.csv", "text/csv")} disabled={busy}>
              <Download size={14} aria-hidden="true" />
              CSV
            </Button>
          </div>
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((r) => {
              const u = unicode(r.domain);
              const full = r as Result;
              return (
                <li key={r.domain} className="panel space-y-1.5 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-sm font-semibold text-text-primary" dir="ltr" title={u}>
                        {u}
                      </p>
                      {u !== r.domain && (
                        <p className="truncate font-mono text-[11px] text-text-tertiary" dir="ltr">
                          {r.domain}
                        </p>
                      )}
                    </div>
                    {r.state ? <Badge size="xs" variant={BADGE[r.state]}>{stateLabel(r.state)}</Badge> : <Spinner size="sm" label={t.checking} />}
                  </div>
                  {r.state === "taken" && full.via === "rdap" && (
                    <p className="text-xs text-text-secondary">
                      {[full.registrar, full.created && fmt(t.since, { date: day(full.created) }), full.expires && fmt(t.expires, { date: day(full.expires) })].filter(Boolean).join(" · ")}
                    </p>
                  )}
                  {r.state && <p className="text-[11px] text-text-tertiary">{t[`note_${r.state}`]}{full.server ? ` (${full.server})` : full.via === "dns" ? ` (${t.viaDns})` : ""}</p>}
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                    {(r.state === "taken" || r.state === "hasdns") && (
                      <a className="text-brand-primary hover:underline" href={`/${typeof document !== "undefined" ? document.documentElement.lang || "en" : "en"}/whois-lookup/`}>
                        {t.fullWhois}
                      </a>
                    )}
                    {r.state === "limited" && (
                      <button type="button" className="text-brand-primary hover:underline" onClick={() => void run([r.domain])}>
                        {c.tryAgain}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {!busy && labels.length > 0 && !ideasFor && (
            <div className="panel flex flex-wrap items-center gap-2">
              <Sparkles size={16} aria-hidden="true" className="text-brand-primary" />
              <span className="text-sm text-text-secondary">{t.ideasPrompt}</span>
              {labels.slice(0, 6).map((l) => (
                <Chip key={l} size="sm" onClick={() => ideas(l)}>
                  <span dir="ltr">{fmt(t.ideasFor, { label: unicode(l) })}</span>
                </Chip>
              ))}
            </div>
          )}
          {ideasFor && !busy && (
            <Button variant="ghost" size="sm" onClick={() => { setIdeasFor(""); void run(parsed.list.map((x) => x.domain)); }}>
              {t.backToList}
            </Button>
          )}
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.accuracy}</p>
    </div>
  );
}
