"use client";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CopyButton, FileDrop, Panel, fmt, formatBytes, type ToolProps } from "./kit";
import { Sha256 } from "./_files/hash";
import { tick } from "./_files/entries";
import { Progress, SampleButton, TableBox, td, th, Stat, Stats } from "./_files/ui";
import { samplePair } from "./_files/sample";

const CHUNK = 4 * 1024 * 1024;
const MAX_RANGES = 200;

type Range = { start: number; end: number };
type Result = { identical: boolean; diffBytes: number; ranges: Range[]; moreRanges: boolean; hashA: string; hashB: string; common: number };

const hex = (n: number) => "0x" + n.toString(16).toUpperCase();

function DiffHex({ a, b, at, label }: { a: File; b: File; at: number; label: string }) {
  const [rows, setRows] = useState<{ off: number; x: Uint8Array; y: Uint8Array } | null>(null);
  useEffect(() => {
    let live = true;
    const off = Math.max(0, Math.floor(at / 16) * 16 - 32);
    Promise.all([a.slice(off, off + 128).arrayBuffer(), b.slice(off, off + 128).arrayBuffer()]).then(([x, y]) => live && setRows({ off, x: new Uint8Array(x), y: new Uint8Array(y) }));
    return () => {
      live = false;
    };
  }, [a, b, at]);
  if (!rows) return null;
  const side = (mine: Uint8Array, other: Uint8Array) => (
    <pre className="overflow-auto rounded-xl border border-border bg-surface-section p-3 font-mono text-[12px] leading-5" dir="ltr">
      {Array.from({ length: 8 }, (_, r) => {
        const o = r * 16;
        if (o >= mine.length && o >= other.length) return null;
        return (
          <div key={r} className="whitespace-pre">
            <span className="text-text-tertiary">{(rows.off + o).toString(16).padStart(8, "0")}</span>
            {"  "}
            {Array.from({ length: 16 }, (_, k) => {
              const i = o + k;
              const v = mine[i];
              const diff = v !== other[i];
              return (
                <span key={k} className={diff ? "rounded-sm bg-semantic-error/20 text-semantic-error" : "text-text-primary"}>
                  {v === undefined ? "  " : v.toString(16).padStart(2, "0")}
                  {k < 15 ? " " : ""}
                </span>
              );
            })}
          </div>
        );
      })}
    </pre>
  );
  return (
    <div className="space-y-2">
      <div className="text-xs text-text-tertiary">{label}</div>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="min-w-0">
          <div className="mb-1 text-xs font-medium text-text-secondary">A</div>
          {side(rows.x, rows.y)}
        </div>
        <div className="min-w-0">
          <div className="mb-1 text-xs font-medium text-text-secondary">B</div>
          {side(rows.y, rows.x)}
        </div>
      </div>
    </div>
  );
}

export default function FileCompare({ t, c }: ToolProps) {
  const [a, setA] = useState<File | null>(null);
  const [b, setB] = useState<File | null>(null);
  const [res, setRes] = useState<Result | null>(null);
  const [pct, setPct] = useState<number | null>(null);
  const [sel, setSel] = useState(0);
  const run = useRef(0);

  useEffect(() => {
    if (!a || !b) return;
    const id = ++run.current;
    setRes(null);
    setSel(0);
    (async () => {
      setPct(0);
      const ha = new Sha256(),
        hb = new Sha256();
      const max = Math.max(a.size, b.size);
      const common = Math.min(a.size, b.size);
      const ranges: Range[] = [];
      let diffBytes = 0;
      let open: Range | null = null;
      let moreRanges = false;
      for (let off = 0; off < max; off += CHUNK) {
        if (run.current !== id) return;
        const [x, y] = await Promise.all([a.slice(off, off + CHUNK).arrayBuffer(), b.slice(off, off + CHUNK).arrayBuffer()]);
        const xa = new Uint8Array(x),
          yb = new Uint8Array(y);
        ha.update(xa);
        hb.update(yb);
        const n = Math.min(xa.length, yb.length);
        for (let i = 0; i < n; i++) {
          if (xa[i] !== yb[i]) {
            diffBytes++;
            const p = off + i;
            if (open && open.end === p) open.end = p + 1;
            else {
              if (open) {
                if (ranges.length < MAX_RANGES) ranges.push(open);
                else moreRanges = true;
              }
              open = { start: p, end: p + 1 };
            }
          }
        }
        setPct(((off + CHUNK) / max) * 100);
        await tick();
      }
      if (open) {
        if (ranges.length < MAX_RANGES) ranges.push(open);
        else moreRanges = true;
      }
      if (a.size !== b.size && ranges.length < MAX_RANGES) ranges.push({ start: common, end: max });
      if (run.current !== id) return;
      setRes({ identical: a.size === b.size && diffBytes === 0, diffBytes, ranges, moreRanges, hashA: ha.hex(), hashB: hb.hex(), common });
      setPct(null);
    })();
  }, [a, b]);

  const pick = (which: "a" | "b") => (
    <div className="min-w-0 space-y-2">
      <div className="text-sm font-medium text-text-primary">{which === "a" ? t.fileA : t.fileB}</div>
      <FileDrop c={c} compact onFiles={(f) => (which === "a" ? setA(f[0]) : setB(f[0]))} hint={(which === "a" ? a : b)?.name} />
      {(which === "a" ? a : b) && <div className="text-xs text-text-tertiary tabular-nums">{formatBytes((which === "a" ? a : b)!.size)}</div>}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        {pick("a")}
        {pick("b")}
      </div>
      {!a && !b && (
        <SampleButton
          label={t.trySample}
          onClick={() => {
            const [x, y] = samplePair();
            setA(x);
            setB(y);
          }}
        />
      )}
      {a && b && (
        <div className="flex justify-end">
          <Button size="sm" variant="ghost" onClick={() => (setA(b), setB(a))}>
            {t.swap}
          </Button>
        </div>
      )}
      {pct !== null && <Progress value={pct} label={t.comparing} />}
      {res && a && b && (
        <>
          <Panel className="flex flex-wrap items-center gap-3">
            {res.identical ? <Badge variant="success">{t.identical}</Badge> : <Badge variant="error">{t.different}</Badge>}
            <span className="text-sm text-text-secondary">{res.identical ? t.identicalHint : a.size !== b.size ? fmt(t.sizeDiffers, { d: formatBytes(Math.abs(a.size - b.size)) }) : t.sameSizeDiff}</span>
          </Panel>
          <Stats>
            <Stat label={t.sizeA} value={formatBytes(a.size)} hint={`${a.size.toLocaleString()} ${t.bytes}`} />
            <Stat label={t.sizeB} value={formatBytes(b.size)} hint={`${b.size.toLocaleString()} ${t.bytes}`} />
            <Stat label={t.diffBytes} value={res.diffBytes.toLocaleString()} hint={res.common ? `${((res.diffBytes / res.common) * 100).toFixed(2)}% ${t.ofOverlap}` : undefined} />
            <Stat label={t.firstDiff} value={res.ranges.length ? <span dir="ltr">{hex(res.ranges[0].start)}</span> : "-"} hint={res.ranges.length ? res.ranges[0].start.toLocaleString() : undefined} />
          </Stats>
          <Panel className="space-y-2">
            {[
              ["SHA-256 A", res.hashA],
              ["SHA-256 B", res.hashB],
            ].map(([k, v]) => (
              <div key={k} className="flex flex-wrap items-center gap-2">
                <span className="w-24 text-xs font-medium text-text-tertiary">{k}</span>
                <code className="min-w-0 flex-1 break-all text-xs text-text-primary" dir="ltr">
                  {v}
                </code>
                <CopyButton text={v} c={c} />
              </div>
            ))}
          </Panel>
          {res.ranges.length > 0 && (
            <Panel className="space-y-4">
              <h2 className="text-sm font-semibold text-text-primary">{t.ranges}</h2>
              <TableBox className="max-h-72">
                <table className="w-full">
                  <thead className="sticky top-0 border-b border-border bg-surface-section">
                    <tr>
                      <th className={th}>{t.from}</th>
                      <th className={th}>{t.to}</th>
                      <th className={`${th} text-end`}>{t.length}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {res.ranges.map((r, i) => (
                      <tr key={i} className={`cursor-pointer ${sel === i ? "bg-brand-primary-light/50" : "hover:bg-surface-section"}`} onClick={() => setSel(i)}>
                        <td className={`${td} font-mono text-xs`} dir="ltr">
                          <button type="button" className="text-start">
                            {hex(r.start)}
                          </button>
                        </td>
                        <td className={`${td} font-mono text-xs`} dir="ltr">
                          {hex(r.end - 1)}
                        </td>
                        <td className={`${td} text-end tabular-nums`}>{(r.end - r.start).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableBox>
              {res.moreRanges && <p className="text-xs text-text-tertiary">{fmt(t.moreRanges, { n: MAX_RANGES })}</p>}
              <DiffHex a={a} b={b} at={res.ranges[sel]?.start ?? 0} label={fmt(t.around, { at: hex(res.ranges[sel]?.start ?? 0) })} />
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
