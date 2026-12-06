"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { CopyButton, ErrorText, Field, MoreOptions, PaneHeader, Panel, Segmented, fmt, type ToolProps } from "./kit";
import { JsonTree } from "./_explain/JsonTree";
import { detect, parseBody, parseHeaders, verify, type Scheme } from "./_explain/webhooks";

const SAMPLES: Record<string, [string, string]> = {
  stripe: [
    `{"id":"evt_1QxY2bLkdIwHu7ix","object":"event","api_version":"2024-06-20","created":1764921600,"type":"checkout.session.completed","livemode":false,"data":{"object":{"id":"cs_test_a1b2c3","object":"checkout.session","amount_total":4900,"currency":"usd","customer":"cus_R2d2C3po","payment_status":"paid","status":"complete"}}}`,
    "Stripe-Signature: t=1764921600,v1=5257a869e7ecebeda32affa62cdca3fa51cad7e77a0e56ff536d0ce8e108d8bd",
  ],
  github: [
    `{"action":"opened","number":42,"pull_request":{"number":42,"title":"Add dark mode","state":"open","user":{"login":"octocat"}},"repository":{"full_name":"acme/web","private":false},"sender":{"login":"octocat"}}`,
    "X-GitHub-Event: pull_request\nX-GitHub-Delivery: 72d3162e-cc78-11e3-81ab-4c9367dc0958\nX-Hub-Signature-256: sha256=0000",
  ],
  slack: [`{"token":"Jhj5dZrVaK7ZwHHjRyZWjbDl","team_id":"T061EG9R6","api_app_id":"A0PNCHHK2","event":{"type":"app_mention","user":"U061F7AUR","text":"<@U0LAN0Z89> is it everything a river should be?","channel":"C0LAN2Q65","ts":"1515449522.000016"},"type":"event_callback","event_id":"Ev0LAN670R","event_time":1515449522}`, "X-Slack-Request-Timestamp: 1515449522\nX-Slack-Signature: v0=0000"],
  shopify: [`{"id":820982911946154500,"admin_graphql_api_id":"gid://shopify/Order/820982911946154508","email":"jon@example.com","name":"#1001","total_price":"254.98","currency":"USD","financial_status":"paid","created_at":"2026-12-01T10:00:00-05:00"}`, "X-Shopify-Topic: orders/create\nX-Shopify-Shop-Domain: example.myshopify.com\nX-Shopify-Hmac-Sha256: XWmrwMey6OsLMeiZKwP4FppHH3cmAiiJJAweH5Jo4bM="],
};

export default function WebhookPayloadViewer({ t, c }: ToolProps) {
  const [body, setBody] = useState(SAMPLES.stripe[0]);
  const [headers, setHeaders] = useState(SAMPLES.stripe[1]);
  const [view, setView] = useState<"tree" | "pretty">("tree");
  const [scheme, setScheme] = useState<Scheme>("stripe");
  const [secret, setSecret] = useState("");
  const [sig, setSig] = useState("");
  const [ts, setTs] = useState("");
  const [result, setResult] = useState<[boolean, string] | null>(null);
  const [busy, setBusy] = useState(false);
  const db = useDeferredValue(body),
    dh = useDeferredValue(headers);
  const parsed = useMemo(() => {
    const h = parseHeaders(dh);
    try {
      const { value, form } = parseBody(db);
      return { value, form, h, det: detect(value, h) };
    } catch (e) {
      return { err: e instanceof Error ? e.message : String(e), h };
    }
  }, [db, dh]);
  const pretty = "value" in parsed ? JSON.stringify(parsed.value, null, 2) : "";
  async function check() {
    setBusy(true);
    try {
      setResult(await verify(scheme, secret, body, parsed.h, sig, ts));
    } catch (e) {
      setResult([false, e instanceof Error ? e.message : String(e)]);
    } finally {
      setBusy(false);
    }
  }
  const auto: Record<string, Scheme> = { Stripe: "stripe", GitHub: "github", Slack: "slack", Shopify: "shopify" };
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <PaneHeader label={t.payload} htmlFor="wh-b">
            <Select
              size="sm"
              label={t.samples}
              value=""
              placeholder={t.samples}
              onChange={(v) => {
                setBody(SAMPLES[v][0]);
                setHeaders(SAMPLES[v][1]);
                setResult(null);
              }}
              options={Object.keys(SAMPLES).map((k) => ({ value: k, label: t["s_" + k] }))}
            />
            <Button size="sm" variant="ghost" disabled={!body} onClick={() => setBody("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="wh-b" className="code-field min-h-48" dir="ltr" spellCheck={false} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t.payloadPlaceholder} />
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.headers} htmlFor="wh-h" />
          <textarea id="wh-h" className="code-field min-h-48" dir="ltr" spellCheck={false} value={headers} onChange={(e) => setHeaders(e.target.value)} placeholder="X-GitHub-Event: push" />
        </div>
      </div>
      {"err" in parsed ? (
        <ErrorText msg={fmt(t.invalid, { msg: parsed.err! })} />
      ) : (
        <>
          <Panel className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={parsed.det!.source ? "brand" : "default"}>{parsed.det!.source || t.unknownSource}</Badge>
              {parsed.det!.event && <code className="font-mono text-sm font-semibold text-text-primary" dir="ltr">{parsed.det!.event}</code>}
              {parsed.form && <Badge>{t.formEncoded}</Badge>}
            </div>
            {parsed.det!.fields.length > 0 && (
              <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                {parsed.det!.fields.map(([k, v], i) => (
                  <div key={i} className="flex min-w-0 gap-2">
                    <dt className="shrink-0 font-mono text-xs text-text-tertiary" dir="ltr">{k}</dt>
                    <dd className="min-w-0 break-all font-mono text-[13px] text-text-primary" dir="ltr">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </Panel>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented label={t.view} value={view} onChange={setView} options={[{ value: "tree", label: t.tree }, { value: "pretty", label: t.pretty }]} />
            <div className="ms-auto">
              <CopyButton text={pretty} c={c} />
            </div>
          </div>
          {view === "tree" ? (
            <JsonTree value={parsed.value} className="max-h-[32rem]" />
          ) : (
            <pre className="max-h-[32rem] overflow-auto rounded-2xl border border-border bg-surface-card p-3 font-mono text-[13px] shadow-card" dir="ltr">{pretty}</pre>
          )}
          <Panel className="space-y-3">
            <p className="text-sm font-medium text-text-primary">{t.verifyTitle}</p>
            <p className="text-xs text-text-tertiary">{t.verifyNote}</p>
            <div className="flex flex-wrap items-end gap-3">
              <Select
                label={t.scheme}
                value={scheme}
                onChange={(v) => setScheme(v as Scheme)}
                options={[
                  { value: "stripe", label: "Stripe (Stripe-Signature)" },
                  { value: "github", label: "GitHub (X-Hub-Signature-256)" },
                  { value: "slack", label: "Slack (X-Slack-Signature)" },
                  { value: "shopify", label: "Shopify (X-Shopify-Hmac-Sha256)" },
                  { value: "svix", label: "Svix: Clerk, Resend... (svix-signature)" },
                  { value: "hex", label: t.genericHex },
                  { value: "base64", label: t.genericB64 },
                ]}
              />
              {auto[parsed.det!.source] && auto[parsed.det!.source] !== scheme && (
                <Button size="sm" variant="ghost" onClick={() => setScheme(auto[parsed.det!.source])}>
                  {fmt(t.useScheme, { s: parsed.det!.source })}
                </Button>
              )}
              <Field label={t.secret} htmlFor="wh-s" className="min-w-0 flex-1 basis-56">
                <input id="wh-s" type="password" autoComplete="off" className="field font-mono" dir="ltr" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={scheme === "svix" ? "whsec_..." : ""} />
              </Field>
              <Button variant="primary" isLoading={busy} disabled={!secret} onClick={check}>
                {t.verify}
              </Button>
            </div>
            <MoreOptions c={c}>
              <Field label={t.signature} htmlFor="wh-sig" hint={t.signatureHint} className="min-w-0 flex-1 basis-64">
                <input id="wh-sig" className="field font-mono" dir="ltr" value={sig} onChange={(e) => setSig(e.target.value)} />
              </Field>
              <Field label={t.timestamp} htmlFor="wh-ts" hint={t.timestampHint}>
                <input id="wh-ts" className="field w-40 font-mono" dir="ltr" value={ts} onChange={(e) => setTs(e.target.value)} />
              </Field>
            </MoreOptions>
            {result && (
              <div className={result[0] ? "text-sm text-semantic-success" : "text-sm text-semantic-error"} role="status">
                <p className="font-medium">{result[0] ? t.valid : t.notValid}</p>
                <p className="mt-1 break-all font-mono text-xs text-text-secondary" dir="ltr">
                  <span dir="auto">{t.expected}</span> {result[1]}
                </p>
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
