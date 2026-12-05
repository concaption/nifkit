"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { Check, CopyButton, ErrorText, Field, Output, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Table } from "./_developer-2/ui";
import { compare, diff, format, inc, parse, parseRange, rangeToString, satisfies, type Release, type SemVer } from "./_developer-2/semver";

const RELEASES: Release[] = ["major", "minor", "patch", "premajor", "preminor", "prepatch", "prerelease"];

function VersionInput({ id, label, value, set, t }: { id: string; label: string; value: string; set: (s: string) => void; t: Record<string, string> }) {
  const bad = value.trim() !== "" && !parse(value);
  return (
    <Field label={label} htmlFor={id} className="min-w-[10rem] flex-1">
      <input id={id} className="field font-mono text-[13px]" dir="ltr" value={value} onChange={(e) => set(e.target.value)} spellCheck={false} placeholder="1.2.3" />
      {bad && <ErrorText msg={t.invalid} />}
    </Field>
  );
}

function Compare({ t, c }: ToolProps) {
  const [a, setA] = useState("1.4.0-beta.2");
  const [b, setB] = useState("1.4.0");
  const [list, setList] = useState("2.0.0\n1.10.0\n1.2.0\n1.10.0-rc.1\nv1.9.3\n0.9.12\n1.10.0-alpha\nnot-a-version");
  const [desc, setDesc] = useState(false);
  const va = parse(a);
  const vb = parse(b);
  const r = va && vb ? compare(va, vb) : null;
  const sorted = useMemo(() => {
    const lines = list.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const good = lines.map((s) => [s, parse(s)] as const).filter((x): x is readonly [string, SemVer] => !!x[1]);
    good.sort((x, y) => compare(x[1], y[1]) * (desc ? -1 : 1));
    return { out: good.map(([s]) => s).join("\n"), bad: lines.filter((s) => !parse(s)) };
  }, [list, desc]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-4">
        <VersionInput id="sv-a" label={t.versionA} value={a} set={setA} t={t} />
        <VersionInput id="sv-b" label={t.versionB} value={b} set={setB} t={t} />
      </div>
      {r !== null && va && vb && (
        <div className="rounded-xl border border-border bg-surface-section p-4">
          <p className="font-mono text-lg text-text-primary" dir="ltr">
            {format(va, true)} {r < 0 ? "<" : r > 0 ? ">" : "="} {format(vb, true)}
          </p>
          <p className="mt-1 text-sm text-text-secondary">{r === 0 ? t.equal : fmt(r < 0 ? t.older : t.newer, { a: format(va), b: format(vb) })}</p>
          {diff(va, vb) && <p className="mt-1 text-sm text-text-secondary">{fmt(t.diffIs, { kind: diff(va, vb)! })}</p>}
          {r === 0 && (va.build.join(".") !== vb.build.join(".")) && <p className="mt-1 text-xs text-text-tertiary">{t.buildIgnored}</p>}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Field label={t.sortList} htmlFor="sv-list">
          <textarea id="sv-list" className="code-field min-h-56" dir="ltr" value={list} onChange={(e) => setList(e.target.value)} spellCheck={false} />
        </Field>
        <div className="min-w-0 space-y-2">
          <Segmented label={t.order} value={desc ? "d" : "a"} onChange={(v) => setDesc(v === "d")} options={[{ value: "a", label: t.asc }, { value: "d", label: t.desc }]} />
          <Output value={sorted.out} c={c} label={t.sorted} rows={9} />
          {sorted.bad.length > 0 && <p className="text-xs text-semantic-warning">{fmt(t.skipped, { list: sorted.bad.join(", ") })}</p>}
        </div>
      </div>
    </div>
  );
}

function Bump({ t, c }: ToolProps) {
  const [v, setV] = useState("1.4.2");
  const [preid, setPreid] = useState("beta");
  const pv = parse(v);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-4">
        <VersionInput id="sv-bump" label={t.current} value={v} set={setV} t={t} />
        <Field label={t.preid} className="w-40" hint={t.preidHint}>
          <input className="field font-mono text-[13px]" dir="ltr" value={preid} onChange={(e) => setPreid(e.target.value.replace(/[^0-9A-Za-z-]/g, ""))} placeholder="beta" />
        </Field>
      </div>
      {pv && (
        <Table
          head={[t.release, t.next, t.npm, ""]}
          rows={RELEASES.map((rel) => {
            const out = format(inc(pv, rel, preid));
            const cmd = `npm version ${rel}${rel.startsWith("pre") && preid ? ` --preid=${preid}` : ""}`;
            return [<span key="r" className="font-mono">{rel}</span>, <span key="o" dir="ltr" className="font-mono font-medium">{out}</span>, <span key="c" dir="ltr" className="font-mono text-text-tertiary">{cmd}</span>, <CopyButton key="b" text={out} c={c} variant="ghost" />];
          })}
        />
      )}
    </div>
  );
}

function RangeCheck({ t, c }: ToolProps) {
  const [range, setRange] = useState("^1.2.0 || ~2.0.3");
  const [list, setList] = useState("1.1.9\n1.2.0\n1.9.4\n1.10.0-beta.1\n2.0.0\n2.0.5\n2.1.0\n3.0.0");
  const [pre, setPre] = useState(false);
  const r = useMemo(() => parseRange(range), [range]);
  const rows = list.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).map((s) => ({ s, v: parse(s) }));
  const ok = r ? rows.filter((x) => x.v && satisfies(x.v, r, pre)) : [];
  const max = [...ok].sort((a, b) => compare(b.v!, a.v!))[0];
  const min = [...ok].sort((a, b) => compare(a.v!, b.v!))[0];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        <Field label={t.range} className="min-w-[14rem] flex-1">
          <input className="field font-mono text-[13px]" dir="ltr" value={range} onChange={(e) => setRange(e.target.value)} spellCheck={false} placeholder="^1.2.3" />
        </Field>
        <Check label={t.includePre} v={pre} set={setPre} />
      </div>
      {!r && range.trim() && <ErrorText msg={t.badRange} />}
      {r && (
        <div className="rounded-xl border border-border bg-surface-section p-3">
          <span className="text-xs text-text-tertiary">{t.means}</span>
          <p className="break-all font-mono text-[13px] text-text-primary" dir="ltr">{rangeToString(r)}</p>
        </div>
      )}
      <Stats>
        <Stat label={t.matching} value={`${ok.length} / ${rows.length}`} />
        <Stat label={t.maxSat} value={<span className="font-mono text-base">{max?.s ?? "-"}</span>} />
        <Stat label={t.minSat} value={<span className="font-mono text-base">{min?.s ?? "-"}</span>} />
      </Stats>
      <div className="grid gap-4 lg:grid-cols-2">
        <Field label={t.versions} htmlFor="sv-rl">
          <textarea id="sv-rl" className="code-field min-h-56" dir="ltr" value={list} onChange={(e) => setList(e.target.value)} spellCheck={false} />
        </Field>
        <div className="min-w-0">
          <span className="label">{t.result}</span>
          <Table
            className="max-h-72"
            head={[t.version, t.result]}
            rows={rows.map((x) => [
              <span key="v" dir="ltr" className="font-mono">{x.s}</span>,
              !x.v ? <Badge key="b" variant="warning">{t.invalid}</Badge> : r && satisfies(x.v, r, pre) ? <Badge key="b" variant="success">{t.yes}</Badge> : <Badge key="b">{t.no}</Badge>,
            ])}
          />
        </div>
      </div>
      <span className="sr-only">{c.output}</span>
    </div>
  );
}

export default function SemverCalculator({ t, c }: ToolProps) {
  const [tab, setTab] = useState("compare");
  return (
    <div className="space-y-4">
      <div className="panel space-y-4">
        <Tabs activeTab={tab} onChange={setTab} tabs={[{ id: "compare", label: t.tabCompare }, { id: "bump", label: t.tabBump }, { id: "range", label: t.tabRange }]} />
        {tab === "compare" && <Compare t={t} c={c} />}
        {tab === "bump" && <Bump t={t} c={c} />}
        {tab === "range" && <RangeCheck t={t} c={c} />}
      </div>
    </div>
  );
}
