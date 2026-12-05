"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Controls, Output, Panel, PaneHeader, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { LogInput, useLog } from "./_debug/LogInput";
import { colours, hasAnsi, PALETTES, parseAnsi, stripAnsi, toHtml, unescapeLiteral, type PaletteName } from "./_debug/ansi";
import { ANSI_SAMPLE } from "./_debug/samples";

export default function AnsiToHtml({ t, c }: ToolProps) {
  const [log, setLog] = useLog();
  const [palette, setPalette] = useState<PaletteName>("vscode");
  const [mode, setMode] = useState<"inline" | "classes">("inline");
  const [full, setFull] = useState(false);
  const [literal, setLiteral] = useState(true);
  const [brightBold, setBrightBold] = useState(false);
  const [view, setView] = useState<"html" | "plain">("html");
  const raw = useDeferredValue(log.text);
  const text = useMemo(() => (literal ? unescapeLiteral(raw) : raw), [raw, literal]);
  const spans = useMemo(() => (text ? parseAnsi(text, palette, brightBold) : []), [text, palette, brightBold]);
  const html = useMemo(() => (spans.length ? toHtml(spans, palette, { mode, full }) : ""), [spans, palette, mode, full]);
  const plain = useMemo(() => stripAnsi(text), [text]);
  const pal = PALETTES[palette];
  const count = useMemo(() => (text.match(/\u001b\[[0-9;:]*m/g) ?? []).length, [text]);

  return (
    <div className="space-y-4">
      <LogInput value={log} onChange={setLog} c={c} label={t.input} accept=".txt,.log,.ans,.out,text/plain" placeholder={t.placeholder} sample={ANSI_SAMPLE} sampleLabel={t.sample} rows={8} />
      <Controls>
        <Select label={t.palette} value={palette} onChange={(v) => setPalette(v as PaletteName)} containerClassName="w-44" options={[{ value: "vscode", label: "VS Code" }, { value: "xterm", label: "xterm" }, { value: "solarized", label: "Solarized" }]} />
        <Segmented label={t.mode} showLabel value={mode} onChange={setMode} options={[{ value: "inline", label: t.inline }, { value: "classes", label: t.classes }]} />
        <Check label={t.full} v={full} set={setFull} />
        <Check label={t.literal} v={literal} set={setLiteral} />
        <Check label={t.brightBold} v={brightBold} set={setBrightBold} />
      </Controls>
      {text && !hasAnsi(text) && <p className="text-sm text-text-secondary">{t.noCodes}</p>}
      {spans.length > 0 && (
        <>
          <Stats>
            <Stat label={t.codes} value={count} />
            <Stat label={t.lines} value={plain.split("\n").length} />
            <Stat label={t.chars} value={plain.length} />
          </Stats>
          <div className="space-y-2">
            <PaneHeader label={t.preview} />
            <Panel className="overflow-x-auto p-0">
              <pre dir="ltr" className="whitespace-pre-wrap break-words p-3 font-mono text-[13px] leading-relaxed" style={{ background: pal.bg, color: pal.fg }}>
                {spans.map((s, i) => {
                  const { fg, bg } = colours(s.style, palette);
                  return (
                    <span
                      key={i}
                      style={{
                        color: fg,
                        backgroundColor: bg,
                        fontWeight: s.style.bold ? 700 : undefined,
                        opacity: s.style.dim ? 0.6 : undefined,
                        fontStyle: s.style.italic ? "italic" : undefined,
                        textDecoration: [s.style.underline && "underline", s.style.strike && "line-through"].filter(Boolean).join(" ") || undefined,
                        visibility: s.style.hidden ? "hidden" : undefined,
                      }}
                    >
                      {s.text}
                    </span>
                  );
                })}
              </pre>
            </Panel>
          </div>
          <Segmented label={t.output} value={view} onChange={setView} options={[{ value: "html", label: t.html }, { value: "plain", label: t.plain }]} />
          {view === "html" ? <Output value={html} c={c} label={t.html} filename={full ? "terminal.html" : "terminal-snippet.html"} rows={10} /> : <Output value={plain} c={c} label={t.plain} filename="terminal.txt" rows={10} />}
        </>
      )}
    </div>
  );
}
