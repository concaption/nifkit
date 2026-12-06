"use client";
import { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Tabs } from "@/components/ui/Tabs";
import { Check, Controls, EmptyState, ErrorText, Output, PaneHeader, Panel, Stat, Stats, copyText, fmt, formatBytes, type ToolProps } from "./kit";
import { toCsv } from "./_data/csv";
import { byteSize, errorSnippet, flattenJson, jsonStats, sortKeysDeep, validateJson } from "./_data/json";
import { PathError, queryJson } from "./_data/jsonpath";
import { inferSchema } from "./_data/jsonschema";
import { JsonTree, searchPaths, useTreeState } from "./_data/JsonTree";
import { jsonToTs } from "./_data/tsgen";
import { ClearOrExample, DropTextarea, OpenFileButton, useDeferredText } from "./_data/ui";

const SAMPLE = '{"project":"Nifkit","version":3,"public":true,"maintainers":[{"name":"Ada","role":"lead"},{"name":"Linus","role":"reviewer"}],"limits":{"maxFileMb":200,"locales":["en","fr","ar"]},"license":null}';

type Tab = "format" | "tree" | "validate" | "query" | "convert";
type Target = "yaml" | "csv" | "ts" | "schema";

function useYaml(data: unknown, active: boolean) {
  const [out, setOut] = useState<{ text: string; err: string | null }>({ text: "", err: null });
  useEffect(() => {
    if (!active || data === undefined) return;
    let live = true;
    import("js-yaml")
      .then((m) => live && setOut({ text: m.dump(data, { lineWidth: 120, noRefs: true }), err: null }))
      .catch((e) => live && setOut({ text: "", err: String(e) }));
    return () => {
      live = false;
    };
  }, [data, active]);
  return out;
}

export default function JsonStudio({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [fileBase, setFileBase] = useState("data");
  const [tab, setTab] = useState<Tab>("format");
  const [indent, setIndent] = useState("2");
  const [sort, setSort] = useState(false);
  const [q, setQ] = useState("");
  const [path, setPath] = useState("$.maintainers[*].name");
  const [target, setTarget] = useState<Target>("yaml");
  const [copied, setCopied] = useState<string | null>(null);
  const tree = useTreeState(2);
  const s = useDeferredText(text);

  const parsed = useMemo(() => {
    if (!s.trim()) return { data: undefined as unknown, check: null };
    try {
      return { data: JSON.parse(s) as unknown, check: null };
    } catch {
      return { data: undefined as unknown, check: validateJson(s) };
    }
  }, [s]);
  const data = parsed.data;
  const err = parsed.check?.error ?? null;
  const dupes = useMemo(() => (tab === "validate" && data !== undefined ? validateJson(s).duplicates : []), [tab, data, s]);
  const stats = useMemo(() => (data !== undefined ? jsonStats(data) : null), [data]);

  const formatted = useMemo(() => {
    if (data === undefined) return "";
    const v = sort ? sortKeysDeep(data) : data;
    return indent === "0" ? JSON.stringify(v) : JSON.stringify(v, null, indent === "tab" ? "\t" : Number(indent));
  }, [data, sort, indent]);

  const query = useDeferredText(q, 0, 200);
  const search = useMemo(() => (tab === "tree" && query.trim() && data !== undefined ? searchPaths(data, query.trim()) : null), [tab, query, data]);

  const qres = useMemo(() => {
    if (tab !== "query" || data === undefined || !path.trim()) return null;
    try {
      const m = queryJson(data, path);
      return { text: JSON.stringify(m.map((x) => x.value), null, 2), n: m.length, err: null as string | null };
    } catch (e) {
      return { text: "", n: 0, err: e instanceof PathError ? fmt(t.badPath, { pos: e.pos + 1 }) : t.badPathGeneric };
    }
  }, [tab, data, path, t.badPath, t.badPathGeneric]);

  const yaml = useYaml(data, tab === "convert" && target === "yaml");
  const converted = useMemo(() => {
    if (tab !== "convert" || data === undefined) return { text: "", err: null as string | null };
    try {
      if (target === "yaml") return yaml;
      if (target === "ts") return { text: jsonToTs(data, { root: "Root", style: "interface", exported: true, readonly: false, optional: true, unknownForEmpty: true }), err: null };
      if (target === "schema") return { text: JSON.stringify(inferSchema(data, { draft: "2020-12", required: true, formats: true, noExtra: false, examples: false }), null, 2), err: null };
      const arr = Array.isArray(data) ? data : [data];
      const flat: Record<string, unknown>[] = arr.map((x) => (x !== null && typeof x === "object" ? flattenJson(x) : { value: x }));
      const keys = [...new Set(flat.flatMap((r) => Object.keys(r)))];
      return { text: toCsv([keys, ...flat.map((r) => keys.map((k) => r[k]))]), err: null };
    } catch (e) {
      return { text: "", err: (e as Error).message };
    }
  }, [tab, data, target, yaml]);
  const ext: Record<Target, string> = { yaml: "yaml", csv: "csv", ts: "ts", schema: "schema.json" };

  const jump = (line: number, col: number) => {
    const ta = document.querySelector<HTMLTextAreaElement>("#json-studio-input > *");
    if (!ta) return;
    const lines = text.split("\n");
    let pos = col - 1;
    for (let i = 0; i < line - 1 && i < lines.length; i++) pos += lines[i].length + 1;
    ta.focus();
    ta.setSelectionRange(pos, pos + 1);
  };

  const notReady = (
    <EmptyState compact title={err ? t.fixFirst : t.empty} />
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="min-w-0 space-y-3">
          <PaneHeader label={c.input}>
            <OpenFileButton label={t.openFile} accept=".json,application/json,text/plain" onText={(x, f) => (setText(x), setFileBase(f.name.replace(/\.[^.]+$/, "")))} />
            <Button type="button" size="sm" variant="ghost" disabled={!formatted} onClick={() => setText(formatted)}>
              {t.applyFormat}
            </Button>
            <ClearOrExample empty={!text} sample={SAMPLE} t={t} c={c} onClear={() => setText("")} onSample={() => setText(SAMPLE)} />
          </PaneHeader>
          <div id="json-studio-input">
            <DropTextarea className="min-h-[28rem]" value={text} onChange={setText} label={c.input} dir="ltr" onFile={(x, f) => (setText(x), setFileBase(f.name.replace(/\.[^.]+$/, "")))} placeholder={t.placeholder} />
          </div>
          <div className="flex items-center gap-2 text-sm" aria-live="polite">
            {!s.trim() ? null : err ? (
              <span className="inline-flex items-center gap-1.5 text-semantic-error">
                <AlertCircle size={16} aria-hidden="true" />
                {fmt(t.invalidAt, { line: err.line, col: err.col })}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-semantic-success">
                <CheckCircle size={16} aria-hidden="true" />
                {t.valid}
              </span>
            )}
          </div>
        </div>
        <div className="min-w-0 space-y-4">
          <Tabs
            activeTab={tab}
            onChange={(id) => setTab(id as Tab)}
            tabs={[
              { id: "format", label: t.tabFormat },
              { id: "tree", label: t.tabTree },
              { id: "validate", label: t.tabValidate },
              { id: "query", label: t.tabQuery },
              { id: "convert", label: t.tabConvert },
            ]}
          />
          {tab === "format" &&
            (data === undefined ? (
              notReady
            ) : (
              <div className="space-y-3">
                <Controls>
                  <Select label={t.indent} size="sm" containerClassName="w-36" value={indent} onChange={setIndent} options={[{ value: "2", label: t.spaces2 }, { value: "4", label: t.spaces4 }, { value: "tab", label: t.tabIndent }, { value: "0", label: t.minify }]} />
                  <Check label={t.sortKeys} v={sort} set={setSort} />
                </Controls>
                <Output value={formatted} c={c} filename={`${fileBase}.json`} rows={18} />
              </div>
            ))}
          {tab === "tree" &&
            (data === undefined ? (
              notReady
            ) : (
              <div className="space-y-3">
                <Controls className="gap-3">
                  <div className="min-w-48 flex-1">
                    <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} />
                  </div>
                  <Button type="button" size="sm" variant="secondary" onClick={() => tree.expandTo(999)}>
                    {t.expandAll}
                  </Button>
                  <Button type="button" size="sm" variant="secondary" onClick={() => tree.expandTo(1)}>
                    {t.collapseAll}
                  </Button>
                </Controls>
                <p className="text-xs text-text-tertiary" aria-live="polite">
                  {copied ? fmt(t.pathCopied, { path: copied }) : search ? fmt(t.matches, { n: search.hits }) : t.clickKey}
                </p>
                <JsonTree
                  data={data}
                  t={t}
                  defaultDepth={tree.depth}
                  open={tree.open}
                  setOpen={tree.setOpen}
                  query={search ? query.trim() : ""}
                  visible={search?.paths ?? null}
                  className="max-h-[32rem]"
                  onCopyPath={async (p) => {
                    await copyText(p);
                    setCopied(p);
                    setTimeout(() => setCopied(null), 1500);
                  }}
                />
              </div>
            ))}
          {tab === "validate" &&
            (!s.trim() ? (
              notReady
            ) : err ? (
              <ErrorText
                variant="panel"
                title={t[err.code] ?? t.invalid}
                msg={
                  <div className="space-y-3">
                    <p className="text-text-secondary">
                      {fmt(t.invalidAt, { line: err.line, col: err.col })}{" "}
                      <button type="button" className="rounded-sm font-medium text-brand-primary hover:underline focus-visible:shadow-focus focus-visible:outline-none" onClick={() => jump(err.line, err.col)}>
                        {t.jump}
                      </button>
                    </p>
                    <pre dir="ltr" className="overflow-auto rounded-lg bg-surface-card p-3 font-mono text-xs leading-5 text-text-primary">{errorSnippet(s, err.line, err.col)}</pre>
                  </div>
                }
              />
            ) : (
              <div className="space-y-3">
                <Panel className="flex items-center gap-2 font-semibold text-semantic-success">
                  <CheckCircle size={18} aria-hidden="true" />
                  {t.valid}
                </Panel>
                {dupes.length > 0 && (
                  <Panel className="space-y-1 text-sm">
                    <p className="font-semibold text-semantic-warning">{fmt(t.dupesFound, { n: dupes.length })}</p>
                    <ul className="max-h-40 overflow-auto font-mono text-xs" dir="ltr">
                      {dupes.slice(0, 100).map((d, i) => (
                        <li key={i}>
                          {d.path} · {fmt(t.lineShort, { line: d.line })}
                        </li>
                      ))}
                    </ul>
                  </Panel>
                )}
              </div>
            ))}
          {tab === "query" &&
            (data === undefined ? (
              notReady
            ) : (
              <div className="space-y-3">
                <Panel>
                  <Input label={t.expression} value={path} onChange={(e) => setPath(e.target.value)} dir="ltr" spellCheck={false} className="font-mono" />
                  <ErrorText msg={qres?.err} />
                  <p className="mt-2 text-xs text-text-tertiary" dir="ltr">
                    $.key · [0] · [*] · .. · [1:3] · [?(@.price &lt; 10)]
                  </p>
                </Panel>
                <Output value={qres?.text ?? ""} c={c} label={qres && !qres.err ? fmt(t.results, { n: qres.n }) : c.output} filename="query-result.json" rows={14} />
              </div>
            ))}
          {tab === "convert" &&
            (data === undefined ? (
              notReady
            ) : (
              <div className="space-y-3">
                <Controls>
                  <Select
                    label={t.convertTo}
                    size="sm"
                    containerClassName="w-48"
                    value={target}
                    onChange={(v) => setTarget(v as Target)}
                    options={[
                      { value: "yaml", label: "YAML" },
                      { value: "csv", label: "CSV" },
                      { value: "ts", label: "TypeScript" },
                      { value: "schema", label: "JSON Schema" },
                    ]}
                  />
                </Controls>
                <Output value={converted.text} c={c} filename={`${fileBase}.${ext[target]}`} rows={18} />
                <ErrorText msg={converted.err} />
              </div>
            ))}
          {stats && (
            <Stats>
              <Stat label={t.size} value={formatBytes(byteSize(s))} />
              <Stat label={t.keys} value={stats.keys.toLocaleString()} />
              <Stat label={t.values} value={stats.values.toLocaleString()} />
              <Stat label={t.depth} value={stats.depth} />
            </Stats>
          )}
        </div>
      </div>
    </div>
  );
}
