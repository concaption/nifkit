"use client";
import { useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Diagram } from "./eng-plot";
import { Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fmtNum, parseNum } from "./_eng-systems/num";
import { type PuItem, type PuKind, puChangeBase, puSystem } from "./_eng-systems/machines";
import { Headline, Note, Qty, Table, Working, statFit } from "./_eng-systems/ui";
import { Txt } from "./_eng-systems/draw";

const n = parseNum;
type Row = { id: number; kind: PuKind; name: string; s: string; v: string; v2: string; value: string };

const START: Row[] = [
  { id: 1, kind: "gen", name: "G", s: "300", v: "20", v2: "", value: "0.2" },
  { id: 2, kind: "xfmr", name: "T1", s: "350", v: "20", v2: "230", value: "0.1" },
  { id: 3, kind: "line", name: "Line", s: "", v: "", v2: "", value: "32" },
  { id: 4, kind: "xfmr", name: "T2", s: "300", v: "220", v2: "13.2", value: "0.1" },
  { id: 5, kind: "motor", name: "M1", s: "200", v: "13.2", v2: "", value: "0.2" },
  { id: 6, kind: "motor", name: "M2", s: "100", v: "13.2", v2: "", value: "0.2" },
];

function Convert({ t, c }: ToolProps) {
  const [z, setZ] = useState("0.1");
  const [sOld, setSOld] = useState("350");
  const [vOld, setVOld] = useState("20");
  const [sNew, setSNew] = useState("300");
  const [vNew, setVNew] = useState("20");
  const [ohm, setOhm] = useState("32");
  const [sb, setSb] = useState("300");
  const [vb, setVb] = useState("230");
  const zNew = puChangeBase(n(z), n(vOld), n(sOld), n(vNew), n(sNew));
  const ok = [z, sOld, vOld, sNew, vNew].every((x) => n(x) > 0);
  const zb = n(vb) ** 2 / n(sb);
  const ib = (n(sb) * 1e3) / (Math.sqrt(3) * n(vb));
  const ok2 = n(sb) > 0 && n(vb) > 0;
  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <Qty label={t.zOld} value={z} onChange={setZ} suffix="pu" />
        <Qty label={t.sOld} value={sOld} onChange={setSOld} suffix="MVA" />
        <Qty label={t.vOld} value={vOld} onChange={setVOld} suffix="kV" />
        <Qty label={t.sNew} value={sNew} onChange={setSNew} suffix="MVA" />
        <Qty label={t.vNew} value={vNew} onChange={setVNew} suffix="kV" />
      </Controls>
      {ok ? (
        <>
          <Headline label={t.zNew} value={`${fmtNum(zNew)} pu`} sub={fmt(t.pct, { p: fmtNum(zNew * 100) })} copy={String(zNew)} c={c} />
          <Working title={t.working} lines={[`Znew = Zold × (Vold / Vnew)² × (Snew / Sold)`, `     = ${fmtNum(n(z))} × (${fmtNum(n(vOld))} / ${fmtNum(n(vNew))})² × (${fmtNum(n(sNew))} / ${fmtNum(n(sOld))}) = ${fmtNum(zNew)} pu`]} />
        </>
      ) : (
        <Note tone="warn">{t.enterPos}</Note>
      )}
      <div className="text-sm font-medium text-text-primary">{t.ohmsTitle}</div>
      <Controls className="grid items-start gap-4 sm:grid-cols-3">
        <Qty label={t.ohms} value={ohm} onChange={setOhm} suffix="Ω" />
        <Qty label={t.sBase} value={sb} onChange={setSb} suffix="MVA" />
        <Qty label={t.vBase} value={vb} onChange={setVb} suffix="kV" />
      </Controls>
      {ok2 && (
        <Stats className={statFit}>
          <Stat label={t.zPu} value={`${fmtNum(n(ohm) / zb)} pu`} />
          <Stat label={t.zBase} value={`${fmtNum(zb)} Ω`} hint="V² / S" />
          <Stat label={t.iBase} value={`${fmtNum(ib)} A`} hint="S / (√3 V)" />
          <Stat label={t.yBase} value={`${fmtNum(1 / zb)} S`} />
        </Stats>
      )}
    </div>
  );
}

function System({ t, c }: ToolProps) {
  const [sBase, setSBase] = useState("300");
  const [vBase, setVBase] = useState("20");
  const [rows, setRows] = useState<Row[]>(START);
  const [nextId, setNextId] = useState(7);
  const set = (id: number, patch: Partial<Row>) => setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const kinds: { value: PuKind; label: string }[] = (["gen", "motor", "xfmr", "line", "load"] as PuKind[]).map((k) => ({ value: k, label: t["k_" + k] }));

  const items: PuItem[] = rows.map((r) => ({ kind: r.kind, name: r.name || t["k_" + r.kind], s: n(r.s), v: n(r.v), v2: n(r.v2), value: n(r.value) }));
  const bad = items.some((it) => {
    if (it.kind === "line") return !(it.value >= 0);
    if (it.kind === "xfmr") return !(it.s > 0 && it.v > 0 && it.v2 > 0 && it.value >= 0);
    return !(it.s > 0 && it.v > 0 && (it.kind === "load" || it.value >= 0));
  });
  const ok = n(sBase) > 0 && n(vBase) > 0 && !bad && items.length > 0;
  const sys = ok ? puSystem(n(sBase), n(vBase), items) : null;

  const W = Math.max(460, 40 + rows.length * 110);
  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2">
        <Qty label={t.sBaseSys} value={sBase} onChange={setSBase} suffix="MVA" />
        <Qty label={t.vBase1} value={vBase} onChange={setVBase} suffix="kV" />
      </Controls>
      <div className="space-y-3">
        {rows.map((r, i) => (
          <div key={r.id} className="panel grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-[9rem_7rem_repeat(4,minmax(0,1fr))_auto]">
            <Select label={fmt(t.item, { n: i + 1 })} value={r.kind} onChange={(v) => set(r.id, { kind: v as PuKind })} options={kinds} />
            <div className="min-w-0">
              <label className="label" htmlFor={`pu-name-${r.id}`}>
                {t.name}
              </label>
              <input id={`pu-name-${r.id}`} dir="auto" className="field" value={r.name} onChange={(e) => set(r.id, { name: e.target.value })} />
            </div>
            {r.kind !== "line" ? <Qty label={t.rating} value={r.s} onChange={(v) => set(r.id, { s: v })} suffix="MVA" /> : <div className="hidden lg:block" />}
            {r.kind !== "line" ? <Qty label={r.kind === "xfmr" ? t.vFrom : t.vRated} value={r.v} onChange={(v) => set(r.id, { v })} suffix="kV" /> : <div className="hidden lg:block" />}
            {r.kind === "xfmr" ? <Qty label={t.vTo} value={r.v2} onChange={(v) => set(r.id, { v2: v })} suffix="kV" /> : <div className="hidden lg:block" />}
            {r.kind === "load" ? (
              <div className="hidden lg:block" />
            ) : (
              <Qty label={r.kind === "line" ? t.lineX : t.ownX} value={r.value} onChange={(v) => set(r.id, { value: v })} suffix={r.kind === "line" ? "Ω" : "pu"} />
            )}
            <div className="flex items-end sm:pt-6">
              <IconButton label={c.remove} variant="danger" onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>
                <Trash2 size={16} />
              </IconButton>
            </div>
          </div>
        ))}
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            setRows((r) => [...r, { id: nextId, kind: "line", name: "", s: "", v: "", v2: "", value: "10" }]);
            setNextId(nextId + 1);
          }}
        >
          <Plus size={14} aria-hidden="true" />
          {t.add}
        </Button>
      </div>
      {sys ? (
        <>
          <div className="panel min-w-0">
            <div className="mb-2 text-sm font-medium text-text-primary">{t.zones}</div>
            <Table head={[t.zone, t.vBaseCol, t.zBaseCol, t.iBaseCol]} rows={sys.zones.map((z) => [String(z.index), `${fmtNum(z.vBase)} kV`, `${fmtNum(z.zBase)} Ω`, `${fmtNum(z.iBase)} A`])} />
          </div>
          <div className="panel min-w-0">
            <div className="mb-2 text-sm font-medium text-text-primary">{t.results}</div>
            <Table
              head={[t.name, t.zone, t.puCol, t.ohmCol]}
              rows={sys.rows.map((r) => [r.item.name, r.zone2 ? `${r.zone} → ${r.zone2}` : String(r.zone), `${fmtNum(r.pu)}`, `${fmtNum(r.ohms)}`])}
            />
          </div>
          <div className="panel min-w-0 overflow-x-auto">
            <div className="mb-2 text-sm font-medium text-text-primary">{t.diagram}</div>
            <div style={{ minWidth: Math.min(W, 640) }}>
              <Diagram width={W} height={150} ariaLabel={t.diagram} exportName="per-unit-reactance-diagram">
                <line x1={20} x2={W - 20} y1={70} y2={70} stroke="var(--color-text-primary)" strokeWidth={2} />
                {sys.rows.map((r, i) => {
                  const cx = 75 + i * 110;
                  const isX = r.item.kind === "xfmr";
                  return (
                    <g key={i}>
                      {isX ? (
                        <g fill="var(--color-surface-card)" stroke="var(--color-text-primary)" strokeWidth={2}>
                          <circle cx={cx - 9} cy={70} r={15} />
                          <circle cx={cx + 9} cy={70} r={15} fillOpacity={0} />
                        </g>
                      ) : (
                        <rect x={cx - 34} y={58} width={68} height={24} rx={4} fill="var(--color-surface-card)" stroke="var(--color-brand-primary)" strokeWidth={2} />
                      )}
                      <Txt at={[cx, 40]} size={12} weight={600}>
                        {r.item.name}
                      </Txt>
                      <Txt at={[cx, isX ? 108 : 74]} size={11}>
                        {`j${fmtNum(r.pu, 3)}`}
                      </Txt>
                      <Txt at={[cx, 128]} size={10} color="var(--color-text-tertiary)">
                        {r.zone2 ? `Z${r.zone}→Z${r.zone2}` : `Z${r.zone}`}
                      </Txt>
                    </g>
                  );
                })}
              </Diagram>
            </div>
          </div>
          <Working
            title={t.working}
            lines={[
              `Zbase = Vbase² / Sbase,  Ibase = Sbase / (√3 Vbase)`,
              `${t.zoneRule}: Vbase,next = Vbase × (V to / V from)`,
              `Zpu,new = Zpu,given × (Vrated / Vbase)² × (Sbase / Srated)`,
              `${t.k_line}: Zpu = Z(Ω) / Zbase;  ${t.k_load}: |Z| = V² / S`,
              ...sys.rows.map((r) => `${r.item.name}: ${fmtNum(r.pu)} pu`),
            ]}
          />
        </>
      ) : (
        <Note tone="warn">{t.enterSys}</Note>
      )}
      <Note>{t.noteSys}</Note>
    </div>
  );
}

export default function PerUnit(props: ToolProps) {
  const [mode, setMode] = useState<"system" | "convert">("system");
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={mode} onChange={setMode} label={props.t.mode} options={[{ value: "system", label: props.t.system }, { value: "convert", label: props.t.convert }]} />
      </Controls>
      {mode === "system" ? <System {...props} /> : <Convert {...props} />}
    </div>
  );
}
