"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Controls, Field, Output, type ToolProps } from "./kit";
import { DiffStats } from "./_text-2/DiffView";
import { TwoPanes } from "./_text-2/TwoPanes";
import { countRows, diffLines, splitLines, toRows, unifiedDiff } from "./_text-2/diff";

const A = `def greet(name):
    print("Hello " + name)

def main():
    greet("world")
    return 0
`;
const B = `def greet(name, punctuation="!"):
    print(f"Hello {name}{punctuation}")

def main():
    greet("world")
    greet("patch", "?")
    return 0
`;

export default function DiffToPatch({ t, c }: ToolProps) {
  const [a, setA] = useState(A);
  const [b, setB] = useState(B);
  const [aName, setAName] = useState("src/app.py");
  const [bName, setBName] = useState("src/app.py");
  const [ctx, setCtx] = useState<number | null>(3);
  const [git, setGit] = useState(true);
  const [ignoreWs, setIgnoreWs] = useState(false);
  const da = useDeferredValue(a),
    db = useDeferredValue(b);
  const norm = useMemo(() => (ignoreWs ? (s: string) => s.replace(/\s+/g, " ").trim() : undefined), [ignoreWs]);
  const patch = useMemo(() => unifiedDiff(da, db, { aName: aName || "a.txt", bName: bName || aName || "b.txt", context: Math.max(0, ctx ?? 3), git, norm }), [da, db, aName, bName, ctx, git, norm]);
  const counts = useMemo(() => {
    const A = splitLines(da),
      B = splitLines(db);
    return countRows(toRows(diffLines(A, B, norm), A, B));
  }, [da, db, norm]);
  const hunks = (patch.match(/^@@ /gm) ?? []).length;
  const file = (bName || aName || "changes").split("/").pop()!.replace(/\.[^.]+$/, "") + ".patch";
  return (
    <div className="space-y-4">
      <TwoPanes a={a} setA={setA} b={b} setB={setB} labelA={t.original} labelB={t.changed} c={c} openLabel={t.open} swapLabel={t.swap} idPrefix="dp" />
      <Controls>
        <Field label={t.aName} htmlFor="dp-an">
          <input id="dp-an" className="field w-44 font-mono" dir="ltr" value={aName} onChange={(e) => setAName(e.target.value)} />
        </Field>
        <Field label={t.bName} htmlFor="dp-bn">
          <input id="dp-bn" className="field w-44 font-mono" dir="ltr" value={bName} onChange={(e) => setBName(e.target.value)} />
        </Field>
        <NumberField label={t.context} value={ctx} onChange={setCtx} min={0} max={50} />
        <Check label={t.gitFormat} v={git} set={setGit} />
        <Check label={t.ignoreWs} v={ignoreWs} set={setIgnoreWs} />
      </Controls>
      <DiffStats t={t} add={counts.add} del={counts.del} chg={counts.chg} eq={counts.eq} />
      {patch ? (
        <>
          <p className="text-xs text-text-tertiary">{t.hunks.replace("{n}", String(hunks))}</p>
          <Output value={patch} c={c} label={t.patch} filename={file} rows={Math.min(24, patch.split("\n").length + 1)} />
          <p className="text-xs text-text-tertiary" dir="auto">{git ? t.applyGit : t.applyPatch}</p>
        </>
      ) : (
        <p className="panel text-sm text-semantic-success">{t.dvNoDiff}</p>
      )}
    </div>
  );
}
