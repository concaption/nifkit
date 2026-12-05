"use client";
// The shared document generator: invoice, receipt, quote, bill, purchase order, proforma, credit note,
// packing slip, expense report, timesheet invoice. Each tool passes a DocConfig; all labels come from t.
import { DatePicker } from "@/components/ui/DatePicker";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ArrowDown, ArrowUp, Download, Eye, FileText, ImagePlus, Plus, RotateCcw, Save, Sparkles, Trash2, Upload, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { cn } from "@/lib/utils";
import { Check, ErrorText, Field, Panel, Segmented, download, fmt, formatBytes, type ToolProps } from "../../kit";
import { addDays, blankItem, currencyOptions, docText, guessCurrency, isoToday, lineAmount, money, nextNumber, resolveDir, totals, type Col, type DocConfig, type DocState, type Item } from "./model";
import { fontPlan, planCached } from "./fonts";
import { PAGE, Preview, colLabel } from "./Preview";
import { parseTimesheet } from "./timesheet";
import { Num } from "../ui";

function makeDefault(cfg: DocConfig, t: Record<string, string>): DocState {
  const date = isoToday();
  const meta: Record<string, string> = { number: cfg.numberPrefix + "0001", date };
  if (cfg.dueKey) meta[cfg.dueKey] = addDays(date, cfg.dueDays ?? 14);
  return {
    v: 1,
    title: t.docTitle,
    from: "",
    to: "",
    ship: "",
    meta,
    items: [blankItem(cfg.cols.includes("date") ? { date } : {})],
    currency: guessCurrency(),
    taxLabel: t.tax,
    taxRate: "",
    taxInclusive: false,
    discountType: "pct",
    discount: "",
    shipping: "",
    paid: "",
    notes: "",
    terms: t.defaultTerms ?? "",
    logo: "",
    accent: "#111827",
    paper: typeof navigator !== "undefined" && /^en-(US|CA)|^es-(MX|US)/.test(navigator.language) ? "letter" : "a4",
    defaultRate: "",
    dir: "auto",
  };
}

function load(cfg: DocConfig, t: Record<string, string>): DocState {
  const base = makeDefault(cfg, t);
  try {
    const raw = localStorage.getItem(`toolkit.business.${cfg.kind}`);
    if (!raw) return base;
    const v = JSON.parse(raw) as Partial<DocState>;
    if (v?.v !== 1 || !Array.isArray(v.items)) return base;
    return { ...base, ...v, meta: { ...base.meta, ...v.meta }, items: v.items.map((it) => ({ ...blankItem(), ...it })) };
  } catch {
    return base;
  }
}

/** Downscale an uploaded logo to a small PNG data URL (keeps the draft and the PDF small). */
async function logoToPng(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const sc = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(img.naturalWidth * sc));
    cv.height = Math.max(1, Math.round(img.naturalHeight * sc));
    cv.getContext("2d")!.drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

const NUM_COLS: Col[] = ["qty", "rate", "shipped"];

/** Example numbers per document kind; the texts come from t (ex_from, ex_to, ex_ship, ex_items). */
const EXAMPLE: Record<string, { qty: string[]; rate: string[]; shipped?: string[]; sku?: string[]; days?: number[] }> = {
  invoice: { qty: ["1", "12", "1"], rate: ["1200", "85", "240"] },
  receipt: { qty: ["2", "1", "3"], rate: ["24.50", "89", "12"] },
  quote: { qty: ["1", "40", "1"], rate: ["2500", "75", "450"] },
  bill: { qty: ["2", "1", "4"], rate: ["18", "35", "6.50"] },
  "expense-report": { qty: ["1", "1", "1"], rate: ["186.40", "129", "42.50"], days: [-6, -5, -5] },
  "packing-slip": { qty: ["2", "10", "1"], rate: ["", "", ""], shipped: ["2", "10", "1"] },
  "purchase-order": { qty: ["5", "20", "2"], rate: ["349", "12.50", "89"] },
  "proforma-invoice": { qty: ["200", "150", "50"], rate: ["14.20", "8.75", "22"], sku: ["6109.10", "4202.92", "6117.10"] },
  "credit-note": { qty: ["1", "2", "1"], rate: ["240", "85", "50"] },
  "timesheet-invoice": { qty: ["3.5", "6", "2"], rate: ["85", "85", "85"], days: [-4, -3, -2] },
};

/** True while the draft has no customer and no line content: the moment to offer an example. */
const isBlank = (s: DocState) => !s.from.trim() && !s.to.trim() && s.items.every((it) => !it.desc.trim() && !it.rate.trim() && !it.sku.trim());

export default function DocumentTool({ t, c, cfg }: ToolProps & { cfg: DocConfig }) {
  const [s, setS] = useState<DocState>(() => load(cfg, t));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [sheet, setSheet] = useState("");
  const previewRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const logoInput = useRef<HTMLInputElement>(null);
  const jsonInput = useRef<HTMLInputElement>(null);
  const [scale, setScale] = useState(0.5);
  const [fontStep, setFontStep] = useState<string | null>(null);
  const [uiRtl, setUiRtl] = useState(false);
  useEffect(() => setUiRtl(document.documentElement.dir === "rtl"), []);
  const dir = resolveDir(s, uiRtl);
  // Fonts the PDF needs beyond the built-in Helvetica (non-Latin scripts, the rupee sign...), and whether
  // this browser already has them.
  const plan = useMemo(() => fontPlan(docText(cfg, s, t)), [cfg, s, t]);
  const planKey = plan?.families.join(",") ?? "";
  const [cached, setCached] = useState<string | null>(null);
  useEffect(() => {
    if (!plan) return;
    let live = true;
    planCached(plan).then((ok) => live && ok && setCached(planKey));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey]);
  const fontNote = plan && cached !== planKey ? fmt(t.fontNote, { size: formatBytes(plan.bytes) }) : null;
  const [pageH, setPageH] = useState(PAGE.a4.h);
  const currencies = useMemo(currencyOptions, []);
  const tot = totals(cfg, s);
  const set = <K extends keyof DocState>(k: K, v: DocState[K]) => setS((p) => ({ ...p, [k]: v }));
  const setMeta = (k: string, v: string) =>
    setS((p) => {
      const meta = { ...p.meta, [k]: v };
      // Keep the due date the same distance from the date when the date changes.
      if (k === "date" && cfg.dueKey && p.meta.date && p.meta[cfg.dueKey]) {
        const gap = Math.round((Date.parse(p.meta[cfg.dueKey]) - Date.parse(p.meta.date)) / 864e5);
        if (Number.isFinite(gap)) meta[cfg.dueKey] = addDays(v, gap);
      }
      return { ...p, meta };
    });
  const setItem = (id: string, patch: Partial<Item>) => setS((p) => ({ ...p, items: p.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) }));
  const move = (i: number, d: -1 | 1) =>
    setS((p) => {
      const items = [...p.items];
      const j = i + d;
      if (j < 0 || j >= items.length) return p;
      [items[i], items[j]] = [items[j], items[i]];
      return { ...p, items };
    });
  const addItem = () => setS((p) => ({ ...p, items: [...p.items, blankItem({ rate: p.defaultRate, date: cfg.cols.includes("date") ? p.items.at(-1)?.date || isoToday() : "" })] }));

  // Autosave the draft in this browser.
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        localStorage.setItem(`toolkit.business.${cfg.kind}`, JSON.stringify(s));
      } catch {
        setNote(t.saveFailed);
      }
    }, 400);
    return () => clearTimeout(id);
  }, [s, cfg.kind, t.saveFailed]);

  // Fit the fixed-width page into the preview column.
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const fit = () => {
      setScale(Math.min(1, box.clientWidth / PAGE[s.paper].w));
      setPageH(previewRef.current?.offsetHeight ?? PAGE[s.paper].h);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    if (previewRef.current) ro.observe(previewRef.current);
    return () => ro.disconnect();
  }, [s.paper]);

  const fileBase = `${cfg.kind}-${(s.meta.number || "draft").replace(/[^\w.-]+/g, "_")}`;

  const downloadPdf = async () => {
    setBusy(true);
    setErr(null);
    setNote(null);
    try {
      const { renderPdf } = await import("./pdf");
      if (fontNote && plan) setFontStep(fmt(t.fontLoading, { size: formatBytes(plan.bytes) }));
      const { bytes, lossy, degraded } = await renderPdf(cfg, s, t, {
        dir,
        onFonts: (done, total) => plan && setFontStep(`${fmt(t.fontLoading, { size: formatBytes(plan.bytes) })} ${done}/${total}`),
      });
      download(new Blob([bytes as BlobPart], { type: "application/pdf" }), `${fileBase}.pdf`);
      if (plan) setCached(planKey);
      const notes = [degraded ? t.pdfShaping : "", lossy ? t.pdfLossy : ""].filter(Boolean);
      if (notes.length) setNote(notes.join(" "));
    } catch (e) {
      setErr(e instanceof Error ? e.message : c.error);
    } finally {
      setBusy(false);
      setFontStep(null);
    }
  };
  const print = async () => {
    if (!previewRef.current) return;
    const { printNode } = await import("./pdf");
    printNode(previewRef.current, s.paper, fileBase);
  };
  const newDoc = () => {
    if (!window.confirm(t.confirmNew)) return;
    setS((p) => {
      const d = makeDefault(cfg, t);
      return { ...p, meta: { ...d.meta, number: nextNumber(p.meta.number || d.meta.number) }, items: d.items, to: "", ship: "", paid: "", shipping: "", discount: "" };
    });
    setSheet("");
  };
  const fillExample = () => {
    const ex = EXAMPLE[cfg.kind] ?? EXAMPLE.invoice;
    const descs = (t.ex_items ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
    const cats = (t.categories ?? "").split(/[,،，、]/).map((x) => x.trim()).filter(Boolean);
    const today = isoToday();
    const items = descs.map((desc, i) =>
      blankItem({
        desc,
        qty: ex.qty[i] ?? "1",
        rate: ex.rate[i] ?? "",
        shipped: ex.shipped?.[i] ?? "",
        sku: cfg.cols.includes("sku") ? ex.sku?.[i] ?? `A-${1001 + i}` : "",
        category: cfg.cols.includes("category") ? cats[i] ?? "" : "",
        date: cfg.cols.includes("date") ? addDays(today, ex.days?.[i] ?? 0) : "",
      }),
    );
    const hasMeta = (k: string) => cfg.meta.some((f) => f.key === k);
    const days = ex.days ?? [];
    setS((p) => ({
      ...p,
      meta: {
        ...p.meta,
        ...(hasMeta("periodStart") && !p.meta.periodStart ? { periodStart: addDays(today, Math.min(-7, ...days)) } : {}),
        ...(hasMeta("periodEnd") && !p.meta.periodEnd ? { periodEnd: addDays(today, -1) } : {}),
      },
      defaultRate: cfg.timesheet && !p.defaultRate ? ex.rate[0] : p.defaultRate,
      from: t.ex_from ?? "",
      to: t.ex_to ?? "",
      ship: cfg.parties.includes("ship") ? t.ex_ship ?? "" : p.ship,
      items: items.length ? items : p.items,
      taxRate: cfg.tax && !p.taxRate ? "10" : p.taxRate,
      notes: p.notes || t.notesPlaceholder || "",
    }));
    setErr(null);
  };
  /** Enter in the last line's inputs adds a new line and focuses it. */
  const onItemKey = (e: KeyboardEvent<HTMLInputElement>, i: number) => {
    if (e.key !== "Enter" || i !== s.items.length - 1 || e.nativeEvent.isComposing) return;
    e.preventDefault();
    addItem();
    setTimeout(() => {
      const lines = rootRef.current?.querySelectorAll("[data-line]");
      lines?.[lines.length - 1]?.querySelector<HTMLElement>("textarea, input")?.focus();
    }, 0);
  };
  const blank = isBlank(s);
  const reset = () => {
    if (!window.confirm(t.confirmReset)) return;
    setS(makeDefault(cfg, t));
    setSheet("");
  };
  const openJson = async (f: File) => {
    try {
      const v = JSON.parse(await f.text()) as Partial<DocState>;
      if (v?.v !== 1 || !Array.isArray(v.items)) throw new Error();
      const base = makeDefault(cfg, t);
      setS({ ...base, ...v, meta: { ...base.meta, ...v.meta }, items: v.items.map((it) => ({ ...blankItem(), ...it })) });
      setErr(null);
    } catch {
      setErr(t.badFile);
    }
  };
  const importSheet = () => {
    const rows = parseTimesheet(sheet);
    if (!rows.length) return setErr(t.sheetEmpty);
    setErr(null);
    setS((p) => {
      const keep = p.items.filter((it) => it.desc.trim() || it.rate.trim());
      return { ...p, items: [...keep, ...rows.map((r) => blankItem({ date: r.date, desc: r.desc, qty: String(r.hours), rate: r.rate ?? p.defaultRate }))] };
    });
    setSheet("");
  };

  const partyField = (p: "from" | "to" | "ship") => (
    <Textarea key={p} label={t[p + "Label"]} rows={4} dir="auto" className="resize-y text-sm" value={s[p]} placeholder={t[p + "Placeholder"]} onChange={(e) => set(p, e.target.value)} />
  );
  const showPrices = cfg.prices;
  const editCols = cfg.cols.filter((col) => col !== "amount" && (showPrices || col !== "rate"));

  return (
    <div ref={rootRef} className="space-y-4">
      <div className="panel flex flex-wrap items-center gap-2">
        <Button onClick={downloadPdf} isLoading={busy} className="gap-1.5">
          <Download size={15} aria-hidden="true" />
          {t.downloadPdf}
        </Button>
        <Button variant="secondary" onClick={print} className="gap-1.5">
          <FileText size={15} aria-hidden="true" />
          {t.print}
        </Button>
        <Button variant="secondary" onClick={newDoc} className="gap-1.5">
          <Plus size={15} aria-hidden="true" />
          {t.newDoc}
        </Button>
        <Button variant="ghost" className="gap-1.5 xl:hidden" onClick={() => boxRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>
          <Eye size={15} aria-hidden="true" />
          {t.jumpPreview}
        </Button>
        <div className="ms-auto flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => download(JSON.stringify(s, null, 2), `${fileBase}.json`, "application/json")}>
            <Save size={15} aria-hidden="true" />
            {t.saveFile}
          </Button>
          <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => jsonInput.current?.click()}>
            <Upload size={15} aria-hidden="true" />
            {t.openFile}
          </Button>
          <Button size="sm" variant="ghost" className="gap-1.5" onClick={reset}>
            <RotateCcw size={15} aria-hidden="true" />
            {t.reset}
          </Button>
          <input
            ref={jsonInput}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) openJson(f);
              e.target.value = "";
            }}
          />
        </div>
        {(fontStep || fontNote) && <p className="basis-full text-xs text-text-secondary" aria-live="polite">{fontStep ?? fontNote}</p>}
        <p className="basis-full text-xs text-text-tertiary">{t.autosaved}</p>
        <ErrorText msg={err} />
        {note && <p className="basis-full text-sm text-semantic-warning">{note}</p>}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div className="min-w-0 space-y-4">
          {blank && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-brand-primary/40 bg-brand-primary-light/40 p-4">
              <p className="min-w-0 flex-1 basis-56 text-sm text-text-secondary">{t.exampleHint}</p>
              <Button variant="secondary" className="gap-1.5" onClick={fillExample}>
                <Sparkles size={15} aria-hidden="true" />
                {t.tryExample}
              </Button>
            </div>
          )}
          <Panel className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label={t.titleLabel} value={s.title} dir="auto" onChange={(e) => set("title", e.target.value)} />
              {cfg.meta.map((f) =>
                f.type === "date" ? (
                  <Field key={f.key} label={t["m_" + f.key]}>
                    <DatePicker value={s.meta[f.key] ?? ""} onChange={(v) => setMeta(f.key, v)} aria-label={t["m_" + f.key]} />
                  </Field>
                ) : (
                  <Input key={f.key} label={t["m_" + f.key]} value={s.meta[f.key] ?? ""} dir="auto" placeholder={t["p_" + f.key]} onChange={(e) => setMeta(f.key, e.target.value)} />
                ),
              )}
            </div>
            <div className="flex flex-wrap items-end gap-4">
              {showPrices && (
                <div className="w-full sm:w-64">
                  <Select label={t.currency} value={s.currency} onChange={(v) => set("currency", v)} options={currencies} searchable />
                </div>
              )}
              <Field label={t.paper}>
                <Segmented
                  value={s.paper}
                  onChange={(v) => set("paper", v)}
                  label={t.paper}
                  options={[
                    { value: "a4", label: "A4" },
                    { value: "letter", label: t.letter },
                  ]}
                />
              </Field>
              <Field label={t.dir}>
                <Segmented
                  value={s.dir ?? "auto"}
                  onChange={(v) => set("dir", v)}
                  label={t.dir}
                  options={[
                    { value: "auto", label: t.dirAuto },
                    { value: "ltr", label: t.dirLtr },
                    { value: "rtl", label: t.dirRtl },
                  ]}
                />
              </Field>
              <Field label={t.accent} htmlFor={`${cfg.kind}-accent`}>
                <input id={`${cfg.kind}-accent`} type="color" className="color-input w-16" value={s.accent} onChange={(e) => set("accent", e.target.value)} />
              </Field>
              <Field label={t.logo}>
                <div className="flex items-center gap-2">
                  {s.logo && <img src={s.logo} alt="" className="h-10 max-w-28 rounded-lg border border-border bg-white object-contain p-0.5" />}
                  <Button variant="secondary" className="gap-1.5" onClick={() => logoInput.current?.click()}>
                    <ImagePlus size={15} aria-hidden="true" />
                    {s.logo ? c.change : t.addLogo}
                  </Button>
                  {s.logo && (
                    <IconButton label={t.removeLogo} variant="danger" onClick={() => set("logo", "")}>
                      <X aria-hidden="true" />
                    </IconButton>
                  )}
                  <input
                    ref={logoInput}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
                    hidden
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (!f) return;
                      try {
                        set("logo", await logoToPng(f));
                      } catch {
                        setErr(t.badLogo);
                      }
                    }}
                  />
                </div>
              </Field>
            </div>
          </Panel>

          <Panel className={cn("grid gap-4", cfg.parties.length > 1 && "sm:grid-cols-2")}>{cfg.parties.map(partyField)}</Panel>

          <Panel className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text-primary">{t.items}</h2>
              {cfg.timesheet && (
                <div className="w-40">
                  <Num label={t.defaultRate} value={s.defaultRate} onChange={(v) => set("defaultRate", v)} />
                </div>
              )}
            </div>
            {s.items.map((it, i) => (
              <div key={it.id} data-line className="rounded-xl border border-border bg-surface-section/50 p-3">
                <div className="flex flex-wrap items-start gap-2">
                  {editCols.map((col) => (
                    <div key={col} className={cn("min-w-0", col === "desc" ? "flex-[3_1_220px]" : col === "date" ? "flex-[1_1_140px]" : col === "category" || col === "sku" ? "flex-[1_1_120px]" : "flex-[1_1_80px] sm:max-w-40")}>
                      <label className="mb-1 block text-xs text-text-tertiary" htmlFor={`${it.id}-${col}`}>
                        {colLabel(t, col)}
                      </label>
                      {col === "desc" ? (
                        <textarea id={`${it.id}-${col}`} rows={1} dir="auto" className="field h-10 min-h-10 resize-y py-2" value={it.desc} placeholder={t.descPlaceholder} onChange={(e) => setItem(it.id, { desc: e.target.value })} />
                      ) : col === "date" ? (
                        <DatePicker id={`${it.id}-${col}`} value={it.date} onChange={(v) => setItem(it.id, { date: v })} />
                      ) : (
                        <input
                          id={`${it.id}-${col}`}
                          className="field h-10 py-2"
                          onKeyDown={(e) => onItemKey(e, i)}
                          dir={NUM_COLS.includes(col) ? "ltr" : "auto"}
                          inputMode={NUM_COLS.includes(col) ? "decimal" : undefined}
                          list={col === "category" ? `${cfg.kind}-cats` : undefined}
                          value={it[col as "sku" | "category" | "qty" | "rate" | "shipped"]}
                          placeholder={col === "rate" ? "0.00" : col === "qty" ? "1" : undefined}
                          onChange={(e) => setItem(it.id, { [col]: e.target.value } as Partial<Item>)}
                        />
                      )}
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex items-center gap-2 border-t border-border pt-2">
                  <span className="text-xs text-text-tertiary">{fmt(t.lineN, { n: i + 1 })}</span>
                  {showPrices && cfg.cols.includes("qty") && (
                    <span className="ms-auto text-sm text-text-secondary">
                      {colLabel(t, "amount")}{" "}
                      <span className="font-semibold tabular-nums text-text-primary" dir="ltr">
                        {money(lineAmount(cfg, it), s.currency)}
                      </span>
                    </span>
                  )}
                  <div className={cn("flex items-center gap-0.5", !(showPrices && cfg.cols.includes("qty")) && "ms-auto")}>
                    <IconButton label={c.moveUp} size="sm" disabled={i === 0} onClick={() => move(i, -1)}>
                      <ArrowUp aria-hidden="true" />
                    </IconButton>
                    <IconButton label={c.moveDown} size="sm" disabled={i === s.items.length - 1} onClick={() => move(i, 1)}>
                      <ArrowDown aria-hidden="true" />
                    </IconButton>
                    <IconButton label={c.remove} size="sm" variant="danger" onClick={() => setS((p) => ({ ...p, items: p.items.filter((x) => x.id !== it.id) }))}>
                      <Trash2 aria-hidden="true" />
                    </IconButton>
                  </div>
                </div>
              </div>
            ))}
            {cfg.cols.includes("category") && (
              <datalist id={`${cfg.kind}-cats`}>
                {(t.categories ?? "").split(/[,،，、]/).map((x) => x.trim()).filter(Boolean).map((x) => (
                  <option key={x} value={x.trim()} />
                ))}
              </datalist>
            )}
            <Button variant="secondary" size="sm" className="gap-1.5" onClick={addItem}>
              <Plus size={15} aria-hidden="true" />
              {t.addItem}
            </Button>
            {cfg.timesheet && (
              <div className="space-y-2 border-t border-border pt-3">
                <Field label={t.sheetLabel} hint={t.sheetHint}>
                  <textarea className="code-field min-h-28" dir="ltr" spellCheck={false} value={sheet} placeholder={t.sheetPlaceholder} onChange={(e) => setSheet(e.target.value)} aria-label={t.sheetLabel} />
                </Field>
                <Button size="sm" variant="secondary" disabled={!sheet.trim()} onClick={importSheet}>
                  {t.sheetImport}
                </Button>
              </div>
            )}
          </Panel>

          {showPrices && (cfg.tax || cfg.discount || cfg.shipping || cfg.paid !== "none") && (
            <Panel className="grid gap-4 sm:grid-cols-2">
              {cfg.discount && (
                <div className="flex min-w-0 items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <Num label={t.discount} value={s.discount} onChange={(v) => set("discount", v)} />
                  </div>
                  <Segmented
                    value={s.discountType}
                    onChange={(v) => set("discountType", v)}
                    label={t.discountType}
                    options={[
                      { value: "pct", label: "%" },
                      { value: "amt", label: s.currency },
                    ]}
                  />
                </div>
              )}
              {cfg.tax && (
                <div className="flex min-w-0 items-end gap-2">
                  <div className="w-28">
                    <Input label={t.taxName} value={s.taxLabel} dir="auto" onChange={(e) => set("taxLabel", e.target.value)} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <Num label={t.taxRate} value={s.taxRate} onChange={(v) => set("taxRate", v)} suffix="%" />
                  </div>
                </div>
              )}
              {cfg.tax && (
                <div className="sm:col-span-2">
                  <Check label={t.taxInclusive} v={s.taxInclusive} set={(v) => set("taxInclusive", v)} />
                </div>
              )}
              {cfg.shipping && <Num label={t.shipping} value={s.shipping} onChange={(v) => set("shipping", v)} placeholder="0.00" />}
              {cfg.paid !== "none" && <Num label={t.paidLabel} value={s.paid} onChange={(v) => set("paid", v)} placeholder={cfg.paid === "full" ? money(tot.total, s.currency) : "0.00"} />}
            </Panel>
          )}

          <Panel className="grid gap-4 sm:grid-cols-2">
            <Textarea label={t.notes} rows={3} dir="auto" className="resize-y text-sm" value={s.notes} placeholder={t.notesPlaceholder} onChange={(e) => set("notes", e.target.value)} />
            <Textarea label={t.terms} rows={3} dir="auto" className="resize-y text-sm" value={s.terms} placeholder={t.termsPlaceholder} onChange={(e) => set("terms", e.target.value)} />
          </Panel>
        </div>

        <div className="min-w-0 scroll-mt-20 space-y-3 xl:sticky xl:top-20">
          <div className="panel flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-text-secondary">{showPrices ? t.totalLabel : t.col_qty}</span>
            <span className="text-xl font-semibold tabular-nums text-text-primary" dir="ltr">
              {showPrices ? money(cfg.paid !== "none" ? tot.balance : tot.total, s.currency) : tot.qty.toLocaleString()}
            </span>
          </div>
          <div ref={boxRef} dir="ltr" aria-label={t.jumpPreview} className="scroll-mt-20 overflow-hidden rounded-2xl border border-border bg-surface-section shadow-card" style={{ height: pageH * scale }}>
            <div style={{ transform: `scale(${scale})`, transformOrigin: "top left", width: PAGE[s.paper].w }} dir="ltr">
              <Preview ref={previewRef} cfg={cfg} s={s} t={t} dir={dir} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
