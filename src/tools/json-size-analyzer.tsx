"use client";
import { useEffect, useMemo, useState } from "react";
import { ChevronRight } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { CopyButton, ErrorText, FileDrop, Panel, PaneHeader, Segmented, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { Sizer, squarify, utf8Len, type Child, type JType } from "./_data-4/json-size";

const SAMPLE = JSON.stringify(
  {
    meta: { version: 3, generated: "2026-12-05T10:00:00Z", source: "catalogue-export" },
    products: Array.from({ length: 12 }, (_, i) => ({
      id: 1000 + i,
      name: `Product ${i + 1}`,
      description: "A longer marketing description that repeats in every record and often takes most of the space in an API response.".slice(0, 40 + i * 6),
      price: +(9.99 + i * 3.5).toFixed(2),
      tags: ["new", "sale", "eco"].slice(0, (i % 3) + 1),
      images: Array.from({ length: (i % 4) + 1 }, (_, k) => `https://cdn.example.com/p/${1000 + i}/${k}.jpg`),
      inStock: i % 2 === 0,
      discount: null,
    })),
    pagination: { page: 1, perPage: 12, total: 240 },
  },
  null,
  2,
);

const TYPE_CLASS: Record<JType, string> = {
  object: "bg-brand-primary/75 text-white",
  array: "bg-brand-primary/45 text-text-primary",
  string: "bg-semantic-success/55 text-text-primary",
  number: "bg-semantic-info/50 text-text-primary",
  boolean: "bg-semantic-warning/50 text-text-primary",
  null: "bg-text-muted/40 text-text-primary",
};
const MAX_TILES = 150;

const pathStr = (p: (string | number)[]) => "$" + p.map((k) => (typeof k === "number" ? `[${k}]` : /^[A-Za-z_$][\w$]*$/.test(k) ? `.${k}` : `[${JSON.stringify(k)}]`)).join("");

export default function JsonSizeAnalyzer({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [src, setSrc] = useState(SAMPLE);
  const [path, setPath] = useState<(string | number)[]>([]);
  const [view, setView] = useState<"map" | "keys">("map");

  // Debounce typing; big pastes are analysed once the user stops.
  useEffect(() => {
    if (text === src) return;
    const id = setTimeout(() => setSrc(text), text.length > 500_000 ? 600 : 200);
    return () => clearTimeout(id);
  }, [text, src]);

  const res = useMemo(() => {
    if (!src.trim()) return null;
    try {
      const data = JSON.parse(src);
      const sizer = new Sizer();
      const total = sizer.run(data);
      return { ok: true as const, data: data as unknown, sizer, total, pretty: utf8Len(src) };
    } catch (e) {
      return { ok: false as const, error: e instanceof Error ? e.message : String(e) };
    }
  }, [src]);
  useEffect(() => setPath([]), [src]);

  const ok = res?.ok ? res : null;

  const focus = useMemo(() => {
    if (!ok) return null;
    let v: unknown = ok.data;
    for (const k of path) v = (v as Record<string | number, unknown>)?.[k];
    return v;
  }, [ok, path]);
  const kids: Child[] = useMemo(() => (ok && focus !== undefined ? ok.sizer.children(focus).sort((a, b) => b.contrib - a.contrib) : []), [ok, focus]);
  const focusBytes = ok && focus !== undefined ? ok.sizer.of(focus) : 0;

  const tiles = useMemo(() => {
    const shown = kids.slice(0, MAX_TILES).filter((k) => k.contrib > 0);
    const rest = kids.slice(MAX_TILES).reduce((a, k) => a + k.contrib, 0);
    const vals = [...shown.map((k) => k.contrib), ...(rest ? [rest] : [])];
    return { rects: squarify(vals, 100, 56), shown, rest, restCount: kids.length - shown.length };
  }, [kids]);

  const keys = useMemo(() => (ok ? [...ok.sizer.totals.byKey].sort((a, b) => b[1].bytes - a[1].bytes).slice(0, 50) : []), [ok]);
  const tot = ok?.sizer.totals;
  const pct = (n: number, of: number) => (of ? `${((n / of) * 100).toFixed(n / of < 0.1 ? 1 : 0)}%` : "0%");

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel className="min-w-0 space-y-3">
          <FileDrop
            compact
            accept=".json,application/json,.txt"
            c={c}
            onFiles={async ([f]) => {
              const s = await f.text();
              setText(s);
              setSrc(s);
            }}
          />
          <div>
            <PaneHeader label={t.json} htmlFor="jsa-in">
              <Button size="sm" variant="ghost" onClick={() => (setText(SAMPLE), setSrc(SAMPLE))}>
                {t.sample}
              </Button>
              <Button size="sm" variant="ghost" disabled={!text} onClick={() => (setText(""), setSrc(""))}>
                {c.clear}
              </Button>
            </PaneHeader>
            <textarea id="jsa-in" className="code-field min-h-48" value={text.length > 2_000_000 ? text.slice(0, 2_000_000) : text} readOnly={text.length > 2_000_000} onChange={(e) => setText(e.target.value)} spellCheck={false} dir="ltr" />
            {text.length > 2_000_000 && <p className="mt-1 text-xs text-text-tertiary">{t.bigNote}</p>}
          </div>
          {res && !res.ok && <ErrorText msg={fmt(t.invalid, { msg: res.error })} />}
        </Panel>
        {ok && tot && (
          <div className="min-w-0 space-y-3">
            <Stats className="sm:grid-cols-2 lg:grid-cols-2">
              <Stat label={t.minified} value={formatBytes(ok.total)} hint={fmt(t.bytes, { n: ok.total.toLocaleString() })} />
              <Stat label={t.asPasted} value={formatBytes(ok.pretty)} hint={ok.pretty > ok.total ? fmt(t.whitespace, { p: pct(ok.pretty - ok.total, ok.pretty) }) : undefined} />
              <Stat label={t.values} value={tot.nodes.toLocaleString()} />
              <Stat label={t.depth} value={tot.maxDepth} />
            </Stats>
            <Panel className="space-y-2">
              <p className="text-sm font-medium text-text-primary">{t.breakdown}</p>
              <div className="flex h-3 overflow-hidden rounded-full bg-surface-section" dir="ltr">
                {(
                  [
                    ["strings", tot.strings, "bg-semantic-success/70"],
                    ["numbers", tot.numbers, "bg-semantic-info/70"],
                    ["literals", tot.literals, "bg-semantic-warning/70"],
                    ["keys", tot.keys, "bg-brand-primary/70"],
                    ["syntax", tot.syntax, "bg-text-muted/50"],
                  ] as const
                ).map(([k, v, cl]) => (
                  <div key={k} className={cl} style={{ width: pct(v, ok.total) }} title={`${t[k]} ${pct(v, ok.total)}`} />
                ))}
              </div>
              <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-[13px] sm:grid-cols-3">
                {(
                  [
                    ["strings", tot.strings, "bg-semantic-success/70"],
                    ["numbers", tot.numbers, "bg-semantic-info/70"],
                    ["literals", tot.literals, "bg-semantic-warning/70"],
                    ["keys", tot.keys, "bg-brand-primary/70"],
                    ["syntax", tot.syntax, "bg-text-muted/50"],
                  ] as const
                ).map(([k, v, cl]) => (
                  <li key={k} className="flex items-center gap-2 text-text-secondary">
                    <span className={cn("h-2.5 w-2.5 shrink-0 rounded-sm", cl)} />
                    {t[k]} <span className="ms-auto tabular-nums text-text-primary">{pct(v, ok.total)}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
        )}
      </div>

      {ok && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented
              label={t.view}
              value={view}
              onChange={setView}
              options={[
                { value: "map", label: t.treemap },
                { value: "keys", label: t.heaviestKeys },
              ]}
            />
            {view === "map" && <CopyButton text={pathStr(path)} c={c} />}
          </div>

          {view === "map" ? (
            <Panel className="space-y-3">
              <nav aria-label={t.path} className="flex flex-wrap items-center gap-1 text-[13px]" dir="ltr">
                {[t.root, ...path.map(String)].map((k, i) => (
                  <span key={i} className="inline-flex items-center gap-1">
                    {i > 0 && <ChevronRight size={14} aria-hidden="true" className="text-text-muted" />}
                    <button type="button" onClick={() => setPath(path.slice(0, i))} disabled={i === path.length} className="rounded px-1 font-mono text-brand-primary hover:underline disabled:font-semibold disabled:text-text-primary disabled:no-underline">
                      {k}
                    </button>
                  </span>
                ))}
                <span className="ms-2 text-text-tertiary">
                  {formatBytes(focusBytes)} · {pct(focusBytes, ok.total)}
                </span>
              </nav>
              {kids.length === 0 ? (
                <p className="py-8 text-center text-sm text-text-tertiary">{t.leaf}</p>
              ) : (
                <div className="relative w-full overflow-hidden rounded-xl border border-border bg-surface-section" style={{ aspectRatio: "100 / 56" }} dir="ltr">
                  {tiles.rects.map((r) => {
                    const k = tiles.shown[r.i];
                    const isRest = !k;
                    const drill = k && (k.type === "object" || k.type === "array") && k.bytes > 2;
                    const label = isRest ? fmt(t.more, { n: tiles.restCount }) : `${typeof k.key === "number" ? `[${k.key}]` : k.key}`;
                    const bytes = isRest ? tiles.rest : k.contrib;
                    const big = r.w > 9 && r.h > 6;
                    return (
                      <button
                        key={r.i}
                        type="button"
                        disabled={!drill}
                        onClick={() => drill && setPath([...path, k.key])}
                        title={`${label} · ${formatBytes(bytes)} · ${pct(bytes, focusBytes)}`}
                        aria-label={`${label}, ${formatBytes(bytes)}, ${pct(bytes, focusBytes)}`}
                        className={cn(
                          "absolute overflow-hidden border border-surface-card p-1 text-start text-[11px] leading-tight transition-[filter] focus-visible:z-10 focus-visible:shadow-focus focus-visible:outline-none",
                          isRest ? "bg-surface-elevated text-text-secondary" : TYPE_CLASS[k.type],
                          drill ? "cursor-pointer hover:brightness-110" : "cursor-default",
                        )}
                        style={{ left: `${r.x}%`, top: `${(r.y / 56) * 100}%`, width: `${r.w}%`, height: `${(r.h / 56) * 100}%` }}
                      >
                        {big && (
                          <>
                            <span className="block truncate font-mono font-medium">{label}</span>
                            <span className="block truncate opacity-80">
                              {formatBytes(bytes)} · {pct(bytes, focusBytes)}
                            </span>
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
              <ul className="flex flex-wrap gap-3 text-xs text-text-secondary">
                {(Object.keys(TYPE_CLASS) as JType[]).map((k) => (
                  <li key={k} className="flex items-center gap-1.5">
                    <span className={cn("h-2.5 w-2.5 rounded-sm", TYPE_CLASS[k])} />
                    {t[`type_${k}`]}
                  </li>
                ))}
              </ul>
              <div className="max-h-96 overflow-auto rounded-xl border border-border">
                <table className="w-full border-collapse text-[13px]">
                  <thead className="sticky top-0 bg-surface-section">
                    <tr>
                      <th className="px-3 py-2 text-start font-semibold text-text-primary">{t.key}</th>
                      <th className="px-3 py-2 text-start font-semibold text-text-primary">{t.type}</th>
                      <th className="px-3 py-2 text-end font-semibold text-text-primary">{t.size}</th>
                      <th className="w-1/3 px-3 py-2 text-start font-semibold text-text-primary">{t.share}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {kids.slice(0, 300).map((k) => {
                      const drill = (k.type === "object" || k.type === "array") && k.bytes > 2;
                      return (
                        <tr key={String(k.key)} className="border-t border-border">
                          <td className="max-w-56 truncate px-3 py-1.5 font-mono" dir="ltr">
                            {drill ? (
                              <button type="button" className="text-brand-primary hover:underline" onClick={() => setPath([...path, k.key])}>
                                {typeof k.key === "number" ? `[${k.key}]` : k.key}
                              </button>
                            ) : (
                              <span className="text-text-primary">{typeof k.key === "number" ? `[${k.key}]` : k.key}</span>
                            )}
                          </td>
                          <td className="px-3 py-1.5 text-text-secondary">
                            {t[`type_${k.type}`]}
                            {k.type === "array" ? ` (${(k.value as unknown[]).length})` : k.type === "object" ? ` (${Object.keys(k.value as object).length})` : ""}
                          </td>
                          <td className="whitespace-nowrap px-3 py-1.5 text-end tabular-nums text-text-primary" dir="ltr">
                            {formatBytes(k.contrib)}
                          </td>
                          <td className="px-3 py-1.5">
                            <div className="flex items-center gap-2">
                              <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-section">
                                <div className="h-full rounded-full bg-brand-primary" style={{ width: pct(k.contrib, focusBytes) }} />
                              </div>
                              <span className="w-12 text-end tabular-nums text-text-secondary" dir="ltr">
                                {pct(k.contrib, focusBytes)}
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {kids.length > 300 && <p className="text-xs text-text-tertiary">{fmt(t.firstN, { n: 300, total: kids.length })}</p>}
            </Panel>
          ) : (
            <Panel className="space-y-3">
              <p className="text-xs text-text-tertiary">{t.keysHint}</p>
              <div className="max-h-[560px] overflow-auto rounded-xl border border-border">
                <table className="w-full border-collapse text-[13px]">
                  <thead className="sticky top-0 bg-surface-section">
                    <tr>
                      <th className="px-3 py-2 text-start font-semibold text-text-primary">{t.key}</th>
                      <th className="px-3 py-2 text-end font-semibold text-text-primary">{t.occurrences}</th>
                      <th className="px-3 py-2 text-end font-semibold text-text-primary">{t.size}</th>
                      <th className="w-1/3 px-3 py-2 text-start font-semibold text-text-primary">{t.share}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {keys.map(([k, v]) => (
                      <tr key={k} className="border-t border-border">
                        <td className="max-w-56 truncate px-3 py-1.5 font-mono text-text-primary" dir="ltr">
                          {k}
                        </td>
                        <td className="px-3 py-1.5 text-end tabular-nums text-text-secondary">{v.count.toLocaleString()}</td>
                        <td className="whitespace-nowrap px-3 py-1.5 text-end tabular-nums text-text-primary" dir="ltr">
                          {formatBytes(v.bytes)}
                        </td>
                        <td className="px-3 py-1.5">
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-section">
                              <div className="h-full rounded-full bg-brand-primary" style={{ width: pct(v.bytes, ok.total) }} />
                            </div>
                            <span className="w-12 text-end tabular-nums text-text-secondary" dir="ltr">
                              {pct(v.bytes, ok.total)}
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
