"use client";
// The request editor: method + URL bar with Send, and the Params / Headers / Body / Auth / Scripts / Settings tabs.
import { useMemo, useState } from "react";
import { Save, Send, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { cn } from "@/lib/utils";
import { fmt, Segmented } from "../kit";
import { AuthEditor } from "./AuthEditor";
import { BodyEditor } from "./BodyEditor";
import { CodeArea } from "./CodeArea";
import type { VarLookup } from "./cmx";
import { KvTable } from "./KvTable";
import { buildSpec, COMMON_HEADERS, HEADER_VALUES, isForbidden, paramsFromUrl, syncPathVars, urlFromParams } from "./prepare";
import type { Container } from "./tree";
import { METHODS, methodColor, type Request } from "./types";
import { VarInput } from "./VarInput";
import type { VarScope } from "./vars";

export const SNIPPETS: { id: string; phase: "pre" | "test" | "both"; code: string }[] = [
  { id: "snipStatus", phase: "test", code: `pm.test("Status code is 200", () => {\n  pm.response.to.have.status(200);\n});\n` },
  { id: "snipTime", phase: "test", code: `pm.test("Response time is below 500 ms", () => {\n  pm.expect(pm.response.responseTime).to.be.below(500);\n});\n` },
  { id: "snipJsonValue", phase: "test", code: `pm.test("Body has the expected value", () => {\n  const json = pm.response.json();\n  pm.expect(json).to.have.property("id");\n});\n` },
  { id: "snipHeader", phase: "test", code: `pm.test("Content-Type is JSON", () => {\n  pm.response.to.have.header("Content-Type");\n  pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json");\n});\n` },
  { id: "snipBodyText", phase: "test", code: `pm.test("Body contains a string", () => {\n  pm.expect(pm.response.text()).to.include("string_you_want");\n});\n` },
  { id: "snipSaveToken", phase: "test", code: `// Save a value from the response for later requests\nconst json = pm.response.json();\npm.environment.set("token", json.token);\n` },
  { id: "snipSetVar", phase: "both", code: `pm.environment.set("variable_key", "variable_value");\n` },
  { id: "snipGetVar", phase: "both", code: `const value = pm.variables.get("variable_key");\nconsole.log(value);\n` },
  { id: "snipAddHeader", phase: "pre", code: `pm.request.headers.upsert({ key: "X-Request-Id", value: crypto.randomUUID() });\n` },
  { id: "snipTimestamp", phase: "pre", code: `pm.variables.set("timestamp", Date.now().toString());\n` },
  { id: "snipLog", phase: "both", code: `console.log(pm.request.method, pm.request.url.toString());\n` },
];

export type ReqTab = "params" | "headers" | "body" | "auth" | "scripts" | "settings";

export function UrlBar({
  req,
  update,
  t,
  busy,
  onSend,
  onCancel,
  onSave,
  onCurl,
}: {
  req: Request;
  update: (fn: (r: Request) => Request) => void;
  t: Record<string, string>;
  busy: boolean;
  onSend: () => void;
  onCancel: () => void;
  onSave: () => void;
  onCurl: (text: string) => void;
}) {
  const setUrl = (url: string) => {
    if (/^\s*curl\s/i.test(url) && url.length > 8) return onCurl(url);
    update((r) => ({ ...r, url, params: paramsFromUrl(url, r.params), pathVars: syncPathVars(url, r.pathVars) }));
  };
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2 sm:flex-nowrap">
      <div className="w-[108px] shrink-0">
        <Select
          size="sm"
          value={req.method}
          onChange={(m) => update((r) => ({ ...r, method: m }))}
          options={METHODS.map((m) => ({ value: m, label: m }))}
          className={cn("font-mono font-semibold", methodColor[req.method])}
        />
      </div>
      <VarInput className="min-w-0 flex-1 basis-[200px]" inputClassName="py-2" value={req.url} onChange={setUrl} label={t.url} placeholder={t.urlPlaceholder} onEnter={onSend} />
      <div className="flex shrink-0 items-center gap-1.5">
        {busy ? (
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={onCancel}>
            <X size={14} aria-hidden="true" />
            {t.cancel}
          </Button>
        ) : (
          <Button size="sm" className="gap-1.5" onClick={onSend} title={t.sendHint}>
            <Send size={14} aria-hidden="true" />
            {t.send}
          </Button>
        )}
        <Button size="sm" variant="secondary" className="gap-1.5" onClick={onSave} title={t.saveHint}>
          <Save size={14} aria-hidden="true" />
          <span className="hidden sm:inline">{t.save}</span>
        </Button>
      </div>
    </div>
  );
}

export function RequestTabs({
  req,
  update,
  t,
  tab,
  setTab,
  scope,
  vars,
  varsKey,
  chain,
}: {
  req: Request;
  update: (fn: (r: Request) => Request) => void;
  t: Record<string, string>;
  tab: ReqTab;
  setTab: (t: ReqTab) => void;
  scope: VarScope;
  vars: VarLookup;
  varsKey: string;
  chain: Container[];
}) {
  const [phase, setPhase] = useState<"pre" | "test">("pre");
  const labels = { unresolved: t.varUnresolved, secret: t.secretValue };
  const count = (l: { on: boolean; key: string }[]) => l.filter((x) => x.on && x.key.trim()).length;

  const auto = useMemo(() => {
    if (tab !== "headers") return [];
    try {
      const spec = buildSpec(req, chain, scope);
      const own = new Set(req.headers.filter((h) => h.on && h.key.trim()).map((h) => h.key.trim().toLowerCase()));
      return spec.headers.filter(([k]) => !own.has(k.toLowerCase())).map(([k, v]) => [k, /^authorization$/i.test(k) ? v.replace(/^(\S+\s+).*$/, (_m, p: string) => `${p}••••`) : v] as [string, string]);
    } catch {
      return [];
    }
  }, [tab, req, chain, scope]);

  const inheritedLabel = useMemo(() => {
    if (req.auth.type !== "inherit") return "";
    for (let i = chain.length - 1; i >= 0; i--) if (chain[i].auth.type !== "inherit") return fmt(t.inheritsFrom, { name: chain[i].name, type: t[`authShort_${chain[i].auth.type}`] ?? chain[i].auth.type });
    return t.inheritsNothing;
  }, [req.auth.type, chain, t]);

  const tabs: { id: ReqTab; label: string; n?: number; dot?: boolean }[] = [
    { id: "params", label: t.params, n: count(req.params) + req.pathVars.length },
    { id: "headers", label: t.headers, n: count(req.headers) },
    { id: "body", label: t.body, dot: req.body.mode !== "none" },
    { id: "auth", label: t.auth, dot: req.auth.type !== "inherit" && req.auth.type !== "none" },
    { id: "scripts", label: t.scripts, dot: !!(req.pre.trim() || req.test.trim()) },
    { id: "settings", label: t.settings },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div role="tablist" aria-label={t.request} className="flex shrink-0 items-center gap-0.5 overflow-x-auto border-b border-border px-2 [scrollbar-width:none]">
        {tabs.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={tab === x.id}
            onClick={() => setTab(x.id)}
            className={cn("relative flex shrink-0 items-center gap-1.5 px-2.5 py-2 text-[13px] font-medium transition-colors", tab === x.id ? "text-text-primary" : "text-text-tertiary hover:text-text-primary")}
          >
            {x.label}
            {!!x.n && <span className="rounded-full bg-surface-section px-1.5 text-[10px] text-text-secondary">{x.n}</span>}
            {x.dot && <span className="h-1.5 w-1.5 rounded-full bg-brand-primary" aria-hidden="true" />}
            {tab === x.id && <span className="absolute inset-x-1.5 bottom-0 h-0.5 rounded-full bg-brand-primary" aria-hidden="true" />}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="min-h-0 flex-1 overflow-auto p-3">
        {tab === "params" && (
          <div className="space-y-4">
            <KvTable label={t.queryParams} rows={req.params} onChange={(params) => update((r) => ({ ...r, params, url: urlFromParams(r.url, params) }))} t={t} />
            {req.pathVars.length > 0 && <KvTable label={t.pathVars} mode="fixed" rows={req.pathVars} onChange={(pathVars) => update((r) => ({ ...r, pathVars }))} t={t} />}
            <p className="text-xs text-text-tertiary">{t.paramsHint}</p>
          </div>
        )}
        {tab === "headers" && (
          <div className="space-y-3">
            <KvTable
              label={t.headers}
              rows={req.headers}
              onChange={(headers) => update((r) => ({ ...r, headers }))}
              t={t}
              keySuggest={COMMON_HEADERS}
              valueSuggest={(k) => HEADER_VALUES[k.trim().toLowerCase()]}
              warn={(row) => (row.on && row.key && isForbidden(row.key) ? t.forbiddenHeader : null)}
            />
            {auto.length > 0 && (
              <div className="rounded-xl border border-border bg-surface-section p-3">
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">{t.autoHeaders}</p>
                <ul className="space-y-0.5 font-mono text-xs text-text-secondary" dir="ltr">
                  {auto.map(([k, v], i) => (
                    <li key={i} className="break-all">
                      <span className="text-text-primary">{k}</span>: {v}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p className="text-xs text-text-tertiary">{t.forbiddenNote}</p>
          </div>
        )}
        {tab === "body" && <BodyEditor body={req.body} method={req.method} onChange={(body) => update((r) => ({ ...r, body }))} t={t} vars={vars} varsKey={varsKey} />}
        {tab === "auth" && <AuthEditor auth={req.auth} onChange={(auth) => update((r) => ({ ...r, auth }))} t={t} allowInherit inherited={inheritedLabel} scope={scope} />}
        {tab === "scripts" && (
          <ScriptEditor
            t={t}
            phase={phase}
            setPhase={setPhase}
            pre={req.pre}
            test={req.test}
            onChange={(k, v) => update((r) => ({ ...r, [k]: v }))}
            vars={vars}
            varsKey={varsKey}
            labels={labels}
          />
        )}
        {tab === "settings" && (
          <div className="max-w-2xl space-y-5">
            <div className="w-48">
              <NumberField label={t.timeout} value={req.settings.timeout} onChange={(v) => update((r) => ({ ...r, settings: { ...r.settings, timeout: v ?? 0 } }))} min={0} max={3600} suffix="s" hint={t.timeoutHint} />
            </div>
            <Switch checked={req.settings.follow} onChange={(v) => update((r) => ({ ...r, settings: { ...r.settings, follow: v } }))} label={t.followRedirects} />
            <p className="-mt-3 text-xs text-text-tertiary">{t.followHint}</p>
            <Switch checked={req.settings.credentials} onChange={(v) => update((r) => ({ ...r, settings: { ...r.settings, credentials: v } }))} label={t.sendCookies} />
            <p className="-mt-3 text-xs text-text-tertiary">{t.cookiesHint}</p>
            <label className="block space-y-1.5">
              <span className="label">{t.description}</span>
              <textarea dir="auto" className="field min-h-24" value={req.desc} onChange={(e) => update((r) => ({ ...r, desc: e.target.value }))} />
            </label>
            <BrowserLimits t={t} />
          </div>
        )}
      </div>
    </div>
  );
}

export function BrowserLimits({ t }: { t: Record<string, string> }) {
  return (
    <div className="space-y-1.5 rounded-xl border border-border bg-surface-section p-3 text-xs text-text-secondary">
      <p className="font-semibold text-text-primary">{t.limitsTitle}</p>
      <ul className="list-disc space-y-1 ps-4">
        <li>{t.limitCors}</li>
        <li>{t.limitHeaders}</li>
        <li>{t.limitCookies}</li>
        <li>{t.limitGetBody}</li>
        <li>{t.limitRedirect}</li>
      </ul>
    </div>
  );
}

export function ScriptEditor({
  t,
  phase,
  setPhase,
  pre,
  test,
  onChange,
  vars,
  varsKey,
  labels,
}: {
  t: Record<string, string>;
  phase: "pre" | "test";
  setPhase: (p: "pre" | "test") => void;
  pre: string;
  test: string;
  onChange: (k: "pre" | "test", v: string) => void;
  vars: VarLookup | null;
  varsKey: string;
  labels: { unresolved: string; secret: string };
}) {
  const value = phase === "pre" ? pre : test;
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented
          value={phase}
          onChange={setPhase}
          label={t.scripts}
          options={[
            { value: "pre", label: t.preRequest + (pre.trim() ? " •" : "") },
            { value: "test", label: t.postResponse + (test.trim() ? " •" : "") },
          ]}
        />
        <span className="text-xs text-text-tertiary">{t.sandboxNote}</span>
      </div>
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[1fr_200px]">
        <CodeArea className="min-h-56" lang="javascript" value={value} onChange={(v) => onChange(phase, v)} label={phase === "pre" ? t.preRequest : t.postResponse} vars={vars} varsKey={varsKey} labels={labels} wrap={false} />
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">{t.snippets}</p>
          <div className="flex flex-wrap gap-1 lg:flex-col">
            {SNIPPETS.filter((s) => s.phase === "both" || s.phase === phase).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onChange(phase, (value && !value.endsWith("\n") ? value + "\n" : value) + (value ? "\n" : "") + s.code)}
                className="rounded-lg px-2 py-1 text-start text-xs text-brand-primary hover:bg-surface-section"
              >
                {t[s.id]}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
