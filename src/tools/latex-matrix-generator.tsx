"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Controls, CopyButton, ErrorText, Panel, PaneHeader, Segmented, fmt, type ToolProps } from "./kit";
import { renderTex } from "./_latex/katex";
import { useKatex } from "./_latex/ui";

import { matrixLatex, parseMatrixText, resize, type Env } from "./_latex/matrix";

type Wrap = "none" | "dollar" | "display";

export default function LatexMatrixGenerator({ t, c }: ToolProps) {
  const [m, setM] = useState<string[][]>([
    ["2", "-1", "0"],
    ["-1", "2", "-1"],
    ["0", "-1", "2"],
  ]);
  const [env, setEnv] = useState<Env>("bmatrix");
  const [augOn, setAugOn] = useState(false);
  const [aug, setAug] = useState(2);
  const [wrap, setWrap] = useState<Wrap>("display");
  const [sym, setSym] = useState("a");
  const [paste, setPaste] = useState("");
  const [pasteErr, setPasteErr] = useState<string | null>(null);
  const k = useKatex();
  const rows = m.length, cols = m[0]?.length ?? 0;

  const code = matrixLatex(m, env, augOn ? aug : 0);
  const wrapped = wrap === "dollar" ? `$${code.replace(/\n\s*/g, " ")}$` : wrap === "display" ? `\\[\n${code}\n\\]` : code;
  const r = useMemo(() => (k ? renderTex(k, code, true) : null), [k, code]);

  const fill = (fn: (i: number, j: number) => string) => setM(Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => fn(i, j))));

  function loadPaste() {
    const p = parseMatrixText(paste);
    if (!p.length) return setPasteErr(t.pasteError);
    const w = Math.max(...p.map((x) => x.length));
    setM(resize(p, p.length, w));
    setPasteErr(null);
  }

  return (
    <div className="space-y-4">
      <Controls>
        <NumberField label={t.rows} value={rows} min={1} max={20} onChange={(v) => v && setM(resize(m, Math.min(20, v), cols))} className="w-28" />
        <NumberField label={t.cols} value={cols} min={1} max={20} onChange={(v) => v && setM(resize(m, rows, Math.min(20, v)))} className="w-28" />
        <Select
          label={t.brackets}
          value={env}
          onChange={(v) => setEnv(v as Env)}
          containerClassName="w-52"
          options={[
            { value: "bmatrix", label: "[ ]  bmatrix" },
            { value: "pmatrix", label: "( )  pmatrix" },
            { value: "Bmatrix", label: "{ }  Bmatrix" },
            { value: "vmatrix", label: "| |  vmatrix" },
            { value: "Vmatrix", label: "‖ ‖  Vmatrix" },
            { value: "matrix", label: t.noBrackets },
            { value: "smallmatrix", label: "smallmatrix" },
          ]}
        />
        <Check label={t.augmented} v={augOn} set={setAugOn} />
        {augOn && <NumberField label={t.lineAfter} value={aug} min={1} max={Math.max(1, cols - 1)} onChange={(v) => v && setAug(v)} className="w-32" />}
        <Segmented
          label={t.wrap}
          showLabel
          value={wrap}
          onChange={setWrap}
          options={[
            { value: "none", label: t.wrapNone },
            { value: "dollar", label: "$ $" },
            { value: "display", label: "\\[ \\]" },
          ]}
        />
      </Controls>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={() => fill((i, j) => (i === j ? "1" : "0"))}>
            {t.identity}
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={() => fill(() => "0")}>
            {t.zero}
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={() => fill(() => String(Math.floor(Math.random() * 19) - 9))}>
            {t.random}
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={() => setM(Array.from({ length: cols }, (_, i) => Array.from({ length: rows }, (_, j) => m[j][i])))}>
            {t.transpose}
          </Button>
          <div className="flex items-end gap-2">
            <Input label={t.symbol} value={sym} onChange={(e) => setSym(e.target.value)} className="w-20" dir="ltr" />
            <Button type="button" size="sm" variant="secondary" onClick={() => fill((i, j) => `${sym || "a"}_{${i + 1}${j + 1}}`)}>
              {fmt(t.symbolic, { s: `${sym || "a"}_ij` })}
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => fill((i, j) => (rows > 3 && i === rows - 2 ? (j === cols - 2 ? "\\ddots" : "\\vdots") : cols > 3 && j === cols - 2 ? "\\cdots" : `${sym || "a"}_{${i === rows - 1 && rows > 3 ? "m" : i + 1}${j === cols - 1 && cols > 3 ? "n" : j + 1}}`))}>
              {t.general}
            </Button>
          </div>
        </div>
        <div className="overflow-x-auto" dir="ltr">
          <div className="inline-grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(4.5rem, 1fr))` }}>
            {m.map((row, i) =>
              row.map((v, j) => (
                <input
                  key={`${i}-${j}`}
                  className="field h-9 px-2 text-center font-mono text-sm"
                  style={augOn && j === aug ? { marginInlineStart: "0.75rem" } : undefined}
                  value={v}
                  aria-label={fmt(t.entry, { r: i + 1, c: j + 1 })}
                  onChange={(e) => setM(m.map((rr, a) => (a === i ? rr.map((x, b) => (b === j ? e.target.value : x)) : rr)))}
                />
              )),
            )}
          </div>
        </div>
        <details>
          <summary className="cursor-pointer text-sm text-text-secondary">{t.pasteTitle}</summary>
          <div className="mt-2 space-y-2">
            <textarea className="code-field min-h-24" dir="ltr" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"1 2 3\n4 5 6\n[[1, 2], [3, 4]]"} aria-label={t.pasteTitle} />
            <Button type="button" size="sm" variant="primary" disabled={!paste.trim()} onClick={loadPaste}>
              {t.load}
            </Button>
            <ErrorText msg={pasteErr} />
          </div>
        </details>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.code}>
            <CopyButton text={wrapped} c={c} />
          </PaneHeader>
          <pre className="code-field min-h-40 overflow-auto whitespace-pre bg-surface-section" dir="ltr" tabIndex={0}>
            {wrapped}
          </pre>
          <p className="mt-2 text-xs text-text-tertiary" dir="ltr">
            {fmt(t.needs, { pkgs: "\\usepackage{amsmath}" })}
          </p>
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.preview} />
          <div className="flex min-h-40 items-center justify-center overflow-x-auto rounded-2xl border border-border bg-white p-6 text-[20px] text-black">
            {r && <div dir="ltr" dangerouslySetInnerHTML={{ __html: r.html }} />}
          </div>
          <ErrorText msg={r?.error} />
        </div>
      </div>
    </div>
  );
}
