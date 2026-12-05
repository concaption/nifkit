"use client";
import { useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { MapPin } from "@/components/icons";
import { CopyButton, ErrorText, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { LookupBar } from "./_network/ui";
import { cleanDomain, resolve, validDomain } from "./_network/doh";
import { classify, fmtIp, parseIp } from "./_network/ip";
import { geo, myIps, ptr, type Geo } from "./_network-2/lookup";

type Provider = "ipwho.is" | "ipinfo.io";
type Result = { geo: Geo; ptr: string | null; kind: string; mine?: { v4: string | null; v6: string | null }; resolvedFrom?: string };

function localTime(tz?: string) {
  if (!tz) return "";
  try {
    return new Intl.DateTimeFormat(undefined, { timeZone: tz, hour: "2-digit", minute: "2-digit", weekday: "short" }).format(new Date());
  } catch {
    return "";
  }
}

export default function IpLookup({ t, c }: ToolProps) {
  const [query, setQuery] = useState("");
  const [provider, setProvider] = useState<Provider>("ipwho.is");
  const [busy, setBusy] = useState<"mine" | "lookup" | null>(null);
  const [res, setRes] = useState<Result | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const ctl = useRef<AbortController | null>(null);

  const start = () => {
    ctl.current?.abort();
    const ac = new AbortController();
    ctl.current = ac;
    setErr(null);
    return ac;
  };

  const describe = async (ip: string, ac: AbortController, extra: Partial<Result> = {}) => {
    const p = parseIp(ip)!;
    const kind = classify(p);
    if (kind !== "public") {
      setRes(null);
      setErr(fmt(t.notPublic, { ip, kind: t["kind_" + kind] ?? kind }));
      return;
    }
    const canonical = fmtIp(p.v, p.n);
    const [g, name] = await Promise.all([
      geo(canonical, provider, ac.signal),
      ptr(p, ac.signal).catch((e) => {
        if ((e as Error).name === "AbortError") throw e;
        return null;
      }),
    ]);
    if (!ac.signal.aborted) setRes({ geo: g, ptr: name ?? g.hostname ?? null, kind, ...extra });
  };

  const fail = (e: unknown, ac: AbortController) => {
    if (ac.signal.aborted) return;
    const m = (e as Error).message;
    setRes(null);
    setErr(m === "rate" ? t.rateLimited : fmt(t.failed, { m }));
  };

  const findMine = async () => {
    const ac = start();
    setBusy("mine");
    try {
      const mine = await myIps(ac.signal);
      const ip = mine.v4 ?? mine.v6;
      if (!ip) throw new Error(t.noIp);
      await describe(ip, ac, { mine });
    } catch (e) {
      fail(e, ac);
    } finally {
      if (!ac.signal.aborted) setBusy(null);
    }
  };

  const lookup = async () => {
    const ac = start();
    const raw = query.trim();
    setBusy("lookup");
    try {
      let ip = raw;
      let resolvedFrom: string | undefined;
      if (!parseIp(raw)) {
        const host = cleanDomain(raw);
        if (!validDomain(host)) throw new Error(t.invalid);
        const r = await resolve(host, "A", { signal: ac.signal });
        let a = r.answers.find((x) => x.type === 1)?.data;
        if (!a) a = (await resolve(host, "AAAA", { signal: ac.signal })).answers.find((x) => x.type === 28)?.data;
        if (!a) throw new Error(fmt(t.noAddress, { host }));
        ip = a;
        resolvedFrom = host;
      }
      await describe(ip, ac, { resolvedFrom });
    } catch (e) {
      fail(e, ac);
    } finally {
      if (!ac.signal.aborted) setBusy(null);
    }
  };

  const g = res?.geo;
  const place = g ? [g.city, g.region, g.country].filter(Boolean).join(", ") : "";
  const summary = g
    ? [
        `IP: ${g.ip}`,
        res?.ptr && `${t.hostname}: ${res.ptr}`,
        place && `${t.location}: ${place}`,
        g.postal && `${t.postal}: ${g.postal}`,
        g.timezone && `${t.timezone}: ${g.timezone}`,
        g.asn && `ASN: AS${g.asn}`,
        g.org && `${t.org}: ${g.org}`,
        g.isp && g.isp !== g.org && `${t.isp}: ${g.isp}`,
      ]
        .filter(Boolean)
        .join("\n")
    : "";

  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Button variant="primary" onClick={findMine} isLoading={busy === "mine"} className="gap-1.5">
            <MapPin size={16} aria-hidden="true" />
            {t.findMine}
          </Button>
          <Select label={t.provider} value={provider} onChange={(v) => setProvider(v as Provider)} containerClassName="w-full sm:w-44" options={[{ value: "ipwho.is", label: "ipwho.is" }, { value: "ipinfo.io", label: "ipinfo.io" }]} />
        </div>
        <p className="text-xs text-text-tertiary">{fmt(t.viaMine, { p: provider })}</p>
      </Panel>

      <LookupBar t={t} value={query} onChange={setQuery} onSubmit={lookup} busy={busy === "lookup"} label={t.query} placeholder="8.8.8.8" service={fmt(t.viaLookup, { p: provider })} />

      <ErrorText msg={err} />

      {res && g && (
        <div className="space-y-4" aria-live="polite">
          {res.mine && (
            <Stats>
              <Stat label={t.yourV4} value={<span className="break-all font-mono" dir="ltr">{res.mine.v4 ?? t.none}</span>} />
              <Stat label={t.yourV6} value={<span className="break-all font-mono text-sm" dir="ltr">{res.mine.v6 ?? t.none}</span>} hint={res.mine.v6 ? undefined : t.noV6} />
            </Stats>
          )}
          <Panel className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="break-all font-mono text-lg font-semibold text-text-primary" dir="ltr">
                {g.ip}
              </span>
              <Badge>{g.ip.includes(":") ? "IPv6" : "IPv4"}</Badge>
              {res.resolvedFrom && <Badge variant="info">{fmt(t.resolvedFrom, { host: res.resolvedFrom })}</Badge>}
              <span className="ms-auto">
                <CopyButton text={summary} c={c} label={t.copyAll} />
              </span>
            </div>
            <Stats>
              <Stat label={t.location} value={place || "-"} hint={g.postal ? fmt(t.postalHint, { p: g.postal }) : undefined} />
              <Stat label={t.timezone} value={g.timezone ?? "-"} hint={localTime(g.timezone) ? fmt(t.localTime, { t: localTime(g.timezone) }) : undefined} />
              <Stat label={t.org} value={g.org ?? "-"} hint={g.asn ? `AS${g.asn}` : undefined} />
              <Stat label={t.hostname} value={<span className="break-all" dir="ltr">{res.ptr ?? t.noPtr}</span>} />
              {g.isp && g.isp !== g.org && <Stat label={t.isp} value={g.isp} />}
              {g.lat != null && g.lon != null && (
                <Stat
                  label={t.coords}
                  value={
                    <a className="text-brand-primary underline" href={`https://www.openstreetmap.org/?mlat=${g.lat}&mlon=${g.lon}#map=10/${g.lat}/${g.lon}`} target="_blank" rel="noopener noreferrer" dir="ltr">
                      {g.lat.toFixed(4)}, {g.lon.toFixed(4)}
                    </a>
                  }
                  hint={t.approx}
                />
              )}
            </Stats>
            <p className="text-xs text-text-tertiary">{fmt(t.answeredBy, { p: g.source })}</p>
          </Panel>
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
