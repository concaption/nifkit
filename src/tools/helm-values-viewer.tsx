"use client";
import yaml from "js-yaml";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { Check, ErrorText, FileDrop, Output, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Rows, Section } from "./_devops/ui";

type Layer = { name: string; text: string };
type Obj = Record<string, unknown>;
type Change = { path: string; kind: "override" | "add" | "remove"; layer: number; from: number; old?: unknown; value?: unknown };
type Line = { text: string; layer: number; changed: boolean };

const SAMPLE: Layer[] = [
  {
    name: "values.yaml",
    text: `replicaCount: 1
image:
  repository: ghcr.io/acme/web
  tag: "1.4.0"
  pullPolicy: IfNotPresent
service:
  type: ClusterIP
  port: 80
ingress:
  enabled: false
  hosts:
    - host: chart-example.local
resources:
  requests:
    cpu: 100m
    memory: 128Mi
debug: true
`,
  },
  {
    name: "values-prod.yaml",
    text: `replicaCount: 3
image:
  tag: "1.5.2"
ingress:
  enabled: true
  className: nginx
  hosts:
    - host: app.example.com
resources:
  limits:
    memory: 512Mi
debug: null
`,
  },
];

const isMap = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date);
const key = (k: string) => (/^[A-Za-z0-9_.\-/]+$/.test(k) && !/^(true|false|null|yes|no|on|off|~|-?\d[\d.e+-]*)$/i.test(k) ? k : JSON.stringify(k));
const join = (p: string, k: string) => (p ? `${p}.${k}` : k);
const show = (v: unknown) => (v === undefined ? "" : JSON.stringify(v)?.slice(0, 80) ?? "");

/** Helm-style coalesce: maps merge recursively, everything else (lists included) replaces, null deletes. */
function merge(layers: Obj[]) {
  const acc: Obj = {};
  const src = new Map<string, number>();
  const changes: Change[] = [];
  const clearUnder = (p: string) => {
    for (const k of [...src.keys()]) if (k === p || k.startsWith(p + ".")) src.delete(k);
  };
  const walk = (dst: Obj, add: Obj, path: string, li: number) => {
    for (const [k, v] of Object.entries(add)) {
      const p = join(path, k);
      const has = Object.prototype.hasOwnProperty.call(dst, k);
      if (v === null) {
        if (has) {
          changes.push({ path: p, kind: "remove", layer: li, from: src.get(p) ?? 0, old: dst[k] });
          delete dst[k];
          clearUnder(p);
        }
        continue;
      }
      if (isMap(v) && has && isMap(dst[k])) {
        walk(dst[k] as Obj, v, p, li);
        continue;
      }
      if (li > 0) changes.push(has ? { path: p, kind: "override", layer: li, from: src.get(p) ?? 0, old: dst[k], value: v } : { path: p, kind: "add", layer: li, from: -1, value: v });
      dst[k] = structuredClone(v);
      clearUnder(p);
      src.set(p, li);
    }
  };
  layers.forEach((l, i) => walk(acc, l, "", i));
  return { merged: acc, src, changes };
}

/** YAML lines annotated with the layer that set each value. */
function annotate(obj: Obj, src: Map<string, number>, changed: Set<string>): Line[] {
  const out: Line[] = [];
  const origin = (p: string, inherited: number) => (src.has(p) ? src.get(p)! : inherited);
  const scalar = (v: unknown) => yaml.dump(v, { lineWidth: -1 }).replace(/\n$/, "");
  const emit = (o: Obj, indent: string, path: string, inherited: number, inheritedChanged: boolean) => {
    for (const [k, v] of Object.entries(o)) {
      const p = join(path, k);
      const li = origin(p, inherited);
      const ch = inheritedChanged || changed.has(p);
      if (isMap(v) && Object.keys(v).length) {
        out.push({ text: `${indent}${key(k)}:`, layer: li, changed: ch });
        emit(v, indent + "  ", p, li, ch);
      } else if (Array.isArray(v) && v.length) {
        out.push({ text: `${indent}${key(k)}:`, layer: li, changed: ch });
        for (const ln of yaml.dump(v, { lineWidth: -1 }).replace(/\n$/, "").split("\n")) out.push({ text: indent + "  " + ln, layer: li, changed: ch });
      } else {
        const s = scalar(v).split("\n");
        out.push({ text: `${indent}${key(k)}: ${s[0]}`, layer: li, changed: ch });
        for (const ln of s.slice(1)) out.push({ text: indent + ln, layer: li, changed: ch });
      }
    }
  };
  emit(obj, "", "", 0, false);
  return out;
}

export default function HelmValuesViewer({ t, c }: ToolProps) {
  const [layers, setLayers] = useState<Layer[]>(SAMPLE);
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [notes, setNotes] = useState(false);

  const res = useMemo(() => {
    const errs: string[] = [];
    const objs = layers.map((l, i) => {
      try {
        const v = l.text.trim() ? yaml.load(l.text) : {};
        if (v === undefined || v === null) return {};
        if (!isMap(v)) {
          errs.push(fmt(t.notMap, { name: l.name || `#${i + 1}` }));
          return {};
        }
        return v;
      } catch (e) {
        errs.push(`${l.name || `#${i + 1}`}: ${(e as Error).message.split("\n")[0]}`);
        return {};
      }
    });
    const { merged, src, changes } = merge(objs);
    const changed = new Set(changes.filter((x) => x.kind !== "remove").map((x) => x.path));
    const lines = annotate(merged, src, changed);
    const plain = Object.keys(merged).length ? yaml.dump(merged, { lineWidth: -1, noRefs: true }) : "";
    const commented = lines.map((l) => (l.layer > 0 && l.changed && !/^\s*-/.test(l.text) ? `${l.text}  # ${layers[l.layer]?.name || `#${l.layer + 1}`}` : l.text)).join("\n") + "\n";
    return { errs, lines, changes, plain, commented };
  }, [layers, t.notMap]);

  async function addFiles(files: File[]) {
    const read = await Promise.all(files.map(async (f) => ({ name: f.name, text: await f.text() })));
    setLayers((cur) => [...cur.filter((l) => l.text.trim()), ...read]);
  }

  const counts = { override: 0, add: 0, remove: 0 };
  for (const ch of res.changes) counts[ch.kind]++;
  const shown = onlyChanged ? res.lines.filter((l) => l.changed) : res.lines;
  const output = notes ? res.commented : res.plain;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <div className="min-w-0 space-y-4">
          <Section title={t.layers}>
            <p className="text-xs text-text-tertiary">{t.layersHint}</p>
            <Rows
              items={layers}
              set={setLayers}
              make={() => ({ name: `values-${layers.length + 1}.yaml`, text: "" })}
              addLabel={t.addLayer}
              c={c}
              reorder
              min={1}
              render={(l, u, i) => (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-brand-primary-light text-xs font-semibold text-brand-primary">{i + 1}</span>
                    <input aria-label={t.layerName} className="field h-8 font-mono text-[13px]" dir="ltr" value={l.name} onChange={(e) => u({ name: e.target.value })} />
                  </div>
                  <textarea aria-label={fmt(t.layerText, { name: l.name })} className="code-field min-h-40" dir="ltr" value={l.text} onChange={(e) => u({ text: e.target.value })} spellCheck={false} placeholder="key: value" />
                </div>
              )}
            />
          </Section>
          <FileDrop multiple compact accept=".yaml,.yml" onFiles={addFiles} c={c} hint={t.dropHint} />
        </div>
        <div className="min-w-0 space-y-3 lg:sticky lg:top-20">
          {res.errs.map((e) => (
            <ErrorText key={e} msg={e} />
          ))}
          <Stats>
            <Stat label={t.overridden} value={counts.override} />
            <Stat label={t.added} value={counts.add} />
            <Stat label={t.removed} value={counts.remove} />
          </Stats>
          <div className="panel space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-text-primary">{t.merged}</span>
              <Check label={t.onlyChanged} v={onlyChanged} set={setOnlyChanged} />
            </div>
            <div className="max-h-[28rem] overflow-auto rounded-xl border border-border bg-surface-section py-2 font-mono text-[13px] leading-5" dir="ltr">
              {shown.map((l, i) => (
                <div key={i} className={cn("flex gap-3 whitespace-pre px-3", l.changed && "bg-brand-primary-light")}>
                  <span className="min-w-0 flex-1 text-text-primary">{l.text}</span>
                  {l.changed && l.layer > 0 && <span className="shrink-0 text-xs text-brand-primary">{layers[l.layer]?.name}</span>}
                </div>
              ))}
              {!shown.length && <p className="px-3 text-text-tertiary">{t.empty}</p>}
            </div>
          </div>
        </div>
      </div>
      {res.changes.length > 0 && (
        <div className="panel overflow-auto">
          <span className="label">{t.changes}</span>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-text-tertiary">
                <th className="pb-2 text-start font-medium">{t.path}</th>
                <th className="pb-2 text-start font-medium">{t.change}</th>
                <th className="pb-2 text-start font-medium">{t.before}</th>
                <th className="pb-2 text-start font-medium">{t.after}</th>
                <th className="pb-2 text-start font-medium">{t.by}</th>
              </tr>
            </thead>
            <tbody>
              {res.changes.map((ch, i) => (
                <tr key={i} className="border-t border-border align-top">
                  <td className="py-1.5 pe-3 font-mono text-[13px]" dir="ltr">
                    {ch.path}
                  </td>
                  <td className={cn("py-1.5 pe-3 text-xs", ch.kind === "remove" ? "text-semantic-error" : ch.kind === "add" ? "text-semantic-success" : "text-semantic-warning")}>{t[`k_${ch.kind}`]}</td>
                  <td className="max-w-[16rem] break-all py-1.5 pe-3 font-mono text-[12px] text-text-secondary" dir="ltr">
                    {ch.kind !== "add" ? show(ch.old) : ""}
                  </td>
                  <td className="max-w-[16rem] break-all py-1.5 pe-3 font-mono text-[12px] text-text-primary" dir="ltr">
                    {ch.kind !== "remove" ? show(ch.value) : ""}
                  </td>
                  <td className="py-1.5 font-mono text-[12px] text-text-secondary" dir="ltr">
                    {layers[ch.layer]?.name}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="space-y-2">
        <Check label={t.notes} v={notes} set={setNotes} />
        <Output value={output} c={c} label={t.mergedFile} filename="values.merged.yaml" rows={14} />
        <p className="text-xs text-text-tertiary">{t.note}</p>
      </div>
    </div>
  );
}
