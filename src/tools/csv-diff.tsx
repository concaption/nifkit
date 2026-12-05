"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { Check, Controls, DownloadButton, Segmented, fmt, type ToolProps } from "./kit";
import { DiffStats } from "./_text-2/DiffView";
import { TwoPanes } from "./_text-2/TwoPanes";
import { guessDelim, parseCsv, toCsv } from "./csv";
import { diffLines } from "./_text-2/diff";

const A = `id,name,email,plan
1,Ada Lovelace,ada@example.com,pro
2,Alan Turing,alan@example.com,free
3,Grace Hopper,grace@example.com,pro
4,Linus T,linus@example.com,free`;
const B = `id,name,email,plan
1,Ada Lovelace,ada@example.com,team
3,Grace Hopper,grace.hopper@example.com,pro
4,Linus T,linus@example.com,free
5,Margaret Hamilton,margaret@example.com,pro`;

type RowRes = { k: "add" | "del" | "chg" | "eq"; key: string; a?: string[]; b?: string[]; changed?: Set<number> };

export default function CsvDiff({ t, c }: ToolProps) {
  const [a, setA] = useState(A);
  const [b, setB] = useState(B);
  const [header, setHeader] = useState(true);
  const [keyCol, setKeyCol] = useState("0");
  const [trim, setTrim] = useState(true);
  const [ci, setCi] = useState(false);
  const [show, setShow] = useState<"changes" | "all">("changes");
  const da = useDeferredValue(a),
    db = useDeferredValue(b);

  const res = useMemo(() => {
    const ra = parseCsv(da, guessDelim(da)),
      rb = parseCsv(db, guessDelim(db));
    const ha = header ? ra[0] ?? [] : [],
      hb = header ? rb[0] ?? [] : [];
    const A = header ? ra.slice(1) : ra,
      B = header ? rb.slice(1) : rb;
    const width = Math.max(ha.length, hb.length, ...A.map((r) => r.length), ...B.map((r) => r.length), 0);
    const cols = header ? (hb.length >= ha.length ? hb : ha) : Array.from({ length: width }, (_, i) => fmt(t.colN, { n: i + 1 }));
    // map B columns onto A columns by header name when headers exist
    const mapB = header ? ha.map((h) => hb.indexOf(h)) : Array.from({ length: width }, (_, i) => i);
    const cell = (s: string | undefined) => {
      let v = s ?? "";
      if (trim) v = v.trim();
      if (ci) v = v.toLowerCase();
      return v;
    };
    const rowsOut: RowRes[] = [];
    const usedCols = header ? ha.length : width;
    const bAligned = (r: string[]) => (header ? ha.map((_, i) => (mapB[i] >= 0 ? r[mapB[i]] ?? "" : "")) : r);
    const cmp = (ra: string[], rb: string[]) => {
      const ch = new Set<number>();
      const al = bAligned(rb);
      for (let i = 0; i < usedCols; i++) if (cell(ra[i]) !== cell(al[i])) ch.add(i);
      return ch;
    };
    if (keyCol === "pos" || keyCol === "row") {
      if (keyCol === "pos") {
        const n = Math.max(A.length, B.length);
        for (let i = 0; i < n; i++) {
          if (i >= A.length) rowsOut.push({ k: "add", key: `#${i + 1}`, b: B[i] });
          else if (i >= B.length) rowsOut.push({ k: "del", key: `#${i + 1}`, a: A[i] });
          else {
            const ch = cmp(A[i], B[i]);
            rowsOut.push({ k: ch.size ? "chg" : "eq", key: `#${i + 1}`, a: A[i], b: B[i], changed: ch });
          }
        }
      } else {
        const sa = A.map((r) => r.map(cell).join("\u0001")),
          sb = B.map((r) => bAligned(r).map(cell).join("\u0001"));
        for (const o of diffLines(sa, sb)) {
          if (o.k === "eq") rowsOut.push({ k: "eq", key: `#${o.b! + 1}`, a: A[o.a!], b: B[o.b!] });
          else if (o.k === "del") rowsOut.push({ k: "del", key: `#${o.a! + 1}`, a: A[o.a!] });
          else rowsOut.push({ k: "add", key: `#${o.b! + 1}`, b: B[o.b!] });
        }
      }
    } else {
      const ki = Number(keyCol);
      const kb = header ? mapB[ki] ?? ki : ki;
      const mb = new Map<string, string[]>();
      const dup = new Set<string>();
      for (const r of B) {
        const k = cell(r[kb]);
        if (mb.has(k)) dup.add(k);
        mb.set(k, r);
      }
      const seen = new Set<string>();
      for (const r of A) {
        const k = cell(r[ki]);
        if (seen.has(k)) dup.add(k);
        seen.add(k);
        const o = mb.get(k);
        if (!o) rowsOut.push({ k: "del", key: r[ki] ?? "", a: r });
        else {
          const ch = cmp(r, o);
          rowsOut.push({ k: ch.size ? "chg" : "eq", key: r[ki] ?? "", a: r, b: o, changed: ch });
        }
      }
      for (const r of B) if (!seen.has(cell(r[kb]))) rowsOut.push({ k: "add", key: r[kb] ?? "", b: r });
      return { rowsOut, cols: header ? ha : cols, ha, hb, mapB, dup: dup.size, bAligned };
    }
    return { rowsOut, cols: header ? ha : cols, ha, hb, mapB, dup: 0, bAligned };
  }, [da, db, header, keyCol, trim, ci, t]);

  const n = { add: 0, del: 0, chg: 0, eq: 0 };
  for (const r of res.rowsOut) n[r.k]++;
  const addedCols = res.hb.filter((h) => !res.ha.includes(h));
  const removedCols = res.ha.filter((h) => !res.hb.includes(h));
  const visible = show === "all" ? res.rowsOut : res.rowsOut.filter((r) => r.k !== "eq");
  const report = useMemo(() => {
    const rows: string[][] = [[t.status, t.key, ...res.cols.map(String)]];
    for (const r of res.rowsOut) {
      if (r.k === "eq") continue;
      const label = r.k === "add" ? t.dvAdded : r.k === "del" ? t.dvRemoved : t.dvChanged;
      const bb = r.b ? res.bAligned(r.b) : undefined;
      rows.push([label, r.key, ...res.cols.map((_, i) => (r.k === "chg" && r.changed?.has(i) ? `${r.a?.[i] ?? ""} -> ${bb?.[i] ?? ""}` : (r.k === "add" ? bb?.[i] : r.a?.[i]) ?? ""))]);
    }
    return toCsv(rows);
  }, [res, t]);
  const keyOptions = [
    { value: "pos", label: t.byPosition },
    { value: "row", label: t.byContent },
    ...res.cols.map((h, i) => ({ value: String(i), label: fmt(t.keyIs, { name: h || fmt(t.colN, { n: i + 1 }) }) })),
  ];
  return (
    <div className="space-y-4">
      <TwoPanes a={a} setA={setA} b={b} setB={setB} labelA={t.original} labelB={t.changed} c={c} openLabel={t.open} swapLabel={t.swap} accept=".csv,.tsv,.txt,text/csv" idPrefix="cd" />
      <Controls>
        <Select label={t.matchBy} value={keyOptions.some((o) => o.value === keyCol) ? keyCol : "pos"} onChange={setKeyCol} options={keyOptions} />
        <Check label={t.header} v={header} set={setHeader} />
        <Check label={t.trim} v={trim} set={setTrim} />
        <Check label={t.ignoreCase} v={ci} set={setCi} />
        <Segmented label={t.show} value={show} onChange={setShow} options={[{ value: "changes", label: t.onlyChanges }, { value: "all", label: t.allRows }]} />
      </Controls>
      <DiffStats t={t} add={n.add} del={n.del} chg={n.chg} eq={n.eq} />
      {(addedCols.length > 0 || removedCols.length > 0) && (
        <p className="text-sm text-text-secondary">
          {addedCols.length > 0 && fmt(t.colsAdded, { list: addedCols.join(", ") })} {removedCols.length > 0 && fmt(t.colsRemoved, { list: removedCols.join(", ") })}
        </p>
      )}
      {res.dup > 0 && <p className="text-sm text-semantic-warning">{fmt(t.dupKeys, { n: res.dup })}</p>}
      <div className="flex justify-end">
        <DownloadButton data={report} filename="csv-diff-report.csv" c={c} label={t.report} disabled={!n.add && !n.del && !n.chg} />
      </div>
      {visible.length === 0 ? (
        <p className="panel text-sm text-semantic-success">{t.dvNoDiff}</p>
      ) : (
        <div className="max-h-[70vh] overflow-auto rounded-2xl border border-border bg-surface-card">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface-section text-xs text-text-secondary">
              <tr>
                <th scope="col" className="px-3 py-2 text-start font-medium">{t.status}</th>
                {res.cols.map((h, i) => (
                  <th key={i} scope="col" className="whitespace-nowrap px-3 py-2 text-start font-medium" dir="auto">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.slice(0, 2000).map((r, ri) => {
                const bb = r.b ? res.bAligned(r.b) : undefined;
                return (
                  <tr key={ri} className={r.k === "add" ? "border-t border-border bg-semantic-success/10" : r.k === "del" ? "border-t border-border bg-semantic-error/10" : "border-t border-border"}>
                    <td className="px-3 py-1.5">
                      <Badge variant={r.k === "add" ? "success" : r.k === "del" ? "error" : r.k === "chg" ? "warning" : "default"}>{r.k === "add" ? t.dvAdded : r.k === "del" ? t.dvRemoved : r.k === "chg" ? t.dvChanged : t.dvSame}</Badge>
                    </td>
                    {res.cols.map((_, i) => {
                      const changed = r.k === "chg" && r.changed?.has(i);
                      return (
                        <td key={i} className="max-w-xs px-3 py-1.5 align-top" dir="auto">
                          {changed ? (
                            <>
                              <span className="block text-semantic-error line-through">{r.a?.[i] ?? ""}</span>
                              <span className="block font-medium text-semantic-success">{bb?.[i] ?? ""}</span>
                            </>
                          ) : (
                            (r.k === "add" ? bb?.[i] : r.a?.[i]) ?? ""
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
