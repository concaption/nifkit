"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Controls, fmt, Panel, Stat, Stats, type ToolProps } from "./kit";

type KeyDef = { id: string; label: string; kind: "rsa" | "ecc"; n: number; anchor?: string };
const KEYS: KeyDef[] = [
  { id: "rsa1024", label: "RSA-1024", kind: "rsa", n: 1024 },
  { id: "rsa2048", label: "RSA-2048", kind: "rsa", n: 2048, anchor: "rsa2048" },
  { id: "rsa3072", label: "RSA-3072", kind: "rsa", n: 3072 },
  { id: "rsa4096", label: "RSA-4096", kind: "rsa", n: 4096 },
  { id: "rsa7680", label: "RSA-7680", kind: "rsa", n: 7680 },
  { id: "p256", label: "ECDSA / ECDH P-256", kind: "ecc", n: 256, anchor: "ecc256" },
  { id: "secp256k1", label: "secp256k1 (Bitcoin, Ethereum)", kind: "ecc", n: 256, anchor: "ecc256" },
  { id: "ed25519", label: "Ed25519 / X25519", kind: "ecc", n: 255, anchor: "ecc256" },
  { id: "p384", label: "ECDSA / ECDH P-384", kind: "ecc", n: 384 },
  { id: "p521", label: "ECDSA / ECDH P-521", kind: "ecc", n: 521 },
];

/** Logical qubits and Toffoli gates from the cited formulas. */
function logical(k: KeyDef) {
  const n = k.n;
  const lg = Math.log2(n);
  if (k.kind === "rsa") return { qubits: 3 * n + 0.002 * n * lg, toffoli: 0.3 * n ** 3 + 0.0005 * n ** 3 * lg };
  return { qubits: 9 * n + 2 * Math.ceil(lg) + 10, toffoli: 448 * n ** 3 * lg + 4090 * n ** 3 };
}

/** Surface code model: pick the smallest odd distance d with total logical failure under 10%. */
function physical(q: number, toffoli: number, p: number, cycleUs: number, overhead: number) {
  for (let d = 3; d < 101; d += 2) {
    const steps = toffoli * d; // surface code cycles, one Toffoli at a time
    const pL = 0.1 * Math.pow(p / 0.01, (d + 1) / 2);
    if (q * steps * pL <= 0.1) {
      const phys = q * 2 * (d + 1) ** 2 * (1 + overhead);
      return { d, phys, seconds: (steps * cycleUs) / 1e6 };
    }
  }
  return null;
}

function compact(n: number) {
  return new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export default function RsaQuantumBreakEstimator({ t }: ToolProps) {
  const [key, setKey] = useState("rsa2048");
  const [err, setErr] = useState("1e-3");
  const [cycle, setCycle] = useState<number | null>(1);
  const [ovh, setOvh] = useState<number | null>(25);
  const units = (s: number) => (s < 3600 ? fmt(t.minutes, { n: Math.max(1, Math.round(s / 60)) }) : s < 86400 * 2 ? fmt(t.hours, { n: (s / 3600).toFixed(1) }) : s < 86400 * 365 ? fmt(t.days, { n: (s / 86400).toFixed(1) }) : fmt(t.years, { n: (s / 86400 / 365).toFixed(1) }));
  const p = Number(err);
  const cyc = cycle ?? 1;
  const over = (ovh ?? 25) / 100;
  const k = KEYS.find((x) => x.id === key)!;
  const L = logical(k);
  const P = physical(L.qubits, L.toffoli, p, cyc, over);

  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.key} value={key} onChange={setKey} containerClassName="w-72" options={KEYS.map((x) => ({ value: x.id, label: x.label }))} />
        <Select label={t.err} value={err} onChange={setErr} containerClassName="w-60" options={[{ value: "1e-3", label: t.err3 }, { value: "5e-4", label: t.err5 }, { value: "1e-4", label: t.err4 }]} />
        <div className="w-40">
          <NumberField label={t.cycle} value={cycle} onChange={setCycle} min={0.1} max={1000} step={0.1} suffix="µs" />
        </div>
        <div className="w-40">
          <NumberField label={t.overhead} value={ovh} onChange={setOvh} min={0} max={500} step={5} suffix="%" />
        </div>
      </Controls>
      <Stats>
        <Stat label={t.logical} value={Math.round(L.qubits).toLocaleString()} hint={k.kind === "rsa" ? t.srcGE : t.srcRoetteler} />
        <Stat label={t.toffoli} value={compact(L.toffoli)} />
        <Stat label={t.physical} value={P ? compact(P.phys) : "-"} hint={P ? fmt(t.distance, { d: P.d }) : undefined} />
        <Stat label={t.runtime} value={P ? units(P.seconds) : "-"} hint={t.serial} />
      </Stats>
      {k.anchor && (
        <Panel className="space-y-1 text-sm">
          <p className="font-medium text-text-primary">{t.published}</p>
          <p className="text-text-secondary">{t[`anchor_${k.anchor}`]}</p>
        </Panel>
      )}
      <Panel className="overflow-x-auto">
        <h2 className="mb-3 text-base font-semibold text-text-primary">{t.compare}</h2>
        <table className="w-full min-w-[36rem] text-sm">
          <thead>
            <tr className="text-text-secondary">
              <th className="py-1.5 text-start font-medium">{t.key}</th>
              <th className="py-1.5 text-start font-medium">{t.logical}</th>
              <th className="py-1.5 text-start font-medium">{t.toffoli}</th>
              <th className="py-1.5 text-start font-medium">{t.physical}</th>
              <th className="py-1.5 text-start font-medium">{t.runtime}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {KEYS.map((x) => {
              const l = logical(x);
              const ph = physical(l.qubits, l.toffoli, p, cyc, over);
              return (
                <tr key={x.id} className={cn(x.id === key && "bg-brand-primary-light/40")}>
                  <td className="py-1.5">{x.label}</td>
                  <td className="py-1.5 tabular-nums">{Math.round(l.qubits).toLocaleString()}</td>
                  <td className="py-1.5 tabular-nums">{compact(l.toffoli)}</td>
                  <td className="py-1.5 tabular-nums">{ph ? compact(ph.phys) : "-"}</td>
                  <td className="py-1.5">{ph ? units(ph.seconds) : "-"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-text-tertiary">{t.eccNote}</p>
      </Panel>
      <Panel className="space-y-2 text-sm text-text-secondary">
        <h2 className="text-base font-semibold text-text-primary">{t.modelTitle}</h2>
        <p>{t.model1}</p>
        <p>{t.model2}</p>
        <p className="text-xs font-medium text-text-primary">{t.sources}</p>
        <ul className="list-disc space-y-1 ps-5 text-xs">
          <li>C. Gidney, M. Ekerå, How to factor 2048 bit RSA integers in 8 hours using 20 million noisy qubits, Quantum 5, 433 (2021). Formulas: 3n + 0.002 n lg n logical qubits, 0.3 n³ + 0.0005 n³ lg n Toffoli gates.</li>
          <li>C. Gidney, How to factor 2048 bit RSA integers with less than a million noisy qubits, arXiv:2505.15917 (2025).</li>
          <li>M. Roetteler, M. Naehrig, K. Svore, K. Lauter, Quantum resource estimates for computing elliptic curve discrete logarithms, ASIACRYPT 2017. Formulas: 9n + 2⌈log₂ n⌉ + 10 logical qubits, 448 n³ log₂ n + 4090 n³ Toffoli gates.</li>
          <li>D. Litinski, How to compute a 256-bit elliptic curve private key with only 50 million Toffoli gates, arXiv:2306.08585 (2023).</li>
          <li>M. Webber et al., The impact of hardware specifications on reaching quantum advantage in the fault tolerant regime, AVS Quantum Science 4, 013801 (2022).</li>
          <li>A. G. Fowler et al., Surface codes: Towards practical large-scale quantum computation, Phys. Rev. A 86, 032324 (2012).</li>
        </ul>
      </Panel>
    </div>
  );
}
