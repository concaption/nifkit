"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Trash2 } from "@/components/icons";
import { Check, Controls, CopyButton, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, type Pt } from "./eng-plot";
import { type C, cabs, carg, cpolar, csub, cx, fmtC, num } from "./_eng-control-signals/complex";
import { toRational } from "./_eng-control-signals/parse";
import { pfromRoots, proots, ptrim } from "./_eng-control-signals/poly";
import { logspace, wnZeta } from "./_eng-control-signals/tf";
import { ClickLayer, DataTable, Frac, PoleZeroMarks, errMsg, tfText } from "./_eng-control-signals/ui";

type Plane = "s" | "z";
type Tool = "pole" | "zero" | "off";

const DEFAULTS: Record<Plane, { expr: string; z: C[]; p: C[]; k: number }> = {
  s: { expr: "10(s+2)/((s+1)(s^2+2s+5))", z: [cx(-2)], p: [cx(-1), cx(-1, 2), cx(-1, -2)], k: 10 },
  z: { expr: "(z+1)/(z^2-1.2z+0.72)", z: [cx(-1)], p: [cx(0.6, 0.6), cx(0.6, -0.6)], k: 1 },
};

export default function PoleZeroPlot({ t, c }: ToolProps) {
  const [plane, setPlane] = useState<Plane>("s");
  const [expr, setExpr] = useState(DEFAULTS.s.expr);
  const [zeros, setZeros] = useState<C[]>(DEFAULTS.s.z);
  const [poles, setPoles] = useState<C[]>(DEFAULTS.s.p);
  const [k, setK] = useState<number | null>(DEFAULTS.s.k);
  const [tool, setTool] = useState<Tool>("pole");
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [db, setDb] = useState(true);
  const [fsHz, setFsHz] = useState<number | null>(null);

  const v = plane;
  const kv = k ?? 1;

  const switchPlane = (p: Plane) => {
    setPlane(p);
    setExpr(DEFAULTS[p].expr);
    setZeros(DEFAULTS[p].z);
    setPoles(DEFAULTS[p].p);
    setK(DEFAULTS[p].k);
    setLoadErr(null);
  };

  const load = () => {
    try {
      const r = toRational(expr, v);
      const n = ptrim(r.n), d = ptrim(r.d);
      setZeros(n.length > 1 ? proots(n) : []);
      setPoles(d.length > 1 ? proots(d) : []);
      setK(+(n[0] / d[0]).toPrecision(8));
      setLoadErr(null);
    } catch (e) {
      setLoadErr(errMsg(e, t));
    }
  };

  const tf = useMemo(() => ({ num: pfromRoots(zeros, kv), den: pfromRoots(poles) }), [zeros, poles, kv]);

  const view = useMemo(() => {
    const pts = [...zeros, ...poles];
    if (plane === "z") {
      const r = Math.max(1.4, ...pts.map((p) => cabs(p) * 1.15));
      return { x: [-r, r] as [number, number], y: [-r, r] as [number, number] };
    }
    const xs = [0, ...pts.map((p) => p.re)], ys = [0, ...pts.map((p) => p.im)];
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys.map(Math.abs)) * 2, 2);
    const pad = 0.3 * span;
    const yr = Math.max(...ys.map(Math.abs)) + pad;
    return { x: [Math.min(...xs) - pad, Math.max(...xs) + pad] as [number, number], y: [-yr, yr] as [number, number] };
  }, [zeros, poles, plane]);

  const add = (x: number, y: number) => {
    if (tool === "off") return;
    const snapTol = 0.03 * (view.y[1] - view.y[0]);
    const re = +x.toPrecision(3), im = Math.abs(y) < snapTol ? 0 : +Math.abs(y).toPrecision(3);
    const items = im === 0 ? [cx(re)] : [cx(re, im), cx(re, -im)];
    if (tool === "pole") setPoles((p) => [...p, ...items]);
    else setZeros((z) => [...z, ...items]);
  };
  const remove = (kind: "p" | "z", i: number) => {
    const list = kind === "p" ? poles : zeros;
    const it = list[i];
    let removed = false;
    const next = list.filter((q, j) => {
      if (j === i) return false;
      if (!removed && it.im !== 0 && q.re === it.re && q.im === -it.im) {
        removed = true;
        return false;
      }
      return true;
    });
    if (kind === "p") setPoles(next);
    else setZeros(next);
  };

  const freq = useMemo(() => {
    const ev = (s: C) => {
      let m = Math.abs(kv), ph = kv < 0 ? Math.PI : 0;
      for (const z of zeros) {
        const d = csub(s, z);
        m *= cabs(d);
        ph += carg(d);
      }
      for (const p of poles) {
        const d = csub(s, p);
        m /= cabs(d);
        ph -= carg(d);
      }
      return { m, ph: (ph * 180) / Math.PI };
    };
    if (plane === "s") {
      const mags = [...zeros, ...poles].map(cabs).filter((m) => m > 1e-9);
      const lo = mags.length ? 10 ** (Math.floor(Math.log10(Math.min(...mags))) - 1) : 0.01;
      const hi = mags.length ? 10 ** (Math.ceil(Math.log10(Math.max(...mags))) + 1) : 100;
      const ws = logspace(lo, Math.max(hi, lo * 100), 500);
      return ws.map((w) => ({ w, ...ev(cx(0, w)) }));
    }
    return Array.from({ length: 501 }, (_, i) => {
      const w = (Math.PI * i) / 500;
      return { w, ...ev(cpolar(1, w)) };
    });
  }, [plane, zeros, poles, kv]);

  const stableTol = 1e-9;
  const verdict = (() => {
    if (plane === "s") {
      if (poles.some((p) => p.re > stableTol)) return "unstable";
      const axis = poles.filter((p) => Math.abs(p.re) <= stableTol);
      if (axis.length) {
        const rep = axis.some((p, i) => axis.findIndex((q) => Math.abs(q.re - p.re) < 1e-9 && Math.abs(q.im - p.im) < 1e-9) !== i);
        return rep ? "unstable" : "marginal";
      }
      return "stable";
    }
    if (poles.some((p) => cabs(p) > 1 + stableTol)) return "unstable";
    const on = poles.filter((p) => Math.abs(cabs(p) - 1) <= stableTol);
    if (on.length) return "marginal";
    return "stable";
  })();
  const minPhase = plane === "s" ? zeros.every((z) => z.re < 0) : zeros.every((z) => cabs(z) < 1);
  const dcVal = (() => {
    const s0 = plane === "s" ? cx(0) : cx(1);
    let m = Math.abs(kv);
    for (const z of zeros) m *= cabs(csub(s0, z));
    for (const p of poles) m /= cabs(csub(s0, p));
    return { m };
  })();

  const normalize = () => {
    const s0 = plane === "s" ? cx(0) : cx(1);
    let m = 1;
    for (const z of zeros) m *= cabs(csub(s0, z));
    for (const p of poles) m /= cabs(csub(s0, p));
    if (m > 0 && Number.isFinite(m)) setK(+(1 / m).toPrecision(6));
  };

  const fsv = fsHz && fsHz > 0 ? fsHz : null;
  const xOf = (w: number) => (plane === "s" ? w : fsv ? (w * fsv) / (2 * Math.PI) : w / Math.PI);
  const xLab = plane === "s" ? t.omega : fsv ? t.freqHz : t.normFreq;
  const magPts: Pt[] = freq.map((f) => [xOf(f.w), db ? 20 * Math.log10(f.m) : f.m]);
  const phPts: Pt[] = freq.map((f) => [xOf(f.w), f.ph]);
  const unit: Pt[] = Array.from({ length: 181 }, (_, i) => [Math.cos((i * Math.PI) / 90), Math.sin((i * Math.PI) / 90)]);

  const listRow = (kind: "p" | "z", it: C, i: number) => {
    const extra =
      plane === "s"
        ? (() => {
            const { wn, zeta } = wnZeta(it);
            return `ωn ${num(wn)}, ζ ${num(zeta)}`;
          })()
        : `|${kind}| ${num(cabs(it))}, ∠ ${num((carg(it) * 180) / Math.PI)}°`;
    return (
      <li key={kind + i} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-surface-section">
        <span className="min-w-0 font-mono text-sm text-text-primary" dir="ltr">
          {fmtC(it)} <span className="text-xs text-text-tertiary">{extra}</span>
        </span>
        <IconButton label={t.remove} size="sm" variant="ghost" onClick={() => remove(kind, i)}>
          <Trash2 size={14} />
        </IconButton>
      </li>
    );
  };

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.plane} showLabel value={plane} onChange={switchPlane} options={[{ value: "s", label: t.sPlane }, { value: "z", label: t.zPlane }]} />
        <div className="min-w-64 flex-[2]">
          <Input label={`H(${v}) =`} value={expr} onChange={(e) => setExpr(e.target.value)} onKeyDown={(e) => e.key === "Enter" && load()} dir="ltr" spellCheck={false} className="font-mono" error={loadErr ?? undefined} />
        </div>
        <Button variant="secondary" onClick={load}>{t.load}</Button>
      </Controls>
      <Controls>
        <Segmented label={t.clickAdds} showLabel value={tool} onChange={setTool} options={[{ value: "pole", label: t.addPole }, { value: "zero", label: t.addZero }, { value: "off", label: t.off }]} />
        <div className="w-36">
          <NumberField label={t.gain} value={k} onChange={setK} step={0.5} />
        </div>
        <Button variant="ghost" onClick={normalize}>{t.unityDc}</Button>
        <Button variant="ghost" onClick={() => { setPoles([]); setZeros([]); }}>{c.clear}</Button>
      </Controls>

      <Stats>
        <Stat label={t.stability} value={<span className={verdict === "stable" ? "text-semantic-success" : verdict === "marginal" ? "text-semantic-warning" : "text-semantic-error"}>{t["v_" + verdict]}</span>} hint={plane === "s" ? t.sRule : t.zRule} />
        <Stat label={t.phaseType} value={minPhase ? t.minPhase : t.nonMinPhase} />
        <Stat label={t.dcGain} value={<span dir="ltr">{Number.isFinite(dcVal.m) ? num(dcVal.m) : "∞"}</span>} hint={plane === "s" ? "|H(0)|" : "|H(1)|"} />
        <Stat label={t.order} value={<span dir="ltr">{poles.length} / {zeros.length}</span>} hint={t.orderHint} />
      </Stats>

      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <Panel className="space-y-2">
          <Plot
            equalAspect
            height={420}
            xDomain={view.x}
            yDomain={view.y}
            xLabel={t.real}
            yLabel={t.imag}
            series={plane === "z" ? [{ points: unit, color: "#64748b", dashed: true, width: 1, label: t.unitCircle }] : []}
            hLines={[{ value: 0, dashed: false, color: "var(--color-border)" }]}
            vLines={[{ value: 0, dashed: false, color: plane === "s" ? "var(--color-text-tertiary)" : "var(--color-border)" }]}
            overlay={(s) => (
              <>
                {plane === "s" && <rect x={s.x(0)} y={s.inner.top} width={Math.max(0, s.inner.left + s.inner.width - s.x(0))} height={s.inner.height} fill="#ef4444" opacity={0.06} />}
                {tool !== "off" && <ClickLayer s={s} onPick={add} />}
                <PoleZeroMarks s={s} poles={poles} zeros={zeros} />
              </>
            )}
            exportName={`pole-zero-${plane}`}
            ariaLabel={t.plot}
          />
          <p className="text-xs text-text-tertiary">{tool === "off" ? t.clickOff : t.clickHint}</p>
        </Panel>
        <Panel className="space-y-3">
          <Frac num={tf.num} den={tf.den} v={v} lhs={`H(${v})`} />
          <div>
            <h3 className="text-sm font-medium text-text-primary">{t.poles} (×)</h3>
            <ul className="mt-1">{poles.length ? poles.map((p, i) => listRow("p", p, i)) : <li className="px-2 text-sm text-text-tertiary">-</li>}</ul>
          </div>
          <div>
            <h3 className="text-sm font-medium text-text-primary">{t.zeros} (o)</h3>
            <ul className="mt-1">{zeros.length ? zeros.map((p, i) => listRow("z", p, i)) : <li className="px-2 text-sm text-text-tertiary">-</li>}</ul>
          </div>
          <CopyButton text={`H(${v}) = ${tfText(tf.num, tf.den, v)}\n${t.poles}: ${poles.map((p) => fmtC(p)).join(", ")}\n${t.zeros}: ${zeros.map((p) => fmtC(p)).join(", ")}\n${t.gain}: ${kv}`} c={c} />
        </Panel>
      </div>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end gap-4">
          <h2 className="me-auto text-sm font-medium text-text-primary">{plane === "s" ? t.freqS : t.freqZ}</h2>
          {plane === "z" && (
            <div className="w-40">
              <NumberField label={t.fs} value={fsHz} onChange={setFsHz} min={0.001} allowEmpty placeholder={t.optional} suffix="Hz" />
            </div>
          )}
          <Check label="dB" v={db} set={setDb} />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Plot height={240} xLog={plane === "s"} xLabel={xLab} yLabel={db ? t.magDb : t.mag} series={[{ points: magPts }]} exportName={`magnitude-${plane}`} />
          <Plot height={240} xLog={plane === "s"} xLabel={xLab} yLabel={t.phaseDeg} series={[{ points: phPts, color: "#0ea5e9" }]} exportName={`phase-${plane}`} />
        </div>
      </Panel>
      {poles.length + zeros.length > 0 && (
        <DataTable
          head={[t.kind, plane, ...(plane === "s" ? ["ωn", "ζ", "τ = -1/Re"] : ["|·|", "∠ (°)", t.timeConst])]}
          rows={[...poles.map((p) => ["×", p] as const), ...zeros.map((z) => ["o", z] as const)].map(([kd, p]) => {
            if (plane === "s") {
              const { wn, zeta } = wnZeta(p);
              return [kd === "×" ? t.pole : t.zero, fmtC(p), num(wn), num(zeta), p.re < 0 ? num(-1 / p.re) : "-"];
            }
            const r = cabs(p);
            return [kd === "×" ? t.pole : t.zero, fmtC(p), num(r), num((carg(p) * 180) / Math.PI), r > 0 && r < 1 ? fmt(t.samplesN, { n: num(-1 / Math.log(r)) }) : "-"];
          })}
        />
      )}
    </div>
  );
}
