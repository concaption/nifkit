"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Check, ErrorText, FileDrop, MoreOptions, Output, Panel, PaneHeader, Stat, Stats, baseName, fmt, formatBytes, type ToolProps } from "./kit";

const SAMPLE = `{
  "id": 42,
  "name": "  Ada Lovelace ",
  "nickname": "",
  "email": "ada@example.com",
  "phone": null,
  "tags": [],
  "address": { "street": "", "city": "London", "zip": null, "geo": {} },
  "orders": [
    { "id": 1, "note": "", "items": [ { "sku": "A1", "discount": null } ] },
    { "id": 2, "note": null, "items": [] }
  ],
  "_internal": { "trace": "abc123" },
  "createdAt": "2026-12-05T09:00:00Z"
}`;

type Opts = {
  nulls: boolean;
  emptyStr: boolean;
  blankStr: boolean;
  emptyArr: boolean;
  emptyObj: boolean;
  trim: boolean;
  falses: boolean;
  zeros: boolean;
  inArrays: boolean;
  sort: boolean;
  keys: string[];
  prefixes: string[];
};

/** Recursively clean a value. Returns `undefined` when the value itself should be removed. */
function clean(v: unknown, o: Opts, path: string, stats: { removed: number; trimmed: number }): unknown {
  if (typeof v === "string") {
    let s = v;
    if (o.trim && s !== s.trim()) {
      s = s.trim();
      stats.trimmed++;
    }
    if (o.emptyStr && s === "") return undefined;
    if (o.blankStr && s.trim() === "") return undefined;
    return s;
  }
  if (v === null) return o.nulls ? undefined : null;
  if (v === false && o.falses) return undefined;
  if (v === 0 && o.zeros) return undefined;
  if (Array.isArray(v)) {
    const out: unknown[] = [];
    for (let i = 0; i < v.length; i++) {
      const c = clean(v[i], o, `${path}[${i}]`, stats);
      if (c === undefined && o.inArrays) stats.removed++;
      else out.push(c === undefined ? v[i] : c);
    }
    if (o.emptyArr && out.length === 0) return undefined;
    return out;
  }
  if (typeof v === "object") {
    const out: Record<string, unknown> = {};
    const entries = Object.entries(v as Record<string, unknown>);
    if (o.sort) entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    for (const [k, x] of entries) {
      const p = path ? `${path}.${k}` : k;
      if (o.keys.includes(k) || o.keys.includes(p) || o.keys.includes(p.replace(/\[\d+\]/g, "")) || o.prefixes.some((pre) => k.startsWith(pre))) {
        stats.removed++;
        continue;
      }
      const c = clean(x, o, p, stats);
      if (c === undefined) stats.removed++;
      else out[k] = c;
    }
    if (o.emptyObj && Object.keys(out).length === 0) return undefined;
    return out;
  }
  return v;
}

export default function JsonCleaner({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [name, setName] = useState("");
  const [nulls, setNulls] = useState(true);
  const [emptyStr, setEmptyStr] = useState(true);
  const [blankStr, setBlankStr] = useState(false);
  const [emptyArr, setEmptyArr] = useState(true);
  const [emptyObj, setEmptyObj] = useState(true);
  const [trim, setTrim] = useState(false);
  const [falses, setFalses] = useState(false);
  const [zeros, setZeros] = useState(false);
  const [inArrays, setInArrays] = useState(true);
  const [sort, setSort] = useState(false);
  const [keysText, setKeysText] = useState("_internal");
  const [indent, setIndent] = useState("2");

  const res = useMemo(() => {
    if (!text.trim()) return null;
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch (e) {
      return { error: fmt(t.invalid, { msg: e instanceof Error ? e.message : String(e) }) };
    }
    const list = keysText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const opts: Opts = {
      nulls,
      emptyStr,
      blankStr,
      emptyArr,
      emptyObj,
      trim,
      falses,
      zeros,
      inArrays,
      sort,
      keys: list.filter((k) => !k.endsWith("*")),
      prefixes: list.filter((k) => k.endsWith("*") && k.length > 1).map((k) => k.slice(0, -1)),
    };
    const stats = { removed: 0, trimmed: 0 };
    let out = clean(data, opts, "", stats);
    if (out === undefined) out = Array.isArray(data) ? [] : typeof data === "object" && data !== null ? {} : null;
    const s = JSON.stringify(out, null, indent === "0" ? undefined : indent === "tab" ? "\t" : +indent);
    return { out: s, stats, before: new Blob([JSON.stringify(data)]).size, after: new Blob([JSON.stringify(out)]).size };
  }, [text, nulls, emptyStr, blankStr, emptyArr, emptyObj, trim, falses, zeros, inArrays, sort, keysText, indent, t.invalid]);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="min-w-0 space-y-3">
          <FileDrop
            compact
            accept=".json,application/json,.txt"
            c={c}
            onFiles={async ([f]) => {
              setText(await f.text());
              setName(f.name);
            }}
          />
          <div>
            <PaneHeader label={t.json} htmlFor="jc-in">
              <Button size="sm" variant="ghost" onClick={() => (setText(SAMPLE), setName(""))}>
                {t.sample}
              </Button>
              <Button size="sm" variant="ghost" disabled={!text} onClick={() => (setText(""), setName(""))}>
                {c.clear}
              </Button>
            </PaneHeader>
            <textarea id="jc-in" className="code-field min-h-72" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} dir="ltr" />
          </div>
        </Panel>
        <Panel className="min-w-0 space-y-4">
          <fieldset className="space-y-0.5">
            <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-text-tertiary">{t.remove}</legend>
            <div className="grid sm:grid-cols-2">
              <Check label={t.nulls} v={nulls} set={setNulls} />
              <Check label={t.emptyStr} v={emptyStr} set={setEmptyStr} />
              <Check label={t.blankStr} v={blankStr} set={setBlankStr} />
              <Check label={t.emptyArr} v={emptyArr} set={setEmptyArr} />
              <Check label={t.emptyObj} v={emptyObj} set={setEmptyObj} />
              <Check label={t.falses} v={falses} set={setFalses} />
              <Check label={t.zeros} v={zeros} set={setZeros} />
            </div>
          </fieldset>
          <Textarea label={t.keys} value={keysText} onChange={(e) => setKeysText(e.target.value)} rows={3} dir="ltr" className="font-mono text-[13px]" placeholder={"password\nmeta.debug\n_*"} />
          <p className="-mt-2 text-xs text-text-tertiary">{t.keysHint}</p>
          <MoreOptions c={c}>
            <Check label={t.inArrays} v={inArrays} set={setInArrays} />
            <Check label={t.trim} v={trim} set={setTrim} />
            <Check label={t.sort} v={sort} set={setSort} />
            <div className="w-full sm:w-40">
              <Select
                label={t.indent}
                value={indent}
                onChange={setIndent}
                options={[
                  { value: "2", label: fmt(t.spaces, { n: 2 }) },
                  { value: "4", label: fmt(t.spaces, { n: 4 }) },
                  { value: "tab", label: t.tabs },
                  { value: "0", label: t.minified },
                ]}
              />
            </div>
          </MoreOptions>
          <p className="text-xs text-text-tertiary">{t.cascadeHint}</p>
        </Panel>
      </div>
      {res && "error" in res ? (
        <ErrorText msg={res.error} />
      ) : (
        res && (
          <>
            <Stats>
              <Stat label={t.removed} value={res.stats.removed.toLocaleString()} live />
              {trim && <Stat label={t.trimmed} value={res.stats.trimmed.toLocaleString()} />}
              <Stat label={t.sizeBefore} value={formatBytes(res.before)} />
              <Stat label={t.sizeAfter} value={formatBytes(res.after)} hint={res.before > res.after ? `-${Math.round((1 - res.after / res.before) * 100)}%` : undefined} />
            </Stats>
            <Output value={res.out} c={c} label={t.cleaned} rows={16} filename={`${name ? baseName(name) : "data"}-clean.json`} />
          </>
        )
      )}
    </div>
  );
}
