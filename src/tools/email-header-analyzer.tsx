"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import { FileDrop, Panel, PaneHeader, Stat, Stats, fmt, type ToolProps, ErrorText } from "./kit";
import { aligned, decodeWords, emailDomain, get, getAll, isPrivateIp, parseAuthResults, parseHeaders, parseReceived, semicolonPairs, tagList } from "./_outreach/headers";
import { CheckList, LevelBadge, Table, type Level } from "./_outreach/ui";

const SAMPLE = `Delivered-To: jane@example.org
Received: by 2002:a05:6a10:8f0f:b0:5a1:1c2e:0 with SMTP id k15csp123456pxq;
        Thu, 3 Dec 2026 09:14:07 -0800 (PST)
X-Received: by 2002:a17:90a:1c3:b0:2a1:2:0 with SMTP id 3mr9;
        Thu, 03 Dec 2026 09:14:07 -0800 (PST)
ARC-Authentication-Results: i=1; mx.google.com;
       dkim=pass header.i=@acme-mail.com header.s=s1 header.b=AbCdEf12;
       spf=pass (google.com: domain of tom@acme-mail.com designates 209.85.220.41 as permitted sender) smtp.mailfrom=tom@acme-mail.com;
       dmarc=pass (p=QUARANTINE sp=QUARANTINE dis=NONE) header.from=acme-mail.com
Return-Path: <tom@acme-mail.com>
Received: from mail-sor-f41.google.com (mail-sor-f41.google.com. [209.85.220.41])
        by mx.google.com with SMTPS id a1sor123456qkb.12.2026.12.03.09.14.05
        for <jane@example.org>
        (Google Transport Security);
        Thu, 03 Dec 2026 09:14:06 -0800 (PST)
Received-SPF: pass (google.com: domain of tom@acme-mail.com designates 209.85.220.41 as permitted sender) client-ip=209.85.220.41;
Authentication-Results: mx.google.com;
       dkim=pass header.i=@acme-mail.com header.s=s1 header.b=AbCdEf12;
       spf=pass (google.com: domain of tom@acme-mail.com designates 209.85.220.41 as permitted sender) smtp.mailfrom=tom@acme-mail.com;
       dmarc=pass (p=QUARANTINE sp=QUARANTINE dis=NONE) header.from=acme-mail.com
DKIM-Signature: v=1; a=rsa-sha256; c=relaxed/relaxed; d=acme-mail.com; s=s1; t=1764782045;
        h=to:subject:message-id:date:from:mime-version:from:to:cc:subject:date:message-id:reply-to;
        bh=47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=; b=AbCdEf12
Received: from laptop.local ([192.168.1.20]) by smtp.gmail.com with ESMTPSA id x9sm1234567qkx.1.2026.12.03.09.14.03
        for <jane@example.org> (version=TLS1_3 cipher=TLS_AES_256_GCM_SHA384 bits=256/256);
        Thu, 03 Dec 2026 09:14:04 -0800 (PST)
MIME-Version: 1.0
From: Tom Baker <tom@acme-mail.com>
Date: Thu, 3 Dec 2026 12:14:02 -0500
Message-ID: <CAF1x2y3z@mail.gmail.com>
Subject: =?UTF-8?Q?Quick_question_about_Q1_=E2=80=93_hiring?=
To: jane@example.org
Content-Type: multipart/alternative; boundary="000000000000abc"
X-Gm-Message-State: AOJu0YxExample
X-Google-Smtp-Source: AGHT+IExample`;

// Headers with an explanation in the strings (h_<name with non-alphanumerics as _>).
const KNOWN = [
  "received", "return-path", "delivered-to", "from", "to", "cc", "bcc", "reply-to", "sender", "subject", "date", "message-id", "in-reply-to", "references", "mime-version", "content-type",
  "content-transfer-encoding", "authentication-results", "arc-authentication-results", "arc-message-signature", "arc-seal", "received-spf", "dkim-signature", "list-unsubscribe", "list-unsubscribe-post",
  "list-id", "precedence", "feedback-id", "x-received", "x-gm-message-state", "x-google-smtp-source", "x-google-dkim-signature", "x-mailer", "user-agent", "x-originating-ip", "x-spam-status", "x-spam-score",
  "x-spam-flag", "x-spam-level", "x-spam-checker-version", "x-microsoft-antispam", "x-microsoft-antispam-message-info", "x-forefront-antispam-report", "x-ms-exchange-organization-scl",
  "x-ms-exchange-organization-authas", "x-ms-exchange-organization-authsource", "x-ms-exchange-crosstenant-id", "x-ms-has-attach", "x-ms-publictraffictype", "x-ms-office365-filtering-correlation-id",
  "x-ms-exchange-antispam-messagedata-chunkcount", "x-proofpoint-spam-details", "x-mimecast-spam-score", "x-barracuda-spam-score", "x-ses-outgoing", "x-sg-eid", "x-mailgun-sid", "x-mc-user",
  "x-campaign", "x-priority", "importance", "x-auto-response-suppress", "auto-submitted", "thread-topic", "thread-index", "x-apple-mail-remote-attachments", "x-yahoo-newman-id", "x-ymail-osg",
  "x-sonic-mf", "x-forwarded-for", "x-forwarded-to", "x-original-to", "errors-to", "x-envelope-from", "x-report-abuse", "x-csa-complaints",
];
const key = (name: string) => `h_${name.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;

const LEVEL: Record<string, Level> = { pass: "ok", fail: "bad", softfail: "warn", neutral: "warn", none: "warn", temperror: "warn", permerror: "bad", policy: "warn", bestguesspass: "warn" };

function dur(s: number | null) {
  if (s == null) return "-";
  const a = Math.abs(s);
  const txt = a < 60 ? `${a}s` : a < 3600 ? `${Math.floor(a / 60)}m ${a % 60}s` : `${Math.floor(a / 3600)}h ${Math.floor((a % 3600) / 60)}m`;
  return s < 0 ? `-${txt}` : txt;
}

export default function EmailHeaderAnalyzer({ t, c }: ToolProps) {
  const [raw, setRaw] = useState("");
  const [file, setFile] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const text = useDeferredValue(raw);

  const a = useMemo(() => {
    if (!text.trim()) return null;
    const hs = parseHeaders(text);
    if (!hs.length) return null;
    const hops = parseReceived(hs);
    const ar = getAll(hs, "Authentication-Results").map(parseAuthResults);
    const top = ar[0];
    const pick = (m: string) => top?.results.find((r) => r.method === m) ?? null;
    const from = decodeWords(get(hs, "From") ?? "");
    const fromDomain = emailDomain(from);
    const returnPath = get(hs, "Return-Path");
    const rpDomain = emailDomain(returnPath) ?? pick("spf")?.props["smtp.mailfrom"]?.split("@").pop()?.toLowerCase() ?? null;
    const dkimSigs = getAll(hs, "DKIM-Signature").map(tagList);
    const receivedSpf = get(hs, "Received-SPF");
    const spf = pick("spf")?.result ?? (receivedSpf ? receivedSpf.split(/\s/)[0].toLowerCase() : null);
    const dkimRes = top?.results.filter((r) => r.method === "dkim") ?? [];
    const dkim = dkimRes.length ? (dkimRes.some((r) => r.result === "pass") ? "pass" : dkimRes[0].result) : null;
    const dmarc = pick("dmarc")?.result ?? null;
    const arc = pick("arc")?.result ?? null;
    const compauth = pick("compauth")?.result ?? null;
    const passingDkimDomains = dkimRes.filter((r) => r.result === "pass").map((r) => (r.props["header.d"] ?? r.props["header.i"]?.replace(/^.*@/, "") ?? "").toLowerCase()).filter(Boolean);
    const sigDomains = dkimSigs.map((s) => s.d?.toLowerCase()).filter(Boolean) as string[];
    const total = hops.length > 1 && hops[0].date && hops.at(-1)!.date ? Math.round((hops.at(-1)!.date!.getTime() - hops[0].date.getTime()) / 1000) : null;
    const ips = [...new Set(hops.map((h) => h.fromIp).filter(Boolean) as string[])];
    const publicIps = ips.filter((ip) => !isPrivateIp(ip));
    const spamStatus = get(hs, "X-Spam-Status");
    const forefront = get(hs, "X-Forefront-Antispam-Report");
    const ms = forefront ? semicolonPairs(forefront) : null;
    const msAntispam = get(hs, "X-Microsoft-Antispam");
    const bcl = msAntispam ? /BCL:(\d)/i.exec(msAntispam)?.[1] ?? null : null;
    const scl = ms?.SCL ?? get(hs, "X-MS-Exchange-Organization-SCL");
    return {
      hs,
      hops,
      ar,
      from,
      fromDomain,
      returnPath,
      rpDomain,
      dkimSigs,
      spf,
      dkim,
      dmarc,
      arc,
      compauth,
      spfAligned: aligned(fromDomain, rpDomain),
      dkimAligned: (passingDkimDomains.length ? passingDkimDomains : sigDomains).some((d) => aligned(fromDomain, d)),
      sigDomains,
      total,
      publicIps,
      ips,
      spamStatus,
      spamScore: get(hs, "X-Spam-Score") ?? (spamStatus ? /score=(-?[\d.]+)/.exec(spamStatus)?.[1] ?? null : null),
      spamTests: spamStatus ? /tests=([^\s]+(?:,\s*[^\s=]+)*)/.exec(spamStatus)?.[1]?.split(/,\s*/) ?? [] : [],
      ms,
      bcl,
      scl,
      listUnsub: !!get(hs, "List-Unsubscribe"),
      oneClick: /one-click/i.test(get(hs, "List-Unsubscribe-Post") ?? ""),
    };
  }, [text]);

  const auth = (label: string, v: string | null) => <Stat label={label} value={v ? <LevelBadge level={LEVEL[v] ?? "warn"}>{v}</LevelBadge> : <span className="text-text-tertiary">-</span>} />;

  const findings: { level: Level; text: string }[] = [];
  if (a) {
    if (a.dmarc === "pass") findings.push({ level: "ok", text: t.fDmarcPass });
    else if (a.dmarc) findings.push({ level: "bad", text: fmt(t.fDmarcFail, { r: a.dmarc }) });
    else findings.push({ level: "info", text: t.fNoDmarc });
    if (a.fromDomain && a.rpDomain) findings.push({ level: a.spfAligned ? "ok" : "warn", text: fmt(a.spfAligned ? t.fSpfAligned : t.fSpfNotAligned, { from: a.fromDomain, rp: a.rpDomain }) });
    if (a.fromDomain && a.sigDomains.length) findings.push({ level: a.dkimAligned ? "ok" : "warn", text: fmt(a.dkimAligned ? t.fDkimAligned : t.fDkimNotAligned, { from: a.fromDomain, d: a.sigDomains.join(", ") }) });
    if (!a.dkimSigs.length) findings.push({ level: "warn", text: t.fNoDkim });
    const slow = a.hops.filter((h) => (h.delay ?? 0) > 300);
    if (slow.length) findings.push({ level: "warn", text: fmt(t.fSlow, { n: slow.length }) });
    if (a.hops.some((h) => (h.delay ?? 0) < -60)) findings.push({ level: "info", text: t.fClock });
    const noTls = a.hops.filter((h, i) => i > 0 && !h.tls);
    if (noTls.length) findings.push({ level: "info", text: fmt(t.fNoTls, { n: noTls.length }) });
    if (a.listUnsub) findings.push({ level: "ok", text: a.oneClick ? t.fUnsubOneClick : t.fUnsub });
    if (a.scl != null && Number(a.scl) >= 5) findings.push({ level: "bad", text: fmt(t.fScl, { n: a.scl }) });
    if (a.spamStatus && /^yes/i.test(a.spamStatus)) findings.push({ level: "bad", text: t.fSpamYes });
  }

  const shown = a ? a.hs.filter((h) => !filter.trim() || `${h.name} ${h.value}`.toLowerCase().includes(filter.trim().toLowerCase())) : [];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1fr_16rem]">
        <div className="min-w-0">
          <PaneHeader label={t.input} htmlFor="hdr-in">
            <Button type="button" size="sm" variant="ghost" onClick={() => setRaw(SAMPLE)}>
              {t.example}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={!raw} onClick={() => (setRaw(""), setFile(null))}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="hdr-in" className="code-field min-h-56" dir="ltr" spellCheck={false} value={raw} onChange={(e) => setRaw(e.target.value)} placeholder={t.placeholder} />
        </div>
        <div className="space-y-3">
          <FileDrop
            compact
            accept=".eml,.txt,.msg,message/rfc822,text/plain"
            c={c}
            onFiles={async ([f]) => {
              setFile(f.name);
              // Headers only: read the first 1 MB so a large attachment does not slow the page.
              setRaw(await f.slice(0, 1024 * 1024).text());
            }}
          />
          {file && <p className="truncate text-xs text-text-tertiary" dir="auto">{file}</p>}
          <p className="text-xs text-text-tertiary">{t.howTo}</p>
        </div>
      </div>

      {a && (
        <>
          <Stats>
            {auth("SPF", a.spf)}
            {auth("DKIM", a.dkim)}
            {auth("DMARC", a.dmarc)}
            <Stat label={t.totalDelay} value={dur(a.total)} hint={fmt(t.hops, { n: a.hops.length })} />
          </Stats>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel className="space-y-2">
              <h3 className="text-sm font-semibold text-text-primary">{t.summary}</h3>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                {(
                  [
                    [t.from, a.from],
                    [t.to, decodeWords(get(a.hs, "To") ?? "")],
                    [t.subject, decodeWords(get(a.hs, "Subject") ?? "")],
                    [t.date, get(a.hs, "Date")],
                    [t.returnPath, a.returnPath],
                    [t.replyTo, decodeWords(get(a.hs, "Reply-To") ?? "")],
                    [t.messageId, get(a.hs, "Message-ID")],
                    [t.dkimSig, a.dkimSigs.map((s) => `d=${s.d ?? "?"} s=${s.s ?? "?"} a=${s.a ?? "?"}`).join(" | ")],
                    [t.senderIps, a.publicIps.join(", ")],
                    [t.mailer, get(a.hs, "X-Mailer") ?? get(a.hs, "User-Agent")],
                    ...(a.arc ? [["ARC", a.arc]] : []),
                    ...(a.compauth ? [["compauth", a.compauth]] : []),
                  ] as [string, string | null][]
                )
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-text-tertiary">{k}</dt>
                      <dd dir="auto" className="min-w-0 text-text-primary [overflow-wrap:anywhere]">{v}</dd>
                    </div>
                  ))}
              </dl>
            </Panel>
            <Panel className="space-y-3">
              <h3 className="text-sm font-semibold text-text-primary">{t.findings}</h3>
              <CheckList items={findings} />
            </Panel>
          </div>

          {a.hops.length > 0 && (
            <Panel className="space-y-3">
              <h3 className="text-sm font-semibold text-text-primary">{t.path}</h3>
              <Table
                head={["#", t.hopFrom, t.hopBy, t.protocol, t.time, t.delay]}
                rows={a.hops.map((h, i) => {
                  const maxDelay = Math.max(1, ...a.hops.map((x) => Math.abs(x.delay ?? 0)));
                  return [
                    i + 1,
                    <span key="f" dir="ltr" className="block max-w-xs whitespace-normal [overflow-wrap:anywhere]">
                      {h.from ?? "-"}
                      {h.fromIp && <span className={isPrivateIp(h.fromIp) ? "text-text-tertiary" : "text-text-secondary"}> [{h.fromIp}]</span>}
                    </span>,
                    <span key="b" dir="ltr" className="block max-w-xs whitespace-normal [overflow-wrap:anywhere]">{h.by ?? "-"}</span>,
                    <span key="p" dir="ltr">{h.with ?? "-"}{h.tls ? " (TLS)" : ""}</span>,
                    <span key="t" className="whitespace-nowrap">{h.date ? h.date.toLocaleString() : "-"}</span>,
                    <div key="d" className="flex min-w-28 items-center gap-2">
                      <span className="w-16 tabular-nums">{dur(h.delay)}</span>
                      {h.delay != null && h.delay > 0 && <span className={`h-2 rounded-sm ${h.delay > 300 ? "bg-semantic-warning" : "bg-brand-primary"}`} style={{ width: `${Math.max(4, (h.delay / maxDelay) * 80)}px` }} />}
                    </div>,
                  ];
                })}
              />
              <p className="text-xs text-text-tertiary">{t.pathNote}</p>
            </Panel>
          )}

          {(a.ar.length > 0 || a.spamStatus || a.ms || a.bcl) && (
            <div className="grid gap-4 lg:grid-cols-2">
              {a.ar.length > 0 && (
                <Panel className="space-y-3">
                  <h3 className="text-sm font-semibold text-text-primary">{t.authTitle}</h3>
                  {a.ar.map((r, i) => (
                    <div key={i} className="space-y-1.5">
                      <p className="text-xs text-text-tertiary" dir="ltr">{fmt(i === 0 ? t.authTop : t.authOther, { s: r.authserv || "?" })}</p>
                      {r.results.map((x, j) => (
                        <div key={j} className="flex flex-wrap items-start gap-2 text-sm">
                          <LevelBadge level={LEVEL[x.result] ?? "warn"}>{`${x.method}=${x.result}`}</LevelBadge>
                          <span dir="ltr" className="min-w-0 text-xs text-text-secondary [overflow-wrap:anywhere]">
                            {Object.entries(x.props).map(([k, v]) => `${k}=${v}`).join("  ")}
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
                </Panel>
              )}
              {(a.spamStatus || a.ms || a.bcl || a.scl) && (
                <Panel className="space-y-2">
                  <h3 className="text-sm font-semibold text-text-primary">{t.spamTitle}</h3>
                  {a.spamScore && <p className="text-sm">{fmt(t.saScore, { n: a.spamScore })}</p>}
                  {a.spamTests.length > 0 && <p dir="ltr" className="text-xs text-text-secondary [overflow-wrap:anywhere]">{a.spamTests.join(", ")}</p>}
                  {a.scl != null && <p className="text-sm">SCL {a.scl}: {t[`scl_${Number(a.scl) < 0 ? "trusted" : Number(a.scl) <= 1 ? "clean" : Number(a.scl) <= 4 ? "low" : Number(a.scl) <= 6 ? "spam" : "high"}`]}</p>}
                  {a.ms?.SFV && <p className="text-sm">SFV {a.ms.SFV}: {t[`sfv_${a.ms.SFV.toLowerCase()}`] ?? t.unknownValue}</p>}
                  {a.ms?.CAT && <p className="text-sm">CAT {a.ms.CAT}: {t[`cat_${a.ms.CAT.toLowerCase()}`] ?? t.unknownValue}</p>}
                  {a.bcl != null && <p className="text-sm">BCL {a.bcl}: {t[`bcl_${Number(a.bcl) === 0 ? "0" : Number(a.bcl) <= 3 ? "low" : Number(a.bcl) <= 7 ? "mid" : "high"}`]}</p>}
                  {a.ms && (
                    <p dir="ltr" className="text-xs text-text-secondary">
                      {["CIP", "CTRY", "IPV", "PTR", "LANG", "DIR"].filter((k) => a.ms![k]).map((k) => `${k}: ${a.ms![k]}`).join("  ")}
                    </p>
                  )}
                </Panel>
              )}
            </div>
          )}

          <Panel className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-text-primary">{fmt(t.allHeaders, { n: a.hs.length })}</h3>
              <div className="w-full sm:w-64">
                <SearchInput value={filter} onChange={setFilter} placeholder={t.filter} />
              </div>
            </div>
            <div className="divide-y divide-border rounded-xl border border-border">
              {shown.map((h) => {
                const known = KNOWN.includes(h.name.toLowerCase());
                const explain = known ? t[key(h.name)] : /^x-/i.test(h.name) ? t.customX : null;
                return (
                  <div key={h.index} className="space-y-1 px-3 py-2">
                    <div className="font-mono text-[13px] font-semibold text-text-primary" dir="ltr">{h.name}</div>
                    {explain && <p className="text-xs text-text-secondary">{explain}</p>}
                    <p dir="ltr" className="max-h-32 overflow-auto font-mono text-xs text-text-tertiary [overflow-wrap:anywhere]">
                      {h.value}
                    </p>
                  </div>
                );
              })}
            </div>
          </Panel>
        </>
      )}
      {raw.trim() && !a && <ErrorText msg={t.noHeaders} className="mt-0" />}
    </div>
  );
}
