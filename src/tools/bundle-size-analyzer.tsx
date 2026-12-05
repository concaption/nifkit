"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Tabs } from "@/components/ui/Tabs";
import { ChevronRight } from "@/components/icons";
import { CopyButton, ErrorText, FileDrop, Panel, PaneHeader, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { buildTree, packageOf, parseStats, squarify, type Node, type Parsed } from "./_files-2/bundle";
import { TableBox, td, th } from "./_files-2/ui";

const HUES = [24, 210, 150, 270, 0, 45, 190, 320, 100, 240];
const hue = (s: string) => HUES[[...s].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7) % HUES.length];

function sampleStats() {
  const m = (name: string, size: number, chunk = 0) => ({ name, size, chunks: [chunk] });
  const stats = {
    assets: [{ name: "main.js", size: 412000 }, { name: "vendor.js", size: 980000 }],
    chunks: [{ id: 0, names: ["main"] }, { id: 1, names: ["vendor"] }],
    modules: [
      m("./src/index.tsx", 4200), m("./src/App.tsx", 18300), m("./src/pages/Dashboard.tsx", 42100), m("./src/pages/Settings.tsx", 21800), m("./src/components/Chart.tsx", 15400), m("./src/components/Table.tsx", 12900), m("./src/lib/api.ts", 8800), m("./src/lib/format.ts", 3100),
      m("./node_modules/react-dom/cjs/react-dom.production.min.js", 131000, 1), m("./node_modules/react/cjs/react.production.min.js", 6900, 1), m("./node_modules/lodash/lodash.js", 544000, 1), m("./node_modules/moment/moment.js", 173000, 1),
      m("./node_modules/moment/locale/de.js", 4800, 1), m("./node_modules/moment/locale/fr.js", 5100, 1), m("./node_modules/chart.js/dist/chart.js", 201000, 1), m("./node_modules/@tanstack/react-query/build/modern/index.js", 38000, 1), m("./node_modules/axios/lib/axios.js", 29000, 1), m("./node_modules/date-fns/format/index.js", 21000, 1),
    ],
  };
  return new File([JSON.stringify(stats)], "stats.json", { type: "application/json" });
}

export default function BundleSizeAnalyzer({ t, c }: ToolProps) {
  const [data, setData] = useState<Parsed | null>(null);
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [chunk, setChunk] = useState("all");
  const [zoom, setZoom] = useState<string[]>([]);
  const [tab, setTab] = useState("map");
  const [q, setQ] = useState("");

  function load(s: string, n: string) {
    try {
      const p = parseStats(s);
      setData(p);
      setName(n);
      setErr(null);
      setZoom([]);
      setChunk("all");
    } catch (e) {
      setData(null);
      setErr(e instanceof SyntaxError ? t.badJson : t.unknown);
    }
  }

  const mods = useMemo(() => (data ? data.modules.filter((m) => chunk === "all" || m.chunk === chunk) : []), [data, chunk]);
  const total = mods.reduce((a, m) => a + m.size, 0);
  const tree = useMemo(() => buildTree(mods, t.ownCode), [mods, t.ownCode]);
  const chunks = useMemo(() => (data ? [...new Set(data.modules.map((m) => m.chunk).filter(Boolean))] : []), [data]);

  let node: Node = tree;
  for (const z of zoom) node = node.children.get(z) ?? node;
  const rects = useMemo(() => squarify([...node.children.values()], 0, 0, 100, 100), [node]);

  const pkgs = useMemo(() => {
    const m = new Map<string, { size: number; count: number; paths: Set<string> }>();
    for (const x of mods) {
      const p = packageOf(x.path, t.ownCode);
      const v = m.get(p) ?? { size: 0, count: 0, paths: new Set() };
      v.size += x.size;
      v.count++;
      const i = x.path.lastIndexOf("node_modules/");
      if (i >= 0) v.paths.add(x.path.slice(0, i + 13 + p.length));
      m.set(p, v);
    }
    return [...m].map(([name, v]) => ({ name, ...v, dupes: v.paths.size })).sort((a, b) => b.size - a.size);
  }, [mods, t.ownCode]);
  const dupes = pkgs.filter((p) => p.dupes > 1);
  const top = useMemo(() => {
    const n = q.trim().toLowerCase();
    return [...mods].filter((m) => !n || m.path.toLowerCase().includes(n)).sort((a, b) => b.size - a.size);
  }, [mods, q]);
  const report = pkgs.map((p) => `${p.name}\t${p.size}\t${((p.size / Math.max(1, total)) * 100).toFixed(1)}%`).join("\n");

  return (
    <div className="space-y-4">
      <FileDrop c={c} accept=".json,application/json" compact={!!data} onFiles={async (f) => load(await f[0].text(), f[0].name)} hint={t.dropHint} sample={data ? undefined : () => [sampleStats()]} sampleLabel={t.trySample} />
      {!data && (
        <div>
          <PaneHeader label={t.paste} htmlFor="bsa-json">
            <Button size="sm" variant="secondary" disabled={!text.trim()} onClick={() => load(text, "stats.json")}>
              {t.analyze}
            </Button>
          </PaneHeader>
          <textarea id="bsa-json" className="code-field min-h-32" dir="ltr" value={text} onChange={(e) => setText(e.target.value)} placeholder='{"modules": [...]}' spellCheck={false} />
        </div>
      )}
      <ErrorText msg={err} />
      <details className="text-xs text-text-tertiary">
        <summary className="cursor-pointer">{t.howTo}</summary>
        <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-surface-section p-3 font-mono" dir="ltr">{t.howToBody}</pre>
      </details>
      {data && (
        <>
          <p className="text-sm text-text-secondary">{fmt(t.loaded, { name, format: data.format })}</p>
          <Stats>
            <Stat label={t.totalSize} value={formatBytes(total)} hint={t.beforeMin} />
            <Stat label={t.modules} value={mods.length.toLocaleString()} />
            <Stat label={t.packages} value={pkgs.filter((p) => p.name !== t.ownCode).length} />
            <Stat label={t.duplicates} value={dupes.length} />
          </Stats>
          <div className="flex flex-wrap items-end gap-3">
            {chunks.length > 1 && <Select label={t.chunk} value={chunk} onChange={(v) => (setChunk(v), setZoom([]))} options={[{ value: "all", label: t.allChunks }, ...chunks.map((ch) => ({ value: ch, label: ch }))]} containerClassName="w-64" />}
            <Button variant="ghost" onClick={() => (setData(null), setText(""))}>{c.clear}</Button>
          </div>
          <Tabs activeTab={tab} onChange={setTab} tabs={[{ id: "map", label: t.treemap }, { id: "pkgs", label: t.packages, count: pkgs.length }, { id: "mods", label: t.modules, count: mods.length }]} />
          {tab === "map" && (
            <div className="space-y-2">
              <nav className="flex flex-wrap items-center gap-1 text-sm" aria-label={t.path}>
                <button type="button" className="rounded px-1.5 py-0.5 font-medium text-brand-primary hover:bg-brand-primary-light" onClick={() => setZoom([])}>{t.all}</button>
                {zoom.map((z, i) => (
                  <span key={i} className="inline-flex items-center gap-1">
                    <ChevronRight size={14} className="text-text-tertiary rtl:rotate-180" aria-hidden="true" />
                    <button type="button" className="rounded px-1.5 py-0.5 font-mono text-[13px] text-text-primary hover:bg-surface-section" dir="ltr" onClick={() => setZoom(zoom.slice(0, i + 1))}>{z}</button>
                  </span>
                ))}
                <span className="ms-2 text-text-tertiary" dir="ltr">{formatBytes(node.size)}</span>
              </nav>
              <div dir="ltr" className="relative h-[480px] w-full overflow-hidden rounded-xl border border-border bg-surface-section">
                {rects.map((r) => {
                  const h = hue(zoom[0] ?? r.node.name);
                  const leaf = r.node.children.size === 0;
                  const pct = (r.node.size / Math.max(1, total)) * 100;
                  return (
                    <button
                      key={r.node.path}
                      type="button"
                      disabled={leaf}
                      title={`${r.node.path} - ${formatBytes(r.node.size)} (${pct.toFixed(1)}%)`}
                      onClick={() => setZoom([...zoom, r.node.name])}
                      className="absolute overflow-hidden border border-white/70 p-1 text-start text-[11px] leading-tight text-white transition-[filter] hover:brightness-110 disabled:cursor-default"
                      style={{ left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%`, background: `hsl(${h} 65% ${leaf ? 52 : 44}%)` }}
                    >
                      {r.w > 6 && r.h > 4 && (
                        <>
                          <span className="block truncate font-semibold">{r.node.name}</span>
                          <span className="block truncate opacity-85">{formatBytes(r.node.size)}</span>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-text-tertiary">{t.mapHint}</p>
            </div>
          )}
          {tab === "pkgs" && (
            <div className="space-y-3">
              {dupes.length > 0 && (
                <Panel className="text-sm">
                  <p className="font-medium text-semantic-warning">{t.dupesTitle}</p>
                  <ul className="mt-1 space-y-0.5 font-mono text-xs text-text-secondary" dir="ltr">
                    {dupes.map((d) => <li key={d.name}>{d.name}: {[...d.paths].join(", ")}</li>)}
                  </ul>
                </Panel>
              )}
              <div className="flex justify-end"><CopyButton text={report} c={c} /></div>
              <TableBox>
                <thead>
                  <tr>
                    <th className={th}>{t.package}</th>
                    <th className={`${th} text-end`}>{t.size}</th>
                    <th className={`${th} min-w-40`}>{t.share}</th>
                    <th className={`${th} text-end`}>{t.modules}</th>
                  </tr>
                </thead>
                <tbody>
                  {pkgs.map((p) => {
                    const pct = (p.size / Math.max(1, total)) * 100;
                    return (
                      <tr key={p.name}>
                        <td className={`${td} break-all font-mono text-[13px]`} dir="ltr">{p.name}</td>
                        <td className={`${td} whitespace-nowrap text-end tabular-nums`} dir="ltr">{formatBytes(p.size)}</td>
                        <td className={td}>
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-section"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: `hsl(${hue(p.name)} 65% 48%)` }} /></div>
                            <span className="w-12 text-end text-xs tabular-nums text-text-secondary" dir="ltr">{pct.toFixed(1)}%</span>
                          </div>
                        </td>
                        <td className={`${td} text-end tabular-nums`}>{p.count}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </TableBox>
            </div>
          )}
          {tab === "mods" && (
            <div className="space-y-3">
              <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} />
              <TableBox>
                <thead>
                  <tr>
                    <th className={th}>{t.module}</th>
                    <th className={th}>{t.chunk}</th>
                    <th className={`${th} text-end`}>{t.size}</th>
                    <th className={`${th} text-end`}>%</th>
                  </tr>
                </thead>
                <tbody>
                  {top.slice(0, 2000).map((m, i) => (
                    <tr key={i}>
                      <td className={`${td} break-all font-mono text-[13px]`} dir="ltr">{m.path}</td>
                      <td className={`${td} font-mono text-xs text-text-tertiary`} dir="ltr">{m.chunk}</td>
                      <td className={`${td} whitespace-nowrap text-end tabular-nums`} dir="ltr">{formatBytes(m.size)}</td>
                      <td className={`${td} text-end tabular-nums text-text-secondary`} dir="ltr">{((m.size / Math.max(1, total)) * 100).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </TableBox>
            </div>
          )}
        </>
      )}
    </div>
  );
}
