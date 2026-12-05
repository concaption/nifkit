"use client";
import { useEffect, useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, ErrorText, FileDrop, MoreOptions, Output, Panel, Stat, Stats, formatBytes, baseName, type ToolProps } from "./kit";
import { indentOptions, jsonIndent } from "./_data-2/convert";
import { cellJson, readBook, sampleBook, uniqueHeaders, type ReadSheet } from "./_data-2/sheet";
import { Button } from "@/components/ui/Button";

export default function ExcelToJson({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [sheets, setSheets] = useState<ReadSheet[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [which, setWhich] = useState("all");
  const [shape, setShape] = useState<"objects" | "arrays">("objects");
  const [empty, setEmpty] = useState<"null" | "omit">("null");
  const [formatted, setFormatted] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [indent, setIndent] = useState("2");

  useEffect(() => {
    if (!file) return;
    let live = true;
    setBusy(true);
    setErr(null);
    readBook(file, formatted)
      .then((s) => live && setSheets(s))
      .catch((e) => live && (setSheets([]), setErr(`${t.readError}: ${e instanceof Error ? e.message : String(e)}`)))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [file, formatted, t]);

  const visible = sheets.filter((s) => hidden || !s.hidden);
  const { json, rows } = useMemo(() => {
    let rows = 0;
    const conv = (s: ReadSheet) => {
      if (shape === "arrays") {
        rows += s.aoa.length;
        return s.aoa.map((r) => r.map(cellJson));
      }
      const width = s.aoa.reduce((m, r) => Math.max(m, r.length), 0);
      const heads = uniqueHeaders(s.aoa[0] ?? [], width);
      const body = s.aoa.slice(1);
      rows += body.length;
      return body.map((r) => {
        const o: Record<string, unknown> = {};
        heads.forEach((h, i) => {
          const v = cellJson(r[i]);
          if (v === null && empty === "omit") return;
          o[h] = v;
        });
        return o;
      });
    };
    if (!visible.length) return { json: "", rows: 0 };
    const pick = which === "all" ? null : visible.find((s) => s.name === which);
    const value = pick ? conv(pick) : Object.fromEntries(visible.map((s) => [s.name, conv(s)]));
    return { json: JSON.stringify(value, null, jsonIndent(indent)), rows };
  }, [visible, which, shape, empty, indent]);

  return (
    <div className="space-y-4">
      {!file ? (
        <FileDrop accept=".xlsx,.xlsm,.xlsb,.xls,.ods,.fods,.numbers,.csv" c={c} hint={t.dropHint} onFiles={(f) => (setFile(f[0]), setWhich("all"))} sample={async () => [await sampleBook()]} />
      ) : (
        <Panel className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-text-primary" dir="auto">
              {file.name}
            </p>
            <p className="text-xs text-text-tertiary" dir="ltr">
              {formatBytes(file.size)}
            </p>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={() => (setFile(null), setSheets([]), setErr(null))}>
            {c.change}
          </Button>
        </Panel>
      )}
      <ErrorText msg={err} />
      {file && !err && (
        <>
          <div className="panel flex flex-wrap items-end gap-4">
            <Select
              label={t.sheet}
              size="sm"
              containerClassName="w-56"
              value={which}
              onChange={setWhich}
              options={[{ value: "all", label: t.allSheets }, ...visible.map((s) => ({ value: s.name, label: s.name }))]}
            />
            <Select
              label={t.shape}
              size="sm"
              containerClassName="w-60"
              value={shape}
              onChange={(v) => setShape(v as typeof shape)}
              options={[
                { value: "objects", label: t.shapeObjects },
                { value: "arrays", label: t.shapeArrays },
              ]}
            />
            <Select label={t.indent} size="sm" containerClassName="w-36" value={indent} onChange={setIndent} options={indentOptions(t)} />
            <MoreOptions c={c} className="w-full">
              <Select
                label={t.emptyCells}
                size="sm"
                containerClassName="w-52"
                value={empty}
                onChange={(v) => setEmpty(v as typeof empty)}
                options={[
                  { value: "null", label: t.emptyNull },
                  { value: "omit", label: t.emptyOmit },
                ]}
              />
              <Check label={t.formatted} v={formatted} set={setFormatted} />
              <Check label={t.hiddenSheets} v={hidden} set={setHidden} />
            </MoreOptions>
          </div>
          <Stats>
            <Stat label={t.sheets} value={visible.length} />
            <Stat label={t.rows} value={busy ? "..." : rows} />
            <Stat label={t.jsonSize} value={formatBytes(new Blob([json]).size)} />
          </Stats>
          <Output value={json} c={c} label="JSON" filename={`${baseName(file.name)}${which === "all" ? "" : "-" + which}.json`} rows={16} />
        </>
      )}
    </div>
  );
}
