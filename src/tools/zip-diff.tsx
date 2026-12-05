"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Check, Controls, DownloadButton, ErrorText, FileDrop, Segmented, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { DiffView } from "./_text-2/DiffView";

type Entry = { path: string; size: number; hash: string; bytes: Uint8Array };
type Arch = { name: string; size: number; entries: Map<string, Entry> };
type Status = "add" | "del" | "chg" | "same";

const ACCEPT = ".zip,.jar,.war,.apk,.aab,.docx,.xlsx,.pptx,.odt,.ods,.epub,.xpi,.crx,.whl,.nupkg,.vsix,application/zip";

async function sha256(b: Uint8Array) {
  const d = await crypto.subtle.digest("SHA-256", b as BufferSource);
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, "0")).join("");
}
function isText(b: Uint8Array) {
  if (b.length > 2_000_000) return false;
  const n = Math.min(b.length, 8000);
  for (let i = 0; i < n; i++) if (b[i] === 0) return false;
  return true;
}

export default function ZipDiff({ t, c }: ToolProps) {
  const [A, setA] = useState<Arch | null>(null);
  const [B, setB] = useState<Arch | null>(null);
  const [busy, setBusy] = useState<"" | "a" | "b">("");
  const [progress, setProgress] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [stripRoot, setStripRoot] = useState(true);
  const [filter, setFilter] = useState<"changes" | "all">("changes");
  const [open, setOpen] = useState<string | null>(null);

  async function load(f: File, side: "a" | "b") {
    setErr(null);
    setBusy(side);
    setOpen(null);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = await JSZip.loadAsync(f);
      const files = Object.values(zip.files).filter((x) => !x.dir);
      const entries = new Map<string, Entry>();
      let i = 0;
      for (const zf of files) {
        const bytes = await zf.async("uint8array");
        entries.set(zf.name, { path: zf.name, size: bytes.length, hash: await sha256(bytes), bytes });
        if (++i % 20 === 0) {
          setProgress(fmt(t.hashing, { n: i, total: files.length }));
          await new Promise((r) => setTimeout(r));
        }
      }
      const arch = { name: f.name, size: f.size, entries };
      if (side === "a") setA(arch);
      else setB(arch);
    } catch (e) {
      setErr(fmt(t.readError, { name: f.name, msg: e instanceof Error ? e.message : String(e) }));
    } finally {
      setBusy("");
      setProgress("");
    }
  }

  const rows = useMemo(() => {
    if (!A || !B) return null;
    const root = (m: Map<string, Entry>) => {
      const tops = new Set([...m.keys()].map((p) => (p.includes("/") ? p.split("/")[0] + "/" : "")));
      return tops.size === 1 && [...tops][0] ? [...tops][0] : "";
    };
    const ra = stripRoot ? root(A.entries) : "",
      rb = stripRoot ? root(B.entries) : "";
    const ma = new Map([...A.entries.values()].map((e) => [e.path.slice(ra.length), e]));
    const mb = new Map([...B.entries.values()].map((e) => [e.path.slice(rb.length), e]));
    const out: { path: string; s: Status; a?: Entry; b?: Entry }[] = [];
    for (const [p, e] of ma) {
      const o = mb.get(p);
      out.push({ path: p, s: !o ? "del" : o.hash === e.hash ? "same" : "chg", a: e, b: o });
    }
    for (const [p, e] of mb) if (!ma.has(p)) out.push({ path: p, s: "add", b: e });
    const rank = { chg: 0, add: 1, del: 2, same: 3 };
    out.sort((x, y) => rank[x.s] - rank[y.s] || x.path.localeCompare(y.path));
    return out;
  }, [A, B, stripRoot]);
  const n = { add: 0, del: 0, chg: 0, same: 0 };
  rows?.forEach((r) => n[r.s]++);
  const shown = rows ? (filter === "all" ? rows : rows.filter((r) => r.s !== "same")) : [];
  const report = rows ? rows.filter((r) => r.s !== "same").map((r) => `${r.s === "add" ? "+" : r.s === "del" ? "-" : "~"} ${r.path}`).join("\n") : "";
  const openRow = rows?.find((r) => r.path === open);
  const dec = new TextDecoder();
  const label = { add: t.dvAdded, del: t.dvRemoved, chg: t.dvChanged, same: t.dvSame };
  const variant = { add: "success", del: "error", chg: "warning", same: "default" } as const;

  const side = (arch: Arch | null, s: "a" | "b", title: string) => (
    <div className="min-w-0 space-y-2">
      <p className="text-sm font-medium text-text-primary">{title}</p>
      <FileDrop accept={ACCEPT} onFiles={(f) => load(f[0], s)} c={c} compact hint={t.dropHint} />
      {busy === s && <p className="text-xs text-text-tertiary" aria-live="polite">{progress || c.processing}</p>}
      {arch && busy !== s && (
        <p className="truncate text-xs text-text-secondary" dir="auto">
          {arch.name} · {formatBytes(arch.size)} · {fmt(t.files, { n: arch.entries.size })}
        </p>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        {side(A, "a", t.original)}
        {side(B, "b", t.changed)}
      </div>
      <ErrorText msg={err} />
      {rows && (
        <>
          <Controls>
            <Segmented label={t.show} value={filter} onChange={setFilter} options={[{ value: "changes", label: t.onlyChanges }, { value: "all", label: t.allFiles }]} />
            <Check label={t.stripRoot} v={stripRoot} set={setStripRoot} />
            <div className="ms-auto">
              <DownloadButton data={report} filename="zip-diff.txt" c={c} label={t.report} disabled={!report} />
            </div>
          </Controls>
          <Stats>
            <Stat label={t.dvAdded} value={n.add} />
            <Stat label={t.dvRemoved} value={n.del} />
            <Stat label={t.dvChanged} value={n.chg} />
            <Stat label={t.dvSame} value={n.same} />
          </Stats>
          {shown.length === 0 ? (
            <p className="panel text-sm text-semantic-success">{t.identical}</p>
          ) : (
            <div className="max-h-[60vh] overflow-auto rounded-2xl border border-border bg-surface-card">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="sticky top-0 bg-surface-section text-xs text-text-secondary">
                  <tr>
                    <th scope="col" className="px-3 py-2 text-start font-medium">{t.path}</th>
                    <th scope="col" className="px-3 py-2 text-start font-medium">{t.status}</th>
                    <th scope="col" className="px-3 py-2 text-end font-medium">{t.sizeA}</th>
                    <th scope="col" className="px-3 py-2 text-end font-medium">{t.sizeB}</th>
                    <th scope="col" className="px-3 py-2"><span className="sr-only">{t.compare}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {shown.slice(0, 3000).map((r) => (
                    <tr key={r.path} className="border-t border-border">
                      <td className="px-3 py-1.5 font-mono text-[12.5px] break-all" dir="ltr">{r.path}</td>
                      <td className="px-3 py-1.5"><Badge variant={variant[r.s]}>{label[r.s]}</Badge></td>
                      <td className="px-3 py-1.5 text-end tabular-nums text-text-secondary" dir="ltr">{r.a ? formatBytes(r.a.size) : ""}</td>
                      <td className="px-3 py-1.5 text-end tabular-nums" dir="ltr">{r.b ? formatBytes(r.b.size) : ""}</td>
                      <td className="px-3 py-1.5 text-end">
                        {r.s === "chg" && r.a && r.b && isText(r.a.bytes) && isText(r.b.bytes) && (
                          <Button size="sm" variant={open === r.path ? "primary" : "ghost"} onClick={() => setOpen(open === r.path ? null : r.path)}>
                            {t.compare}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {openRow?.a && openRow.b && (
            <div className="space-y-2">
              <p className="font-mono text-sm text-text-primary" dir="ltr">{openRow.path}</p>
              <DiffView a={dec.decode(openRow.a.bytes)} b={dec.decode(openRow.b.bytes)} t={t} c={c} aName={"a/" + openRow.path} bName={"b/" + openRow.path} showStats={false} />
            </div>
          )}
          <p className="text-xs text-text-tertiary">{t.hashNote}</p>
        </>
      )}
    </div>
  );
}
