"use client";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { X } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import type { RawSourceMap, SourceMapConsumer as SMC } from "source-map-js";
import { Check, Controls, ErrorText, FileDrop, fmt, formatBytes, Output, Panel, PaneHeader, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { SAMPLE_MAP, SAMPLE_TRACE } from "./_debug/sourcemapSample";

type MapFile = { name: string; raw: string };
type Loaded = { name: string; file: string; consumer: SMC; sources: number; withContent: number };
type Pos = { text: string; file?: string; line: number; col: number; func?: string };
type Result = Pos & { map?: string; source?: string | null; oline?: number | null; ocol?: number | null; name?: string | null; context?: { n: number; s: string }[] };

/** Pull a source map out of a .map file, or an inline base64 sourceMappingURL in a .js file. */
function extractMap(raw: string): string {
  const s = raw.trim();
  if (s.startsWith("{")) return s.replace(/^\)\]\}'\n?/, "");
  if (s.startsWith(")]}'")) return s.slice(4).trim();
  const m = /\/[/*][#@] sourceMappingURL=data:application\/json(?:;charset=[\w-]+)?;base64,([A-Za-z0-9+/=]+)/.exec(s);
  if (m) {
    const bin = atob(m[1]);
    return new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
  }
  throw new Error("NO_MAP");
}

/** Positions from a stack trace (Chrome, Firefox, Safari, Node) or plain "line:column" lines. */
function parsePositions(text: string): Pos[] {
  const out: Pos[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let m = /^\s*at (?:(?:async |new )?(.+?) \()?(.+?):(\d+):(\d+)\)?\s*$/.exec(line);
    if (m) {
      out.push({ text: line, func: m[1], file: m[2], line: Number(m[3]), col: Number(m[4]) });
      continue;
    }
    m = /^\s*(?:(.*?)@)?(.+?):(\d+):(\d+)\s*$/.exec(line);
    if (m && /[/\\.]/.test(m[2])) {
      out.push({ text: line, func: m[1] || undefined, file: m[2], line: Number(m[3]), col: Number(m[4]) });
      continue;
    }
    m = /^\s*(?:line\s*)?(\d+)\s*[:,]\s*(?:col(?:umn)?\s*)?(\d+)\s*$/i.exec(line);
    if (m) {
      out.push({ text: line, line: Number(m[1]), col: Number(m[2]) });
      continue;
    }
    out.push({ text: line, line: 0, col: 0 });
  }
  return out;
}

const base = (p: string) => p.split(/[?#]/)[0].split(/[/\\]/).pop() ?? p;

export default function SourceMapDecoder({ t, c }: ToolProps) {
  const [mapText, setMapText] = useState("");
  const [files, setFiles] = useState<MapFile[]>([]);
  const [pos, setPos] = useState("");
  const [oneBased, setOneBased] = useState(true);
  const [bias, setBias] = useState<"glb" | "lub">("glb");
  const [ctx, setCtx] = useState(true);
  const [lib, setLib] = useState<typeof import("source-map-js") | null>(null);
  const dpos = useDeferredValue(pos);
  const dmap = useDeferredValue(mapText);

  useEffect(() => {
    if (!lib && (dmap.trim() || files.length)) import("source-map-js").then(setLib);
  }, [lib, dmap, files.length]);

  const loaded = useMemo(() => {
    if (!lib) return { maps: [] as Loaded[], errors: [] as string[] };
    const maps: Loaded[] = [];
    const errors: string[] = [];
    const all: MapFile[] = [...(dmap.trim() ? [{ name: t.pasted, raw: dmap }] : []), ...files];
    for (const f of all) {
      try {
        const json = JSON.parse(extractMap(f.raw)) as RawSourceMap;
        const consumer = new lib.SourceMapConsumer(json);
        const sources = consumer.sources.length;
        const withContent = consumer.sources.filter((s) => consumer.sourceContentFor(s, true) !== null).length;
        maps.push({ name: f.name, file: json.file ?? f.name.replace(/\.map$/, ""), consumer, sources, withContent });
      } catch (e) {
        errors.push(fmt((e as Error).message === "NO_MAP" ? t.noMap : t.badMap, { f: f.name, e: (e as Error).message }));
      }
    }
    return { maps, errors };
  }, [lib, dmap, files, t]);

  const results = useMemo<Result[]>(() => {
    if (!lib || !loaded.maps.length) return [];
    const ps = parsePositions(dpos);
    const byFile = (f: string) => loaded.maps.find((m) => base(m.file) === base(f) || base(m.name).replace(/\.map$/, "") === base(f));
    // with one map and no frame naming its file, apply it to every frame
    const anyNamed = ps.some((p) => p.file && byFile(p.file));
    return ps.map((p) => {
      if (!p.line) return p;
      const map = p.file ? byFile(p.file) ?? (!anyNamed && loaded.maps.length === 1 ? loaded.maps[0] : undefined) : loaded.maps[0];
      if (!map) return p;
      const o = map.consumer.originalPositionFor({ line: p.line, column: Math.max(0, p.col - (oneBased ? 1 : 0)), bias: bias === "glb" ? lib.SourceMapConsumer.GREATEST_LOWER_BOUND : lib.SourceMapConsumer.LEAST_UPPER_BOUND });
      let context: Result["context"];
      if (ctx && o.source && o.line) {
        const content = map.consumer.sourceContentFor(o.source, true);
        if (content) {
          const ls = content.split(/\r?\n/);
          context = [];
          for (let n = Math.max(1, o.line - 2); n <= Math.min(ls.length, o.line + 2); n++) context.push({ n, s: ls[n - 1] });
        }
      }
      return { ...p, map: map.name, source: o.source, oline: o.line, ocol: o.column, name: o.name, context };
    });
  }, [lib, loaded, dpos, oneBased, bias, ctx]);

  const mapped = results.filter((r) => r.source);
  const rewritten = results
    .map((r) => {
      if (!r.source) return r.text;
      const indent = /^\s*/.exec(r.text)?.[0] ?? "";
      const fn = r.name ?? r.func;
      return `${indent}at ${fn ? `${fn} (` : ""}${r.source}:${r.oline}:${(r.ocol ?? 0) + 1}${fn ? ")" : ""}`;
    })
    .join("\n");

  async function addFiles(fs: File[]) {
    const read = await Promise.all(fs.map(async (f) => ({ name: f.name, raw: await f.text() })));
    setFiles((prev) => [...prev.filter((p) => !read.some((r) => r.name === p.name)), ...read]);
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <PaneHeader label={t.map} htmlFor="sm-map">
            {!mapText && !files.length && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  setMapText(SAMPLE_MAP);
                  setPos(SAMPLE_TRACE);
                }}
              >
                {t.sample}
              </Button>
            )}
          </PaneHeader>
          <textarea id="sm-map" rows={6} value={mapText} onChange={(e) => setMapText(e.target.value)} placeholder={t.mapPh} spellCheck={false} dir="ltr" className="code-field" />
          <FileDrop accept=".map,.json,.js,.mjs,.cjs,application/json" multiple onFiles={addFiles} c={c} compact hint={t.dropMaps} />
          {files.length > 0 && (
            <ul className="space-y-1">
              {files.map((f) => (
                <li key={f.name} className="flex items-center gap-2 rounded-lg border border-border px-2 py-1 text-[13px]">
                  <span dir="ltr" className="min-w-0 flex-1 truncate font-mono">
                    {f.name}
                  </span>
                  <span className="text-text-tertiary">{formatBytes(f.raw.length)}</span>
                  <button type="button" aria-label={c.clear} onClick={() => setFiles(files.filter((x) => x !== f))} className="text-text-tertiary hover:text-text-primary">
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="min-w-0 space-y-2">
          <PaneHeader label={t.positions} htmlFor="sm-pos" />
          <textarea id="sm-pos" rows={10} value={pos} onChange={(e) => setPos(e.target.value)} placeholder={t.posPh} spellCheck={false} dir="ltr" className="code-field whitespace-pre" />
        </div>
      </div>
      <Controls>
        <Segmented label={t.columns} showLabel value={oneBased ? "1" : "0"} onChange={(v) => setOneBased(v === "1")} options={[{ value: "1", label: t.col1 }, { value: "0", label: t.col0 }]} />
        <Segmented label={t.bias} showLabel value={bias} onChange={setBias} options={[{ value: "glb", label: t.glb }, { value: "lub", label: t.lub }]} />
        <Check label={t.context} v={ctx} set={setCtx} />
      </Controls>
      {loaded.errors.map((e) => (
        <ErrorText key={e} msg={e} />
      ))}
      {loaded.maps.length > 0 && (
        <Stats>
          <Stat label={t.maps} value={loaded.maps.length} />
          <Stat label={t.sources} value={loaded.maps.reduce((s, m) => s + m.sources, 0)} hint={fmt(t.withContent, { n: loaded.maps.reduce((s, m) => s + m.withContent, 0) })} />
          <Stat label={t.mapped} value={`${mapped.length} / ${results.filter((r) => r.line).length}`} />
        </Stats>
      )}
      {results.length > 0 && (
        <div className="space-y-2">
          {results.map((r, i) =>
            !r.line ? (
              <p key={i} dir="ltr" className="px-1 font-mono text-[12px] text-text-secondary">
                {r.text}
              </p>
            ) : (
              <Panel key={i} className="space-y-1.5 py-2.5">
                <div dir="ltr" className="flex flex-wrap items-center gap-2 font-mono text-[12px] text-text-tertiary">
                  <span className="min-w-0 truncate">{r.file ? `${base(r.file)}:${r.line}:${r.col}` : `${r.line}:${r.col}`}</span>
                  {r.func && <span>({r.func})</span>}
                </div>
                {r.source ? (
                  <p dir="ltr" className="font-mono text-sm">
                    <span className="font-semibold text-text-primary">{r.source}</span>
                    <span className="text-brand-primary">
                      :{r.oline}:{(r.ocol ?? 0) + 1}
                    </span>
                    {r.name && <span className="ms-2 text-text-secondary">{r.name}</span>}
                  </p>
                ) : (
                  <Badge variant="warning">{r.map ? t.noMapping : t.noMatchingMap}</Badge>
                )}
                {r.context && (
                  <pre dir="ltr" className="overflow-x-auto rounded-lg bg-surface-section p-2 font-mono text-[12px] leading-5">
                    {r.context.map((l) => (
                      <div key={l.n} className={l.n === r.oline ? "bg-semantic-error-muted text-text-primary" : "text-text-secondary"}>
                        <span className="me-3 inline-block w-8 select-none text-end text-text-tertiary">{l.n}</span>
                        {l.s}
                        {l.n === r.oline && r.ocol != null && (
                          <div>
                            <span className="me-3 inline-block w-8" />
                            {" ".repeat(r.ocol)}^
                          </div>
                        )}
                      </div>
                    ))}
                  </pre>
                )}
              </Panel>
            ),
          )}
          {mapped.length > 0 && <Output value={rewritten} c={c} label={t.rewritten} filename="stack-original.txt" rows={Math.min(12, results.length + 1)} />}
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.privacy}</p>
    </div>
  );
}
