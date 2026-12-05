"use client";
// Matrix workspace: two editable grids (A and B) and the common operations on them.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { CopyButton, fmt } from "../kit";
import { useCalc } from "./ctx";
import { explain } from "./errors";
import { format } from "./format";
import { rref } from "./numeric";
import { loadPart, savePart } from "./store";
import { Tex } from "./Tex";

/* eslint-disable @typescript-eslint/no-explicit-any */

type Grid = string[][];
type MState = { A: Grid; B: Grid; power: number; scalar: string };
const make = (r: number, c: number, f: (i: number, j: number) => string): Grid => Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => f(i, j)));
const DEFAULT: MState = {
  A: [
    ["2", "1", "-1"],
    ["-3", "-1", "2"],
    ["-2", "1", "2"],
  ],
  B: [["8"], ["-11"], ["-3"]],
  power: 2,
  scalar: "2",
};

type Out = { label: string; parts: { title?: string; value: any }[] } | { label: string; error: string };

export function MatrixPanel() {
  const { t, c, m, settings, pushHistory } = useCalc();
  const [st, setSt] = useState<MState>(DEFAULT);
  const [out, setOut] = useState<Out | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    setSt(loadPart("matrix", DEFAULT));
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded) savePart("matrix", st);
  }, [st, loaded]);

  const opts = { fmt: settings.fmt, digits: Math.min(settings.digits, 10) };
  const parse = (g: Grid, name: string) => {
    const mm = m as any;
    return mm.matrix(
      g.map((row, i) =>
        row.map((cell, j) => {
          const s = cell.trim() || "0";
          try {
            return mm.evaluate(s);
          } catch {
            throw new Error(fmt(t.matrixBadCell, { name, r: i + 1, c: j + 1 }));
          }
        }),
      ),
    );
  };
  const toNums = (M: any): number[][] => (m as any).number(M).toArray();

  const run = (key: string) => {
    if (!m) return;
    const mm = m as any;
    const label = t["mop_" + key] ?? key;
    try {
      const A = parse(st.A, "A");
      const needB = ["add", "sub", "mul", "mulBA", "solve"].includes(key);
      const B = needB ? parse(st.B, "B") : null;
      let parts: { title?: string; value: any }[];
      switch (key) {
        case "add":
          parts = [{ value: mm.add(A, B) }];
          break;
        case "sub":
          parts = [{ value: mm.subtract(A, B) }];
          break;
        case "mul":
          parts = [{ value: mm.multiply(A, B) }];
          break;
        case "mulBA":
          parts = [{ value: mm.multiply(B, A) }];
          break;
        case "scalar":
          parts = [{ value: mm.multiply(mm.evaluate(st.scalar || "1"), A) }];
          break;
        case "transpose":
          parts = [{ value: mm.transpose(A) }];
          break;
        case "det":
          parts = [{ value: mm.det(A) }];
          break;
        case "inv":
          parts = [{ value: mm.inv(A) }];
          break;
        case "pow":
          parts = [{ value: mm.pow(A, Math.round(st.power)) }];
          break;
        case "trace":
          parts = [{ value: mm.trace(A) }];
          break;
        case "rank":
          parts = [{ value: rref(toNums(A)).rank }];
          break;
        case "rref": {
          const r = rref(toNums(A));
          parts = [{ value: mm.matrix(r.R) }, { title: t.rankLabel, value: r.rank }];
          break;
        }
        case "eig": {
          const e = mm.eigs(mm.matrix(toNums(A)));
          parts = [{ title: t.eigenvalues, value: e.values }];
          (e.eigenvectors ?? []).forEach((ev: any, k: number) => parts.push({ title: fmt(t.eigenvectorFor, { n: k + 1 }), value: ev.vector }));
          break;
        }
        case "lu": {
          const r = mm.lup(mm.matrix(toNums(A)));
          parts = [
            { title: "L", value: r.L },
            { title: "U", value: r.U },
            { title: "P", value: mm.matrix(permMatrix(r.p)) },
          ];
          break;
        }
        case "qr": {
          const r = mm.qr(mm.matrix(toNums(A)));
          parts = [
            { title: "Q", value: r.Q },
            { title: "R", value: r.R },
          ];
          break;
        }
        case "solve":
          parts = [{ title: "x", value: mm.lusolve(A, B) }];
          break;
        case "norm":
          parts = [{ title: t.normFro, value: mm.norm(mm.matrix(toNums(A)), "fro") }];
          break;
        default:
          return;
      }
      setOut({ label, parts });
      const first = parts[0] ? format(m, parts[0].value, opts).text : "";
      pushHistory(`${label}`, first, "matrix");
    } catch (e) {
      setOut({ label, error: explain(e, t) });
    }
  };

  const use = (target: "A" | "B", value: any) => {
    const rows = (m as any).typeOf(value) === "number" ? [[value]] : (m as any).matrix(value).toArray();
    const g: Grid = (Array.isArray(rows[0]) ? rows : rows.map((x: any) => [x])).map((r: any[]) => r.map((x) => format(m!, x, { fmt: "decimal", digits: 15 }).text));
    setSt((s) => ({ ...s, [target]: g }));
  };

  const ops: { key: string; needs?: "B" }[] = [
    { key: "det" },
    { key: "inv" },
    { key: "transpose" },
    { key: "rank" },
    { key: "rref" },
    { key: "trace" },
    { key: "pow" },
    { key: "scalar" },
    { key: "eig" },
    { key: "lu" },
    { key: "qr" },
    { key: "norm" },
    { key: "add", needs: "B" },
    { key: "sub", needs: "B" },
    { key: "mul", needs: "B" },
    { key: "mulBA", needs: "B" },
    { key: "solve", needs: "B" },
  ];

  return (
    <div className="flex-1 space-y-4 overflow-y-auto p-3 sm:p-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <GridEditor name="A" grid={st.A} onChange={(g) => setSt((s) => ({ ...s, A: g }))} />
        <GridEditor name="B" grid={st.B} onChange={(g) => setSt((s) => ({ ...s, B: g }))} hint={t.matrixBHint} />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <NumberField value={st.power} onChange={(v) => setSt((s) => ({ ...s, power: v ?? 2 }))} label={t.powerN} min={-20} max={50} step={1} className="w-28" />
        <label className="flex flex-col gap-1">
          <span className="label">{t.scalarK}</span>
          <input value={st.scalar} onChange={(e) => setSt((s) => ({ ...s, scalar: e.target.value }))} className="field h-9 w-28 font-mono" dir="ltr" aria-label={t.scalarK} />
        </label>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {ops.map((o) => (
          <Button key={o.key} size="sm" variant={o.needs ? "ghost" : "secondary"} onClick={() => run(o.key)} disabled={!m}>
            {t["mop_" + o.key]}
          </Button>
        ))}
      </div>
      {out && (
        <section className="rounded-xl border border-border bg-surface-card p-3" aria-live="polite">
          <h3 className="mb-2 text-[13px] font-semibold text-text-secondary">{out.label}</h3>
          {"error" in out ? (
            <p className="text-[13px] text-semantic-error">{out.error}</p>
          ) : (
            <div className="space-y-3">
              {out.parts.map((p, i) => {
                const s = format(m!, p.value, opts);
                const isMatrix = s.kind === "matrix";
                return (
                  <div key={i} className="space-y-1.5">
                    {p.title && <p className="text-[12px] font-medium text-text-tertiary">{p.title}</p>}
                    <div className="overflow-x-auto py-1 text-[15px]" dir="ltr">
                      <Tex tex={s.tex} fallback={s.text} display={isMatrix} />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <CopyButton text={s.text} c={c} />
                      {isMatrix && (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => use("A", p.value)}>
                            {t.useAsA}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => use("B", p.value)}>
                            {t.useAsB}
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function permMatrix(p: number[]) {
  const n = p.length;
  return Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (p[i] === j ? 1 : 0)));
}

function GridEditor({ name, grid, onChange, hint }: { name: string; grid: Grid; onChange: (g: Grid) => void; hint?: string }) {
  const { t } = useCalc();
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const resize = (r: number, c: number) => {
    r = Math.max(1, Math.min(12, r));
    c = Math.max(1, Math.min(12, c));
    onChange(make(r, c, (i, j) => grid[i]?.[j] ?? "0"));
  };
  const set = (i: number, j: number, v: string) => onChange(grid.map((row, a) => (a === i ? row.map((x, b) => (b === j ? v : x)) : row)));
  const onPaste = (e: React.ClipboardEvent, i0: number, j0: number) => {
    const text = e.clipboardData.getData("text/plain");
    if (!/[\t\n,; ]/.test(text.trim())) return;
    e.preventDefault();
    const data = text
      .trim()
      .split(/\r?\n/)
      .map((l) => l.trim().replace(/^\[|\]$/g, "").split(/[\t,; ]+/).filter(Boolean));
    const r = Math.max(rows, i0 + data.length);
    const c = Math.max(cols, j0 + Math.max(...data.map((d) => d.length)));
    onChange(make(Math.min(12, r), Math.min(12, c), (i, j) => data[i - i0]?.[j - j0] ?? grid[i]?.[j] ?? "0"));
  };
  return (
    <section className="space-y-2 rounded-xl border border-border bg-surface-card p-3">
      <div className="flex flex-wrap items-end gap-2">
        <h3 className="me-auto text-[15px] font-semibold text-text-primary">{fmt(t.matrixName, { name })}</h3>
        <NumberField value={rows} onChange={(v) => resize(v ?? 1, cols)} label={t.rows} min={1} max={12} step={1} className="w-24" />
        <NumberField value={cols} onChange={(v) => resize(rows, v ?? 1)} label={t.cols} min={1} max={12} step={1} className="w-24" />
      </div>
      <div className="overflow-x-auto pb-1" dir="ltr">
        <div className="inline-grid gap-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(3.5rem, 4.5rem))` }}>
          {grid.map((row, i) =>
            row.map((v, j) => (
              <input
                key={`${i}-${j}`}
                value={v}
                onChange={(e) => set(i, j, e.target.value)}
                onPaste={(e) => onPaste(e, i, j)}
                onFocus={(e) => e.currentTarget.select()}
                aria-label={fmt(t.cellLabel, { name, r: i + 1, c: j + 1 })}
                className={cn("field h-9 px-1.5 text-center font-mono text-[13px]")}
                inputMode="text"
              />
            )),
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="ghost" onClick={() => onChange(make(rows, cols, (i, j) => (i === j ? "1" : "0")))}>
          {t.identity}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onChange(make(rows, cols, () => "0"))}>
          {t.zeros}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onChange(make(rows, cols, () => String(Math.floor(Math.random() * 19) - 9)))}>
          {t.random}
        </Button>
      </div>
      {hint && <p className="text-[11.5px] text-text-tertiary">{hint}</p>}
    </section>
  );
}
