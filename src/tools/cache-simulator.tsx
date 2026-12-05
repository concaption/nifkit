"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { NumberField } from "@/components/ui/NumberField";
import { Controls, CopyButton, ErrorText, Field, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DataTable, H } from "./_eng-computer/ui";
import { simulateCache, type Policy } from "./_eng-computer/cache";
import { cn } from "@/lib/utils";

const EXAMPLES = [
  { key: "exHp", trace: "22 26 22 26 16 3 16 18", fmt: "dec" as const, cache: 8, block: 1, ways: 1, bits: 5 },
  { key: "exAssoc", trace: "0 8 0 6 8", fmt: "dec" as const, cache: 4, block: 1, ways: 2, bits: 8 },
  { key: "exHex", trace: "0x0000 0x0004 0x0010 0x0084 0x0008 0x00A0 0x0004 0x0400 0x0084 0x008C 0x0C00 0x0010", fmt: "hex" as const, cache: 64, block: 16, ways: 2, bits: 16 },
];

const WAYS = [1, 2, 4, 8, 16];

export default function CacheSimulator({ t, c }: ToolProps) {
  const [cacheB, setCacheB] = useState<number | null>(64);
  const [blockB, setBlockB] = useState<number | null>(16);
  const [ways, setWays] = useState("2");
  const [policy, setPolicy] = useState<Policy>("lru");
  const [bits, setBits] = useState<number | null>(16);
  const [afmt, setAfmt] = useState<"hex" | "dec">("hex");
  const [trace, setTrace] = useState(EXAMPLES[2].trace);

  const addrs = useMemo(() => {
    const parts = trace.split(/[\s,;]+/).filter(Boolean);
    const out: number[] = [];
    for (const p of parts) {
      let v: number;
      if (/^0x[0-9a-f]+$/i.test(p)) v = parseInt(p.slice(2), 16);
      else if (/^0b[01]+$/i.test(p)) v = parseInt(p.slice(2), 2);
      else if (afmt === "hex" && /^[0-9a-f]+$/i.test(p)) v = parseInt(p, 16);
      else if (afmt === "dec" && /^\d+$/.test(p)) v = +p;
      else return null;
      out.push(v);
    }
    return out.length ? out : null;
  }, [trace, afmt]);

  const totalBlocks = (cacheB ?? 0) / (blockB ?? 1);
  const w = ways === "full" ? totalBlocks : +ways;
  const A = bits ?? 16;
  const res = useMemo(() => {
    if (!addrs) return t.errTrace;
    if (addrs.some((a) => a >= 2 ** A)) return fmt(t.errAddr, { n: A });
    const r = simulateCache(addrs, { cacheBytes: cacheB ?? 0, blockBytes: blockB ?? 0, ways: w, policy, addrBits: A });
    return typeof r === "string" ? t["err_" + r] : r;
  }, [addrs, cacheB, blockB, w, policy, A, t]);

  const hexW = Math.ceil(A / 4);
  const hx = (v: number) => "0x" + v.toString(16).toUpperCase().padStart(hexW, "0");
  const load = (k: number) => {
    const e = EXAMPLES[k];
    setTrace(e.trace);
    setAfmt(e.fmt);
    setCacheB(e.cache);
    setBlockB(e.block);
    setWays(String(e.ways));
    setBits(e.bits);
  };

  const r = typeof res === "string" ? null : res;
  const g = r?.geo;
  const summary = r ? r.accesses.map((a) => (a.hit ? "H" : "M")).join(" ") : "";

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-36"><NumberField label={t.cacheSize} value={cacheB} min={1} max={1 << 30} onChange={setCacheB} suffix="B" /></div>
        <div className="w-36"><NumberField label={t.blockSize} value={blockB} min={1} max={1 << 20} onChange={setBlockB} suffix="B" /></div>
        <Select label={t.mapping} size="sm" value={ways} onChange={setWays} options={[...WAYS.map((k) => ({ value: String(k), label: k === 1 ? t.direct : fmt(t.nWay, { n: k }) })), { value: "full", label: t.fully }]} containerClassName="w-48" />
        <Segmented label={t.policy} showLabel value={policy} options={[{ value: "lru", label: "LRU" }, { value: "fifo", label: "FIFO" }, { value: "random", label: t.random }]} onChange={setPolicy} />
        <div className="w-32"><NumberField label={t.addrBits} value={bits} min={4} max={48} onChange={setBits} /></div>
      </Controls>
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="cache-trace" className="text-sm font-medium text-text-primary">{t.trace}</label>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented label={t.format} value={afmt} options={[{ value: "hex", label: "Hex" }, { value: "dec", label: t.decimal }]} onChange={setAfmt} />
            <Select size="sm" aria-label={t.example} value="" placeholder={t.pickExample} onChange={(v) => load(+v)} options={EXAMPLES.map((e, i) => ({ value: String(i), label: t[e.key] }))} containerClassName="w-56" />
          </div>
        </div>
        <textarea id="cache-trace" className="code-field min-h-24" dir="ltr" spellCheck={false} value={trace} onChange={(e) => setTrace(e.target.value)} />
        <p className="text-xs text-text-tertiary">{t.traceHint}</p>
        {typeof res === "string" && <ErrorText msg={res} />}
      </Panel>

      {r && g && (
        <>
          <Panel className="space-y-4">
            <Stats>
              <Stat label={t.lines} value={g.blocks} hint={fmt(t.setsWays, { s: g.sets, w: g.ways })} />
              <Stat live label={t.hitRate} value={`${((r.hits / r.accesses.length) * 100).toFixed(1)}%`} hint={fmt(t.hm, { h: r.hits, m: r.misses })} />
              <Stat label={t.missRate} value={`${((r.misses / r.accesses.length) * 100).toFixed(1)}%`} />
              <Stat label={t.threeC} value={<span className="text-base" dir="ltr">{r.counts.compulsory} / {r.counts.conflict} / {r.counts.capacity}</span>} hint={t.threeCHint} />
            </Stats>
            <div>
              <p className="label">{fmt(t.layout, { n: A })}</p>
              <div className="flex h-10 overflow-hidden rounded-xl border border-border text-xs font-medium" dir="ltr">
                {[["tag", g.tagBits, "bg-brand-primary-light text-brand-primary"], ["index", g.indexBits, "bg-semantic-info-muted text-semantic-info-muted-foreground"], ["offset", g.offsetBits, "bg-semantic-warning-muted text-semantic-warning-muted-foreground"]].map(([k, n, cls]) =>
                  (n as number) > 0 ? (
                    <div key={k as string} className={cn("flex items-center justify-center border-e border-border last:border-e-0", cls as string)} style={{ flexGrow: n as number, flexBasis: 0 }}>
                      {t[k as string]} {n}
                    </div>
                  ) : null,
                )}
              </div>
            </div>
          </Panel>
          <Panel>
            <H end={<CopyButton text={summary} c={c} />}>{t.accesses}</H>
            <DataTable
              className="max-h-[32rem]"
              head={["#", t.address, t.binary, t.tag, t.index, t.offset, t.result, t.evicted]}
              rows={r.accesses.map((a, i) => {
                const b = a.addr.toString(2).padStart(A, "0");
                return [
                  i + 1,
                  <span key="a" className="font-mono">{afmt === "hex" ? hx(a.addr) : a.addr}</span>,
                  <span key="b" className="font-mono text-xs">
                    <span className="text-brand-primary">{b.slice(0, g.tagBits)}</span>
                    {g.indexBits > 0 && <span className="ms-1 text-semantic-info">{b.slice(g.tagBits, g.tagBits + g.indexBits)}</span>}
                    {g.offsetBits > 0 && <span className="ms-1 text-semantic-warning">{b.slice(g.tagBits + g.indexBits)}</span>}
                  </span>,
                  <span key="t" className="font-mono">{"0x" + a.tag.toString(16).toUpperCase()}</span>,
                  a.set,
                  a.offset,
                  a.hit ? <b key="h" className="text-semantic-success">{t.hit}</b> : <span key="m" className="text-semantic-error">{t.miss} <span className="text-xs text-text-tertiary">({t["m_" + a.miss]})</span></span>,
                  a.evicted === null ? "" : <span key="e" className="font-mono text-xs">{fmt(t.blockN, { n: a.evicted })}</span>,
                ];
              })}
            />
          </Panel>
          <Panel>
            <H>{t.finalState}</H>
            {g.sets <= 128 ? (
              <DataTable
                className="max-h-[28rem]"
                head={[t.set, ...Array.from({ length: Math.min(g.ways, 16) }, (_, i) => fmt(t.wayN, { n: i }))]}
                rows={r.sets.map((s, i) => [i, ...s.slice(0, 16).map((l, k) => (l.valid ? <span key={k} className="font-mono text-xs">{fmt(t.lineText, { tag: "0x" + l.tag.toString(16).toUpperCase(), b: l.block })}</span> : <span key={k} className="text-text-tertiary">{t.empty}</span>))])}
              />
            ) : (
              <p className="text-sm text-text-tertiary">{fmt(t.tooManySets, { n: g.sets })}</p>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
