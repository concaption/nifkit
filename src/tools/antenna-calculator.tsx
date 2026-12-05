"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Diagram } from "./eng-plot";
import { Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fmtNum, parseNum } from "./_eng-systems/num";
import { C0, patch, yagi } from "./_eng-systems/comms";
import { Headline, Note, Qty, Table, U, Working, qv, statFit } from "./_eng-systems/ui";
import { Txt } from "./_eng-systems/draw";

type Ant = "dipole" | "monopole" | "patch" | "yagi";
const YAGI_GAIN: Record<number, number> = { 3: 7.5, 4: 8.5, 5: 9.5, 6: 10.5, 7: 11, 8: 11.5, 9: 12, 10: 12.5 };

const fmtLen = (m: number) => (m >= 1 ? `${fmtNum(m)} m` : m >= 0.01 ? `${fmtNum(m * 100)} cm` : `${fmtNum(m * 1000)} mm`);

export default function AntennaCalc({ t, c }: ToolProps) {
  const [kind, setKind] = useState<Ant>("dipole");
  const [f, setF] = useState("146");
  const [fu, setFu] = useState("M");
  const [kf, setKf] = useState("0.95");
  const [er, setEr] = useState("4.4");
  const [h, setH] = useState("1.6");
  const [z0, setZ0] = useState("50");
  const [nEl, setNEl] = useState("5");

  const onKind = (v: Ant) => {
    setKind(v);
    if (v === "patch") {
      setF("2.4");
      setFu("G");
    } else if (kind === "patch") {
      setF("146");
      setFu("M");
    }
  };

  const F = qv(f, U.hz, fu);
  const K = parseNum(kf);
  const lambda = C0 / F;
  const ok = F > 0 && (kind === "patch" ? parseNum(er) >= 1 && parseNum(h) > 0 : K > 0 && K <= 1);
  const ER = parseNum(er),
    H = parseNum(h) / 1000;

  const res = (() => {
    if (!ok) return null;
    if (kind === "patch") {
      const p = patch(F, ER, H);
      const k0h = ((2 * Math.PI) / lambda) * H;
      const g1 = (p.W / (120 * lambda)) * (1 - (k0h * k0h) / 24);
      const rin = 1 / (2 * g1);
      const Z = parseNum(z0);
      const y0 = Z > 0 && Z < rin ? (p.L / Math.PI) * Math.acos(Math.sqrt(Z / rin)) : NaN;
      const lg = lambda / Math.sqrt(p.eeff);
      return { kind, p, rin, y0, lg, g1 };
    }
    if (kind === "yagi") {
      const nn = Math.min(10, Math.max(3, Math.round(parseNum(nEl)) || 3));
      const els = yagi(nn, lambda).map((e) => ({ ...e, length: e.length * K / 0.95 }));
      return { kind, els, nn, boom: els[els.length - 1].pos };
    }
    const len = kind === "dipole" ? (lambda / 2) * K : (lambda / 4) * K;
    return { kind, len };
  })();

  const head = (() => {
    if (!res) return null;
    if (res.kind === "patch") return { label: t.patchSize, value: `${fmtLen(res.p.W)} × ${fmtLen(res.p.L)}`, sub: t.wl, copy: `${res.p.W * 1000} x ${res.p.L * 1000} mm` };
    if (res.kind === "yagi") return { label: t.boom, value: fmtLen(res.boom), sub: fmt(t.elements, { n: res.nn }), copy: String(res.boom) };
    return { label: kind === "dipole" ? t.dipoleLen : t.monoLen, value: fmtLen(res.len!), sub: kind === "dipole" ? fmt(t.eachArm, { a: fmtLen(res.len! / 2) }) : t.aboveGround, copy: String(res.len) };
  })();

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Select label={t.type} value={kind} onChange={(v) => onKind(v as Ant)} options={(["dipole", "monopole", "patch", "yagi"] as Ant[]).map((v) => ({ value: v, label: t["k_" + v] }))} />
        <Qty label={t.freq} value={f} onChange={setF} units={U.hz} unit={fu} onUnit={setFu} />
        {kind !== "patch" && <Qty label={t.k} value={kf} onChange={setKf} hint={t.kHint} />}
        {kind === "yagi" && <Qty label={t.nEl} value={nEl} onChange={setNEl} hint="3 - 10" />}
        {kind === "patch" && <Qty label={t.er} value={er} onChange={setEr} />}
        {kind === "patch" && <Qty label={t.h} value={h} onChange={setH} suffix="mm" />}
        {kind === "patch" && <Qty label={t.z0} value={z0} onChange={setZ0} suffix="Ω" />}
      </Controls>
      {res && head ? (
        <>
          <Headline label={head.label} value={head.value} sub={head.sub} copy={head.copy} c={c} />
          <Stats className={statFit}>
            <Stat label={t.lambda} value={fmtLen(lambda)} hint="λ = c / f" />
            <Stat label="λ/2" value={fmtLen(lambda / 2)} />
            <Stat label="λ/4" value={fmtLen(lambda / 4)} />
            {res.kind === "patch" && <Stat label={t.eeff} value={fmtNum(res.p.eeff)} />}
            {res.kind === "patch" && <Stat label={t.rin} value={`${fmtNum(res.rin)} Ω`} hint={t.rinHint} />}
            {res.kind === "patch" && <Stat label={t.inset} value={Number.isFinite(res.y0) ? fmtLen(res.y0) : "-"} hint={fmt(t.insetHint, { z: z0 })} />}
            {kind === "dipole" && <Stat label={t.gain} value="2.15 dBi" hint={t.zDipole} />}
            {kind === "monopole" && <Stat label={t.gain} value="5.15 dBi" hint={t.zMono} />}
            {res.kind === "patch" && <Stat label={t.gain} value="6 - 8 dBi" hint={t.typical} />}
            {res.kind === "yagi" && <Stat label={t.gain} value={`≈ ${YAGI_GAIN[res.nn]} dBi`} hint={t.typical} />}
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel min-w-0">
              <Diagram width={420} height={240} ariaLabel={t["k_" + kind]} exportName={`antenna-${kind}`}>
                {(kind === "dipole" || kind === "monopole") && (
                  <g>
                    {kind === "dipole" ? (
                      <>
                        <line x1={40} y1={110} x2={200} y2={110} stroke="var(--color-brand-primary)" strokeWidth={6} strokeLinecap="round" />
                        <line x1={220} y1={110} x2={380} y2={110} stroke="var(--color-brand-primary)" strokeWidth={6} strokeLinecap="round" />
                        <line x1={200} y1={110} x2={200} y2={180} stroke="var(--color-text-primary)" strokeWidth={2} />
                        <line x1={220} y1={110} x2={220} y2={180} stroke="var(--color-text-primary)" strokeWidth={2} />
                        <Txt at={[210, 196]} size={12}>{t.feed}</Txt>
                        <line x1={40} y1={80} x2={380} y2={80} stroke="var(--color-text-tertiary)" />
                        <Txt at={[210, 66]} size={13}>{`${fmtLen(res.kind === "dipole" ? res.len! : 0)}`}</Txt>
                      </>
                    ) : (
                      <>
                        <line x1={210} y1={40} x2={210} y2={180} stroke="var(--color-brand-primary)" strokeWidth={6} strokeLinecap="round" />
                        <line x1={60} y1={190} x2={360} y2={190} stroke="var(--color-text-primary)" strokeWidth={4} />
                        <Txt at={[210, 214]} size={12}>{t.ground}</Txt>
                        <line x1={250} y1={40} x2={250} y2={180} stroke="var(--color-text-tertiary)" />
                        <Txt at={[256, 110]} size={13} anchor="start">{fmtLen(res.kind === "monopole" ? res.len! : 0)}</Txt>
                      </>
                    )}
                  </g>
                )}
                {res.kind === "patch" &&
                  (() => {
                    const sc = 160 / Math.max(res.p.W, res.p.L);
                    const w = res.p.W * sc,
                      l = res.p.L * sc;
                    const x0 = 210 - w / 2,
                      y0 = 120 - l / 2;
                    const ins = Number.isFinite(res.y0) ? res.y0 * sc : 0;
                    return (
                      <g>
                        <rect x={30} y={20} width={360} height={200} fill="var(--color-surface-section)" stroke="var(--color-border)" />
                        <rect x={x0} y={y0} width={w} height={l} fill="var(--color-brand-primary)" opacity={0.85} />
                        {ins > 0 && <rect x={205 - 10} y={y0 + l - ins} width={20} height={ins} fill="var(--color-surface-section)" />}
                        <rect x={207} y={y0 + l - ins} width={6} height={220 - (y0 + l - ins)} fill="var(--color-brand-primary)" />
                        <Txt at={[210, y0 - 10]} size={12}>{`W ${fmtLen(res.p.W)}`}</Txt>
                        <Txt at={[x0 - 8, 120]} size={12} anchor="end">{`L ${fmtLen(res.p.L)}`}</Txt>
                        {ins > 0 && <Txt at={[226, y0 + l - ins / 2]} size={11} anchor="start">{`y0 ${fmtLen(res.y0)}`}</Txt>}
                      </g>
                    );
                  })()}
                {res.kind === "yagi" &&
                  (() => {
                    const sc = 340 / Math.max(res.boom, 1e-9);
                    const ls = 190 / Math.max(...res.els.map((e) => e.length));
                    return (
                      <g>
                        <line x1={40} y1={120} x2={40 + res.boom * sc} y2={120} stroke="var(--color-text-tertiary)" strokeWidth={4} />
                        {res.els.map((e, i) => (
                          <g key={i}>
                            <line x1={40 + e.pos * sc} x2={40 + e.pos * sc} y1={120 - (e.length * ls) / 2} y2={120 + (e.length * ls) / 2} stroke={e.role === "driven" ? "var(--color-brand-primary)" : "var(--color-text-primary)"} strokeWidth={4} strokeLinecap="round" />
                            <Txt at={[40 + e.pos * sc, 120 + (e.length * ls) / 2 + 12]} size={10} color="var(--color-text-tertiary)">
                              {e.role === "reflector" ? "R" : e.role === "driven" ? "DE" : `D${i - 1}`}
                            </Txt>
                          </g>
                        ))}
                        <Txt at={[210, 12]} size={11} color="var(--color-text-tertiary)">{t.direction}</Txt>
                      </g>
                    );
                  })()}
              </Diagram>
            </div>
            {res.kind === "yagi" ? (
              <div className="panel min-w-0">
                <div className="mb-2 text-sm font-medium text-text-primary">{t.elTable}</div>
                <Table
                  head={[t.element, t.length, t.position]}
                  rows={res.els.map((e, i) => [e.role === "reflector" ? t.reflector : e.role === "driven" ? t.driven : fmt(t.director, { n: i - 1 }), `${fmtLen(e.length)} (${fmtNum(e.length / lambda, 3)} λ)`, `${fmtLen(e.pos)} (${fmtNum(e.pos / lambda, 3)} λ)`])}
                />
              </div>
            ) : (
              <Working
                title={t.working}
                lines={[
                  `λ = c / f = 299 792 458 / ${fmtNum(F)} = ${fmtLen(lambda)}`,
                  kind === "dipole" && `L = K λ/2 = ${fmtNum(K)} × ${fmtLen(lambda / 2)} = ${fmtLen((lambda / 2) * K)}`,
                  kind === "monopole" && `L = K λ/4 = ${fmtNum(K)} × ${fmtLen(lambda / 4)} = ${fmtLen((lambda / 4) * K)}`,
                  res.kind === "patch" && `W = c / (2f) √(2 / (εr + 1)) = ${fmtLen(res.p.W)}`,
                  res.kind === "patch" && `εeff = (εr + 1)/2 + (εr - 1)/2 (1 + 12h/W)^-½ = ${fmtNum(res.p.eeff)}`,
                  res.kind === "patch" && `ΔL = 0.412 h (εeff + 0.3)(W/h + 0.264) / ((εeff - 0.258)(W/h + 0.8)) = ${fmtLen(res.p.dL)}`,
                  res.kind === "patch" && `L = c / (2f √εeff) - 2ΔL = ${fmtLen(res.p.L)}`,
                  res.kind === "patch" && `G1 ≈ W / (120 λ0) [1 - (k0h)²/24],  Rin ≈ 1 / (2 G1) = ${fmtNum(res.rin)} Ω`,
                  res.kind === "patch" && `y0 = (L/π) acos(√(Z0 / Rin))`,
                ]}
              />
            )}
          </div>
          <Note>{kind === "patch" ? t.notePatch : kind === "yagi" ? t.noteYagi : t.noteWire}</Note>
        </>
      ) : (
        <Note tone="warn">{t.enter}</Note>
      )}
    </div>
  );
}
