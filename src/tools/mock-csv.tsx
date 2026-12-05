"use client";
import { useMemo, useState } from "react";
import { Shuffle } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, DownloadButton, PaneHeader, Panel, fmt, formatBytes, type ToolProps } from "./kit";
import { cellToString, toCsv, type QuoteMode } from "./_data/csv";
import { eolOptions, quoteOptions } from "./_data/convert";
import { PRESETS, PRESET_NAMES, generate, type Field } from "./_data/mock";
import { FieldEditor } from "./_data/mockui";
import { DataTable, MoreOptions, delimOptions } from "./_data/ui";

const LIVE = 2000;

export default function MockCsv({ t, c }: ToolProps) {
  const [preset, setPreset] = useState("users");
  const [fields, setFields] = useState<Field[]>(PRESETS.users);
  const [count, setCount] = useState<number | null>(100);
  const [seed, setSeed] = useState<number | null>(7);
  const [delim, setDelim] = useState(",");
  const [quote, setQuote] = useState<QuoteMode>("minimal");
  const [eol, setEol] = useState<"\n" | "\r\n">("\n");
  const [header, setHeader] = useState(true);
  const [snap, setSnap] = useState<{ fields: Field[]; count: number; seed: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const n = count ?? 1;
  const live = n <= LIVE;
  const src = useMemo(() => (live ? { fields, count: n, seed: seed ?? 1 } : snap), [live, fields, n, seed, snap]);
  const data = useMemo(() => {
    if (!src) return null;
    const keys = src.fields.map((f) => f.name || f.type);
    const rows = generate(src.fields, src.count, src.seed).map((r) => keys.map((k) => cellToString(r[k])));
    return { keys, rows };
  }, [src]);
  const csv = useMemo(() => (data ? toCsv(header ? [data.keys, ...data.rows] : data.rows, delim, { quote, eol }) + eol : ""), [data, header, delim, quote, eol]);
  const stale = !live && (!snap || snap.count !== n || snap.seed !== seed || snap.fields !== fields);
  const ext = delim === "\t" ? "tsv" : "csv";
  return (
    <div className="space-y-4">
      <Panel className="space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <Select
            label={t.preset}
            size="sm"
            containerClassName="w-44"
            value={preset}
            onChange={(v) => {
              setPreset(v);
              if (PRESETS[v]) setFields(PRESETS[v]);
            }}
            options={[...PRESET_NAMES.map((p) => ({ value: p, label: t[`p_${p}`] })), { value: "custom", label: t.p_custom }]}
          />
          <div className="w-40">
            <NumberField label={t.rows} value={count} onChange={setCount} min={1} max={100000} step={1} />
          </div>
          <div className="flex items-end gap-1.5">
            <div className="w-32">
              <NumberField label={t.seed} value={seed} onChange={setSeed} min={0} max={2147483647} step={1} />
            </div>
            <Button type="button" variant="secondary" className="gap-1.5" onClick={() => setSeed(Math.floor(Math.random() * 1_000_000))}>
              <Shuffle size={15} aria-hidden="true" />
              {t.shuffle}
            </Button>
          </div>
        </div>
        <FieldEditor fields={fields} onChange={(f) => (setFields(f), setPreset("custom"))} t={t} c={c} />
      </Panel>
      <Panel className="space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <Select label={t.delimiter} size="sm" containerClassName="w-44" value={delim} onChange={setDelim} options={delimOptions(t, false)} />
          <Check label={t.includeHeader} v={header} set={setHeader} />
          {!live && (
            <Button
              type="button"
              variant="primary"
              isLoading={busy}
              onClick={() => {
                setBusy(true);
                setTimeout(() => {
                  setSnap({ fields, count: n, seed: seed ?? 1 });
                  setBusy(false);
                }, 20);
              }}
            >
              {c.generate}
            </Button>
          )}
          <MoreOptions t={t}>
            <Select label={t.quoting} size="sm" containerClassName="w-52" value={quote} onChange={(v) => setQuote(v as QuoteMode)} options={quoteOptions(t)} />
            <Select label={t.lineEndings} size="sm" containerClassName="w-48" value={eol} onChange={(v) => setEol(v as "\n" | "\r\n")} options={eolOptions} />
          </MoreOptions>
        </div>
        {!live && stale && <p className="text-sm text-text-tertiary">{fmt(t.bigHint, { n: LIVE })}</p>}
        {data && (
          <>
            <PaneHeader label={t.preview}>
              <DownloadButton data={csv} filename={`mock-${preset}.${ext}`} type="text/csv;charset=utf-8" c={c} variant="primary" />
              <CopyButton text={csv} c={c} />
            </PaneHeader>
            <DataTable headers={data.keys} rows={data.rows} t={t} max={100} />
            <p className="text-xs text-text-tertiary">{fmt(t.summary, { rows: data.rows.length, size: formatBytes(new Blob([csv]).size) })}</p>
          </>
        )}
      </Panel>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
