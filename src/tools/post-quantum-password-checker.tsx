"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Eye, EyeOff } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Controls, fmt, Panel, Stat, Stats, type ToolProps } from "./kit";
import { estimate, humanTime } from "./_security-2/password";

const RATES: Record<string, number> = { slow: 1e4, fast: 1e10, cluster: 1e12 };
const ORACLE: Record<string, number> = { us: 1e-6, ms: 1e-3, s: 1 };

export default function PostQuantumPasswordChecker({ t }: ToolProps) {
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [rate, setRate] = useState("fast");
  const [oracle, setOracle] = useState("ms");
  const [machines, setMachines] = useState<number | null>(1000);
  const d = useDeferredValue(pw);
  const e = useMemo(() => estimate(d), [d]);
  const units = { instant: t.instant, forever: t.forever, seconds: t.seconds, minutes: t.minutes, hours: t.hours, days: t.days, months: t.months, years: t.years, centuries: t.centuries };

  const R = RATES[rate];
  const O = ORACLE[oracle];
  const P = Math.max(1, machines ?? 1);
  const classical = (n: number) => n / 2 / R;
  // Grover: about (pi/4) * sqrt(N) iterations; P machines splitting the space each search N/P, so time ~ sqrt(N/P) (Zalka 1999).
  const grover = (n: number) => (Math.PI / 4) * Math.sqrt(n / P) * O;
  const N = e.guesses;
  const cT = classical(N);
  const qT = grover(N);
  const lengths = [8, 10, 12, 14, 16, 20, 24];

  return (
    <div className="space-y-4">
      <Panel className="space-y-2">
        <label className="label" htmlFor="pq-pw">
          {t.password}
        </label>
        <div className="flex items-center gap-2">
          <input id="pq-pw" className="field font-mono text-base" type={show ? "text" : "password"} value={pw} onChange={(ev) => setPw(ev.target.value)} autoComplete="off" spellCheck={false} dir="ltr" placeholder={t.placeholder} />
          <IconButton label={show ? t.hide : t.show} onClick={() => setShow(!show)} variant="secondary">
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </IconButton>
        </div>
      </Panel>
      <Controls>
        <Select label={t.classical} value={rate} onChange={setRate} containerClassName="w-72" options={[{ value: "slow", label: t.rSlow }, { value: "fast", label: t.rFast }, { value: "cluster", label: t.rCluster }]} />
        <Select label={t.oracle} value={oracle} onChange={setOracle} containerClassName="w-72" options={[{ value: "us", label: t.oUs }, { value: "ms", label: t.oMs }, { value: "s", label: t.oS }]} />
        <div className="w-48">
          <NumberField label={t.machines} value={machines} onChange={setMachines} min={1} max={1e9} step={100} />
        </div>
      </Controls>
      {d && (
        <>
          <Stats>
            <Stat label={t.searchSpace} value={<span dir="ltr">10^{e.log10.toFixed(1)}</span>} hint={fmt(t.bits, { n: e.bits.toFixed(1) })} />
            <Stat label={t.pqBits} value={fmt(t.bitsShort, { n: (e.bits / 2).toFixed(1) })} hint={t.pqBitsHint} />
            <Stat label={t.classicalTime} value={humanTime(cT, units)} />
            <Stat label={t.groverTime} value={humanTime(qT, units)} />
          </Stats>
          <Panel className="flex flex-wrap items-center gap-2">
            {qT < cT ? <Badge variant="warning">{t.groverFaster}</Badge> : <Badge variant="success">{t.classicalFaster}</Badge>}
            <span className="text-sm text-text-secondary">{qT < cT ? fmt(t.groverFasterBy, { x: (cT / qT).toExponential(1) }) : fmt(t.classicalFasterBy, { x: (qT / Math.max(cT, 1e-12)).toExponential(1) })}</span>
          </Panel>
        </>
      )}
      <Panel className="overflow-x-auto">
        <h2 className="mb-3 text-base font-semibold text-text-primary">{t.tableTitle}</h2>
        <table className="w-full min-w-[28rem] text-sm">
          <thead>
            <tr className="text-start text-text-secondary">
              <th className="py-1.5 text-start font-medium">{t.colLen}</th>
              <th className="py-1.5 text-start font-medium">{t.colBits}</th>
              <th className="py-1.5 text-start font-medium">{t.classicalTime}</th>
              <th className="py-1.5 text-start font-medium">{t.groverTime}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {lengths.map((L) => {
              const n = Math.pow(95, L);
              return (
                <tr key={L}>
                  <td className="py-1.5 tabular-nums">{L}</td>
                  <td className="py-1.5 tabular-nums">{(L * Math.log2(95)).toFixed(0)}</td>
                  <td className="py-1.5">{humanTime(classical(n), units)}</td>
                  <td className="py-1.5">{humanTime(grover(n), units)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-text-tertiary">{t.tableNote}</p>
      </Panel>
      <Panel className="space-y-2 text-sm text-text-secondary">
        <h2 className="text-base font-semibold text-text-primary">{t.howTitle}</h2>
        <p>{t.how1}</p>
        <p>{t.how2}</p>
        <p>{t.how3}</p>
        <p className="text-xs font-medium text-text-primary">{t.sources}</p>
        <ul className="list-disc space-y-1 ps-5 text-xs">
          <li>L. K. Grover, A fast quantum mechanical algorithm for database search, STOC 1996.</li>
          <li>C. H. Bennett, E. Bernstein, G. Brassard, U. Vazirani, Strengths and weaknesses of quantum computing, SIAM J. Comput. 1997.</li>
          <li>C. Zalka, Grover&apos;s quantum searching algorithm is optimal, Phys. Rev. A 60, 2746 (1999).</li>
          <li>M. Amy et al., Estimating the cost of generic quantum pre-image attacks on SHA-2 and SHA-3, SAC 2016.</li>
          <li>NIST, Submission Requirements and Evaluation Criteria for the Post-Quantum Cryptography Standardization Process (2016), MAXDEPTH discussion.</li>
        </ul>
      </Panel>
    </div>
  );
}
