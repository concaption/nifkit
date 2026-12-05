"use client";
// Kubernetes helpers for the devops pack: YAML output and the shared name/namespace/labels form.
import yaml from "js-yaml";
import { useState } from "react";
import { Check, type Common } from "../kit";
import { Grid, KVRows, Section, Txt, isDnsLabel, kvObj, type KV } from "./ui";

/** Dump one or more manifests as YAML, documents separated by ---. */
export function toYaml(...docs: unknown[]) {
  return docs
    .filter(Boolean)
    .map((d) => yaml.dump(d, { lineWidth: -1, noRefs: true, quotingType: '"', sortKeys: false }))
    .join("---\n");
}

/** Remove undefined, empty strings, empty arrays and empty objects (recursively). */
export function prune<T>(v: T): T {
  if (Array.isArray(v)) return v.map(prune).filter((x) => !isEmpty(x)) as T;
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      const p = prune(x);
      if (!isEmpty(p)) o[k] = p;
    }
    return o as T;
  }
  return v;
}
function isEmpty(x: unknown) {
  return x === undefined || x === null || x === "" || (Array.isArray(x) && !x.length) || (typeof x === "object" && x !== null && !Array.isArray(x) && !Object.keys(x).length);
}

export type Meta = { name: string; namespace: string; labels: KV[]; annotations: KV[] };
export const metaStart = (name: string, app = name): Meta => ({ name, namespace: "default", labels: [{ k: "app.kubernetes.io/name", v: app }], annotations: [] });

export function metaObj(m: Meta) {
  return prune({ name: m.name.trim(), namespace: m.namespace.trim(), labels: kvObj(m.labels), annotations: kvObj(m.annotations) });
}

/** Problems with a metadata block, as string keys for t. */
export function metaIssues(m: Meta): string[] {
  const w: string[] = [];
  if (!m.name.trim()) w.push("k8sNoName");
  else if (!/^[a-z0-9]([-a-z0-9.]*[a-z0-9])?$/.test(m.name.trim())) w.push("k8sBadName");
  if (m.namespace.trim() && !isDnsLabel(m.namespace.trim())) w.push("k8sBadNs");
  return w;
}

/** Name, namespace, labels and (optionally) annotations. Labels shared with t keys: name, namespace, labels, annotations, addLabel, key, value. */
export function MetaForm({ m, set, t, c, title, annotations = true }: { m: Meta; set: (m: Meta) => void; t: Record<string, string>; c: Common; title?: string; annotations?: boolean }) {
  const [showAnn, setShowAnn] = useState(m.annotations.length > 0);
  return (
    <Section title={title ?? t.metadata}>
      <Grid>
        <Txt label={t.name} value={m.name} set={(name) => set({ ...m, name })} placeholder="my-app" />
        <Txt label={t.namespace} value={m.namespace} set={(namespace) => set({ ...m, namespace })} placeholder="default" />
      </Grid>
      <div>
        <span className="label">{t.labels}</span>
        <KVRows items={m.labels} set={(labels) => set({ ...m, labels })} c={c} addLabel={t.addLabel} keyLabel={t.key} valueLabel={t.value} />
      </div>
      {annotations && (
        <>
          <Check label={t.annotations} v={showAnn} set={setShowAnn} />
          {showAnn && <KVRows items={m.annotations} set={(a) => set({ ...m, annotations: a })} c={c} addLabel={t.addLabel} keyLabel={t.key} valueLabel={t.value} />}
        </>
      )}
    </Section>
  );
}

/** Strings every Kubernetes tool needs (merged into each tool's t in en.json). */
export const K8S_KEYS = ["metadata", "name", "namespace", "labels", "annotations", "addLabel", "key", "value", "w_k8sNoName", "w_k8sBadName", "w_k8sBadNs"];

/** Base64 of a UTF-8 string. */
export function b64(s: string) {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export function b64bytes(bytes: Uint8Array) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
/** Decode Base64 to UTF-8 (throws on bad input). */
export function unb64(s: string) {
  const bin = atob(s.replace(/\s+/g, ""));
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}
