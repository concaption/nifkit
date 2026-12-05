"use client";
import { useMemo, useState } from "react";
import { ArrowLeftRight } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Check, Controls, ErrorText, Output, PaneHeader, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { parseJsonOr } from "./_data/json";
import { diffJson, dotPath, toPatch, type Change } from "./_data/jsondiff";
import { ClearOrExample, DropTextarea, OpenFileButton, Seg, useDeferredText } from "./_data/ui";

const A = '{\n  "name": "Nifkit",\n  "version": 1,\n  "tags": ["json", "csv"],\n  "owner": { "name": "Ada", "email": "ada@example.com" },\n  "beta": true\n}';
const B = '{\n  "owner": { "email": "ada@example.org", "name": "Ada" },\n  "name": "Nifkit",\n  "version": 2,\n  "tags": ["json", "csv", "yaml"],\n  "license": "MIT"\n}';

const short = (v: unknown) => {
  const s = JSON.stringify(v);
  return s === undefined ? "undefined" : s.length > 160 ? s.slice(0, 157) + "..." : s;
};

function parseSide(s: string, tpl: string) {
  if (!s.trim()) return { v: undefined, err: null as string | null };
  try {
    return { v: parseJsonOr(s, tpl), err: null };
  } catch (e) {
    return { v: undefined, err: (e as Error).message };
  }
}

export default function JsonDiff({ t, c }: ToolProps) {
  const [a, setA] = useState(A);
  const [b, setB] = useState(B);
  const [ignoreOrder, setIgnoreOrder] = useState(false);
  const [view, setView] = useState<"list" | "patch">("list");
  const da = useDeferredText(a);
  const db = useDeferredText(b);
  const left = useMemo(() => parseSide(da, t.invalidAt), [da, t.invalidAt]);
  const right = useMemo(() => parseSide(db, t.invalidAt), [db, t.invalidAt]);
  const ready = left.v !== undefined && right.v !== undefined;
  const changes: Change[] = useMemo(() => (ready ? diffJson(left.v, right.v, { ignoreArrayOrder: ignoreOrder }) : []), [ready, left.v, right.v, ignoreOrder]);
  const counts = { add: 0, remove: 0, change: 0 };
  for (const ch of changes) counts[ch.op]++;
  const patch = useMemo(() => JSON.stringify(toPatch(changes), null, 2), [changes]);
  const side = (label: string, v: string, set: (s: string) => void, err: string | null, sample: string) => (
    <div className="min-w-0">
      <PaneHeader label={label}>
        <OpenFileButton label={t.openFile} accept=".json,application/json,text/plain" onText={(s) => set(s)} />
        <ClearOrExample empty={!v} sample={sample} t={t} c={c} onClear={() => set("")} onSample={() => set(sample)} />
      </PaneHeader>
      <DropTextarea className="min-h-64" value={v} onChange={set} label={label} onFile={(s) => set(s)} dir="ltr" />
      <ErrorText msg={err} />
    </div>
  );
  return (
    <div className="space-y-4">
      <Controls>
        <Check label={t.ignoreOrder} v={ignoreOrder} set={setIgnoreOrder} />
        <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => (setA(b), setB(a))}>
          <ArrowLeftRight size={15} aria-hidden="true" />
          {t.swap}
        </Button>
        <Seg label={t.view} value={view} onChange={setView} options={[{ value: "list", label: t.changes }, { value: "patch", label: "JSON Patch" }]} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        {side(t.original, a, setA, left.err, A)}
        {side(t.modified, b, setB, right.err, B)}
      </div>
      {ready && (
        <>
          <Stats>
            <Stat label={t.added} value={counts.add} />
            <Stat label={t.removed} value={counts.remove} />
            <Stat label={t.changed} value={counts.change} />
            <Stat label={t.total} value={changes.length} />
          </Stats>
          {!changes.length ? (
            <Panel className="text-sm font-medium text-semantic-success">{t.identical}</Panel>
          ) : view === "patch" ? (
            <Output value={patch} c={c} label={t.patchLabel} filename="patch.json" rows={14} />
          ) : (
            <Panel className="p-0">
              <ul className="max-h-[32rem] divide-y divide-border overflow-auto">
                {changes.slice(0, 2000).map((ch, i) => (
                  <li key={i} className="flex flex-col gap-1 px-4 py-2.5 sm:flex-row sm:items-start sm:gap-3">
                    <Badge variant={ch.op === "add" ? "success" : ch.op === "remove" ? "error" : "warning"} className="w-fit shrink-0">
                      {ch.op === "add" ? t.added : ch.op === "remove" ? t.removed : t.changed}
                    </Badge>
                    <div className="min-w-0 flex-1 space-y-1" dir="ltr">
                      <code className="block break-all font-mono text-xs font-medium text-text-primary">{dotPath(ch.path)}</code>
                      {ch.op === "change" ? (
                        <div className="break-all font-mono text-xs">
                          <span className="text-semantic-error line-through">{short(ch.from)}</span>
                          <span className="mx-1.5 text-text-muted">→</span>
                          <span className="text-semantic-success">{short(ch.to)}</span>
                        </div>
                      ) : (
                        <div className={`break-all font-mono text-xs ${ch.op === "add" ? "text-semantic-success" : "text-semantic-error"}`}>{short(ch.value)}</div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              {changes.length > 2000 && <p className="px-4 py-2 text-xs text-text-tertiary">{fmt(t.more, { n: changes.length - 2000 })}</p>}
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
