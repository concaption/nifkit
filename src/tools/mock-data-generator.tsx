"use client";
import { useMemo, useState } from "react";
import { Shuffle } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { CopyButton, DownloadButton, PaneHeader, Panel, fmt, formatBytes, useUrlState, type ToolProps } from "./kit";
import { Seg } from "./_data/ui";
import { toCsv } from "./_data/csv";
import { PRESETS, PRESET_NAMES, generate, tsType, type Field } from "./_data/mock";
import { FieldEditor } from "./_data/mockui";
import { MOCK_LOCALE_CODES } from "./_data/mock-locales";
import { DIALECTS, buildSql, columnFromValues, type Dialect } from "./_data/sql";

type Format = "json" | "ndjson" | "csv" | "sql" | "ts";
const LIVE = 1000;
const PREVIEW = 1_000_000;
const EXT: Record<Format, string> = { json: "json", ndjson: "ndjson", csv: "csv", sql: "sql", ts: "ts" };

function pascal(s: string) {
  const p = s.replace(/[^A-Za-z0-9]+(.)?/g, (_, ch: string | undefined) => (ch ? ch.toUpperCase() : "")).replace(/^./, (x) => x.toUpperCase());
  return /^[A-Za-z_]/.test(p) ? p : `T${p}`;
}

function render(rows: Record<string, unknown>[], fields: Field[], format: Format, table: string, dialect: Dialect) {
  const keys = [...new Set(fields.map((f) => f.name || f.type))];
  if (format === "json") return JSON.stringify(rows, null, 2);
  if (format === "ndjson") return rows.map((r) => JSON.stringify(r)).join("\n");
  if (format === "csv") return toCsv([keys, ...rows.map((r) => keys.map((k) => r[k]))]) + "\n";
  if (format === "sql") {
    const cols = keys.map((k) => columnFromValues(k, rows.map((r) => r[k])));
    return buildSql(cols, rows.map((r) => keys.map((k) => r[k])), { table: table || "data", dialect, create: true, drop: false, batch: 500, quoteAlways: false, emptyNull: true, transaction: false });
  }
  const name = pascal(table || "row");
  const iface = `export interface ${name} {\n${keys.map((k) => `  ${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}: ${tsType(fields.find((f) => (f.name || f.type) === k)!.type)};`).join("\n")}\n}`;
  return `${iface}\n\nexport const ${name[0].toLowerCase() + name.slice(1)}s: ${name}[] = ${JSON.stringify(rows, null, 2)};\n`;
}

export default function MockDataGenerator({ t, c }: ToolProps) {
  const [preset, setPreset] = useState("users");
  const [fields, setFields] = useState<Field[]>(PRESETS.users);
  const [count, setCount] = useState<number | null>(25);
  const [seed, setSeed] = useState<number | null>(42);
  const [format, setFormat] = useState<Format>("json");
  const [table, setTable] = useState("users");
  const [dialect, setDialect] = useState<Dialect>("postgres");
  const [locale, setLocale] = useState("");
  const [snap, setSnap] = useState<{ fields: Field[]; count: number; seed: number; locale: string } | null>(null);
  useUrlState({
    rows: { value: count ?? 25, set: (v) => setCount(Math.max(1, Math.min(100000, Math.round(v)))), default: 25 },
    seed: { value: seed ?? 42, set: (v) => setSeed(Math.max(0, Math.round(v))), default: 42 },
    locale: {
      value: locale,
      set: (v) => {
        if (MOCK_LOCALE_CODES.includes(v)) setLocale(v);
      },
      default: "",
    },
    format: {
      value: format,
      set: (v) => {
        if (v in EXT) setFormat(v as Format);
      },
      default: "json",
    },
  });
  const [busy, setBusy] = useState(false);
  const n = count ?? 1;
  const live = n <= LIVE;
  const src = useMemo(() => (live ? { fields, count: n, seed: seed ?? 1, locale } : snap), [live, fields, n, seed, locale, snap]);
  const rows = useMemo(() => (src ? generate(src.fields, src.count, src.seed, src.locale || undefined) : null), [src]);
  const out = useMemo(() => (rows && src ? render(rows, src.fields, format, table, dialect) : ""), [rows, src, format, table, dialect]);
  const stale = !live && (!snap || snap.count !== n || snap.seed !== seed || snap.fields !== fields || snap.locale !== locale);
  const run = () => {
    setBusy(true);
    setTimeout(() => {
      setSnap({ fields, count: n, seed: seed ?? 1, locale });
      setBusy(false);
    }, 20);
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
      <Panel className="min-w-0 space-y-4 self-start">
        <div className="flex flex-wrap items-end gap-4">
          <Select
            label={t.preset}
            size="sm"
            containerClassName="w-44"
            value={preset}
            onChange={(v) => {
              setPreset(v);
              if (PRESETS[v]) {
                setFields(PRESETS[v]);
                setTable(v);
              }
            }}
            options={[...PRESET_NAMES.map((p) => ({ value: p, label: t[`p_${p}`] })), { value: "custom", label: t.p_custom }]}
          />
          <Select
            label={t.locale}
            size="sm"
            containerClassName="w-48"
            value={locale}
            onChange={setLocale}
            options={[{ value: "", label: t.loc_mixed }, ...MOCK_LOCALE_CODES.map((l) => ({ value: l, label: t[`loc_${l}`] ?? l }))]}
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
        <FieldEditor
          fields={fields}
          onChange={(f) => {
            setFields(f);
            setPreset("custom");
          }}
          t={t}
          c={c}
        />
      </Panel>
      <Panel className="min-w-0 space-y-3 self-start xl:sticky xl:top-20">
        <div className="flex flex-wrap items-end gap-4">
          <Seg
              label={t.format}
              value={format}
              onChange={(v) => setFormat(v as Format)}
              options={[
                { value: "json", label: "JSON" },
                { value: "ndjson", label: "NDJSON" },
                { value: "csv", label: "CSV" },
                { value: "sql", label: "SQL" },
                { value: "ts", label: "TS" },
              ]}
            />
          {(format === "sql" || format === "ts") && (
            <div className="w-44">
              <Input label={format === "sql" ? t.tableName : t.typeName} value={table} onChange={(e) => setTable(e.target.value)} dir="ltr" spellCheck={false} />
            </div>
          )}
          {format === "sql" && <Select label={t.dialect} size="sm" containerClassName="w-48" value={dialect} onChange={(v) => setDialect(v as Dialect)} options={DIALECTS} />}
          {!live && (
            <Button type="button" variant="primary" isLoading={busy} onClick={run}>
              {c.generate}
            </Button>
          )}
        </div>
        {!live && stale && <p className="text-sm text-text-tertiary">{fmt(t.bigHint, { n: LIVE })}</p>}
        <div className="min-w-0">
          <PaneHeader label={c.output}>
            <DownloadButton data={out} filename={`${table || "mock"}.${EXT[format]}`} c={c} variant="primary" />
            <CopyButton text={out} c={c} />
          </PaneHeader>
          <textarea readOnly value={out.length > PREVIEW ? out.slice(0, PREVIEW) : out} className="code-field min-h-80 bg-surface-section xl:min-h-[34rem]" spellCheck={false} dir="ltr" aria-label={c.output} />
          {out && (
            <p className="mt-1 text-xs text-text-tertiary">
              {fmt(t.summary, { rows: rows?.length ?? 0, size: formatBytes(new Blob([out]).size) })} {out.length > PREVIEW ? t.previewCut : ""}
            </p>
          )}
        </div>
      </Panel>
      </div>
      <p className="text-xs text-text-tertiary">
        {t.note}
      </p>
    </div>
  );
}
