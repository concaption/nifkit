"use client";
import { useMemo, useState } from "react";
import { X } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { Check, FileDrop, Output, Segmented, fmt, formatBytes, type ToolProps } from "./kit";
import { MetaForm, b64bytes, metaIssues, metaObj, metaStart, toYaml, type Meta } from "./_devops/k8s";
import { parseEnv } from "./_devops/env";
import { CodeOut, GenLayout, Section, Txt } from "./_devops/ui";

type FileItem = { name: string; size: number; text?: string; bin?: string };

const SAMPLE = `# App settings
APP_ENV=production
LOG_LEVEL=info
PORT=8080
FEATURE_FLAGS="search,checkout"
`;

const KEY_RE = /^[-._a-zA-Z0-9]+$/;

export default function KubernetesConfigmapGenerator({ t, c }: ToolProps) {
  const [meta, setMeta] = useState<Meta>(() => metaStart("app-config", "app"));
  const [env, setEnv] = useState(SAMPLE);
  const [mode, setMode] = useState<"keys" | "file">("keys");
  const [fileKey, setFileKey] = useState(".env");
  const [files, setFiles] = useState<FileItem[]>([]);
  const [immutable, setImmutable] = useState(false);

  async function addFiles(list: File[]) {
    const read = await Promise.all(
      list.map(async (f): Promise<FileItem> => {
        const bytes = new Uint8Array(await f.arrayBuffer());
        try {
          return { name: f.name, size: f.size, text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
        } catch {
          return { name: f.name, size: f.size, bin: b64bytes(bytes) };
        }
      }),
    );
    setFiles((cur) => [...cur.filter((x) => !read.some((r) => r.name === x.name)), ...read]);
  }

  const out = useMemo(() => {
    const warn = metaIssues(meta);
    const data: Record<string, string> = {};
    const binaryData: Record<string, string> = {};
    const parsed = parseEnv(env);
    if (parsed.errors.length) warn.push(fmt(t.w_parse, { lines: parsed.errors.map((e) => e.line).join(", ") }));
    if (parsed.duplicates.length) warn.push(fmt(t.w_dupe, { keys: parsed.duplicates.join(", ") }));
    if (env.trim()) {
      if (mode === "keys") for (const e of parsed.entries) data[e.key] = e.value;
      else data[fileKey.trim() || ".env"] = env.replace(/\r\n?/g, "\n").replace(/\n*$/, "\n");
    }
    for (const f of files) {
      if (f.text !== undefined) data[f.name] = f.text;
      else binaryData[f.name] = f.bin!;
    }
    const keys = [...Object.keys(data), ...Object.keys(binaryData)];
    const bad = keys.filter((k) => !KEY_RE.test(k));
    if (bad.length) warn.push(fmt(t.w_badKey, { keys: bad.join(", ") }));
    const size = new TextEncoder().encode(JSON.stringify(data) + JSON.stringify(binaryData)).length;
    if (size > 1024 * 1024) warn.push(t.w_size);
    if (!keys.length) warn.push(t.w_empty);
    const doc: Record<string, unknown> = { apiVersion: "v1", kind: "ConfigMap", metadata: metaObj(meta) };
    if (immutable) doc.immutable = true;
    if (Object.keys(data).length) doc.data = data;
    if (Object.keys(binaryData).length) doc.binaryData = binaryData;
    const ns = meta.namespace.trim() && meta.namespace.trim() !== "default" ? ` -n ${meta.namespace.trim()}` : "";
    const fromEnv = env.trim() ? (mode === "keys" ? ` --from-env-file=.env` : ` --from-file=${fileKey.trim() || ".env"}=.env`) : "";
    const cmd = `kubectl create configmap ${meta.name.trim() || "app-config"}${ns}${fromEnv}${files.map((f) => ` --from-file=${f.name.includes(" ") ? JSON.stringify(f.name) : f.name}`).join("")} --dry-run=client -o yaml`;
    return { yaml: toYaml(doc), warn: warn.map((w) => t[`w_${w}`] ?? w), keys: keys.length, size, cmd };
  }, [meta, env, mode, fileKey, files, immutable, t]);

  return (
    <GenLayout
      form={
        <>
          <MetaForm m={meta} set={setMeta} t={t} c={c} />
          <Section title={t.envTitle}>
            <Segmented label={t.mode} showLabel value={mode} onChange={setMode} options={[{ value: "keys", label: t.modeKeys }, { value: "file", label: t.modeFile }]} />
            {mode === "file" && <Txt label={t.fileKey} value={fileKey} set={setFileKey} />}
            <textarea aria-label={t.envTitle} className="code-field min-h-48" dir="ltr" value={env} onChange={(e) => setEnv(e.target.value)} placeholder="KEY=value" spellCheck={false} />
          </Section>
          <Section title={t.filesTitle}>
            <FileDrop multiple compact onFiles={addFiles} c={c} hint={t.filesHint} />
            {files.length > 0 && (
              <ul className="space-y-1.5">
                {files.map((f) => (
                  <li key={f.name} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-section px-3 py-1.5 text-sm">
                    <span className="min-w-0 truncate font-mono text-[13px]" dir="ltr">
                      {f.name}
                    </span>
                    <span className="flex shrink-0 items-center gap-2 text-xs text-text-tertiary">
                      {formatBytes(f.size)} {f.bin !== undefined && <span className="text-semantic-warning">binaryData</span>}
                      <IconButton size="sm" label={c.remove} onClick={() => setFiles((x) => x.filter((y) => y.name !== f.name))}>
                        <X aria-hidden="true" />
                      </IconButton>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section>
            <Check label={t.immutable} v={immutable} set={setImmutable} />
          </Section>
        </>
      }
      code={
        <>
          <CodeOut value={out.yaml} c={c} label="configmap.yaml" filename={`${meta.name || "configmap"}.yaml`} rows={24} warnings={out.warn} note={fmt(t.stats, { keys: out.keys, size: formatBytes(out.size) })} />
          <Output value={out.cmd} c={c} label={t.kubectl} rows={3} />
        </>
      }
    />
  );
}
