"use client";
import { useMemo, useState } from "react";
import type JSZip from "jszip";
import { Badge } from "@/components/ui/Badge";
import { SearchInput } from "@/components/ui/SearchInput";
import { Tabs } from "@/components/ui/Tabs";
import { Button } from "@/components/ui/Button";
import { DataTable, DownloadButton, EmptyState, ErrorText, FileDrop, Panel, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { declaration, javaVersion, parseClass } from "./_files-2/classfile";
import { FileLine, KV, Progress } from "./_files-2/ui";

type Ent = { path: string; size: number; obj: JSZip.JSZipObject };
type Dep = { group: string; artifact: string; version: string; scope: string; source: string };
type Info = {
  entries: Ent[];
  manifest: Record<string, string>;
  manifestRaw: string;
  classes: Ent[];
  packages: { name: string; count: number; size: number }[];
  versions: Map<number, number>;
  deps: Dep[];
  services: { iface: string; impls: string[] }[];
  signed: string[];
  kind: string;
};

/** MANIFEST.MF: 72-byte lines with continuation lines starting with a space. */
function parseManifest(text: string) {
  const out: Record<string, string> = {};
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n /g, "").split("\n");
  for (const l of lines) {
    const i = l.indexOf(":");
    if (i > 0 && !(l.trim() === "")) {
      const k = l.slice(0, i).trim();
      if (!(k in out)) out[k] = l.slice(i + 1).trim();
    }
    if (l.trim() === "" && Object.keys(out).length) break; // main section only
  }
  return out;
}

function pomDeps(xml: string, source: string): Dep[] {
  const out: Dep[] = [];
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const props: Record<string, string> = {};
  doc.querySelectorAll("project > properties > *").forEach((p) => (props[p.tagName] = p.textContent?.trim() ?? ""));
  const pv = doc.querySelector("project > version")?.textContent?.trim() ?? doc.querySelector("project > parent > version")?.textContent?.trim();
  if (pv) props["project.version"] = pv;
  const sub = (s: string) => s.replace(/\$\{([^}]+)\}/g, (m, k) => props[k] ?? m);
  doc.querySelectorAll("project > dependencies > dependency").forEach((d) => {
    const g = (tag: string) => sub(d.querySelector(tag)?.textContent?.trim() ?? "");
    out.push({ group: g("groupId"), artifact: g("artifactId"), version: g("version"), scope: g("scope") || "compile", source });
  });
  return out;
}

export default function JarInspector({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [info, setInfo] = useState<Info | null>(null);
  const [pct, setPct] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState("manifest");
  const [q, setQ] = useState("");
  const [view, setView] = useState<{ path: string; text: string } | null>(null);

  async function open(f: File) {
    setFile(f);
    setInfo(null);
    setErr(null);
    setView(null);
    setPct(0);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = await JSZip.loadAsync(f);
      const entries: Ent[] = [];
      zip.forEach((path, obj) => {
        if (!obj.dir) entries.push({ path, size: (obj as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0, obj });
      });
      const manifestRaw = (await zip.file(/^META-INF\/MANIFEST\.MF$/i)[0]?.async("string")) ?? "";
      const manifest = parseManifest(manifestRaw);
      const classes = entries.filter((e) => e.path.endsWith(".class"));
      const pk = new Map<string, { count: number; size: number }>();
      for (const e of classes) {
        const name = e.path.replace(/^(BOOT-INF\/classes\/|WEB-INF\/classes\/|META-INF\/versions\/\d+\/)/, "");
        const p = name.includes("/") ? name.slice(0, name.lastIndexOf("/")).replace(/\//g, ".") : t.defaultPkg;
        const v = pk.get(p) ?? { count: 0, size: 0 };
        v.count++;
        v.size += e.size;
        pk.set(p, v);
      }
      // Class file versions: read the header of up to 3000 classes, yielding to keep the page responsive.
      const versions = new Map<number, number>();
      const sample = classes.slice(0, 3000);
      for (let i = 0; i < sample.length; i++) {
        const b = await sample[i].obj.async("uint8array");
        if (b.length > 8 && b[0] === 0xca && b[1] === 0xfe) {
          const major = (b[6] << 8) | b[7];
          versions.set(major, (versions.get(major) ?? 0) + 1);
        }
        if (i % 100 === 0) {
          setPct((i / sample.length) * 100);
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      const deps: Dep[] = [];
      for (const pom of zip.file(/^META-INF\/maven\/.+\/pom\.xml$/)) {
        try {
          deps.push(...pomDeps(await pom.async("string"), pom.name.split("/").slice(2, 4).join(":")));
        } catch {}
      }
      for (const e of entries)
        if (/^(BOOT-INF|WEB-INF)\/lib\/.+\.jar$/.test(e.path) || /^lib\/.+\.jar$/.test(e.path)) {
          const n = e.path.split("/").pop()!.replace(/\.jar$/, "");
          const m = /^(.+?)-(\d[\w.\-]*)$/.exec(n);
          deps.push({ group: "", artifact: m ? m[1] : n, version: m ? m[2] : "", scope: t.bundled, source: e.path.split("/")[0] });
        }
      if (manifest["Class-Path"]) for (const cp of manifest["Class-Path"].split(/\s+/).filter(Boolean)) deps.push({ group: "", artifact: cp, version: "", scope: "Class-Path", source: "MANIFEST.MF" });
      const services: Info["services"] = [];
      for (const s of zip.file(/^META-INF\/services\/[^/]+$/)) {
        const impls = (await s.async("string")).split(/\r?\n/).map((l) => l.replace(/#.*/, "").trim()).filter(Boolean);
        services.push({ iface: s.name.split("/").pop()!, impls });
      }
      const signed = entries.filter((e) => /^META-INF\/[^/]+\.(SF|RSA|DSA|EC)$/i.test(e.path)).map((e) => e.path);
      const kind = entries.some((e) => e.path.startsWith("BOOT-INF/")) ? "Spring Boot" : entries.some((e) => e.path.startsWith("WEB-INF/")) ? "WAR" : /\.ear$/i.test(f.name) ? "EAR" : manifest["Main-Class"] ? t.executable : t.library;
      setInfo({ entries, manifest, manifestRaw, classes, packages: [...pk].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.count - a.count), versions, deps, services, signed, kind });
    } catch (e) {
      setErr(fmt(t.readError, { msg: e instanceof Error ? e.message : String(e) }));
    } finally {
      setPct(null);
    }
  }

  async function showClass(e: Ent) {
    try {
      const cf = parseClass(await e.obj.async("uint8array"));
      setView({ path: e.path, text: `// ${cf.java}\n${declaration(cf)}` });
    } catch (er) {
      setView({ path: e.path, text: String(er) });
    }
  }
  async function showText(e: Ent) {
    setView({ path: e.path, text: (await e.obj.async("string")).slice(0, 200_000) });
  }

  const filtered = useMemo(() => {
    if (!info) return [];
    const n = q.trim().toLowerCase();
    return info.entries.filter((e) => !n || e.path.toLowerCase().includes(n));
  }, [info, q]);
  const total = info?.entries.reduce((a, e) => a + e.size, 0) ?? 0;
  const versions = info ? [...info.versions].sort((a, b) => b[0] - a[0]) : [];

  return (
    <div className="space-y-4">
      <FileDrop c={c} accept=".jar,.war,.ear,.aar,application/java-archive" compact={!!file} onFiles={(f) => open(f[0])} hint={t.dropHint} />
      {file && <FileLine name={file.name} size={formatBytes(file.size)} extra={info ? <Badge variant="brand">{info.kind}</Badge> : null} />}
      {pct !== null && <Progress value={pct} label={t.reading} />}
      <ErrorText msg={err} />
      {info && (
        <>
          <Stats>
            <Stat label={t.classes} value={info.classes.length.toLocaleString()} />
            <Stat label={t.packages} value={info.packages.length.toLocaleString()} />
            <Stat label={t.target} value={versions.length ? javaVersion(versions[0][0]) : "-"} hint={versions.length > 1 ? fmt(t.mixed, { n: versions.length }) : undefined} />
            <Stat label={t.unpacked} value={formatBytes(total)} hint={fmt(t.entries, { n: info.entries.length })} />
          </Stats>
          <Tabs
            activeTab={tab}
            onChange={setTab}
            tabs={[
              { id: "manifest", label: t.manifest },
              { id: "packages", label: t.packages, count: info.packages.length },
              { id: "deps", label: t.dependencies, count: info.deps.length },
              { id: "files", label: t.files, count: info.entries.length },
            ]}
          />
          {tab === "manifest" && (
            <div className="space-y-4">
              {Object.keys(info.manifest).length ? <KV rows={Object.entries(info.manifest).map(([k, v]) => [k, <span key={k} dir="ltr" className="break-all font-mono text-[13px]">{v}</span>])} /> : <p className="text-sm text-text-tertiary">{t.noManifest}</p>}
              <Panel className="space-y-2">
                <p className="text-sm font-semibold text-text-primary">{t.classVersions}</p>
                {versions.map(([major, n]) => (
                  <div key={major} className="flex items-center gap-3 text-sm">
                    <span className="w-24 shrink-0">{javaVersion(major)}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-section">
                      <div className="h-full rounded-full bg-brand-primary" style={{ width: `${(n / Math.max(1, Math.min(3000, info.classes.length))) * 100}%` }} />
                    </div>
                    <span className="w-16 text-end tabular-nums text-text-secondary">{n}</span>
                  </div>
                ))}
                {info.classes.length > 3000 && <p className="text-xs text-text-tertiary">{t.sampled}</p>}
              </Panel>
              {info.services.length > 0 && (
                <Panel className="space-y-2">
                  <p className="text-sm font-semibold text-text-primary">{t.services}</p>
                  {info.services.map((s) => (
                    <div key={s.iface} className="text-sm" dir="ltr">
                      <p className="font-mono text-[13px] text-text-primary">{s.iface}</p>
                      <p className="ps-4 font-mono text-xs text-text-tertiary">{s.impls.join(", ")}</p>
                    </div>
                  ))}
                </Panel>
              )}
              <p className="text-sm text-text-secondary">{info.signed.length ? fmt(t.signed, { files: info.signed.join(", ") }) : t.unsigned}</p>
              <DownloadButton data={info.manifestRaw} filename="MANIFEST.MF" c={c} />
            </div>
          )}
          {tab === "packages" && (
            <DataTable
              dense
              maxHeight="32.5rem"
              rows={info.packages}
              rowKey={(p) => p.name}
              columns={[
                { key: "name", header: t.package, mono: true, wrap: true, className: "break-all" },
                { key: "count", header: t.classes, numeric: true },
                { key: "size", header: t.size, numeric: true, render: (p) => formatBytes(p.size) },
              ]}
            />
          )}
          {tab === "deps" &&
            (info.deps.length ? (
              <DataTable
                dense
                maxHeight="32.5rem"
                rows={info.deps}
                columns={[
                  { key: "group", header: t.group, mono: true, className: "text-xs" },
                  { key: "artifact", header: t.artifact, mono: true },
                  { key: "version", header: t.version, mono: true, className: "text-xs" },
                  { key: "scope", header: t.scope, className: "text-text-secondary" },
                  { key: "source", header: t.from, mono: true, className: "text-xs text-text-tertiary" },
                ]}
              />
            ) : (
              <EmptyState compact title={t.noDeps} />
            ))}
          {tab === "files" && (
            <div className="space-y-3">
              <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} />
              <DataTable
                dense
                maxHeight="32.5rem"
                rows={filtered.slice(0, 3000)}
                rowKey={(e) => e.path}
                columns={[
                  { key: "path", header: t.path, mono: true, wrap: true, className: "break-all" },
                  { key: "size", header: t.size, numeric: true, render: (e) => formatBytes(e.size) },
                  {
                    key: "act",
                    header: <span className="sr-only">{t.view}</span>,
                    align: "end",
                    className: "py-1",
                    render: (e) =>
                      e.path.endsWith(".class") ? (
                        <Button size="sm" variant="ghost" onClick={() => showClass(e)}>{t.inspect}</Button>
                      ) : /\.(MF|properties|xml|txt|json|ya?ml|SF|factories|imports|conf|html?|md)$|services\//i.test(e.path) ? (
                        <Button size="sm" variant="ghost" onClick={() => showText(e)}>{t.view}</Button>
                      ) : null,
                  },
                ]}
              />
              {filtered.length > 3000 && <p className="text-xs text-text-tertiary">{fmt(t.moreRows, { n: filtered.length - 3000 })}</p>}
            </div>
          )}
          {view && (
            <Panel className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-sm" dir="ltr">{view.path}</span>
                <Button size="sm" variant="ghost" onClick={() => setView(null)}>{t.close}</Button>
              </div>
              <pre className="max-h-[480px] overflow-auto whitespace-pre-wrap rounded-lg bg-surface-section p-3 font-mono text-xs text-text-primary" dir="ltr">{view.text}</pre>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
