"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Check, Controls, ErrorText, Field, Segmented, type ToolProps } from "./kit";
import { DiffStats, DiffView } from "./_text-2/DiffView";
import { TwoPanes } from "./_text-2/TwoPanes";
import { ChangeTable } from "./_text-2/ui";
import { canonicalXml, compareXml, parseXml } from "./_text-2/xml";

const A = `<?xml version="1.0"?>
<catalog version="1">
  <book id="b1" lang="en">
    <title>Dune</title>
    <price currency="USD">9.99</price>
  </book>
  <book id="b2">
    <title>Emma</title>
    <price currency="USD">4.50</price>
  </book>
</catalog>`;
const B = `<?xml version="1.0"?>
<catalog version="2">
  <book lang="en" id="b1">
    <title>Dune</title>
    <price currency="EUR">9.99</price>
    <stock>12</stock>
  </book>
  <book id="b3">
    <title>Ulysses</title>
    <price currency="USD">7.25</price>
  </book>
</catalog>`;

export default function XmlDiff({ t, c }: ToolProps) {
  const [a, setA] = useState(A);
  const [b, setB] = useState(B);
  const [view, setView] = useState<"semantic" | "text">("semantic");
  const [ws, setWs] = useState(true);
  const [local, setLocal] = useState(false);
  const [comments, setComments] = useState(false);
  const [keyAttr, setKeyAttr] = useState("id");
  const da = useDeferredValue(a),
    db = useDeferredValue(b);
  const out = useMemo(() => {
    const pa = parseXml(da),
      pb = parseXml(db);
    if (pa.err || pb.err) return { err: [pa.err && `${t.original}: ${pa.err}`, pb.err && `${t.changed}: ${pb.err}`].filter(Boolean).join(" · ") };
    const o = { ws, local, keyAttr: keyAttr.trim(), comments };
    const ra = pa.doc!.documentElement,
      rb = pb.doc!.documentElement;
    return { changes: compareXml(ra, rb, o), na: canonicalXml(ra, o) + "\n", nb: canonicalXml(rb, o) + "\n" };
  }, [da, db, ws, local, keyAttr, comments, t]);
  const n = { add: 0, del: 0, chg: 0 };
  if ("changes" in out) for (const x of out.changes!) n[x.k]++;
  return (
    <div className="space-y-4">
      <TwoPanes a={a} setA={setA} b={b} setB={setB} labelA={t.original} labelB={t.changed} c={c} openLabel={t.open} swapLabel={t.swap} accept=".xml,.svg,.xsd,.xsl,.xslt,.config,.plist,.csproj,.pom,.rss,.atom,text/xml,application/xml" idPrefix="xd" />
      <Controls>
        <Segmented label={t.view} value={view} onChange={setView} options={[{ value: "semantic", label: t.semantic }, { value: "text", label: t.normalized }]} />
        <Field label={t.keyAttr} htmlFor="xd-key" hint={t.keyAttrHint}>
          <input id="xd-key" className="field w-28 font-mono" dir="ltr" value={keyAttr} onChange={(e) => setKeyAttr(e.target.value)} />
        </Field>
        <Check label={t.ignoreWs} v={ws} set={setWs} />
        <Check label={t.ignorePrefix} v={local} set={setLocal} />
        <Check label={t.compareComments} v={comments} set={setComments} />
      </Controls>
      {"err" in out ? (
        <ErrorText msg={out.err} />
      ) : view === "semantic" ? (
        <>
          <DiffStats t={t} add={n.add} del={n.del} chg={n.chg} />
          <ChangeTable changes={out.changes!} t={t} c={c} />
          <p className="text-xs text-text-tertiary">{t.semanticNote}</p>
        </>
      ) : (
        <>
          <p className="text-xs text-text-tertiary">{t.normalizedNote}</p>
          <DiffView a={out.na!} b={out.nb!} t={t} c={c} aName="a.xml" bName="b.xml" />
        </>
      )}
    </div>
  );
}
