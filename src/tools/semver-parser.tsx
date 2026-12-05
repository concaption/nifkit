"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Check, ErrorText, Field, Output, Stat, Stats, type ToolProps } from "./kit";
import { Table } from "./_developer-2/ui";
import { coerce, format, parse, whyInvalid } from "./_developer-2/semver";

export default function SemverParser({ t, c }: ToolProps) {
  const [v, setV] = useState("v2.13.0-rc.4+build.20261203.sha.5114f85");
  const [loose, setLoose] = useState(true);
  const [list, setList] = useState("1.0.0\nv3.2.1\n1.2\n01.2.3\n4.0.0-alpha.01\n2.1.0-beta+exp.sha.5114f85\nrelease-7.4.12");
  const p = parse(v, loose);
  const json = p ? JSON.stringify({ version: format(p), major: p.major, minor: p.minor, patch: p.patch, prerelease: p.pre, build: p.build, stable: !p.pre.length && p.major > 0 }, null, 2) : "";
  const co = !p && v.trim() ? coerce(v) : null;
  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <Field label={t.version} htmlFor="spv">
          <input id="spv" className="field font-mono text-[15px]" dir="ltr" value={v} onChange={(e) => setV(e.target.value)} spellCheck={false} placeholder="1.2.3-beta.1+build.5" />
        </Field>
        <Check label={t.loose} v={loose} set={setLoose} />
        {!p && v.trim() && <ErrorText msg={t[`e_${whyInvalid(v)}`] ?? t.e_chars} />}
        {co && <p className="text-xs text-text-tertiary" dir="ltr">{t.coerced}: <span className="font-mono">{format(co)}</span></p>}
      </div>
      {p && (
        <>
          <Stats className="lg:grid-cols-5">
            <Stat label={t.major} value={p.major} />
            <Stat label={t.minor} value={p.minor} />
            <Stat label={t.patch} value={p.patch} />
            <Stat label={t.pre} value={<span className="break-all font-mono text-base">{p.pre.join(".") || "-"}</span>} />
            <Stat label={t.build} value={<span className="break-all font-mono text-base">{p.build.join(".") || "-"}</span>} />
          </Stats>
          <div className="flex flex-wrap gap-2">
            {p.pre.length ? <Badge variant="warning">{t.prerelease}</Badge> : <Badge variant="success">{t.release}</Badge>}
            {p.major === 0 && <Badge variant="info">{t.initial}</Badge>}
            {p.build.length > 0 && <Badge>{t.hasBuild}</Badge>}
          </div>
          {p.pre.length > 0 && (
            <Table head={["#", t.identifier, t.kind]} rows={p.pre.map((x, i) => [i + 1, <span key="x" className="font-mono">{String(x)}</span>, typeof x === "number" ? t.numeric : t.alnum])} />
          )}
          <Output value={json} c={c} label="JSON" rows={9} />
        </>
      )}
      <div className="panel space-y-3">
        <Field label={t.check} htmlFor="spv-list">
          <textarea id="spv-list" className="code-field min-h-40" dir="ltr" value={list} onChange={(e) => setList(e.target.value)} spellCheck={false} />
        </Field>
        <Table
          head={[t.input, t.valid, t.major, t.minor, t.patch, t.pre, t.build]}
          rows={list
            .split(/\r?\n/)
            .map((s) => s.trim())
            .filter(Boolean)
            .map((s) => {
              const x = parse(s, loose);
              return x
                ? [<span key="s" dir="ltr" className="font-mono">{s}</span>, <Badge key="b" variant="success">{t.yes}</Badge>, x.major, x.minor, x.patch, <span key="p" className="font-mono">{x.pre.join(".")}</span>, <span key="d" className="font-mono">{x.build.join(".")}</span>]
                : [<span key="s" dir="ltr" className="font-mono">{s}</span>, <Badge key="b" variant="error">{t.no}</Badge>, <span key="w" className="text-xs text-text-tertiary">{t[`e_${whyInvalid(s)}`] ?? t.e_chars}</span>, "", "", "", ""];
            })}
        />
      </div>
    </div>
  );
}
