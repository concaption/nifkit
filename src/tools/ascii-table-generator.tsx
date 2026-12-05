"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, DownloadButton, ErrorText, FileDrop, baseName, fmt, type ToolProps } from "./kit";
import { parseInput, renderTable, resolveAligns, type Align, type InputKind, type TableStyle } from "./_utilities-3/table";
import { CodeArea } from "./_utilities-3/ui";

const SAMPLE = `Plan,Seats,Price per month,Support
Starter,1,$9,Email
Team,10,$49,Email and chat
Business,50,$199,Priority
Enterprise,500,"$1,499",Dedicated manager`;

const STYLES: TableStyle[] = ["unicode", "rounded", "ascii", "double", "heavy", "markdown", "rstGrid", "rstSimple", "compact"];
const KINDS: (InputKind | "auto")[] = ["auto", "csv", "tsv", "markdown", "json", "pipe"];

export default function AsciiTableGenerator({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [kind, setKind] = useState<InputKind | "auto">("auto");
  const [style, setStyle] = useState<TableStyle>("unicode");
  const [header, setHeader] = useState(true);
  const [rowLines, setRowLines] = useState(false);
  const [padding, setPadding] = useState<number | null>(1);
  const [aligns, setAligns] = useState<Align[]>([]);
  const [name, setName] = useState("table");

  const parsed = useMemo(() => {
    if (!text.trim()) return { rows: [] as string[][], kind: null as InputKind | null, err: null as string | null };
    try {
      const r = parseInput(text, kind);
      return { ...r, err: null };
    } catch {
      return { rows: [] as string[][], kind: null, err: t.parseError };
    }
  }, [text, kind, t.parseError]);

  const output = useMemo(() => renderTable(parsed.rows, { style, header, aligns, rowLines, padding: padding ?? 1 }), [parsed.rows, style, header, aligns, rowLines, padding]);
  const resolved = resolveAligns(parsed.rows, aligns, header);
  const cols = parsed.rows[0]?.length ?? 0;
  const supportsRowLines = !["markdown", "rstSimple", "compact"].includes(style);

  const onFiles = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setText(await f.text());
    setName(baseName(f.name));
    setAligns([]);
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <CodeArea
            id="ascii-table-in"
            label={t.input}
            value={text}
            onChange={(v) => {
              setText(v);
              setAligns([]);
            }}
            rows={10}
            placeholder={t.placeholder}
            actions={
              <Button size="sm" variant="ghost" onClick={() => setText("")}>
                {c.clear}
              </Button>
            }
          />
          <FileDrop c={c} compact accept=".csv,.tsv,.txt,.md,.json" onFiles={onFiles} hint={t.dropHint} />
          <ErrorText msg={parsed.err} />
          <div className="panel space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Select label={t.inputFormat} value={kind} onChange={(v) => setKind(v as InputKind | "auto")} options={KINDS.map((k) => ({ value: k, label: k === "auto" && parsed.kind ? fmt(t.k_autoDetected, { kind: t[`k_${parsed.kind}`] }) : t[`k_${k}`] }))} />
              <Select label={t.style} value={style} onChange={(v) => setStyle(v as TableStyle)} options={STYLES.map((s) => ({ value: s, label: t[`s_${s}`] }))} />
              <NumberField label={t.padding} value={padding} onChange={setPadding} min={0} max={6} />
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              <Check label={t.firstRowHeader} v={header} set={setHeader} />
              {supportsRowLines && <Check label={t.rowLines} v={rowLines} set={setRowLines} />}
            </div>
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-text-primary">{t.output}</span>
            <div className="flex gap-2">
              <CopyButton c={c} text={output} />
              <DownloadButton c={c} data={output || null} filename={`${name}.${style === "markdown" ? "md" : style.startsWith("rst") ? "rst" : "txt"}`} />
            </div>
          </div>
          <pre dir="ltr" className="min-h-48 overflow-x-auto whitespace-pre rounded-xl bg-surface-section p-3 text-start font-mono text-[13px] leading-[1.4] text-text-primary" aria-live="polite">
            {output || t.empty}
          </pre>
          {cols > 0 && <p className="text-xs text-text-tertiary">{fmt(t.size, { rows: parsed.rows.length - (header ? 1 : 0), cols })}</p>}
        </div>
      </div>

      {cols > 0 && (
        <div className="panel space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-text-primary">{t.alignment}</span>
            <Button size="sm" variant="ghost" onClick={() => setAligns([])}>
              {t.resetAlign}
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {parsed.rows[0].slice(0, 24).map((h, i) => (
              <Select
                key={i}
                label={header && h ? h : fmt(t.column, { n: i + 1 })}
                value={aligns[i] ?? "auto"}
                onChange={(v) =>
                  setAligns((a) => {
                    const next = [...a];
                    while (next.length < cols) next.push("auto");
                    next[i] = v as Align;
                    return next;
                  })
                }
                options={(["auto", "left", "center", "right"] as Align[]).map((a) => ({ value: a, label: a === "auto" ? fmt(t.a_auto, { side: t[`a_${resolved[i]}`] }) : t[`a_${a}`] }))}
              />
            ))}
          </div>
          {cols > 24 && <p className="text-xs text-text-tertiary">{fmt(t.moreCols, { n: cols - 24 })}</p>}
          <p className="text-xs text-text-tertiary">{t.alignHint}</p>
        </div>
      )}
    </div>
  );
}
