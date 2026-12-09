"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link2, Print, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { CopyButton, ErrorText, FileDrop, fmt, MoreOptions, Segmented, type ToolProps } from "./kit";
import { SettingsCard, SettingsGroup } from "./kit-layout";
import { lengthFormatter, UNITS } from "./_kit-3d/controls";
import { DEFAULT_VIEW } from "./_kit-3d/engine-defaults";
import { acceptFor, loadModel, type LoadedModel } from "./_kit-3d/formats";
import { useHashState } from "./_kit-3d/hash-state";
import { materialById, MATERIALS } from "./_kit-3d/materials";
import { MM_PER, num } from "./_kit-3d/math";
import { decodeItems, encodeItems, quote, type QuoteItem } from "./_kit-3d/quote";
import { sampleStlFile } from "./_kit-3d/sample";
import type { Unit } from "./_kit-3d/types";
import { Viewer3D } from "./_kit-3d/Viewer3D";

const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "INR", "PKR", "JPY", "CNY", "BRL", "MXN", "PLN", "SEK", "CHF", "AED", "ZAR"];

const D = {
  mat: "pla",
  price: 20,
  dens: 1.24,
  dia: 1.75,
  infill: 20,
  walls: 2,
  lw: 0.42,
  flow: 8,
  layer: 0.05,
  spl: 8,
  sup: 10,
  watt: 150,
  kwh: 0.18,
  mach: 0.3,
  rate: 20,
  prep: 10,
  plates: 1,
  fail: 5,
  markup: 30,
  extra: 0,
  cur: "USD",
  unit: "auto",
  items: "",
};
const ALLOWED = { mat: MATERIALS.map((m) => m.id), cur: CURRENCIES, unit: ["auto", ...UNITS] };

type Row = { id: number; model?: LoadedModel; fixed?: QuoteItem; qty: number };

let rowSeq = 1;

export default function PrintCostCalculator({ t, c }: ToolProps) {
  const [v, patch, reset] = useHashState(D, ALLOWED);
  const [rows, setRows] = useState<Row[]>([]);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const started = useRef(false);
  const accept = useMemo(() => acceptFor(), []);
  const mat = materialById(v.mat);
  const resin = mat.kind === "resin";

  const add = useCallback(
    async (files: File[]) => {
      setBusy(true);
      setErr("");
      const failed: string[] = [];
      const added: Row[] = [];
      // Companion files (MTL, textures, .bin) ride along with their model.
      const mains = files.filter((f) => /\.(stl|3mf|obj|ply|glb|gltf)$/i.test(f.name));
      for (const f of mains) {
        try {
          added.push({ id: rowSeq++, model: await loadModel([f, ...files.filter((x) => x !== f && !mains.includes(x))]), qty: 1 });
        } catch {
          failed.push(f.name);
        }
      }
      if (!mains.length) failed.push(files.map((f) => f.name).join(", "));
      setRows((r) => {
        const next = [...r.filter((x) => !x.model?.name.startsWith("sample-")), ...added];
        setActive(Math.max(0, next.length - 1));
        return next;
      });
      if (failed.length) setErr(fmt(t.errFiles, { names: failed.join(", ") }));
      setBusy(false);
    },
    [t.errFiles],
  );

  // First visit: items from a shared link, else the sample model.
  useEffect(() => {
    if (started.current) return;
    const id = setTimeout(() => {
      started.current = true;
      const fromLink = decodeItems(new URLSearchParams(window.location.hash.slice(1)).get("items") ?? "");
      if (fromLink.length) setRows(fromLink.map((fixed) => ({ id: rowSeq++, fixed, qty: fixed.qty })));
      else add([sampleStlFile("knot")]);
    }, 50);
    return () => clearTimeout(id);
  }, [add]);

  const unitOf = (m: LoadedModel): Unit => (v.unit !== "auto" ? (v.unit as Unit) : (m.data.unit ?? "mm"));
  const items: QuoteItem[] = rows.map((r) => {
    if (r.fixed) return { ...r.fixed, qty: r.qty };
    const m = r.model!;
    const k = MM_PER[unitOf(m)];
    return { name: m.name, volume: m.stats.volume * k ** 3, area: m.stats.area * k ** 2, height: m.stats.size[2] * k, qty: r.qty };
  });
  // Only real files go into the share link (the sample is not worth sharing).
  const itemsKey = rows.some((r) => r.fixed || !r.model?.name.startsWith("sample-")) ? encodeItems(items) : "";
  useEffect(() => {
    if (started.current && itemsKey !== v.items) patch({ items: itemsKey });
  }, [itemsKey, v.items, patch]);

  const q = quote(items, {
    kind: mat.kind,
    density: v.dens,
    pricePerKg: v.price,
    diameter: v.dia,
    infill: v.infill,
    walls: v.walls,
    lineWidth: v.lw,
    flow: v.flow,
    layer: v.layer,
    secPerLayer: v.spl,
    supports: v.sup,
    watts: v.watt,
    kwh: v.kwh,
    machinePerHour: v.mach,
    labourPerHour: v.rate,
    prepMin: v.prep,
    plates: v.plates,
    failPct: v.fail,
    markupPct: v.markup,
    extra: v.extra,
  });

  const money = useMemo(() => {
    let f: Intl.NumberFormat;
    try {
      f = new Intl.NumberFormat(undefined, { style: "currency", currency: v.cur });
    } catch {
      f = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    return (n: number) => f.format(n);
  }, [v.cur]);
  const dur = (h: number) => {
    const m = Math.round(h * 60);
    return m < 60 ? fmt(t.minutes, { m }) : fmt(t.hoursMinutes, { h: Math.floor(m / 60), m: m % 60 });
  };

  const pickMaterial = (id: string) => {
    const m = materialById(id);
    patch({ mat: id, dens: m.density, price: m.pricePerKg });
  };

  const breakdown: [string, number][] = [
    [t.costMaterial, q.material],
    [t.costElectricity, q.electricity],
    [t.costMachine, q.machine],
    [t.costLabour, q.labour],
    [fmt(t.costFailure, { p: v.fail }), q.failure],
    [fmt(t.costMarkup, { p: v.markup }), q.markup],
    ...(q.extra ? ([[t.costExtra, q.extra]] as [string, number][]) : []),
  ];

  const summaryText = [
    t.quoteTitle,
    ...q.lines.map((l) => `${l.name} x${l.qty}: ${num(l.grams, 1)} g`),
    `${t.totalWeight}: ${num(q.grams, 1)} g${resin ? "" : ` (${num(q.metres, 2)} m)`}`,
    `${t.printTime}: ${dur(q.hours)}`,
    ...breakdown.map(([k, n]) => `${k}: ${money(n)}`),
    `${t.total}: ${money(q.total)}`,
    q.units > 1 ? `${t.perUnit}: ${money(q.perUnit)}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const printSummary = () => {
    const w = window.open("", "_blank", "width=720,height=900");
    if (!w) return;
    const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
    const dir = document.documentElement.dir || "ltr";
    const rowsHtml = q.lines
      .map((l) => `<tr><td>${esc(l.name)}</td><td>${l.qty}</td><td>${num(l.grams, 1)} g</td><td>${dur(l.hours)}</td><td>${money(l.material)}</td></tr>`)
      .join("");
    const costHtml = breakdown.map(([k, n]) => `<tr><td>${esc(k)}</td><td>${money(n)}</td></tr>`).join("");
    w.document.write(`<!doctype html><html dir="${dir}"><head><meta charset="utf-8"><title>${esc(t.quoteTitle)}</title><style>
      body{font:14px/1.5 system-ui,sans-serif;color:#111;margin:32px}h1{font-size:20px;margin:0 0 4px}p{color:#555;margin:0 0 16px}
      table{border-collapse:collapse;width:100%;margin:12px 0 20px}td,th{border-bottom:1px solid #ddd;padding:6px 8px;text-align:start}
      th{font-size:12px;color:#666;font-weight:600}.total td{font-weight:700;font-size:16px;border-bottom:2px solid #111}
    </style></head><body><h1>${esc(t.quoteTitle)}</h1><p>${esc(new Date().toLocaleDateString())} - ${esc(mat.id.startsWith("resin") ? mat.label : mat.label)}</p>
      <table><tr><th>${esc(t.part)}</th><th>${esc(t.qty)}</th><th>${esc(t.weight)}</th><th>${esc(t.printTime)}</th><th>${esc(t.costMaterial)}</th></tr>${rowsHtml}</table>
      <table>${costHtml}<tr class="total"><td>${esc(t.total)}</td><td>${money(q.total)}</td></tr>${q.units > 1 ? `<tr><td>${esc(t.perUnit)}</td><td>${money(q.perUnit)}</td></tr>` : ""}</table>
      <p>${esc(t.estimateNote)}</p><script>window.onload=()=>window.print()</script></body></html>`);
    w.document.close();
  };

  const activeRow = rows[active] ?? rows[0];
  const viewModel = useMemo(() => (activeRow?.model ? { data: activeRow.model.data, display: activeRow.model.display } : null), [activeRow?.model]); // eslint-disable-line react-hooks/exhaustive-deps
  const viewOpts = useMemo(() => ({ ...DEFAULT_VIEW, formatLength: lengthFormatter("mm") }), []);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <FileDrop accept={accept} multiple onFiles={add} c={c} compact hint={t.dropHint} sample={() => [sampleStlFile("knot"), sampleStlFile("vase")]} />
          {err && <ErrorText msg={err} />}

          {/* Total */}
          <div className="panel flex flex-wrap items-end justify-between gap-4" aria-live="polite">
            <div>
              <p className="text-[13px] text-text-secondary">{q.units > 1 ? fmt(t.totalFor, { n: q.units }) : t.total}</p>
              <p className="text-3xl font-semibold tabular-nums text-text-primary" dir="ltr">
                {money(q.total)}
              </p>
              {q.units > 1 && (
                <p className="text-sm text-text-secondary" dir="auto">
                  {t.perUnit}: <span dir="ltr">{money(q.perUnit)}</span>
                </p>
              )}
            </div>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs text-text-tertiary">{t.totalWeight}</dt>
                <dd className="tabular-nums" dir="ltr">{num(q.grams, 1)} g</dd>
              </div>
              {!resin && (
                <div>
                  <dt className="text-xs text-text-tertiary">{t.filament}</dt>
                  <dd className="tabular-nums" dir="ltr">{num(q.metres, 2)} m</dd>
                </div>
              )}
              <div>
                <dt className="text-xs text-text-tertiary">{t.printTime}</dt>
                <dd className="tabular-nums">{dur(q.hours)}</dd>
              </div>
            </dl>
          </div>

          {/* Parts */}
          <div className="panel overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <caption className="pb-2 text-start text-sm font-semibold text-text-primary">{t.parts}</caption>
              <thead>
                <tr className="text-xs text-text-tertiary">
                  <th className="py-1.5 text-start font-medium">{t.part}</th>
                  <th className="py-1.5 text-end font-medium">{t.volume}</th>
                  <th className="py-1.5 text-end font-medium">{t.weight}</th>
                  <th className="w-28 py-1.5 text-end font-medium">{t.qty}</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id} className={cn("border-t border-border", i === active && "bg-surface-section")}>
                    <td className="max-w-[12rem] py-1.5">
                      <button type="button" className="truncate text-start text-text-primary hover:underline" dir="auto" onClick={() => setActive(i)} title={items[i]?.name}>
                        {items[i]?.name}
                      </button>
                      {r.fixed && <span className="ms-2 text-xs text-text-tertiary">{t.fromLink}</span>}
                    </td>
                    <td className="py-1.5 text-end tabular-nums" dir="ltr">
                      {num((items[i]?.volume ?? 0) / 1000, 2)} cm³
                    </td>
                    <td className="py-1.5 text-end tabular-nums" dir="ltr">
                      {num(q.lines[i]?.grams ?? 0, 1)} g
                    </td>
                    <td className="py-1">
                      <NumberField
                        value={r.qty}
                        min={1}
                        max={9999}
                        step={1}
                        onChange={(n) => setRows((rs) => rs.map((x) => (x.id === r.id ? { ...x, qty: Math.max(1, Math.round(n ?? 1)) } : x)))}
                        aria-label={fmt(t.qtyFor, { name: items[i]?.name ?? "" })}
                      />
                    </td>
                    <td className="py-1 text-end">
                      <IconButton label={fmt(t.removePart, { name: items[i]?.name ?? "" })} variant="danger" size="sm" onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>
                        <Trash2 />
                      </IconButton>
                    </td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={5} className="py-4 text-center text-text-secondary">
                      {busy ? c.processing : t.noParts}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {viewModel && <Viewer3D model={viewModel} options={viewOpts} t={t} className="h-64" />}

          {/* Breakdown */}
          <div className="panel">
            <table className="w-full text-sm">
              <caption className="pb-2 text-start text-sm font-semibold text-text-primary">{t.breakdown}</caption>
              <tbody>
                {breakdown.map(([k, n]) => (
                  <tr key={k} className="border-t border-border">
                    <td className="py-1.5 text-text-secondary">{k}</td>
                    <td className="py-1.5 text-end tabular-nums" dir="ltr">
                      {money(n)}
                    </td>
                  </tr>
                ))}
                <tr className="border-t-2 border-border-hover font-semibold">
                  <td className="py-2">{t.total}</td>
                  <td className="py-2 text-end tabular-nums" dir="ltr">
                    {money(q.total)}
                  </td>
                </tr>
              </tbody>
            </table>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                className="gap-1.5"
                onClick={async () => {
                  await navigator.clipboard?.writeText(window.location.href).catch(() => {});
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
              >
                <Link2 size={15} aria-hidden="true" />
                {copied ? c.copied : t.shareQuote}
              </Button>
              <CopyButton text={summaryText} c={c} label={t.copySummary} />
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={printSummary}>
                <Print size={15} aria-hidden="true" />
                {t.printQuote}
              </Button>
            </div>
            <p className="mt-3 text-xs text-text-tertiary">{t.estimateNote}</p>
          </div>
        </div>

        <SettingsCard title={c.settings} changed={JSON.stringify({ ...v, items: "" }) !== JSON.stringify(D)} onReset={() => reset()} resetLabel={c.reset}>
          <SettingsGroup label={t.gMaterial}>
            <Select label={t.material} size="sm" value={v.mat} onChange={pickMaterial} options={MATERIALS.map((m) => ({ value: m.id, label: m.kind === "resin" ? t[`mat_${m.id.replace("-", "_")}`] ?? m.label : m.label }))} />
            <div className="grid grid-cols-2 gap-3">
              <NumberField label={fmt(t.pricePerKg, { cur: v.cur })} value={v.price} min={0} step={1} onChange={(n) => patch({ price: n ?? 0 })} />
              <NumberField label={t.density} value={v.dens} min={0.5} max={3} step={0.01} suffix="g/cm³" onChange={(n) => patch({ dens: n ?? 1.24 })} />
            </div>
            <Select label={t.currency} size="sm" value={v.cur} onChange={(cur) => patch({ cur })} options={CURRENCIES.map((x) => ({ value: x, label: x }))} />
          </SettingsGroup>
          <SettingsGroup label={t.gPrint}>
            {resin ? (
              <>
                <Slider label={t.supports} value={v.sup} min={0} max={50} step={1} showValue formatValue={(n) => `${n}%`} onChange={(sup) => patch({ sup })} />
                <div className="grid grid-cols-2 gap-3">
                  <NumberField label={t.layer} value={v.layer} min={0.01} max={0.3} step={0.01} suffix="mm" onChange={(n) => patch({ layer: n ?? 0.05 })} />
                  <NumberField label={t.secPerLayer} value={v.spl} min={1} max={60} step={0.5} suffix="s" onChange={(n) => patch({ spl: n ?? 8 })} />
                </div>
              </>
            ) : (
              <>
                <Slider label={t.infill} value={v.infill} min={0} max={100} step={5} showValue formatValue={(n) => `${n}%`} onChange={(infill) => patch({ infill })} />
                <Slider label={t.walls} value={v.walls} min={1} max={8} step={1} showValue onChange={(walls) => patch({ walls })} />
                <Segmented value={String(v.dia)} onChange={(d) => patch({ dia: Number(d) })} label={t.diameter} showLabel size="sm" options={[{ value: "1.75", label: "1.75 mm" }, { value: "2.85", label: "2.85 mm" }]} />
              </>
            )}
            <NumberField label={t.plates} hint={t.platesHint} value={v.plates} min={1} max={100} step={1} onChange={(n) => patch({ plates: Math.max(1, Math.round(n ?? 1)) })} />
            {!resin && (
              <MoreOptions c={c}>
                <NumberField label={t.lineWidth} value={v.lw} min={0.2} max={1.2} step={0.02} suffix="mm" onChange={(n) => patch({ lw: n ?? 0.42 })} />
                <NumberField label={t.flow} hint={t.flowHint} value={v.flow} min={1} max={60} step={0.5} suffix="mm³/s" onChange={(n) => patch({ flow: n ?? 8 })} />
              </MoreOptions>
            )}
          </SettingsGroup>
          <SettingsGroup label={t.gCosts}>
            <div className="grid grid-cols-2 gap-3">
              <NumberField label={t.watts} value={v.watt} min={0} step={10} suffix="W" onChange={(n) => patch({ watt: n ?? 0 })} />
              <NumberField label={fmt(t.kwh, { cur: v.cur })} value={v.kwh} min={0} step={0.01} onChange={(n) => patch({ kwh: n ?? 0 })} />
              <NumberField label={fmt(t.machine, { cur: v.cur })} hint={t.machineHint} value={v.mach} min={0} step={0.05} onChange={(n) => patch({ mach: n ?? 0 })} />
              <NumberField label={fmt(t.labour, { cur: v.cur })} value={v.rate} min={0} step={1} onChange={(n) => patch({ rate: n ?? 0 })} />
              <NumberField label={t.prep} value={v.prep} min={0} step={1} suffix="min" onChange={(n) => patch({ prep: n ?? 0 })} />
              <NumberField label={t.failure} value={v.fail} min={0} max={100} step={1} suffix="%" onChange={(n) => patch({ fail: n ?? 0 })} />
              <NumberField label={t.markup} value={v.markup} min={0} max={1000} step={5} suffix="%" onChange={(n) => patch({ markup: n ?? 0 })} />
              <NumberField label={fmt(t.extra, { cur: v.cur })} value={v.extra} min={0} step={1} onChange={(n) => patch({ extra: n ?? 0 })} />
            </div>
          </SettingsGroup>
          <SettingsGroup label={t.gModel}>
            <Select label={t.units} size="sm" value={v.unit} onChange={(unit) => patch({ unit })} options={[{ value: "auto", label: t.unitAuto }, ...UNITS.map((u) => ({ value: u, label: t[`unit_${u}`] }))]} />
          </SettingsGroup>
        </SettingsCard>
      </div>
    </div>
  );
}
