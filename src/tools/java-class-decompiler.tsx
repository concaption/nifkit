"use client";
import { useMemo, useState } from "react";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Tabs } from "@/components/ui/Tabs";
import { DownloadButton, ErrorText, FileDrop, Panel, Stat, Stats, baseName, fmt, formatBytes, type ToolProps } from "./kit";
import { TAGS, classFlags, cpString, declaration, fieldType, listing, memberFlags, memberTags, methodSig, parseClass, type ClassFile } from "./_files-2/classfile";
import { FileLine, KV, TableBox, td, th } from "./_files-2/ui";

export default function JavaClassDecompiler({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [cf, setCf] = useState<ClassFile | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState("outline");
  const [method, setMethod] = useState("all");
  const [q, setQ] = useState("");

  async function open(f: File) {
    setFile(f);
    setErr(null);
    setCf(null);
    try {
      setCf(parseClass(new Uint8Array(await f.arrayBuffer())));
      setMethod("all");
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setErr(m === "not-class" ? t.notClass : fmt(t.parseError, { msg: m }));
    }
  }

  const code = useMemo(() => {
    if (!cf) return "";
    const ms = cf.methods.map((m, i) => ({ m, i })).filter(({ i }) => method === "all" || String(i) === method);
    return ms.map(({ m }) => `${memberFlags(m.access, true)} ${m.name}${m.desc}\n${m.code ? listing(cf, m) : `// ${t.noCode}`}`).join("\n\n");
  }, [cf, method, t.noCode]);

  const cpRows = useMemo(() => {
    if (!cf) return [];
    const needle = q.trim().toLowerCase();
    const rows: [number, string, string][] = [];
    cf.cp.forEach((e, i) => {
      if (!e) return;
      const v = cpString(cf.cp, i);
      if (!needle || v.toLowerCase().includes(needle) || TAGS[e.tag].toLowerCase().includes(needle)) rows.push([i, TAGS[e.tag], v]);
    });
    return rows;
  }, [cf, q]);

  const full = cf ? `${declaration(cf)}\n\n/* ${t.bytecode} */\n\n${cf.methods.map((m) => `${m.name}${m.desc}\n${m.code ? listing(cf, m) : `// ${t.noCode}`}`).join("\n\n")}` : "";

  return (
    <div className="space-y-4">
      <FileDrop c={c} accept=".class,application/java-vm,application/x-java-class" compact={!!file} onFiles={(f) => open(f[0])} hint={t.dropHint} />
      {file && <FileLine name={file.name} size={formatBytes(file.size)} />}
      <ErrorText msg={err} />
      {cf && (
        <>
          <Stats>
            <Stat label={t.target} value={cf.java} hint={`${t.classVersion} ${cf.major}.${cf.minor}`} />
            <Stat label={t.fields} value={cf.fields.length} />
            <Stat label={t.methods} value={cf.methods.length} />
            <Stat label={t.constants} value={cf.cp.filter(Boolean).length} />
          </Stats>
          <Panel>
            <KV
              rows={[
                [t.className, <code key="n" dir="ltr" className="font-mono text-[13px]">{cf.name.replace(/\//g, ".")}</code>],
                [t.kind, classFlags(cf.access)],
                [t.superclass, <code key="s" dir="ltr" className="font-mono text-[13px]">{cf.superName?.replace(/\//g, ".") ?? "-"}</code>],
                [t.interfaces, cf.interfaces.length ? <code key="i" dir="ltr" className="font-mono text-[13px]">{cf.interfaces.map((x) => x.replace(/\//g, ".")).join(", ")}</code> : "-"],
                [t.sourceFile, cf.sourceFile ?? "-"],
                ...(cf.signature ? [[t.generic, <code key="g" dir="ltr" className="break-all font-mono text-[13px]">{cf.signature}</code>] as [string, React.ReactNode]] : []),
                ...(cf.inner.length ? [[t.innerClasses, cf.inner.map((x) => x.inner.split("/").pop()).join(", ")] as [string, React.ReactNode]] : []),
                [t.attributes, cf.attrs.map((a) => a.name).join(", ") || "-"],
              ]}
            />
          </Panel>
          <p className="text-xs text-text-tertiary">{t.honest}</p>
          <Tabs
            activeTab={tab}
            onChange={setTab}
            tabs={[
              { id: "outline", label: t.outline },
              { id: "members", label: t.members, count: cf.fields.length + cf.methods.length },
              { id: "code", label: t.bytecode },
              { id: "cp", label: t.constantPool, count: cf.cp.filter(Boolean).length },
            ]}
          />
          {tab === "outline" && (
            <pre className="max-h-[600px] overflow-auto rounded-xl border border-border bg-surface-section p-3 font-mono text-[13px] leading-5 text-text-primary" dir="ltr">
              {declaration(cf)}
            </pre>
          )}
          {tab === "members" && (
            <TableBox>
              <thead>
                <tr>
                  <th className={th}>{t.kindCol}</th>
                  <th className={th}>{t.modifiers}</th>
                  <th className={th}>{t.name}</th>
                  <th className={th}>{t.type}</th>
                  <th className={th}>{t.descriptor}</th>
                </tr>
              </thead>
              <tbody>
                {cf.fields.map((f, i) => (
                  <tr key={"f" + i}>
                    <td className={td}>{t.field}</td>
                    <td className={`${td} text-text-secondary`}>{[memberFlags(f.access, false), ...memberTags(f.access, false)].filter(Boolean).join(" ")}</td>
                    <td className={`${td} font-mono text-[13px]`} dir="ltr">{f.name}</td>
                    <td className={`${td} font-mono text-[13px]`} dir="ltr">{fieldType(f.desc)}</td>
                    <td className={`${td} break-all font-mono text-xs text-text-tertiary`} dir="ltr">{f.signature ?? f.desc}</td>
                  </tr>
                ))}
                {cf.methods.map((m, i) => {
                  const s = methodSig(m.desc);
                  return (
                    <tr key={"m" + i}>
                      <td className={td}>{t.method}</td>
                      <td className={`${td} text-text-secondary`}>{[memberFlags(m.access, true), ...memberTags(m.access, true)].filter(Boolean).join(" ")}</td>
                      <td className={`${td} font-mono text-[13px]`} dir="ltr">{m.name}</td>
                      <td className={`${td} font-mono text-[13px]`} dir="ltr">{`(${s.params.join(", ")}) → ${s.ret}`}</td>
                      <td className={`${td} break-all font-mono text-xs text-text-tertiary`} dir="ltr">{m.signature ?? m.desc}{m.code ? ` · ${m.code.code.length} B` : ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </TableBox>
          )}
          {tab === "code" && (
            <div className="space-y-3">
              <Select label={t.method} value={method} onChange={setMethod} searchable options={[{ value: "all", label: t.allMethods }, ...cf.methods.map((m, i) => ({ value: String(i), label: `${m.name}${m.desc}` }))]} containerClassName="max-w-xl" />
              <pre className="max-h-[640px] overflow-auto rounded-xl border border-border bg-surface-section p-3 font-mono text-[12.5px] leading-5 text-text-primary" dir="ltr">
                {code}
              </pre>
            </div>
          )}
          {tab === "cp" && (
            <div className="space-y-3">
              <SearchInput value={q} onChange={setQ} placeholder={t.searchCp} ariaLabel={t.searchCp} />
              <TableBox>
                <thead>
                  <tr>
                    <th className={th}>#</th>
                    <th className={th}>{t.tag}</th>
                    <th className={th}>{t.value}</th>
                  </tr>
                </thead>
                <tbody>
                  {cpRows.map(([i, tag, v]) => (
                    <tr key={i}>
                      <td className={`${td} tabular-nums text-text-tertiary`}>{i}</td>
                      <td className={`${td} text-text-secondary`}>{tag}</td>
                      <td className={`${td} break-all font-mono text-[13px]`} dir="ltr">{v}</td>
                    </tr>
                  ))}
                </tbody>
              </TableBox>
            </div>
          )}
          <div className="flex justify-end">
            <DownloadButton data={full} filename={`${baseName(file!.name)}.javap.txt`} c={c} label={t.downloadListing} />
          </div>
        </>
      )}
    </div>
  );
}
