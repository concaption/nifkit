"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Wand2 } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { Check, Controls, Panel, Segmented, fmt, type ToolProps } from "./kit";
import { CodeInput, IssuesPanel, useDeferred, type Issue } from "./_dev-validate/ui";
import { BROWSER_GLOBALS, JEST_GLOBALS, NODE_GLOBALS, STRICT_EXTRA, WORKER_GLOBALS } from "./_dev-validate/js-globals";

const SAMPLE = `import { readItems } from "./store.js";

var total = 0;
const items = readItems();

function sum(list) {
  for (let i = 0; i < list.length; i++) {
    if (list[i].price == null) continue;
    total += list[i].price;
  }
  return total;
  console.log("done");
}

if (typeof items === "array") {
  debugger;
  console.log(sum(items), unknownVar);
}

let unused = 5;
const copy = { a: 1, a: 2 };
`;

type Sev = 0 | 1 | 2;
type Msg = { ruleId: string | null; severity: number; message: string; line: number; column: number; fatal?: boolean; fix?: unknown };
type LinterLike = {
  verify: (code: string, config: object[]) => Msg[];
  verifyAndFix: (code: string, config: object[]) => { fixed: boolean; output: string; messages: Msg[] };
  getRules: () => Map<string, { meta?: { docs?: { description?: string; recommended?: boolean }; deprecated?: unknown; fixable?: string; type?: string } }>;
};
type RuleInfo = { id: string; desc: string; recommended: boolean; fixable: boolean; type: string };

let linterMod: Promise<{ Linter: new (o?: object) => LinterLike }> | null = null;
const loadLinter = () => (linterMod ??= import("eslint-linter-browserify") as unknown as Promise<{ Linter: new (o?: object) => LinterLike }>);

export default function JavascriptLinter({ t, c }: ToolProps) {
  const [code, setCode] = useState(SAMPLE);
  const [sourceType, setSourceType] = useState<"module" | "script" | "commonjs">("module");
  const [env, setEnv] = useState<"browser" | "node" | "worker" | "none">("browser");
  const [jsx, setJsx] = useState(false);
  const [jest, setJest] = useState(false);
  const [preset, setPreset] = useState<"recommended" | "strict" | "none">("recommended");
  const [overrides, setOverrides] = useState<Record<string, Sev>>({});
  const [query, setQuery] = useState("");
  const [onlyOn, setOnlyOn] = useState(true);
  const [rules, setRules] = useState<RuleInfo[] | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const linter = useRef<LinterLike | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    loadLinter()
      .then(({ Linter }) => {
        linter.current = new Linter({ configType: "flat" });
        const meta = new Linter({ configType: "eslintrc" }).getRules();
        const list: RuleInfo[] = [];
        meta.forEach((r, id) => {
          if (r.meta?.deprecated) return;
          list.push({ id, desc: r.meta?.docs?.description ?? "", recommended: !!r.meta?.docs?.recommended, fixable: !!r.meta?.fixable, type: r.meta?.type ?? "" });
        });
        list.sort((a, b) => a.id.localeCompare(b.id));
        setRules(list);
        setReady(true);
      })
      .catch((e) => setLoadErr(String(e?.message ?? e)));
  }, []);

  const levels = useMemo(() => {
    const out: Record<string, Sev> = {};
    for (const r of rules ?? []) {
      let s: Sev = 0;
      if (preset !== "none" && r.recommended) s = 2;
      if (preset === "strict" && STRICT_EXTRA.includes(r.id)) s = r.id === "no-console" || r.id === "no-alert" ? 1 : 2;
      out[r.id] = s;
    }
    return { ...out, ...overrides };
  }, [rules, preset, overrides]);

  const config = useMemo(() => {
    const globals: Record<string, "readonly"> = {};
    const g = env === "browser" ? BROWSER_GLOBALS : env === "node" ? NODE_GLOBALS : env === "worker" ? WORKER_GLOBALS : [];
    for (const n of [...g, ...(jest ? JEST_GLOBALS : [])]) globals[n] = "readonly";
    if (sourceType === "commonjs") for (const n of ["require", "module", "exports", "__dirname", "__filename"]) globals[n] = "readonly";
    const ruleCfg: Record<string, Sev> = {};
    for (const [k, v] of Object.entries(levels)) if (v) ruleCfg[k] = v;
    return [{ languageOptions: { ecmaVersion: "latest", sourceType, globals, parserOptions: { ecmaFeatures: { jsx } } }, rules: ruleCfg }];
  }, [env, jest, sourceType, jsx, levels]);

  const d = useDeferred(code, 300);
  const result = useMemo(() => {
    if (!ready || !linter.current || !d.trim()) return null;
    try {
      const msgs = linter.current.verify(d, config);
      const fixable = msgs.filter((m) => m.fix).length;
      const issues: Issue[] = msgs.map((m) => ({
        severity: m.fatal || m.severity === 2 ? "error" : "warning",
        message: m.fatal ? fmt(t.parsing, { m: m.message.replace(/^Parsing error:\s*/, "") }) : m.message,
        rule: m.ruleId ?? undefined,
        line: m.line,
        col: m.column,
      }));
      return { issues, fixable };
    } catch (e) {
      return { issues: [{ severity: "error", message: (e as Error).message } as Issue], fixable: 0 };
    }
  }, [ready, d, config, t.parsing]);

  const fixAll = () => {
    if (!linter.current) return;
    const r = linter.current.verifyAndFix(code, config);
    if (r.fixed) setCode(r.output);
  };

  const enabledCount = Object.values(levels).filter(Boolean).length;
  const shownRules = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (rules ?? []).filter((r) => (!onlyOn || levels[r.id] || q) && (!q || r.id.includes(q) || r.desc.toLowerCase().includes(q)));
  }, [rules, query, onlyOn, levels]);

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.preset}
          value={preset}
          onChange={(v) => {
            setPreset(v as typeof preset);
            setOverrides({});
          }}
          containerClassName="w-full sm:w-56"
          options={[
            { value: "recommended", label: t.recommended },
            { value: "strict", label: t.strict },
            { value: "none", label: t.none },
          ]}
        />
        <Select
          label={t.env}
          value={env}
          onChange={(v) => setEnv(v as typeof env)}
          containerClassName="w-full sm:w-44"
          options={[
            { value: "browser", label: t.browser },
            { value: "node", label: "Node.js" },
            { value: "worker", label: t.worker },
            { value: "none", label: t.none },
          ]}
        />
        <Segmented value={sourceType} onChange={setSourceType} label={t.sourceType} showLabel options={[{ value: "module", label: t.module }, { value: "script", label: t.script }, { value: "commonjs", label: "CommonJS" }]} />
        <Check label="JSX" v={jsx} set={setJsx} />
        <Check label={t.jest} v={jest} set={setJest} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <CodeInput
          id="js-linter-in"
          value={code}
          onChange={setCode}
          label={c.input}
          accept=".js,.mjs,.cjs,.jsx,text/javascript,text/plain"
          sample={SAMPLE}
          t={t}
          c={c}
          placeholder={t.placeholder}
          className="min-h-[30rem]"
          actions={
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" disabled={!result?.fixable} onClick={fixAll}>
              <Wand2 size={15} aria-hidden="true" />
              {fmt(t.fix, { n: result?.fixable ?? 0 })}
            </Button>
          }
        />
        <div className="min-w-0">
          {!ready && !loadErr && (
            <Panel className="flex items-center gap-2 text-sm text-text-secondary">
              <Spinner size="sm" />
              {t.loading}
            </Panel>
          )}
          {loadErr && <Panel className="text-sm text-semantic-error">{loadErr}</Panel>}
          {ready && <IssuesPanel issues={result?.issues ?? null} t={t} c={c} targetId="js-linter-in" reportName="eslint-report.txt" okText={t.clean} />}
        </div>
      </div>
      {rules && (
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-sm font-semibold text-text-primary">{fmt(t.rulesOn, { n: enabledCount, total: rules.length })}</h3>
            <SearchInput value={query} onChange={setQuery} placeholder={t.searchRules} ariaLabel={t.searchRules} size="sm" className="w-full sm:w-64" />
            <Check label={t.onlyOn} v={onlyOn} set={setOnlyOn} />
            {Object.keys(overrides).length > 0 && (
              <Button type="button" size="sm" variant="ghost" onClick={() => setOverrides({})}>
                {t.resetRules}
              </Button>
            )}
          </div>
          <ul className="max-h-[28rem] divide-y divide-border overflow-auto rounded-xl border border-border">
            {shownRules.slice(0, 300).map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <code dir="ltr" className="font-mono text-[13px] text-text-primary">
                      {r.id}
                    </code>
                    {r.recommended && <Badge variant="brand">{t.rec}</Badge>}
                    {r.fixable && <Badge>{t.fixable}</Badge>}
                  </div>
                  <p className="text-xs text-text-tertiary" dir="ltr">
                    {r.desc}
                  </p>
                </div>
                <Segmented
                  value={String(levels[r.id] ?? 0) as "0" | "1" | "2"}
                  onChange={(v) => setOverrides((o) => ({ ...o, [r.id]: Number(v) as Sev }))}
                  label={r.id}
                  options={[
                    { value: "0", label: t.off },
                    { value: "1", label: t.warn },
                    { value: "2", label: t.error },
                  ]}
                />
              </li>
            ))}
            {shownRules.length === 0 && <li className="px-3 py-4 text-sm text-text-tertiary">{t.noRules}</li>}
          </ul>
        </Panel>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
