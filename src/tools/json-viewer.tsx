"use client";
import { useMemo, useState } from "react";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Controls, ErrorText, FileDrop, PaneHeader, Stat, Stats, copyText, fmt, formatBytes, type ToolProps } from "./kit";
import { byteSize, jsonStats, parseJsonOr } from "./_data/json";
import { JsonTree, searchPaths, useTreeState } from "./_data/JsonTree";
import { ClearOrExample, DropTextarea, useDeferredText } from "./_data/ui";

const SAMPLE = JSON.stringify(
  {
    store: {
      name: "Corner Books",
      open: true,
      rating: 4.7,
      address: { street: "12 High St", city: "Leeds", geo: [53.8, -1.55] },
      books: [
        { title: "Dune", author: "Frank Herbert", price: 9.99, tags: ["sci-fi", "classic"] },
        { title: "Emma", author: "Jane Austen", price: 6.5, tags: ["romance"] },
        { title: "Neuromancer", author: "William Gibson", price: 11.2, tags: [] },
      ],
      manager: null,
    },
  },
  null,
  2,
);

export default function JsonViewer({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);
  const [q, setQ] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const tree = useTreeState(3);
  const s = useDeferredText(text, 100_000);
  const parsed = useMemo(() => {
    if (!s.trim()) return { data: undefined, error: null as string | null };
    try {
      return { data: parseJsonOr(s, t.invalidAt), error: null };
    } catch (e) {
      return { data: undefined, error: (e as Error).message };
    }
  }, [s, t.invalidAt]);
  const query = useDeferredText(q, 0, 200);
  const search = useMemo(() => (query.trim() && parsed.data !== undefined ? searchPaths(parsed.data, query.trim()) : null), [query, parsed.data]);
  const stats = useMemo(() => (parsed.data !== undefined ? jsonStats(parsed.data) : null), [parsed.data]);
  const copyPath = async (p: string) => {
    await copyText(p);
    setCopied(p);
    setTimeout(() => setCopied(null), 1500);
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="min-w-0 space-y-3">
          <PaneHeader label={c.input}>
            <ClearOrExample empty={!text} sample={SAMPLE} t={t} c={c} onClear={() => (setText(""), setFile(null))} onSample={() => (setText(SAMPLE), setFile(null))} />
          </PaneHeader>
          <FileDrop compact accept=".json,application/json,text/plain" c={c} onFiles={async ([f]) => (setText(await f.text()), setFile({ name: f.name, size: f.size }))} />
          {file && (
            <p className="truncate text-xs text-text-tertiary">
              {file.name} · {formatBytes(file.size)}
            </p>
          )}
          <DropTextarea className="min-h-80" value={text} onChange={setText} label={c.input} dir="ltr" placeholder={t.placeholder} />
          <ErrorText msg={parsed.error} />
        </div>
        <div className="min-w-0 space-y-3">
          <Controls className="gap-3">
            <div className="min-w-48 flex-1">
              <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} />
            </div>
            <Select
              label={t.expandTo}
              size="sm"
              containerClassName="w-36"
              value={String(tree.depth)}
              onChange={(v) => tree.expandTo(Number(v))}
              options={[
                { value: "0", label: t.collapseAll },
                { value: "1", label: fmt(t.level, { n: 1 }) },
                { value: "2", label: fmt(t.level, { n: 2 }) },
                { value: "3", label: fmt(t.level, { n: 3 }) },
                { value: "5", label: fmt(t.level, { n: 5 }) },
                { value: "999", label: t.expandAll },
              ]}
            />
          </Controls>
          {parsed.data !== undefined && (
            <>
              <p className="text-xs text-text-tertiary" aria-live="polite">
                {copied ? fmt(t.pathCopied, { path: copied }) : search ? fmt(t.matches, { n: search.hits }) : t.clickKey}
              </p>
              <JsonTree data={parsed.data} t={t} defaultDepth={tree.depth} open={tree.open} setOpen={tree.setOpen} query={search ? query.trim() : ""} visible={search?.paths ?? null} onCopyPath={copyPath} className="max-h-[36rem]" />
            </>
          )}
          {stats && (
            <Stats>
              <Stat label={t.size} value={formatBytes(byteSize(s))} />
              <Stat label={t.keys} value={stats.keys.toLocaleString()} />
              <Stat label={t.values} value={stats.values.toLocaleString()} />
              <Stat label={t.depth} value={stats.depth} />
            </Stats>
          )}
        </div>
      </div>
    </div>
  );
}
