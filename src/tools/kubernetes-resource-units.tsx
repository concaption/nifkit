"use client";
import { useMemo, useState } from "react";
import { ErrorText, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Grid, Section, Txt } from "./_devops/ui";

// Kubernetes resource.Quantity suffixes.
const BIN: Record<string, number> = { Ki: 2 ** 10, Mi: 2 ** 20, Gi: 2 ** 30, Ti: 2 ** 40, Pi: 2 ** 50, Ei: 2 ** 60 };
const DEC: Record<string, number> = { n: 1e-9, u: 1e-6, m: 1e-3, "": 1, k: 1e3, M: 1e6, G: 1e9, T: 1e12, P: 1e15, E: 1e18 };

/** Parse a Kubernetes quantity ("250m", "1.5Gi", "129e6") to its base value (cores or bytes). */
function parseQuantity(s: string): number | null {
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+))(?:([eE][+-]?\d+)|(Ki|Mi|Gi|Ti|Pi|Ei|n|u|m|k|M|G|T|P|E))?$/.exec(s.trim());
  if (!m) return null;
  const n = parseFloat(m[1] + (m[2] ?? ""));
  if (m[3]) return n * (BIN[m[3]] ?? DEC[m[3]]);
  return n;
}

function trim(n: number, digits = 4) {
  if (!isFinite(n)) return "-";
  if (n === 0) return "0";
  const a = Math.abs(n);
  if (a >= 1e15 || a < 1e-6) return n.toExponential(3);
  return Number(n.toFixed(digits)).toLocaleString("en-US", { maximumFractionDigits: digits });
}

/** Shortest exact-ish canonical form Kubernetes would print. */
function canonicalMem(bytes: number) {
  for (const [s, v] of Object.entries(BIN).reverse()) if (bytes >= v && Number.isInteger(bytes / v)) return `${bytes / v}${s}`;
  for (const s of ["E", "P", "T", "G", "M", "k"]) if (bytes >= DEC[s] && Number.isInteger(bytes / DEC[s])) return `${bytes / DEC[s]}${s}`;
  return `${Math.ceil(bytes)}`;
}
function canonicalCpu(cores: number) {
  const milli = Math.ceil(cores * 1000 - 1e-9);
  return milli % 1000 === 0 ? `${milli / 1000}` : `${milli}m`;
}

export default function KubernetesResourceUnits({ t }: ToolProps) {
  const [kind, setKind] = useState<"cpu" | "mem">("mem");
  const [qty, setQty] = useState("512Mi");
  const [cpu, setCpu] = useState("250m");
  const [replicas, setReplicas] = useState("3");
  const [node, setNode] = useState("16Gi");
  const [nodeCpu, setNodeCpu] = useState("4");

  const value = kind === "mem" ? qty : cpu;
  const base = useMemo(() => parseQuantity(value), [value]);
  const reps = Math.max(1, parseInt(replicas) || 1);
  const cap = parseQuantity(kind === "mem" ? node : nodeCpu);

  const rows =
    base === null
      ? []
      : kind === "mem"
        ? [
            ["bytes", trim(base, 0)],
            ["Ki", trim(base / BIN.Ki)],
            ["Mi", trim(base / BIN.Mi)],
            ["Gi", trim(base / BIN.Gi)],
            ["Ti", trim(base / BIN.Ti, 6)],
            ["k (1000)", trim(base / 1e3)],
            ["M (1000²)", trim(base / 1e6)],
            ["G (1000³)", trim(base / 1e9)],
            ["T (1000⁴)", trim(base / 1e12, 6)],
          ]
        : [
            [t.cores, trim(base)],
            [t.millicores, trim(base * 1000, 2)],
            [t.nanocores, trim(base * 1e9, 0)],
            [t.vcpuPercent, `${trim(base * 100, 2)}%`],
          ];
  const total = base === null ? null : base * reps;
  const fmtTotal = (v: number) => (kind === "mem" ? `${trim(v / BIN.Gi, 3)} Gi` : `${trim(v, 3)} ${t.coresShort}`);

  return (
    <div className="space-y-4">
      <Section>
        <Segmented label={t.kind} value={kind} onChange={setKind} options={[{ value: "mem", label: t.memory }, { value: "cpu", label: "CPU" }]} />
        <Grid>
          {kind === "mem" ? (
            <Txt label={t.quantity} value={qty} set={setQty} placeholder="512Mi" hint={t.memHint} />
          ) : (
            <Txt label={t.quantity} value={cpu} set={setCpu} placeholder="250m" hint={t.cpuHint} />
          )}
          <Txt label={t.replicas} value={replicas} set={(v) => setReplicas(v.replace(/\D/g, ""))} />
        </Grid>
        {base === null && value.trim() && <ErrorText msg={t.invalid} />}
      </Section>
      {base !== null && (
        <>
          <Stats>
            <Stat label={t.canonical} value={<span dir="ltr">{kind === "mem" ? canonicalMem(base) : canonicalCpu(base)}</span>} />
            <Stat label={fmt(t.total, { n: reps })} value={<span dir="ltr">{total !== null ? fmtTotal(total) : "-"}</span>} />
            {cap !== null && cap > 0 && total !== null && <Stat label={t.ofNode} value={`${trim((total / cap) * 100, 1)}%`} hint={fmt(t.fits, { n: Math.floor(cap / base) })} />}
          </Stats>
          <div className="panel overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-start text-xs text-text-tertiary">
                  <th className="pb-2 text-start font-medium">{t.unit}</th>
                  <th className="pb-2 text-end font-medium">{t.value}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([u, v]) => (
                  <tr key={u} className="border-t border-border">
                    <td className="py-2 text-text-secondary">{u}</td>
                    <td className="py-2 text-end font-mono text-[13px] text-text-primary" dir="ltr">
                      {v}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <Section title={t.nodeTitle}>
        <Grid>{kind === "mem" ? <Txt label={t.nodeMem} value={node} set={setNode} placeholder="16Gi" /> : <Txt label={t.nodeCpu} value={nodeCpu} set={setNodeCpu} placeholder="4" />}</Grid>
        <p className="text-xs text-text-tertiary">{t.nodeHint}</p>
      </Section>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
