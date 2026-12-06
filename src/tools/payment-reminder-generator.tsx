"use client";
import { DatePicker } from "@/components/ui/DatePicker";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Mail } from "@/components/icons";
import { Check, Controls, CopyButton, DownloadButton, Field, Output, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";

type Tone = "friendly" | "firm" | "final";
const DAY = 86_400_000;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parse = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
};
const COMMON = ["USD", "EUR", "GBP", "CAD", "AUD", "INR", "PKR", "AED", "SAR", "JPY", "CNY", "CHF", "SGD", "ZAR", "BRL", "MXN", "NZD", "SEK"];

export default function PaymentReminderGenerator({ t, c }: ToolProps) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayIso = iso(today);
  const [tone, setTone] = useState<Tone>("friendly");
  const [format, setFormat] = useState<"email" | "letter">("email");
  const [client, setClient] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [clientAddress, setClientAddress] = useState("");
  const [sender, setSender] = useState("");
  const [company, setCompany] = useState("");
  const [senderAddress, setSenderAddress] = useState("");
  const [invoice, setInvoice] = useState("INV-1042");
  const [amount, setAmount] = useState("1250");
  const [currency, setCurrency] = useState("USD");
  const [due, setDue] = useState(iso(new Date(today.getTime() - 9 * DAY)));
  const [deadline, setDeadline] = useState(iso(new Date(today.getTime() + 7 * DAY)));
  const [method, setMethod] = useState("");
  const [fee, setFee] = useState("");
  const [summary, setSummary] = useState(true);
  const [pause, setPause] = useState(true);
  const [collections, setCollections] = useState(false);
  const [legal, setLegal] = useState(false);

  const dueD = parse(due);
  const days = dueD ? Math.round((today.getTime() - dueD.getTime()) / DAY) : 0;
  const timing = days < 0 ? "before" : days === 0 ? "today" : "overdue";

  const out = useMemo(() => {
    const df = (s: string) => {
      const d = parse(s);
      return d ? new Intl.DateTimeFormat(undefined, { dateStyle: "long" }).format(d) : s;
    };
    let amt = amount;
    const n = parseFloat(amount.replace(/,/g, ""));
    if (Number.isFinite(n)) {
      try {
        amt = new Intl.NumberFormat(undefined, { style: "currency", currency }).format(n);
      } catch {
        amt = `${currency} ${n.toFixed(2)}`;
      }
    }
    const v = {
      client: client.trim() || t.clientDefault,
      invoice: invoice.trim() || t.invoiceDefault,
      amount: amt,
      due: df(due),
      days: Math.abs(days),
      deadline: df(deadline),
      method: method.trim(),
      fee: fee.trim(),
      sender: sender.trim(),
      company: company.trim(),
    };
    const f = (k: string) => fmt(t[k], v);
    const subject = tone === "friendly" ? (timing === "before" ? f("subjBefore") : f("subjFriendly")) : tone === "firm" ? f(timing === "overdue" ? "subjFirm" : "subjFirmDue") : f(timing === "overdue" ? "subjFinal" : "subjFinalDue");
    const ps: string[] = [];
    const methodLine = v.method ? f("payMethod") : "";
    if (tone === "friendly") {
      ps.push(timing === "before" ? f("fBefore") : timing === "today" ? f("fToday") : f("fOverdue"));
      if (methodLine) ps.push(methodLine);
      ps.push(f("fIgnore"));
    } else if (tone === "firm") {
      ps.push(timing === "overdue" ? f("firmOpen") : f("firmOpenDue"));
      ps.push([f("firmDeadline"), methodLine].filter(Boolean).join(" "));
      if (v.fee) ps.push(f("firmFee"));
      ps.push(f("firmContact"));
    } else {
      ps.push(timing === "overdue" ? f("finalOpen") : f("finalOpenDue"));
      ps.push([f("finalDeadline"), methodLine].filter(Boolean).join(" "));
      const cons = [pause && f("consPause"), v.fee && f("consFee"), collections && f("consCollections"), legal && f("consLegal")].filter(Boolean) as string[];
      if (cons.length) ps.push(cons.join(" "));
      ps.push(f("finalPaid"));
    }
    const sum = summary
      ? [
          `${t.sumInvoice}: ${v.invoice}`,
          `${t.sumAmount}: ${v.amount}`,
          `${t.sumDue}: ${v.due}`,
          ...(timing === "overdue" ? [`${t.sumOverdue}: ${fmt(t.daysN, { n: v.days })}`] : []),
          ...(tone !== "friendly" ? [`${t.sumDeadline}: ${v.deadline}`] : []),
        ].join("\n")
      : "";
    const greeting = tone === "friendly" ? f("hi") : f("dear");
    const signoff = tone === "friendly" ? t.soFriendly : tone === "firm" ? t.soFirm : t.soFinal;
    const sig = [v.sender, v.company].filter(Boolean).join("\n") || t.senderDefault;
    const bodyParts = [greeting, ps[0], ...(sum ? [sum] : []), ...ps.slice(1), `${signoff}\n${sig}`];
    const body = bodyParts.join("\n\n");
    if (format === "email") return { subject, body, full: `${t.subjectLabel}: ${subject}\n\n${body}` };
    const head = [[v.company || v.sender, ...senderAddress.split(/\r?\n/)].filter((x) => x && x.trim()).join("\n"), df(todayIso), [client.trim() || t.clientDefault, ...clientAddress.split(/\r?\n/)].filter((x) => x && x.trim()).join("\n"), f("letterRe")].filter(Boolean);
    const letter = [...head, body].join("\n\n");
    return { subject, body: letter, full: letter };
  }, [tone, format, client, clientAddress, sender, company, senderAddress, invoice, amount, currency, due, deadline, method, fee, summary, pause, collections, legal, days, timing, t, todayIso]);

  const mailto = `mailto:${encodeURIComponent(clientEmail.trim())}?subject=${encodeURIComponent(out.subject)}&body=${encodeURIComponent(out.body)}`;

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.tone}>
          <Segmented size="field"
            value={tone}
            onChange={setTone}
            label={t.tone}
            options={[
              { value: "friendly", label: t.friendly },
              { value: "firm", label: t.firm },
              { value: "final", label: t.final },
            ]}
          />
        </Field>
        <Field label={t.format}>
          <Segmented size="field" value={format} onChange={setFormat} label={t.format} options={[{ value: "email", label: t.email }, { value: "letter", label: t.letter }]} />
        </Field>
        <Check label={t.includeSummary} v={summary} set={setSummary} />
      </Controls>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <Panel className="space-y-3">
            <p className="text-sm font-semibold text-text-primary">{t.invoiceDetails}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label={t.invoiceNo} value={invoice} onChange={(e) => setInvoice(e.target.value)} dir="auto" />
              <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
                <Input label={t.amount} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" dir="ltr" />
                <Select label={t.currency} value={currency} onChange={setCurrency} options={COMMON.map((x) => ({ value: x, label: x }))} />
              </div>
              <DatePicker label={t.dueDate} value={due} onChange={setDue} />
              {tone !== "friendly" && <DatePicker label={t.payBy} value={deadline} onChange={setDeadline} />}
            </div>
            <Input label={t.method} value={method} onChange={(e) => setMethod(e.target.value)} placeholder={t.methodPh} dir="auto" />
            {tone !== "friendly" && <Input label={t.lateFee} value={fee} onChange={(e) => setFee(e.target.value)} placeholder={t.lateFeePh} dir="auto" />}
            {tone === "final" && (
              <Field label={t.consequences}>
                <div className="flex flex-col gap-2">
                  <Check label={t.cPause} v={pause} set={setPause} />
                  <Check label={t.cCollections} v={collections} set={setCollections} />
                  <Check label={t.cLegal} v={legal} set={setLegal} />
                </div>
              </Field>
            )}
          </Panel>
          <Panel className="space-y-3">
            <p className="text-sm font-semibold text-text-primary">{t.people}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label={t.clientName} value={client} onChange={(e) => setClient(e.target.value)} placeholder={t.clientDefault} dir="auto" />
              <Input label={t.clientEmail} type="email" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} dir="ltr" />
              <Input label={t.yourName} value={sender} onChange={(e) => setSender(e.target.value)} dir="auto" />
              <Input label={t.yourCompany} value={company} onChange={(e) => setCompany(e.target.value)} dir="auto" />
            </div>
            {format === "letter" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t.yourAddress}>
                  <textarea className="field min-h-20 resize-y" dir="auto" value={senderAddress} onChange={(e) => setSenderAddress(e.target.value)} aria-label={t.yourAddress} />
                </Field>
                <Field label={t.clientAddress}>
                  <textarea className="field min-h-20 resize-y" dir="auto" value={clientAddress} onChange={(e) => setClientAddress(e.target.value)} aria-label={t.clientAddress} />
                </Field>
              </div>
            )}
          </Panel>
          <Stats className="lg:grid-cols-2">
            <Stat label={t.status} value={timing === "before" ? fmt(t.dueIn, { n: -days }) : timing === "today" ? t.dueToday : fmt(t.overdueBy, { n: days })} />
            <Stat label={t.suggested} value={days < 14 ? t.friendly : days < 45 ? t.firm : t.final} hint={t.suggestedHint} />
          </Stats>
        </div>

        <div className="space-y-3 lg:sticky lg:top-20">
          {format === "email" && <Output value={out.subject} c={c} label={t.subjectLabel} rows={1} mono={false} />}
          <Output value={out.body} c={c} label={format === "email" ? t.emailBody : t.letter} rows={18} mono={false} />
          <div className="flex flex-wrap gap-2">
            <CopyButton text={out.full} c={c} size="md" />
            <DownloadButton data={out.full} filename={`payment-reminder-${(invoice || "invoice").replace(/[^\w-]+/g, "")}.txt`} c={c} size="md" />
            {format === "email" && (
              <Button variant="secondary" className="gap-1.5" onClick={() => (window.location.href = mailto)}>
                <Mail size={15} aria-hidden="true" />
                {t.openEmail}
              </Button>
            )}
          </div>
          <p className="text-xs text-text-tertiary">{t.note}</p>
        </div>
      </div>
    </div>
  );
}
