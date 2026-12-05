"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Print } from "@/components/icons";
import { Controls, CopyButton, DownloadButton, ErrorText, Field, Panel, Segmented, fmt, type ToolProps } from "./kit";
import * as st from "./_eng-math/stats";
import { DecimalsField } from "./_eng-math/ui";

type Kind = "z" | "t" | "chi2" | "f";
type ZStyle = "cum" | "zero" | "upper";
const DEF_ROWS: Record<Exclude<Kind, "z">, string> = {
  t: "1-30, 40, 50, 60, 80, 100, 120, inf",
  chi2: "1-30, 40, 50, 60, 70, 80, 90, 100",
  f: "1-30, 40, 60, 120, inf",
};
const DEF_COLS: Record<Exclude<Kind, "z">, string> = {
  t: "0.25, 0.10, 0.05, 0.025, 0.01, 0.005, 0.001, 0.0005",
  chi2: "0.995, 0.99, 0.975, 0.95, 0.90, 0.10, 0.05, 0.025, 0.01, 0.005",
  f: "1-10, 12, 15, 20, 24, 30, 40, 60, 120, inf",
};

/** "1-5, 8, inf" -> [1,2,3,4,5,8,Infinity] */
function parseList(s: string, allowFrac: boolean): number[] | null {
  const out: number[] = [];
  for (const part of s.split(/[,;\s]+/).filter(Boolean)) {
    const p = part.toLowerCase();
    if (p === "inf" || p === "∞" || p === "infinity") {
      out.push(Infinity);
      continue;
    }
    const m = /^(\d+)-(\d+)$/.exec(p);
    if (m) {
      const a = +m[1], b = +m[2];
      if (b < a || b - a > 500) return null;
      for (let i = a; i <= b; i++) out.push(i);
      continue;
    }
    const v = Number(p);
    if (!Number.isFinite(v) || v <= 0 || (!allowFrac && !Number.isInteger(v))) return null;
    out.push(v);
  }
  return out.length && out.length <= 200 ? out : null;
}
const lab = (v: number) => (v === Infinity ? "∞" : String(v));

function fCrit(alpha: number, d1: number, d2: number) {
  if (d1 === Infinity && d2 === Infinity) return 1;
  if (d2 === Infinity) return st.chi2InvUpper(alpha, d1) / d1;
  if (d1 === Infinity) return d2 / st.chi2Inv(alpha, d2);
  return st.fInvUpper(alpha, d1, d2);
}

export default function StatisticalTables({ t, c }: ToolProps) {
  const [kind, setKind] = useState<Kind>("t");
  const [zStyle, setZStyle] = useState<ZStyle>("cum");
  const [zNeg, setZNeg] = useState(true);
  const [rowsS, setRows] = useState<Record<string, string>>(DEF_ROWS);
  const [colsS, setCols] = useState<Record<string, string>>(DEF_COLS);
  const [alpha, setAlpha] = useState("0.05");
  const [dec, setDec] = useState(3);

  const table = useMemo(() => {
    const D = (v: number) => (Number.isFinite(v) ? v.toFixed(dec) : "∞");
    if (kind === "z") {
      const rows: string[][] = [];
      const zs: number[] = [];
      if (zNeg && zStyle === "cum") for (let r = 34; r >= 0; r--) zs.push(-r / 10);
      for (let r = 0; r <= 34; r++) zs.push(r / 10);
      const seen = new Set<string>();
      for (const z of zs) {
        const key = Object.is(z, -0) ? "-0.0" : z.toFixed(1);
        if (seen.has(key)) continue;
        seen.add(key);
        const neg = Object.is(z, -0) || z < 0;
        rows.push([neg && z === 0 ? "-0.0" : z.toFixed(1), ...Array.from({ length: 10 }, (_, j) => {
          const zz = neg ? z - j / 100 : z + j / 100;
          const v = zStyle === "cum" ? st.normCdf(zz) : zStyle === "zero" ? st.normCdf(zz) - 0.5 : 1 - st.normCdf(zz);
          return v.toFixed(Math.max(dec, 4));
        })]);
      }
      return { head: ["z", ...Array.from({ length: 10 }, (_, j) => `.0${j}`)], rows, title: t[`z_${zStyle}`] };
    }
    const R = parseList(rowsS[kind], false);
    const C = parseList(colsS[kind], kind !== "f");
    if (!R) return { error: t.e_rows };
    if (!C) return { error: t.e_cols };
    if (kind === "t") {
      if (C.some((a) => a >= 0.5)) return { error: t.e_alphaT };
      return {
        head: ["df", ...C.map((a) => String(a))],
        sub: [t.twoTail, ...C.map((a) => String(+(2 * a).toPrecision(6)))],
        rows: R.map((df) => [lab(df), ...C.map((a) => D(st.tInv(1 - a, df)))]),
        title: t.title_t,
      };
    }
    if (kind === "chi2") {
      if (C.some((a) => a >= 1) || R.includes(Infinity)) return { error: t.e_alphaChi };
      return { head: ["df", ...C.map((a) => String(a))], rows: R.map((df) => [lab(df), ...C.map((a) => D(st.chi2InvUpper(a, df)))]), title: t.title_chi2 };
    }
    const a = Number(alpha);
    return { head: ["d₂ \\ d₁", ...C.map(lab)], rows: R.map((d2) => [lab(d2), ...C.map((d1) => D(fCrit(a, d1, d2)))]), title: fmt(t.title_f, { a: alpha }) };
  }, [kind, zStyle, zNeg, rowsS, colsS, alpha, dec, t]);

  const tb = table as { error?: string; head: string[]; sub?: string[]; rows: string[][]; title: string };
  const tsv = tb.error ? "" : [tb.title, tb.head.join("\t"), ...(tb.sub ? [tb.sub.join("\t")] : []), ...tb.rows.map((r) => r.join("\t"))].join("\n");
  const csv = tb.error ? "" : [tb.head, ...(tb.sub ? [tb.sub] : []), ...tb.rows].map((r) => r.map((v) => (/[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(",")).join("\n");

  const print = () => {
    if (tb.error) return;
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(tb.title)}</title><style>
body{font:12px system-ui,sans-serif;margin:24px;color:#111}h1{font-size:15px;margin:0 0 4px}p{margin:0 0 12px;color:#555}
table{border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{border:1px solid #bbb;padding:3px 6px;text-align:right}
th{background:#f1f1f1}td:first-child,th:first-child{font-weight:600;background:#f7f7f7}tr:nth-child(5n) td{border-bottom:2px solid #888}
@page{margin:12mm}</style></head><body><h1>${esc(tb.title)}</h1><p>${esc(t[`note_${kind}`] ?? "")}</p><table><thead><tr>${tb.head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>${tb.sub ? `<tr>${tb.sub.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>` : ""}</thead><tbody>${tb.rows.map((r) => `<tr>${r.map((v) => `<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></body></html>`;
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 200);
  };

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.table}
          showLabel
          value={kind}
          onChange={setKind}
          options={[
            { value: "z", label: t.k_z },
            { value: "t", label: t.k_t },
            { value: "chi2", label: t.k_chi2 },
            { value: "f", label: t.k_f },
          ]}
        />
        {kind === "z" && (
          <Segmented
            label={t.zStyle}
            showLabel
            value={zStyle}
            onChange={setZStyle}
            options={[
              { value: "cum", label: t.zs_cum },
              { value: "zero", label: t.zs_zero },
              { value: "upper", label: t.zs_upper },
            ]}
          />
        )}
        {kind === "z" && zStyle === "cum" && (
          <Segmented
            label={t.zRange}
            showLabel
            value={zNeg ? "both" : "pos"}
            onChange={(v) => setZNeg(v === "both")}
            options={[
              { value: "both", label: t.zr_both },
              { value: "pos", label: t.zr_pos },
            ]}
          />
        )}
        {kind === "f" && (
          <div className="w-36">
            <Select label="α" value={alpha} onChange={setAlpha} options={["0.10", "0.05", "0.025", "0.01", "0.005", "0.001"].map((a) => ({ value: a, label: a }))} />
          </div>
        )}
        {kind !== "z" && <DecimalsField label={t.decimals} value={dec} onChange={setDec} />}
      </Controls>
      {kind !== "z" && (
        <Controls>
          <Field label={kind === "f" ? t.rowsF : t.rowsDf} className="min-w-0 flex-1 basis-60">
            <input className="field font-mono" dir="ltr" value={rowsS[kind]} onChange={(e) => setRows((o) => ({ ...o, [kind]: e.target.value }))} />
          </Field>
          <Field label={kind === "f" ? t.colsF : t.colsAlpha} className="min-w-0 flex-1 basis-60">
            <input className="field font-mono" dir="ltr" value={colsS[kind]} onChange={(e) => setCols((o) => ({ ...o, [kind]: e.target.value }))} />
          </Field>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setRows((o) => ({ ...o, [kind]: DEF_ROWS[kind as Exclude<Kind, "z">] }));
              setCols((o) => ({ ...o, [kind]: DEF_COLS[kind as Exclude<Kind, "z">] }));
            }}
          >
            {t.reset}
          </Button>
        </Controls>
      )}

      {tb.error ? (
        <Panel>
          <ErrorText msg={tb.error} />
        </Panel>
      ) : (
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-medium text-text-primary">{tb.title}</h2>
              <p className="text-xs text-text-tertiary">{t[`note_${kind}`]}</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="secondary" onClick={print}>
                <Print size={15} aria-hidden="true" />
                {t.print}
              </Button>
              <DownloadButton data={csv} filename={`${kind}-table.csv`} type="text/csv;charset=utf-8" c={c} label="CSV" />
              <CopyButton text={tsv} c={c} />
            </div>
          </div>
          <div className="max-h-[70vh] overflow-auto rounded-xl border border-border" dir="ltr">
            <table className="w-full border-collapse font-mono text-[12.5px] tabular-nums">
              <thead className="sticky top-0 z-[1] bg-surface-section">
                <tr>
                  {tb.head.map((h, i) => (
                    <th key={i} scope="col" className={"whitespace-nowrap border-b border-border px-2.5 py-1.5 text-end font-medium text-text-secondary" + (i === 0 ? " sticky start-0 bg-surface-section" : "")}>
                      {h}
                    </th>
                  ))}
                </tr>
                {tb.sub && (
                  <tr>
                    {tb.sub.map((h, i) => (
                      <th key={i} className={"whitespace-nowrap border-b border-border px-2.5 py-1 text-end text-xs font-normal text-text-tertiary" + (i === 0 ? " sticky start-0 bg-surface-section" : "")}>
                        {h}
                      </th>
                    ))}
                  </tr>
                )}
              </thead>
              <tbody>
                {tb.rows.map((r, i) => (
                  <tr key={i} className={"hover:bg-brand-primary-light" + ((i + 1) % 5 === 0 ? " border-b border-border-hover" : "")}>
                    {r.map((v, j) => (
                      <td key={j} className={"whitespace-nowrap px-2.5 py-1 text-end" + (j === 0 ? " sticky start-0 bg-surface-section font-semibold text-text-primary" : " text-text-primary")}>
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
