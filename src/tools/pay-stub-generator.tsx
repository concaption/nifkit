"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Textarea } from "@/components/ui/Textarea";
import { DatePicker } from "@/components/ui/DatePicker";
import { Download, Plus, Trash2 } from "@/components/icons";
import { Controls, CopyButton, ErrorText, Field, Panel, Segmented, MoreOptions, ColorField, download, fmt, type ToolProps } from "./kit";
import { CurrencySelect } from "./_finance-2/money";
import { fmtDate, lineAmount, lineYtd, money, stubPdf, stubText, stubTotals, type StubLine, type StubState } from "./_tk-finance/paystub";

let lid = 1;
const L = (desc: string, hours = "", rate = "", amount = "", ytd = ""): StubLine => ({ id: lid++, desc, hours, rate, amount, ytd });
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const KEY = "nifkit:pay-stub";

function sample(t: Record<string, string>): StubState {
  return {
    company: "Northwind Studio LLC",
    companyAddr: "120 Market Street\nSpringfield, IL 62701",
    employee: "Jordan Lee",
    employeeAddr: "48 Elm Avenue\nSpringfield, IL 62704",
    employeeId: "EMP-0042",
    periodStart: "",
    periodEnd: "",
    payDate: "",
    checkNo: "1048",
    currency: "USD",
    periodsSoFar: "",
    ytdMode: "auto",
    accent: "#2563eb",
    earnings: [L(t.sRegular, "80", "32.50"), L(t.sOvertime, "4", "48.75")],
    deductions: [L(t.sFederal, "", "", "312.40"), L(t.sSs, "", "", "173.29"), L(t.sMedicare, "", "", "40.53"), L(t.sState, "", "", "125.80"), L(t.s401k, "", "", "167.70")],
  };
}

export default function PayStubGenerator({ t, c }: ToolProps) {
  const [s, setS] = useState<StubState>(() => sample(t));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [warn, setWarn] = useState("");
  const set = (p: Partial<StubState>) => setS((x) => ({ ...x, ...p }));

  // Dates and the remembered company come in after mount (the page is static).
  useEffect(() => {
    const now = new Date();
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2);
    const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 13);
    const periods = Math.max(1, Math.ceil(((end.getTime() - new Date(end.getFullYear(), 0, 1).getTime()) / 86400000 + 1) / 14));
    let saved: Partial<StubState> = {};
    try {
      saved = JSON.parse(localStorage.getItem(KEY) || "{}");
    } catch {}
    setS((x) => ({ ...x, periodStart: iso(start), periodEnd: iso(end), payDate: iso(now), periodsSoFar: String(periods), ...pick(saved) }));
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ company: s.company, companyAddr: s.companyAddr, currency: s.currency, accent: s.accent }));
    } catch {}
  }, [s.company, s.companyAddr, s.currency, s.accent]);

  const T = useMemo(() => stubTotals(s), [s]);
  const m = (x: number) => money(x, s.currency);
  const text = useMemo(() => stubText(s, t), [s, t]);

  async function pdf() {
    setBusy(true);
    setErr("");
    setWarn("");
    try {
      const { bytes, lossy } = await stubPdf(s, t);
      download(new Blob([bytes as BlobPart], { type: "application/pdf" }), `pay-stub-${(s.employee || "employee").trim().replace(/\s+/g, "-").toLowerCase()}-${s.payDate || "date"}.pdf`, "application/pdf");
      if (lossy) setWarn(t.lossy);
    } catch (e) {
      setErr(fmt(t.pdfError, { e: e instanceof Error ? e.message : String(e) }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <h2 className="text-sm font-semibold text-text-primary">{t.company}</h2>
          <Field label={t.companyName} htmlFor="ps-company">
            <input id="ps-company" className="field w-full" dir="auto" value={s.company} onChange={(e) => set({ company: e.target.value })} />
          </Field>
          <Field label={t.address} htmlFor="ps-caddr">
            <Textarea id="ps-caddr" rows={2} dir="auto" value={s.companyAddr} onChange={(e) => set({ companyAddr: e.target.value })} />
          </Field>
        </Panel>
        <Panel className="space-y-3">
          <h2 className="text-sm font-semibold text-text-primary">{t.employee}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t.employeeName} htmlFor="ps-emp">
              <input id="ps-emp" className="field w-full" dir="auto" value={s.employee} onChange={(e) => set({ employee: e.target.value })} />
            </Field>
            <Field label={t.employeeId} htmlFor="ps-eid" hint={t.employeeIdHint}>
              <input id="ps-eid" className="field w-full" dir="auto" value={s.employeeId} onChange={(e) => set({ employeeId: e.target.value })} />
            </Field>
          </div>
          <Field label={t.address} htmlFor="ps-eaddr">
            <Textarea id="ps-eaddr" rows={2} dir="auto" value={s.employeeAddr} onChange={(e) => set({ employeeAddr: e.target.value })} />
          </Field>
        </Panel>
      </div>

      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <DatePicker label={t.periodStart} value={s.periodStart} onChange={(v) => set({ periodStart: v })} />
        <DatePicker label={t.periodEnd} value={s.periodEnd} onChange={(v) => set({ periodEnd: v })} />
        <DatePicker label={t.payDate} value={s.payDate} onChange={(v) => set({ payDate: v })} />
        <Field label={t.checkNo} htmlFor="ps-check">
          <input id="ps-check" className="field w-full" dir="ltr" value={s.checkNo} onChange={(e) => set({ checkNo: e.target.value })} />
        </Field>
      </Controls>

      <Lines t={t} title={t.earnings} hours lines={s.earnings} setLines={(earnings) => set({ earnings })} s={s} />
      <Lines t={t} title={t.deductions} lines={s.deductions} setLines={(deductions) => set({ deductions })} s={s} />

      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label={t.ytdMode} hint={s.ytdMode === "auto" ? t.ytdAutoHint : t.ytdManualHint}>
          <Segmented size="field" value={s.ytdMode} onChange={(v) => set({ ytdMode: v })} label={t.ytdMode} options={[{ value: "auto", label: t.ytdAuto }, { value: "manual", label: t.ytdManual }]} />
        </Field>
        {s.ytdMode === "auto" && (
          <Field label={t.periodsSoFar} htmlFor="ps-periods" hint={t.periodsSoFarHint}>
            <input id="ps-periods" className="field w-full" inputMode="numeric" dir="ltr" value={s.periodsSoFar} onChange={(e) => set({ periodsSoFar: e.target.value.replace(/[^\d]/g, "").slice(0, 3) })} />
          </Field>
        )}
      </Controls>
      <MoreOptions c={c}>
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <CurrencySelect label={t.currency} value={s.currency} onChange={(v) => set({ currency: v })} />
          <ColorField label={t.accent} value={s.accent} onChange={(v: string) => set({ accent: v })} />
        </div>
      </MoreOptions>

      {/* Preview */}
      <div className="overflow-x-auto rounded-2xl border border-border bg-white p-5 text-[13px] text-gray-900 shadow-card sm:p-7" dir="ltr" aria-label={t.preview}>
        <div className="mb-4 h-1.5 rounded-full" style={{ background: s.accent }} />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-lg font-bold">{s.company}</div>
            <div className="whitespace-pre-line text-gray-600">{s.companyAddr}</div>
          </div>
          <div className="text-end text-base font-bold tracking-wide" style={{ color: s.accent }}>
            {t.title.toUpperCase()}
          </div>
        </div>
        <div className="my-4 flex flex-wrap justify-between gap-4 border-t border-gray-200 pt-4">
          <div>
            <div className="text-[11px] font-semibold uppercase text-gray-500">{t.employee}</div>
            <div className="font-semibold">{s.employee}</div>
            {s.employeeId && <div className="text-gray-600">{t.employeeId}: {s.employeeId}</div>}
            <div className="whitespace-pre-line text-gray-600">{s.employeeAddr}</div>
          </div>
          <dl className="grid grid-cols-[auto_auto] gap-x-6 gap-y-1">
            <dt className="text-gray-500">{t.period}</dt>
            <dd className="text-end font-medium">
              {fmtDate(s.periodStart)} - {fmtDate(s.periodEnd)}
            </dd>
            <dt className="text-gray-500">{t.payDate}</dt>
            <dd className="text-end font-medium">{fmtDate(s.payDate)}</dd>
            {s.checkNo && (
              <>
                <dt className="text-gray-500">{t.checkNo}</dt>
                <dd className="text-end font-medium">{s.checkNo}</dd>
              </>
            )}
          </dl>
        </div>
        <PreviewTable t={t} title={t.earnings} lines={T.earnings} s={s} hours total={[t.gross, T.gross, T.grossYtd]} />
        <PreviewTable t={t} title={t.deductions} lines={T.deductions} s={s} total={[t.totalDed, T.ded, T.dedYtd]} />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 px-4 py-3" style={{ borderColor: s.accent }}>
          <span className="font-bold uppercase">{t.net}</span>
          <span className="text-lg font-bold" style={{ color: s.accent }}>
            {m(T.net)}
          </span>
          <span className="text-gray-500">
            {t.ytd} {m(T.netYtd)}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={pdf} isLoading={busy} className="gap-1.5">
          <Download size={16} aria-hidden="true" />
          {t.downloadPdf}
        </Button>
        <CopyButton text={text} c={c} size="md" label={t.copyText} />
        <Button variant="ghost" onClick={() => setS({ ...sample(t), periodStart: s.periodStart, periodEnd: s.periodEnd, payDate: s.payDate, periodsSoFar: s.periodsSoFar })}>
          {t.reset}
        </Button>
      </div>
      {err && <ErrorText msg={err} />}
      {warn && <p className="text-sm text-semantic-warning">{warn}</p>}
      <p className="text-xs leading-5 text-text-tertiary">{t.note}</p>
    </div>
  );
}

function pick(x: Partial<StubState>): Partial<StubState> {
  const out: Partial<StubState> = {};
  if (typeof x.company === "string") out.company = x.company;
  if (typeof x.companyAddr === "string") out.companyAddr = x.companyAddr;
  if (typeof x.currency === "string" && /^[A-Z]{3}$/.test(x.currency)) out.currency = x.currency;
  if (typeof x.accent === "string" && /^#[0-9a-f]{6}$/i.test(x.accent)) out.accent = x.accent;
  return out;
}

function Lines({ t, title, lines, setLines, hours = false, s }: { t: Record<string, string>; title: string; lines: StubLine[]; setLines: (l: StubLine[]) => void; hours?: boolean; s: StubState }) {
  const up = (id: number, p: Partial<StubLine>) => setLines(lines.map((l) => (l.id === id ? { ...l, ...p } : l)));
  const num = (v: string) => v.replace(/[^\d.,-]/g, "").slice(0, 14);
  return (
    <Panel className="space-y-3">
      <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
      {lines.map((l, i) => {
        const auto = hours && l.hours.trim() !== "" && l.rate.trim() !== "";
        return (
          <div key={l.id} className="flex flex-wrap items-end gap-2 border-b border-border pb-3 last:border-0 sm:flex-nowrap sm:border-0 sm:pb-0">
            <input className="field min-w-0 flex-[2_1_10rem]" dir="auto" aria-label={`${t.desc} ${i + 1}`} placeholder={t.desc} value={l.desc} onChange={(e) => up(l.id, { desc: e.target.value })} />
            {hours && <input className="field w-20 min-w-0 flex-1" inputMode="decimal" dir="ltr" aria-label={`${t.hours} ${i + 1}`} placeholder={t.hours} value={l.hours} onChange={(e) => up(l.id, { hours: num(e.target.value) })} />}
            {hours && <input className="field w-24 min-w-0 flex-1" inputMode="decimal" dir="ltr" aria-label={`${t.rate} ${i + 1}`} placeholder={t.rate} value={l.rate} onChange={(e) => up(l.id, { rate: num(e.target.value) })} />}
            <input
              className="field w-28 min-w-0 flex-1"
              inputMode="decimal"
              dir="ltr"
              aria-label={`${t.current} ${i + 1}`}
              placeholder={t.current}
              value={auto ? lineAmount(l).toFixed(2) : l.amount}
              readOnly={auto}
              onChange={(e) => up(l.id, { amount: num(e.target.value) })}
            />
            {s.ytdMode === "manual" && <input className="field w-28 min-w-0 flex-1" inputMode="decimal" dir="ltr" aria-label={`${t.priorYtd} ${i + 1}`} placeholder={t.priorYtd} value={l.ytd} onChange={(e) => up(l.id, { ytd: num(e.target.value) })} />}
            <span className="hidden w-28 shrink-0 text-end text-xs tabular-nums text-text-tertiary sm:block" dir="ltr" title={t.ytd}>
              {money(lineYtd(l, s), s.currency)}
            </span>
            <IconButton label={fmt(t.removeLine, { n: i + 1 })} variant="danger" onClick={() => setLines(lines.filter((x) => x.id !== l.id))}>
              <Trash2 size={16} aria-hidden="true" />
            </IconButton>
          </div>
        );
      })}
      <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setLines([...lines, L("")])}>
        <Plus size={15} aria-hidden="true" />
        {t.addLine}
      </Button>
    </Panel>
  );
}

function PreviewTable({ t, title, lines, s, hours = false, total }: { t: Record<string, string>; title: string; lines: StubLine[]; s: StubState; hours?: boolean; total: [string, number, number] }) {
  const m = (x: number) => money(x, s.currency);
  return (
    <table className="mt-3 w-full min-w-[30rem] border-collapse">
      <thead>
        <tr className="bg-gray-100 text-[11px] uppercase text-gray-600">
          <th className="px-2 py-1.5 text-start font-semibold">{title}</th>
          {hours && <th className="px-2 py-1.5 text-end font-semibold">{t.hours}</th>}
          {hours && <th className="px-2 py-1.5 text-end font-semibold">{t.rate}</th>}
          <th className="px-2 py-1.5 text-end font-semibold">{t.current}</th>
          <th className="px-2 py-1.5 text-end font-semibold">{t.ytd}</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((l) => (
          <tr key={l.id} className="border-b border-gray-100">
            <td className="px-2 py-1.5">{l.desc}</td>
            {hours && <td className="px-2 py-1.5 text-end tabular-nums">{l.hours}</td>}
            {hours && <td className="px-2 py-1.5 text-end tabular-nums">{l.hours.trim() ? m(Number(l.rate.replace(/,/g, "")) || 0) : ""}</td>}
            <td className="px-2 py-1.5 text-end tabular-nums">{m(lineAmount(l))}</td>
            <td className="px-2 py-1.5 text-end tabular-nums">{m(lineYtd(l, s))}</td>
          </tr>
        ))}
        <tr className="font-semibold">
          <td className="px-2 py-1.5">{total[0]}</td>
          {hours && <td />}
          {hours && <td />}
          <td className="px-2 py-1.5 text-end tabular-nums">{m(total[1])}</td>
          <td className="px-2 py-1.5 text-end tabular-nums">{m(total[2])}</td>
        </tr>
      </tbody>
    </table>
  );
}
