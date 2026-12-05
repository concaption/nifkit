"use client";
import { useEffect, useRef, useState } from "react";
import { Send, X } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Tabs } from "@/components/ui/Tabs";
import { Check, CopyButton, DownloadButton, ErrorText, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { RequestForm, Table } from "./_developer-2/ui";
import { active, defaultReq, finalHeaders, formEncoded, fullUrl, hasBody, toCurl, type Req } from "./_developer-2/request";

const FORBIDDEN = new Set(["accept-charset", "accept-encoding", "access-control-request-headers", "access-control-request-method", "connection", "content-length", "cookie", "date", "dnt", "expect", "host", "keep-alive", "origin", "referer", "te", "trailer", "transfer-encoding", "upgrade", "user-agent", "via"]);

type Res = { status: number; statusText: string; ms: number; size: number; headers: [string, string][]; type: string; text: string; blobUrl: string | null; url: string; redirected: boolean };

function start(): Req {
  return { ...defaultReq(), method: "GET", url: "https://httpbin.org/get", query: [{ key: "hello", value: "world", on: true }], headers: [{ key: "Accept", value: "application/json", on: true }], bodyType: "none", body: "", auth: "none", token: "" };
}

export default function HttpClient({ t, c }: ToolProps) {
  const [req, setReq] = useState<Req>(start);
  const [timeout, setTimeoutS] = useState<number | null>(30);
  const [cred, setCred] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<Res | null>(null);
  const [tab, setTab] = useState("body");
  const [pretty, setPretty] = useState(true);
  const ctl = useRef<AbortController | null>(null);
  useEffect(() => () => { if (res?.blobUrl) URL.revokeObjectURL(res.blobUrl); }, [res]);

  const hs = finalHeaders(req);
  const blocked = hs.filter(([k]) => FORBIDDEN.has(k.toLowerCase()) || k.toLowerCase().startsWith("sec-") || k.toLowerCase().startsWith("proxy-")).map(([k]) => k);

  async function send() {
    setErr(null);
    let url: string;
    try {
      url = new URL(fullUrl(req)).href;
    } catch {
      setErr(t.badUrl);
      return;
    }
    const ac = new AbortController();
    ctl.current = ac;
    const timer = timeout ? setTimeout(() => ac.abort("timeout"), timeout * 1000) : null;
    setBusy(true);
    const headers = new Headers();
    for (const [k, v] of hs) {
      if (req.bodyType === "multipart" && k.toLowerCase() === "content-type") continue;
      try {
        headers.append(k, v);
      } catch {
        /* invalid header name: skipped */
      }
    }
    let body: BodyInit | undefined;
    if (hasBody(req)) {
      if (req.bodyType === "json" || req.bodyType === "text") body = req.body;
      if (req.bodyType === "form") body = formEncoded(req);
      if (req.bodyType === "multipart") {
        const f = new FormData();
        for (const x of active(req.form)) f.append(x.key.trim(), x.value);
        body = f;
      }
    }
    const t0 = performance.now();
    try {
      const r = await fetch(url, { method: req.method, headers, body, signal: ac.signal, credentials: cred ? "include" : "omit", cache: "no-store", redirect: "follow" });
      const buf = await r.arrayBuffer();
      const ms = Math.round(performance.now() - t0);
      const type = r.headers.get("content-type") ?? "";
      const isImg = /^image\//.test(type);
      const text = isImg ? "" : new TextDecoder().decode(buf);
      if (res?.blobUrl) URL.revokeObjectURL(res.blobUrl);
      setRes({ status: r.status, statusText: r.statusText, ms, size: buf.byteLength, headers: [...r.headers.entries()], type, text, blobUrl: isImg ? URL.createObjectURL(new Blob([buf], { type })) : null, url: r.url, redirected: r.redirected });
      setTab("body");
    } catch (e) {
      if (ac.signal.aborted) setErr(ac.signal.reason === "timeout" ? fmt(t.timedOut, { s: timeout ?? 0 }) : t.cancelled);
      else setErr(t.networkError);
    } finally {
      if (timer) clearTimeout(timer);
      setBusy(false);
      ctl.current = null;
    }
  }

  let shown = res?.text ?? "";
  const isJson = !!res && (/json/.test(res.type) || /^\s*[[{]/.test(res.text));
  if (res && pretty && isJson) {
    try {
      shown = JSON.stringify(JSON.parse(res.text), null, 2);
    } catch {
      /* not JSON after all */
    }
  }
  const tone = !res ? "default" : res.status < 300 ? "success" : res.status < 400 ? "info" : res.status < 500 ? "warning" : "error";
  const ext = /json/.test(res?.type ?? "") ? "json" : /html/.test(res?.type ?? "") ? "html" : /xml/.test(res?.type ?? "") ? "xml" : "txt";

  return (
    <div
      className="space-y-4"
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !busy) {
          e.preventDefault();
          send();
        }
      }}
    >
      <RequestForm
        req={req}
        set={setReq}
        t={t}
        onSubmit={() => !busy && send()}
        extra={
          <div className="flex gap-2">
            <Button type="button" className="gap-1.5" isLoading={busy} onClick={send}>
              <Send size={15} aria-hidden="true" />
              {t.send}
            </Button>
            {busy && (
              <Button type="button" variant="secondary" className="gap-1.5" onClick={() => ctl.current?.abort("user")}>
                <X size={15} aria-hidden="true" />
                {t.cancel}
              </Button>
            )}
          </div>
        }
      />
      <div className="panel flex flex-wrap items-end gap-4">
        <div className="w-40">
          <NumberField label={t.timeout} value={timeout} onChange={setTimeoutS} min={1} max={600} suffix="s" />
        </div>
        <Check label={t.credentials} v={cred} set={setCred} />
        <div className="ms-auto">
          <CopyButton text={toCurl(req, { multiline: true, long: false, follow: true, insecure: false, compressed: false, silent: false, include: false })} c={{ ...c, copy: t.copyCurl }} />
        </div>
      </div>
      {blocked.length > 0 && <p className="text-xs text-semantic-warning">{fmt(t.forbidden, { list: blocked.join(", ") })}</p>}
      <p className="text-xs text-text-tertiary">{t.corsNote}</p>
      <ErrorText msg={err} />
      {!res && (
        <div className="flex min-h-40 items-center justify-center rounded-xl border border-dashed border-border bg-surface-section p-6 text-center text-sm text-text-tertiary" aria-live="polite">
          {busy ? t.waiting : t.emptyState}
        </div>
      )}
      {res && (
        <div className="space-y-4">
          <Stats>
            <Stat label={t.status} value={<Badge variant={tone} className="text-sm">{`${res.status} ${res.statusText}`.trim()}</Badge>} />
            <Stat label={t.time} value={`${res.ms} ms`} />
            <Stat label={t.size} value={formatBytes(res.size)} />
            <Stat label={t.type} value={<span className="break-all text-sm">{res.type.split(";")[0] || "-"}</span>} />
          </Stats>
          {res.redirected && <p className="break-all text-xs text-text-tertiary" dir="ltr">{fmt(t.redirected, { url: res.url })}</p>}
          <div className="panel space-y-3">
            <Tabs activeTab={tab} onChange={setTab} tabs={[{ id: "body", label: t.body }, { id: "rheaders", label: t.headers, count: res.headers.length }]} />
            {tab === "body" && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  {isJson && <Check label={t.pretty} v={pretty} set={setPretty} />}
                  <div className="ms-auto flex gap-1.5">
                    {res.blobUrl ? null : <DownloadButton data={shown} filename={`response.${ext}`} c={c} />}
                    {!res.blobUrl && <CopyButton text={shown} c={c} />}
                  </div>
                </div>
                {res.blobUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={res.blobUrl} alt={t.imageAlt} className="max-h-96 max-w-full rounded-xl border border-border" />
                ) : (
                  <pre dir="ltr" className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-all rounded-xl border border-border bg-surface-section p-4 font-mono text-[13px] leading-5 text-text-primary">
                    {shown || t.empty}
                  </pre>
                )}
              </div>
            )}
            {tab === "rheaders" && <Table className="max-h-96" mono head={[t.key, t.value]} rows={res.headers.map(([k, v]) => [k, <span key={k} className="break-all">{v}</span>])} />}
            {tab === "rheaders" && <p className="text-xs text-text-tertiary">{t.headersNote}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
