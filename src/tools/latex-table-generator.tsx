"use client";
import { useMemo, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { FileImport, Merge, Minus, Plus, Split } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, CopyButton, DownloadButton, ErrorText, Panel, PaneHeader, fmt, type ToolProps } from "./kit";
import { guessDelim, parseCsv } from "./csv";
import { fromLatex, gridFrom, newCell, normalize, packagesFor, toLatex, type Align, type Borders, type Cell, type TableOpts } from "./_latex/table";
import { useKatex } from "./_latex/ui";

const SAMPLE = [
  ["Method", "Accuracy (%)", "Time (s)", "Params"],
  ["Baseline", "82.1", "12.4", "1.2M"],
  ["Ours", "91.7", "9.8", "$3 \\times 10^6$"],
  ["Ours + aug", "93.2", "10.1", "$3 \\times 10^6$"],
];

type Sel = { r0: number; c0: number; r1: number; c1: number };
const box = (s: Sel) => ({ top: Math.min(s.r0, s.r1), left: Math.min(s.c0, s.c1), bottom: Math.max(s.r0, s.r1), right: Math.max(s.c0, s.c1) });

/** Cell text with $...$ rendered as math for the preview. */
function CellPreview({ text, k }: { text: string; k: ReturnType<typeof useKatex> }) {
  const parts = text.split(/(\$[^$]+\$)/);
  return (
    <>
      {parts.map((p, i) => {
        if (i % 2 && k) {
          try {
            return <span key={i} dangerouslySetInnerHTML={{ __html: k.renderToString(p.slice(1, -1), { throwOnError: true, output: "html" }) }} />;
          } catch {
            return <span key={i}>{p}</span>;
          }
        }
        return <span key={i}>{p}</span>;
      })}
    </>
  );
}

export default function LatexTableGenerator({ t, c }: ToolProps) {
  const [grid, setGrid] = useState<Cell[][]>(() => gridFrom(SAMPLE));
  const [aligns, setAligns] = useState<Align[]>(["l", "c", "c", "r"]);
  const [borders, setBorders] = useState<Borders>("booktabs");
  const [header, setHeader] = useState(true);
  const [boldHeader, setBoldHeader] = useState(true);
  const [escape, setEscape] = useState(true);
  const [float, setFloat] = useState(true);
  const [center, setCenter] = useState(true);
  const [caption, setCaption] = useState("Comparison of methods");
  const [label, setLabel] = useState("tab:results");
  const [position, setPosition] = useState("htbp");
  const [sel, setSel] = useState<Sel>({ r0: 0, c0: 0, r1: 0, c1: 0 });
  const [importText, setImportText] = useState("");
  const [importErr, setImportErr] = useState<string | null>(null);
  const [showImport, setShowImport] = useState(false);
  const k = useKatex();

  const g = useMemo(() => normalize(grid), [grid]);
  const rows = g.length;
  const cols = g[0]?.length ?? 0;
  const opts: TableOpts = { aligns, borders, header, boldHeader, escape, caption, label, float, position, center, indent: "  " };
  const code = useMemo(() => toLatex(grid, opts), [grid, aligns, borders, header, boldHeader, escape, caption, label, float, position, center]); // eslint-disable-line react-hooks/exhaustive-deps
  const pkgs = packagesFor(grid, opts);
  const b = box(sel);

  const update = (fn: (g: Cell[][]) => void) =>
    setGrid((old) => {
      const next = old.map((r) => r.map((c) => ({ ...c })));
      fn(next);
      return normalize(next);
    });

  const setText = (r: number, c: number, v: string) => update((x) => void (x[r][c].text = v));

  function fillFrom(r: number, c: number, data: string[][]) {
    update((x) => {
      const need = r + data.length, needC = c + Math.max(...data.map((d) => d.length));
      while (x.length < need) x.push(Array.from({ length: x[0].length }, () => newCell()));
      if (x[0].length < needC) for (const row of x) while (row.length < needC) row.push(newCell());
      data.forEach((d, i) => d.forEach((v, j) => (x[r + i][c + j] = newCell(v))));
    });
    setAligns((a) => [...a, ...Array(Math.max(0, c + Math.max(...data.map((d) => d.length)) - a.length)).fill("l")]);
  }

  function onPaste(e: ClipboardEvent<HTMLInputElement>, r: number, c: number) {
    const s = e.clipboardData.getData("text/plain");
    if (!/[\t\n]/.test(s.replace(/\n$/, ""))) return;
    e.preventDefault();
    const text = s.replace(/\r\n?/g, "\n").replace(/\n$/, "");
    fillFrom(r, c, s.includes("\t") ? text.split("\n").map((l) => l.split("\t")) : parseCsv(text, guessDelim(text)));
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>, r: number, c: number) {
    const go = (rr: number, cc: number) => {
      e.preventDefault();
      const el = document.getElementById(`ltg-${rr}-${cc}`);
      if (el) (el as HTMLInputElement).focus();
    };
    if (e.shiftKey && e.altKey && e.key.startsWith("Arrow")) {
      e.preventDefault();
      const d = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key] ?? [0, 0];
      setSel((s) => ({ ...s, r1: Math.max(0, Math.min(rows - 1, s.r1 + d[0])), c1: Math.max(0, Math.min(cols - 1, s.c1 + d[1])) }));
      return;
    }
    if (e.key === "Enter") go(Math.min(rows - 1, r + (e.shiftKey ? -1 : 1)), c);
    else if (e.key === "ArrowDown" && e.altKey) go(Math.min(rows - 1, r + 1), c);
    else if (e.key === "ArrowUp" && e.altKey) go(Math.max(0, r - 1), c);
  }

  const addRow = (at: number) => update((x) => x.splice(at, 0, Array.from({ length: cols }, () => newCell())));
  const addCol = (at: number) => {
    update((x) => x.forEach((row) => row.splice(at, 0, newCell())));
    setAligns((a) => [...a.slice(0, at), "l", ...a.slice(at)]);
  };
  const delRows = () => {
    if (rows - (b.bottom - b.top + 1) < 1) return;
    update((x) => x.splice(b.top, b.bottom - b.top + 1));
    setSel({ r0: 0, c0: 0, r1: 0, c1: 0 });
  };
  const delCols = () => {
    if (cols - (b.right - b.left + 1) < 1) return;
    update((x) => x.forEach((row) => row.splice(b.left, b.right - b.left + 1)));
    setAligns((a) => a.filter((_, i) => i < b.left || i > b.right));
    setSel({ r0: 0, c0: 0, r1: 0, c1: 0 });
  };
  const merge = () =>
    update((x) => {
      const texts: string[] = [];
      for (let r = b.top; r <= b.bottom; r++)
        for (let c = b.left; c <= b.right; c++) {
          if (x[r][c].text.trim() && !(r === b.top && c === b.left)) texts.push(x[r][c].text.trim());
          if (r !== b.top || c !== b.left) x[r][c] = newCell();
        }
      const first = x[b.top][b.left];
      first.text = [first.text.trim(), ...texts].filter(Boolean).join(" ");
      first.cs = b.right - b.left + 1;
      first.rs = b.bottom - b.top + 1;
    });
  const split = () =>
    update((x) => {
      for (let r = b.top; r <= b.bottom; r++) for (let c = b.left; c <= b.right; c++) Object.assign(x[r][c], { cs: 1, rs: 1 });
    });
  const canMerge = b.bottom > b.top || b.right > b.left;
  const canSplit = g.some((row, r) => row.some((cell, c) => !cell.hidden && (cell.cs > 1 || cell.rs > 1) && r >= b.top && r <= b.bottom && c >= b.left && c <= b.right));

  function doImport() {
    setImportErr(null);
    const s = importText.trim();
    if (!s) return;
    try {
      if (/\\begin\{(tabular|tabularx|longtable|array)/.test(s)) {
        const p = fromLatex(s);
        setGrid(normalize(p.grid));
        setAligns(p.aligns);
        setBorders(p.borders);
        setHeader(p.header);
        setBoldHeader(p.boldHeader);
        setFloat(p.float);
        if (p.caption) setCaption(p.caption);
        if (p.label) setLabel(p.label);
      } else {
        const text = s.replace(/\r\n?/g, "\n");
        const data = text.includes("\t") ? text.split("\n").map((l) => l.split("\t")) : parseCsv(text, guessDelim(text));
        setGrid(gridFrom(data));
        setAligns(Array(Math.max(...data.map((d) => d.length))).fill("l"));
      }
      setShowImport(false);
      setImportText("");
      setSel({ r0: 0, c0: 0, r1: 0, c1: 0 });
    } catch {
      setImportErr(t.importError);
    }
  }

  const vline = borders === "all";
  const outer = borders === "all" || borders === "outer";

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.borders}
          value={borders}
          onChange={(v) => setBorders(v as Borders)}
          containerClassName="w-48"
          options={[
            { value: "booktabs", label: t.bBooktabs },
            { value: "all", label: t.bAll },
            { value: "rows", label: t.bRows },
            { value: "outer", label: t.bOuter },
            { value: "header", label: t.bHeader },
            { value: "none", label: t.bNone },
          ]}
        />
        <Check label={t.headerRow} v={header} set={setHeader} />
        <Check label={t.boldHeader} v={boldHeader} set={setBoldHeader} disabled={!header} />
        <Check label={t.escape} v={escape} set={setEscape} />
        <Check label={t.float} v={float} set={setFloat} />
        <Check label={t.center} v={center} set={setCenter} />
      </Controls>

      {float && (
        <Panel className="grid gap-4 sm:grid-cols-3">
          <Input label={t.caption} value={caption} onChange={(e) => setCaption(e.target.value)} dir="auto" />
          <Input label={t.label} value={label} onChange={(e) => setLabel(e.target.value)} dir="ltr" />
          <Input label={t.position} value={position} onChange={(e) => setPosition(e.target.value.replace(/[^htbpH!]/g, ""))} dir="ltr" />
        </Panel>
      )}

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => addRow(b.bottom + 1)}>
            <Plus size={15} aria-hidden="true" />
            {t.addRow}
          </Button>
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => addCol(b.right + 1)}>
            <Plus size={15} aria-hidden="true" />
            {t.addCol}
          </Button>
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={delRows} disabled={rows <= 1}>
            <Minus size={15} aria-hidden="true" />
            {t.delRow}
          </Button>
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={delCols} disabled={cols <= 1}>
            <Minus size={15} aria-hidden="true" />
            {t.delCol}
          </Button>
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={merge} disabled={!canMerge}>
            <Merge size={15} aria-hidden="true" />
            {t.merge}
          </Button>
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={split} disabled={!canSplit}>
            <Split size={15} aria-hidden="true" />
            {t.split}
          </Button>
          <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => setShowImport((v) => !v)} aria-expanded={showImport}>
            <FileImport size={15} aria-hidden="true" />
            {t.import}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => (setGrid(gridFrom([["", ""], ["", ""]])), setAligns(["l", "l"]))}>
            {c.clear}
          </Button>
        </div>
        {showImport && (
          <div className="space-y-2">
            <textarea className="code-field min-h-28" dir="ltr" spellCheck={false} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={t.importPlaceholder} aria-label={t.import} />
            <Button type="button" size="sm" variant="primary" onClick={doImport} disabled={!importText.trim()}>
              {t.load}
            </Button>
            <ErrorText msg={importErr} />
          </div>
        )}
        <p className="text-xs text-text-tertiary">{t.gridHint}</p>
        <div className="overflow-x-auto" dir="ltr">
          <table className="border-separate border-spacing-1">
            <thead>
              <tr>
                {Array.from({ length: cols }, (_, c) => (
                  <th key={c} className="font-normal">
                    <div role="radiogroup" aria-label={fmt(t.alignCol, { n: c + 1 })} className="inline-flex rounded-lg border border-border p-0.5">
                      {(["l", "c", "r"] as Align[]).map((a) => (
                        <button
                          key={a}
                          type="button"
                          role="radio"
                          aria-checked={(aligns[c] ?? "l") === a}
                          aria-label={t["align_" + a]}
                          title={t["align_" + a]}
                          onClick={() => setAligns((x) => Object.assign([...x, ...Array(Math.max(0, c + 1 - x.length)).fill("l")], { [c]: a }))}
                          className={cn("h-7 w-7 rounded-md text-xs font-medium uppercase", (aligns[c] ?? "l") === a ? "bg-brand-primary text-brand-on-primary" : "text-text-secondary hover:bg-surface-section")}
                        >
                          {a}
                        </button>
                      ))}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {g.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, cc) =>
                    cell.hidden ? null : (
                      <td key={cc} colSpan={cell.cs} rowSpan={cell.rs} className="p-0 align-top">
                        <input
                          id={`ltg-${r}-${cc}`}
                          className={cn("field h-9 min-w-24 px-2 text-sm", r >= b.top && r <= b.bottom && cc >= b.left && cc <= b.right && "ring-2 ring-brand-primary/40", header && r === 0 && "font-semibold")}
                          style={{ width: "100%" }}
                          value={cell.text}
                          aria-label={fmt(t.cell, { r: r + 1, c: cc + 1 })}
                          onChange={(e) => setText(r, cc, e.target.value)}
                          onPaste={(e) => onPaste(e, r, cc)}
                          onKeyDown={(e) => onKey(e, r, cc)}
                          onFocus={() => setSel((s) => ({ ...s, r0: r, c0: cc, r1: r + cell.rs - 1, c1: cc + cell.cs - 1 }))}
                          onMouseDown={(e) => {
                            if (e.shiftKey) {
                              e.preventDefault();
                              setSel((s) => ({ ...s, r1: r + cell.rs - 1, c1: cc + cell.cs - 1 }));
                            }
                          }}
                        />
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={t.code}>
            <DownloadButton data={code} filename="table.tex" c={c} />
            <CopyButton text={code} c={c} />
          </PaneHeader>
          <pre className="code-field max-h-[28rem] min-h-40 overflow-auto whitespace-pre bg-surface-section" dir="ltr" tabIndex={0}>
            {code}
          </pre>
          {pkgs.length > 0 && <p className="mt-2 text-xs text-text-tertiary" dir="ltr">{fmt(t.needs, { pkgs: pkgs.map((p) => `\\usepackage{${p}}`).join(" ") })}</p>}
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.preview} />
          <div className="overflow-x-auto rounded-2xl border border-border bg-white p-6 text-sm text-black">
            {float && caption && <p className="mb-2 text-center">{fmt(t.tableCaption, { caption })}</p>}
            <table className={cn("border-collapse", center && "mx-auto")} dir="ltr" style={{ borderTop: borders === "booktabs" ? "2px solid #000" : outer || borders === "rows" ? "1px solid #000" : undefined, borderBottom: borders === "booktabs" ? "2px solid #000" : outer || borders === "rows" ? "1px solid #000" : undefined, borderLeft: outer ? "1px solid #000" : undefined, borderRight: outer ? "1px solid #000" : undefined }}>
              <tbody>
                {g.map((row, r) => (
                  <tr key={r} style={{ borderBottom: r < rows - 1 && ((borders === "all" || borders === "rows") || (header && r === 0 && borders !== "none")) ? "1px solid #000" : undefined }}>
                    {row.map((cell, cc) =>
                      cell.hidden ? null : (
                        <td
                          key={cc}
                          colSpan={cell.cs}
                          rowSpan={cell.rs}
                          className={cn("px-3 py-1 align-middle", header && boldHeader && r === 0 && "font-bold")}
                          style={{ textAlign: ({ l: "left", c: "center", r: "right" } as const)[aligns[cc] ?? "l"], borderRight: vline && cc + cell.cs < cols ? "1px solid #000" : undefined }}
                        >
                          <CellPreview text={cell.text} k={k} />
                        </td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
