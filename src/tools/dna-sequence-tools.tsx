"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Download } from "@/components/icons";
import { Check, ChipGroup, Controls, CopyButton, DataTable, ErrorText, MoreOptions, Output, Panel, PaneHeader, Segmented, TextInput, download, fmt, useUrlState, type ToolProps } from "./kit";
import {
  TABLE_IDS,
  backTranscribe,
  codonUsage,
  complement,
  composition,
  findOrfs,
  invalidChars,
  isRna,
  meltingTemp,
  molecularWeight,
  parseFasta,
  proteinWeight,
  reverse,
  reverseComplement,
  sixFrames,
  toFasta,
  toThree,
  transcribe,
  translate,
  type SeqRecord,
} from "./_kit-calc/dna";
import { mulberry32 } from "./_kit-calc/rng";
import { SeeAlso } from "./_kit-calc/ui";

type Op = "revcomp" | "complement" | "reverse" | "transcribe" | "backTranscribe" | "translate" | "orfs" | "codons" | "stats";
const OPS: Op[] = ["revcomp", "complement", "reverse", "transcribe", "backTranscribe", "translate", "orfs", "codons", "stats"];

/** A made-up sample: random flanks around one open reading frame, plus a short primer. Deterministic. */
function makeSample() {
  const r = mulberry32(20261209);
  const b = (n: number) => Array.from({ length: n }, () => "ACGT"[Math.floor(r() * 4)]).join("");
  const codons: string[] = [];
  while (codons.length < 96) {
    const c = b(3);
    if (c !== "TAA" && c !== "TAG" && c !== "TGA") codons.push(c);
  }
  const gene = b(48) + "ATG" + codons.join("") + "TAA" + b(36);
  const wrap = (s: string) => s.match(/.{1,60}/g)!.join("\n");
  return `>sample_gene made-up sequence with one ORF\n${wrap(gene)}\n>primer_fwd\nAGCGGATAACAATTTCACACAGGA`;
}
const SAMPLE = makeSample();

export default function DnaSequenceTools({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [op, setOp] = useState<Op>("revcomp");
  const [codeId, setCodeId] = useState(1);
  const [width, setWidth] = useState("60");
  const deferred = useDeferredValue(text);
  useUrlState({
    op: { value: op, set: (v) => OPS.includes(v as Op) && setOp(v as Op), default: "revcomp" },
    code: { value: codeId, set: (v) => TABLE_IDS.includes(v) && setCodeId(v), default: 1 },
  });

  const recs = useMemo(() => parseFasta(deferred), [deferred]);
  const bad = useMemo(() => Array.from(new Set(recs.flatMap((r) => invalidChars(r.seq)))), [recs]);
  const w = Number(width);
  const total = recs.reduce((a, r) => a + r.seq.length, 0);

  const seqOut = useMemo(() => {
    const map: Partial<Record<Op, [(s: string) => string, string]>> = {
      revcomp: [reverseComplement, t.sfx_revcomp],
      complement: [complement, t.sfx_complement],
      reverse: [reverse, t.sfx_reverse],
      transcribe: [transcribe, t.sfx_transcribe],
      backTranscribe: [backTranscribe, t.sfx_backTranscribe],
    };
    const m = map[op];
    if (!m) return null;
    return toFasta(
      recs.map((r) => ({ id: r.id, desc: [r.desc, m[1]].filter(Boolean).join(" "), seq: m[0](r.seq) })),
      w,
    );
  }, [recs, op, w, t]);

  return (
    <div className="space-y-4">
      <TextInput value={text} set={setText} c={c} label={t.input} rows={6} example={SAMPLE} accept=".fa,.fasta,.fna,.ffn,.fas,.txt,.seq,text/*" openLabel={t.open} placeholder={t.placeholder} />
      {recs.length > 0 && (
        <p className="text-xs text-text-tertiary" aria-live="polite">
          {fmt(t.summary, { n: recs.length, len: total.toLocaleString() })}
        </p>
      )}
      {bad.length > 0 && <ErrorText msg={fmt(t.badChars, { chars: bad.slice(0, 12).join(" ") })} />}
      <ChipGroup label={t.operation} options={OPS.map((o) => ({ value: o, label: t[`op_${o}`] }))} value={op} onChange={setOp} />

      {seqOut != null && (
        <>
          <Output value={seqOut} c={c} label={t[`op_${op}`]} filename={`${op}.fasta`} rows={8} />
          <MoreOptions c={c}>
            <Select label={t.lineWidth} value={width} onChange={setWidth} options={["0", "60", "70", "80"].map((x) => ({ value: x, label: x === "0" ? t.oneLine : fmt(t.perLine, { n: x }) }))} containerClassName="w-44" />
          </MoreOptions>
        </>
      )}
      {(op === "translate" || op === "orfs" || op === "codons") && (
        <Controls>
          <Select
            label={t.code}
            value={String(codeId)}
            onChange={(v) => setCodeId(Number(v))}
            options={TABLE_IDS.map((id) => ({ value: String(id), label: `${id}. ${t[`code_${id}`]}` }))}
            searchable
            containerClassName="w-80 max-sm:w-full"
          />
        </Controls>
      )}
      {op === "translate" && <Translate t={t} c={c} recs={recs} codeId={codeId} width={w} />}
      {op === "orfs" && <Orfs t={t} c={c} recs={recs} codeId={codeId} width={w} />}
      {op === "codons" && <Codons t={t} c={c} recs={recs} codeId={codeId} />}
      {op === "stats" && <Stats t={t} recs={recs} />}
      <SeeAlso label={t.seeAlso} items={[["molar-mass-calculator", t.l_molar], ["molarity-calculator", t.l_molarity]]} />
    </div>
  );
}

/* ------------------------------------------------------------- translate */

function Translate({ t, c, recs, codeId, width }: { t: Record<string, string>; c: ToolProps["c"]; recs: SeqRecord[]; codeId: number; width: number }) {
  const [frames, setFrames] = useState<"1" | "3" | "6">("6");
  const [three, setThree] = useState(false);
  const [stopTrim, setStopTrim] = useState(false);
  const out = useMemo(() => {
    const res: SeqRecord[] = [];
    for (const r of recs) {
      const all = frames === "1" ? [{ label: "+1", protein: translate(r.seq, codeId, 0) }] : sixFrames(r.seq, codeId).slice(0, frames === "3" ? 3 : 6);
      for (const f of all) {
        let p = f.protein;
        if (stopTrim) p = p.split("*")[0];
        res.push({ id: r.id, desc: fmt(t.frameDesc, { f: f.label }), seq: three ? toThree(p) : p });
      }
    }
    return res;
  }, [recs, frames, codeId, three, stopTrim, t]);
  return (
    <>
      <Controls>
        <Segmented
          label={t.frames}
          showLabel
          value={frames}
          onChange={setFrames}
          options={[
            { value: "1", label: t.frame1 },
            { value: "3", label: t.frames3 },
            { value: "6", label: t.frames6 },
          ]}
        />
        <Check label={t.threeLetter} v={three} set={setThree} />
        <Check label={t.stopAtFirst} v={stopTrim} set={setStopTrim} />
      </Controls>
      <Panel className="space-y-2">
        <PaneHeader label={t.preview} />
        <div className="max-h-80 space-y-2 overflow-auto" dir="ltr">
          {out.slice(0, 24).map((r, i) => (
            <div key={i} className="font-mono text-[12px] leading-5">
              <span className="me-2 inline-block w-28 truncate align-top text-text-tertiary">
                {r.id} {r.desc.split(" ").pop()}
              </span>
              <span className="break-all">
                {three
                  ? r.seq
                  : Array.from(r.seq.slice(0, 2000)).map((a, j) => (
                      <span key={j} className={a === "*" ? "font-bold text-semantic-error" : a === "M" ? "font-semibold text-semantic-success" : "text-text-primary"}>
                        {a}
                      </span>
                    ))}
              </span>
            </div>
          ))}
        </div>
        <p className="text-xs text-text-tertiary">{t.previewHint}</p>
      </Panel>
      <Output value={toFasta(out, three ? 0 : width)} c={c} label={t.proteinFasta} filename="translation.fasta" rows={6} />
    </>
  );
}

/* ------------------------------------------------------------- ORFs */

function Orfs({ t, c, recs, codeId, width }: { t: Record<string, string>; c: ToolProps["c"]; recs: SeqRecord[]; codeId: number; width: number }) {
  const [minNt, setMinNt] = useState<number | null>(75);
  const [alt, setAlt] = useState(false);
  const [nested, setNested] = useState(false);
  const [partial, setPartial] = useState(false);
  const rows = useMemo(
    () => recs.flatMap((r) => findOrfs(r.seq, { codeId, minNt: Math.max(6, minNt ?? 75), altStarts: alt, nested, partial }).map((o, i) => ({ ...o, rec: r.id, n: i + 1 }))).slice(0, 500),
    [recs, codeId, minNt, alt, nested, partial],
  );
  const fasta = toFasta(
    rows.map((o) => ({ id: `${o.rec}_ORF${o.n}`, desc: `${o.frame} ${o.start}..${o.end} ${o.protein.replace(/\*$/, "").length} aa`, seq: o.protein.replace(/\*$/, "") })),
    width,
  );
  return (
    <>
      <Controls>
        <div className="w-40">
          <NumberField label={t.minLen} value={minNt} onChange={setMinNt} min={6} step={3} suffix="nt" />
        </div>
        <Check label={t.altStarts} v={alt} set={setAlt} />
        <Check label={t.nested} v={nested} set={setNested} />
        <Check label={t.partial} v={partial} set={setPartial} />
      </Controls>
      <DataTable
        title={fmt(t.orfsFound, { n: rows.length })}
        caption={t.op_orfs}
        rows={rows}
        empty={t.noOrfs}
        actions={
          rows.length > 0 && (
            <div className="flex gap-2">
              <CopyButton text={fasta} c={c} />
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(fasta, "orfs.fasta")}>
                <Download size={14} aria-hidden="true" />
                FASTA
              </Button>
            </div>
          )
        }
        columns={[
          ...(recs.length > 1 ? [{ key: "rec", header: t.record, mono: true }] : []),
          { key: "frame", header: t.frame, mono: true },
          { key: "start", header: t.start, numeric: true },
          { key: "end", header: t.end, numeric: true },
          { key: "nt", header: "nt", numeric: true },
          { key: "aa", header: "aa", numeric: true, render: (o) => o.protein.replace(/\*$/, "").length },
          { key: "kda", header: "kDa", numeric: true, render: (o) => (proteinWeight(o.protein) / 1000).toFixed(1) },
          { key: "protein", header: t.protein, mono: true, render: (o) => (o.protein.length > 30 ? o.protein.slice(0, 30) + "…" : o.protein) + (o.complete ? "" : " " + t.open3) },
        ]}
      />
      <p className="text-xs text-text-tertiary">{t.orfHint}</p>
    </>
  );
}

/* ------------------------------------------------------------- codon usage */

function Codons({ t, c, recs, codeId }: { t: Record<string, string>; c: ToolProps["c"]; recs: SeqRecord[]; codeId: number }) {
  const [frame, setFrame] = useState("0");
  const [hideZero, setHideZero] = useState(true);
  // Each record is counted on its own, so reading frames never run across record ends.
  const merged = useMemo(() => {
    const parts = recs.map((r) => codonUsage(r.seq, codeId, Number(frame)));
    if (!parts.length) return { rows: [], total: 0 };
    const tot = parts.reduce((a, p) => a + p.total, 0);
    const base = parts[0].rows.map((row, i) => ({ ...row, count: parts.reduce((a, p) => a + p.rows[i].count, 0) }));
    const byAa = new Map<string, number>();
    for (const r of base) byAa.set(r.aa, (byAa.get(r.aa) ?? 0) + r.count);
    return { total: tot, rows: base.map((r) => ({ ...r, perThousand: tot ? (r.count / tot) * 1000 : 0, fraction: byAa.get(r.aa) ? r.count / byAa.get(r.aa)! : 0 })) };
  }, [recs, codeId, frame]);
  const shown = merged.rows.filter((r) => !hideZero || r.count).sort((a, b) => a.aa.localeCompare(b.aa) || a.codon.localeCompare(b.codon));
  const csv = "codon,aa,count,per_thousand,fraction\n" + merged.rows.map((r) => `${r.codon},${r.aa},${r.count},${r.perThousand.toFixed(2)},${r.fraction.toFixed(3)}`).join("\n");
  return (
    <>
      <Controls>
        <Segmented
          label={t.readingFrame}
          showLabel
          value={frame}
          onChange={setFrame}
          options={["0", "1", "2"].map((f) => ({ value: f, label: `+${Number(f) + 1}` }))}
        />
        <Check label={t.hideZero} v={hideZero} set={setHideZero} />
      </Controls>
      <DataTable
        title={fmt(t.codonsCounted, { n: merged.total })}
        caption={t.op_codons}
        dense
        striped
        rows={shown}
        actions={
          <div className="flex gap-2">
            <CopyButton text={csv} c={c} />
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(csv, "codon-usage.csv", "text/csv;charset=utf-8")}>
              <Download size={14} aria-hidden="true" />
              CSV
            </Button>
          </div>
        }
        columns={[
          { key: "codon", header: t.codon, mono: true },
          { key: "aa", header: t.aminoAcid, render: (r) => `${r.aa} (${toThree(r.aa)})` },
          { key: "count", header: t.count, numeric: true },
          { key: "perThousand", header: t.perThousand, numeric: true, render: (r) => r.perThousand.toFixed(1) },
          { key: "fraction", header: t.fraction, numeric: true, render: (r) => r.fraction.toFixed(2) },
        ]}
      />
      <p className="text-xs text-text-tertiary">{t.codonHint}</p>
    </>
  );
}

/* ------------------------------------------------------------- stats */

function Stats({ t, recs }: { t: Record<string, string>; recs: SeqRecord[] }) {
  const [na, setNa] = useState<number | null>(50);
  const [primer, setPrimer] = useState<number | null>(250);
  const rows = recs.map((r) => {
    const comp = composition(r.seq);
    const rna = isRna(r.seq);
    const tm = comp.length <= 120 ? meltingTemp(r.seq, na ?? 50, primer ?? 250) : null;
    return { r, comp, rna, tm };
  });
  return (
    <>
      <Controls>
        <div className="w-36">
          <NumberField label={t.sodium} value={na} onChange={setNa} min={1} max={2000} suffix="mM" />
        </div>
        <div className="w-36">
          <NumberField label={t.primerConc} value={primer} onChange={setPrimer} min={1} max={100000} suffix="nM" />
        </div>
      </Controls>
      <DataTable
        caption={t.op_stats}
        rows={rows}
        columns={[
          { key: "id", header: t.record, mono: true, render: (x) => x.r.id },
          { key: "len", header: t.length, numeric: true, render: (x) => x.comp.length.toLocaleString() },
          { key: "type", header: t.type, render: (x) => (x.rna ? "RNA" : "DNA") },
          { key: "gc", header: "GC %", numeric: true, render: (x) => x.comp.gc.toFixed(2) },
          { key: "at", header: t.atPct, numeric: true, render: (x) => x.comp.at.toFixed(2) },
          { key: "mw", header: t.mwSingle, numeric: true, render: (x) => Math.round(molecularWeight(x.r.seq, x.rna ? "ssRNA" : "ssDNA")).toLocaleString() },
          { key: "mwd", header: t.mwDouble, numeric: true, render: (x) => (x.rna ? "-" : Math.round(molecularWeight(x.r.seq, "dsDNA")).toLocaleString()) },
          { key: "tm", header: t.tmNN, numeric: true, render: (x) => (x.tm?.nn != null ? x.tm.nn.toFixed(1) : "-") },
          { key: "tmb", header: t.tmBasic, numeric: true, render: (x) => (x.tm ? x.tm.basic.toFixed(1) : "-") },
          { key: "tms", header: t.tmSalt, numeric: true, render: (x) => (x.tm ? x.tm.salt.toFixed(1) : "-") },
          { key: "counts", header: t.counts, mono: true, wrap: true, render: (x) => ["A", "C", "G", x.rna ? "U" : "T"].map((b) => `${b}:${x.comp.counts[b] ?? 0}`).join(" ") + (x.comp.other ? ` ${t.otherShort}:${x.comp.other}` : "") },
        ]}
      />
      <p className="text-xs text-text-tertiary">{t.statsHint}</p>
    </>
  );
}
