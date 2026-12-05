"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { NumberField } from "@/components/ui/NumberField";
import { Controls, CopyButton, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DataTable, H, Mono } from "./_eng-computer/ui";
import { allSafe, needOf, request, safety, type Safety, type Vec } from "./_eng-computer/banker";

type Grid = string[][];
const RES = "ABCDEFGH".split("");
const resize = (g: Grid, r: number, c: number): Grid => Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => g[i]?.[j] ?? "0"));
const toGrid = (m: number[][]): Grid => m.map((r) => r.map(String));
const vecStr = (v: Vec) => `(${v.join(", ")})`;

const CLASSIC = {
  alloc: [[0, 1, 0], [2, 0, 0], [3, 0, 2], [2, 1, 1], [0, 0, 2]],
  max: [[7, 5, 3], [3, 2, 2], [9, 0, 2], [2, 2, 2], [4, 3, 3]],
  avail: [3, 3, 2],
  total: [10, 5, 7],
};

function MatrixInput({ label, g, set, rowLabel, cols }: { label: string; g: Grid; set: (g: Grid) => void; rowLabel: (i: number) => string; cols: string[] }) {
  return (
    <div className="min-w-0">
      <p className="label">{label}</p>
      <div className="overflow-auto" dir="ltr">
        <table className="border-collapse text-sm">
          <thead>
            <tr>
              <th />
              {cols.map((c) => (
                <th key={c} scope="col" className="px-1 pb-1 text-center text-xs font-medium text-text-secondary">{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {g.map((row, i) => (
              <tr key={i}>
                <th scope="row" className="pe-2 text-start text-xs font-medium text-text-secondary">{rowLabel(i)}</th>
                {row.map((v, j) => (
                  <td key={j} className="p-0.5">
                    <input className="field h-9 w-14 px-2 text-center" inputMode="numeric" value={v} aria-label={`${label} ${rowLabel(i)} ${cols[j]}`} onChange={(e) => set(g.map((r, a) => (a === i ? r.map((x, b) => (b === j ? e.target.value : x)) : r)))} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SafetyView({ s, t, cols }: { s: Safety; t: Record<string, string>; cols: string[] }) {
  return (
    <div className="space-y-3">
      <p className={s.safe ? "text-semantic-success font-semibold" : "text-semantic-error font-semibold"}>
        {s.safe ? t.safe : fmt(t.unsafe, { list: s.finish.flatMap((f, i) => (f ? [] : ["P" + i])).join(", ") })}
      </p>
      {s.safe && (
        <p className="text-sm text-text-secondary">
          {t.sequence}: <Mono className="text-base">{"<" + s.sequence.map((i) => "P" + i).join(", ") + ">"}</Mono>
        </p>
      )}
      <DataTable
        head={[t.pass, t.process, `${t.need} (${cols.join(" ")})`, t.work, t.fits, t.workAfter]}
        rows={s.steps.map((st) => [st.pass, "P" + st.p, vecStr(st.need), vecStr(st.work), st.ok ? <b key="y" className="text-semantic-success">{t.yes}</b> : <span key="n" className="text-text-tertiary">{t.no}</span>, st.workAfter ? vecStr(st.workAfter) : ""])}
        highlight={(i) => (s.steps[i].ok ? "bg-semantic-success-muted" : undefined)}
      />
    </div>
  );
}

export default function BankersAlgorithm({ t, c }: ToolProps) {
  const [np, setNp] = useState(5);
  const [nr, setNr] = useState(3);
  const [alloc, setAlloc] = useState<Grid>(toGrid(CLASSIC.alloc));
  const [max, setMax] = useState<Grid>(toGrid(CLASSIC.max));
  const [availMode, setAvailMode] = useState<"avail" | "total">("avail");
  const [vec, setVec] = useState<Grid>([CLASSIC.avail.map(String)]);
  const [reqP, setReqP] = useState("1");
  const [req, setReq] = useState<Grid>([["1", "0", "2"]]);
  const cols = RES.slice(0, nr);

  const resizeAll = (p: number, r: number) => {
    setNp(p);
    setNr(r);
    setAlloc((g) => resize(g, p, r));
    setMax((g) => resize(g, p, r));
    setVec((g) => resize(g, 1, r));
    setReq((g) => resize(g, 1, r));
    if (+reqP >= p) setReqP("0");
  };
  const loadClassic = () => {
    setNp(5);
    setNr(3);
    setAlloc(toGrid(CLASSIC.alloc));
    setMax(toGrid(CLASSIC.max));
    setVec([(availMode === "avail" ? CLASSIC.avail : CLASSIC.total).map(String)]);
    setReq([["1", "0", "2"]]);
    setReqP("1");
  };

  const model = useMemo(() => {
    const num = (g: Grid) => g.map((r) => r.map((x) => (/^\d+$/.test(x.trim()) ? +x : NaN)));
    const A = num(alloc), M = num(max), V = num(vec)[0];
    if ([...A.flat(), ...M.flat(), ...V].some((x) => Number.isNaN(x))) return { err: t.errNums };
    const need = needOf(M, A);
    const badNeed = need.findIndex((r) => r.some((x) => x < 0));
    if (badNeed >= 0) return { err: fmt(t.errMax, { p: "P" + badNeed }) };
    const colSum = cols.map((_, j) => A.reduce((a, r) => a + r[j], 0));
    const avail = availMode === "avail" ? V : V.map((x, j) => x - colSum[j]);
    if (avail.some((x) => x < 0)) return { err: t.errTotal };
    const total = availMode === "avail" ? V.map((x, j) => x + colSum[j]) : V;
    const s = safety(avail, A, need);
    const all = allSafe(avail, A, need, 1000);
    return { A, M, need, avail, total, s, all };
  }, [alloc, max, vec, availMode, cols, t]);

  const reqRes = useMemo(() => {
    if ("err" in model || !model.A) return null;
    const R = req[0].map((x) => (/^\d+$/.test(x.trim()) ? +x : NaN));
    if (R.some((x) => Number.isNaN(x))) return { bad: true as const };
    return request(+reqP, R, model.avail, model.A, model.need);
  }, [model, req, reqP]);

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-32"><NumberField label={t.processes} value={np} min={1} max={12} onChange={(v) => resizeAll(v ?? 1, nr)} /></div>
        <div className="w-32"><NumberField label={t.resources} value={nr} min={1} max={8} onChange={(v) => resizeAll(np, v ?? 1)} /></div>
        <Segmented label={t.given} showLabel value={availMode} options={[{ value: "avail", label: t.available }, { value: "total", label: t.total }]} onChange={(m) => { if (m !== availMode && !("err" in model) && model.avail) setVec([(m === "avail" ? model.avail : model.total).map(String)]); setAvailMode(m); }} />
        <Button size="sm" variant="secondary" onClick={loadClassic}>{t.classic}</Button>
      </Controls>

      <Panel className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <MatrixInput label={t.allocation} g={alloc} set={setAlloc} rowLabel={(i) => "P" + i} cols={cols} />
          <MatrixInput label={t.max} g={max} set={setMax} rowLabel={(i) => "P" + i} cols={cols} />
        </div>
        <MatrixInput label={availMode === "avail" ? t.available : t.totalInstances} g={vec} set={setVec} rowLabel={() => ""} cols={cols} />
        {"err" in model && <ErrorText msg={model.err} />}
      </Panel>

      {!("err" in model) && model.s && (
        <>
          <Panel className="space-y-4">
            <Stats>
              <Stat live label={t.state} value={model.s.safe ? <span className="text-semantic-success">{t.safeShort}</span> : <span className="text-semantic-error">{t.unsafeShort}</span>} />
              <Stat label={t.available} value={<span dir="ltr">{vecStr(model.avail)}</span>} />
              <Stat label={t.total} value={<span dir="ltr">{vecStr(model.total)}</span>} />
              <Stat label={t.safeCount} value={model.all.truncated ? `${model.all.list.length}+` : model.all.list.length} />
            </Stats>
            <div>
              <p className="label">{t.needMatrix}</p>
              <DataTable head={[t.process, ...cols.map((c) => `${t.alloc} ${c}`), ...cols.map((c) => `${t.max} ${c}`), ...cols.map((c) => `${t.need} ${c}`)]} rows={model.A.map((r, i) => ["P" + i, ...r, ...model.M[i], ...model.need[i].map((x, k) => <b key={k}>{x}</b>)])} />
              <p className="mt-2 text-xs text-text-tertiary">{t.needNote}</p>
            </div>
          </Panel>
          <Panel>
            <H end={model.s.safe ? <CopyButton text={model.s.sequence.map((i) => "P" + i).join(", ")} c={c} /> : undefined}>{t.safetyTitle}</H>
            <SafetyView s={model.s} t={t} cols={cols} />
            {model.all.list.length > 1 && (
              <div className="mt-4">
                <p className="label">{fmt(t.allSeq, { n: model.all.truncated ? `${model.all.list.length}+` : model.all.list.length })}</p>
                <div className="max-h-40 overflow-auto rounded-xl bg-surface-section px-3 py-2 font-mono text-xs leading-5 text-text-secondary" dir="ltr">
                  {model.all.list.slice(0, 200).map((l, i) => (
                    <div key={i}>{"<" + l.map((x) => "P" + x).join(", ") + ">"}</div>
                  ))}
                </div>
              </div>
            )}
          </Panel>
          <Panel className="space-y-4">
            <H>{t.requestTitle}</H>
            <div className="flex flex-wrap items-end gap-4">
              <Select label={t.process} size="sm" value={reqP} onChange={setReqP} options={Array.from({ length: np }, (_, i) => ({ value: String(i), label: "P" + i }))} containerClassName="w-28" />
              <MatrixInput label={t.request} g={req} set={setReq} rowLabel={() => ""} cols={cols} />
            </div>
            {reqRes && "bad" in reqRes && <ErrorText msg={t.errNums} />}
            {reqRes && !("bad" in reqRes) && (
              <div className="space-y-3">
                <ol className="list-decimal space-y-1 ps-5 text-sm text-text-secondary">
                  <li>{fmt(t.r1, { p: "P" + reqP })} {reqRes.status === "exceedsNeed" ? <b className="text-semantic-error">{t.no}</b> : <b className="text-semantic-success">{t.yes}</b>}</li>
                  {reqRes.status !== "exceedsNeed" && <li>{t.r2} {reqRes.status === "mustWait" ? <b className="text-semantic-error">{t.no}</b> : <b className="text-semantic-success">{t.yes}</b>}</li>}
                  {(reqRes.status === "granted" || reqRes.status === "unsafe") && <li>{t.r3}</li>}
                </ol>
                <p className={reqRes.status === "granted" ? "font-semibold text-semantic-success" : "font-semibold text-semantic-error"} aria-live="polite">{t["rs_" + reqRes.status]}</p>
                {(reqRes.status === "granted" || reqRes.status === "unsafe") && (
                  <>
                    <p className="text-sm text-text-secondary">{t.newAvailable}: <Mono>{vecStr(reqRes.avail)}</Mono></p>
                    <SafetyView s={reqRes.safety} t={t} cols={cols} />
                  </>
                )}
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
