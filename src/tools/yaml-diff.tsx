"use client";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Check, Controls, ErrorText, Segmented, type ToolProps } from "./kit";
import { DiffStats, DiffView } from "./_text-2/DiffView";
import { TwoPanes } from "./_text-2/TwoPanes";
import { ChangeTable } from "./_text-2/ui";
import { deepDiff } from "./_text-2/deep";

const A = `service: checkout
version: 1.4.0
replicas: 2
env:
  LOG_LEVEL: info
  REGION: eu-west-1
ports: [80, 443]
features:
  - search
  - cart
`;
const B = `# reordered keys, same meaning where unchanged
version: 1.5.0
service: checkout
env:
  REGION: eu-west-1
  LOG_LEVEL: debug
  TIMEOUT: 30
ports: [80, 443]
replicas: "2"
features:
  - cart
  - search
  - wishlist
`;

export default function YamlDiff({ t, c }: ToolProps) {
  const [a, setA] = useState(A);
  const [b, setB] = useState(B);
  const [view, setView] = useState<"semantic" | "text">("semantic");
  const [arrayOrder, setArrayOrder] = useState(true);
  const da = useDeferredValue(a),
    db = useDeferredValue(b);
  const [yaml, setYaml] = useState<typeof import("js-yaml") | null>(null);
  useEffect(() => {
    import("js-yaml").then((m) => setYaml(() => m));
  }, []);
  const out = useMemo(() => {
    if (!yaml) return null;
    const parse = (s: string, label: string) => {
      try {
        const docs: unknown[] = [];
        yaml.loadAll(s, (d) => docs.push(d));
        return { v: docs.length <= 1 ? docs[0] ?? null : docs };
      } catch (e) {
        return { err: `${label}: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}` };
      }
    };
    const pa = parse(da, t.original),
      pb = parse(db, t.changed);
    if ("err" in pa || "err" in pb) return { err: [pa.err, pb.err].filter(Boolean).join(" · ") };
    const changes = deepDiff(pa.v, pb.v, { arrayOrder, typeNote: t.typeChange });
    const dump = (v: unknown) => yaml.dump(v, { sortKeys: true, lineWidth: -1, noRefs: true });
    return { changes, na: dump(pa.v), nb: dump(pb.v) };
  }, [yaml, da, db, arrayOrder, t]);
  const n = { add: 0, del: 0, chg: 0 };
  if (out && "changes" in out) for (const x of out.changes!) n[x.k]++;
  return (
    <div className="space-y-4">
      <TwoPanes a={a} setA={setA} b={b} setB={setB} labelA={t.original} labelB={t.changed} c={c} openLabel={t.open} swapLabel={t.swap} accept=".yaml,.yml,.json,text/*" idPrefix="yd" />
      <Controls>
        <Segmented label={t.view} value={view} onChange={setView} options={[{ value: "semantic", label: t.semantic }, { value: "text", label: t.normalized }]} />
        {view === "semantic" && <Check label={t.arrayOrder} v={arrayOrder} set={setArrayOrder} />}
      </Controls>
      {out && "err" in out ? (
        <ErrorText msg={out.err} />
      ) : out ? (
        view === "semantic" ? (
          <>
            <DiffStats t={t} add={n.add} del={n.del} chg={n.chg} />
            <ChangeTable changes={out.changes!} t={t} c={c} />
            <p className="text-xs text-text-tertiary">{t.semanticNote}</p>
          </>
        ) : (
          <>
            <p className="text-xs text-text-tertiary">{t.normalizedNote}</p>
            <DiffView a={out.na!} b={out.nb!} t={t} c={c} aName="a.yaml" bName="b.yaml" />
          </>
        )
      ) : null}
    </div>
  );
}
