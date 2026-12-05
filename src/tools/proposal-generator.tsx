"use client";
import { useMemo } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { DatePicker } from "@/components/ui/DatePicker";
import { Check, Stat, Stats, type ToolProps } from "./kit";
import { DocShell, ListEditor, useDraft } from "./_business-2/DocShell";
import { AccentPicker, Area, PaperFont, Section, TemplatePicker } from "./_business-2/ui";
import { exampleProposal, isProposal, money, proposalDoc, totals, type Deliverable, type Line, type PDesign, type Phase, type Proposal } from "./_business-2/proposal";

function Two({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-2">{children}</div>;
}

const COMMON = ["USD", "EUR", "GBP", "CAD", "AUD", "INR", "PKR", "AED", "SAR", "JPY", "CNY", "CHF", "SEK", "NOK", "DKK", "NZD", "SGD", "ZAR", "BRL", "MXN"];

export default function ProposalGenerator({ t, c }: ToolProps) {
  const [p, setP] = useDraft<Proposal>("toolkit.business2.proposal", () => exampleProposal(t), isProposal);
  const set = <K extends keyof Proposal>(k: K, v: Proposal[K]) => setP((cur) => ({ ...cur, [k]: v }));
  const doc = useMemo(() => proposalDoc(p, t), [p, t]);
  const tt = totals(p);
  const fileBase = ((p.toCompany.trim() || p.title.trim() || t.fileBase) + "-proposal").replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, "-").toLowerCase();

  const currencies = useMemo(() => {
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames(undefined, { type: "currency" });
    } catch {
      names = null;
    }
    const codes = COMMON.includes(p.currency) ? COMMON : [p.currency, ...COMMON];
    return codes.map((code) => ({ value: code, label: `${code} - ${names?.of(code) ?? code}` }));
  }, [p.currency]);

  return (
    <DocShell
      t={t}
      c={c}
      doc={doc}
      fileBase={fileBase}
      title={p.title || t.untitled}
      author={p.fromCompany || p.fromName}
      onSave={() => p}
      onLoad={(d) => (isProposal(d) ? (setP({ ...exampleProposal(t), ...d }), true) : false)}
      onReset={() => setP(exampleProposal(t))}
      editor={
        <>
          <Section title={t.design} open>
            <TemplatePicker<PDesign> label={t.template} value={p.design} onChange={(v) => set("design", v)} options={(["modern", "classic", "minimal"] as PDesign[]).map((v) => ({ value: v, label: t["tpl_" + v] }))} />
            {p.design !== "minimal" && <AccentPicker label={t.accent} value={p.accent} onChange={(v) => set("accent", v)} />}
            <PaperFont t={t} paper={p.paper} font={p.font} setPaper={(v) => set("paper", v)} setFont={(v) => set("font", v)} />
            <div className="flex flex-wrap gap-4">
              <Check label={t.coverPage} v={p.cover} set={(v) => set("cover", v)} />
              <Check label={t.signatureBlock} v={p.signatures} set={(v) => set("signatures", v)} />
            </div>
          </Section>
          <Section title={t.basics} open>
            <Input label={t.title} value={p.title} onChange={(e) => set("title", e.target.value)} dir="auto" />
            <div className="grid gap-3 sm:grid-cols-3">
              <Input label={t.number} value={p.number} onChange={(e) => set("number", e.target.value)} dir="auto" />
              <DatePicker label={t.date} value={p.date} onChange={(v) => set("date", v)} />
              <DatePicker label={t.valid} value={p.valid} onChange={(v) => set("valid", v)} />
            </div>
          </Section>
          <Section title={t.parties}>
            <Two>
              <Input label={t.clientName} value={p.toName} onChange={(e) => set("toName", e.target.value)} dir="auto" />
              <Input label={t.clientCompany} value={p.toCompany} onChange={(e) => set("toCompany", e.target.value)} dir="auto" />
            </Two>
            <Area label={t.clientContact} value={p.toContact} onChange={(v) => set("toContact", v)} rows={2} />
            <Two>
              <Input label={t.yourName} value={p.fromName} onChange={(e) => set("fromName", e.target.value)} dir="auto" />
              <Input label={t.yourCompany} value={p.fromCompany} onChange={(e) => set("fromCompany", e.target.value)} dir="auto" />
            </Two>
            <Area label={t.yourContact} value={p.fromContact} onChange={(v) => set("fromContact", v)} rows={2} />
          </Section>
          <Section title={t.scopeSection}>
            <Area label={t.sec_overview} value={p.overview} onChange={(v) => set("overview", v)} rows={5} />
            <Area label={t.sec_scope} hint={t.bulletsHint} value={p.scope} onChange={(v) => set("scope", v)} rows={5} />
            <Area label={t.sec_outScope} hint={t.bulletsHint} value={p.outScope} onChange={(v) => set("outScope", v)} rows={3} />
          </Section>
          <Section title={t.sec_deliverables}>
            <ListEditor<Deliverable>
              c={c}
              items={p.deliverables}
              onChange={(v) => set("deliverables", v)}
              make={() => ({ title: "", desc: "" })}
              addLabel={t.addDeliverable}
              titleOf={(d, i) => d.title || `${t.deliverable} ${i + 1}`}
              render={(d, s) => (
                <>
                  <Input label={t.deliverable} value={d.title} onChange={(e) => s({ title: e.target.value })} dir="auto" />
                  <Area label={t.description} value={d.desc} onChange={(v) => s({ desc: v })} rows={2} />
                </>
              )}
            />
          </Section>
          <Section title={t.sec_timeline}>
            <ListEditor<Phase>
              c={c}
              items={p.phases}
              onChange={(v) => set("phases", v)}
              make={() => ({ name: "", when: "", desc: "" })}
              addLabel={t.addPhase}
              titleOf={(x, i) => x.name || `${t.colPhase} ${i + 1}`}
              render={(x, s) => (
                <>
                  <Two>
                    <Input label={t.colPhase} value={x.name} onChange={(e) => s({ name: e.target.value })} dir="auto" />
                    <Input label={t.colWhen} value={x.when} onChange={(e) => s({ when: e.target.value })} placeholder={t.whenPh} dir="auto" />
                  </Two>
                  <Area label={t.colDetails} value={x.desc} onChange={(v) => s({ desc: v })} rows={2} />
                </>
              )}
            />
          </Section>
          <Section title={t.sec_pricing}>
            <Select label={t.currency} value={p.currency} onChange={(v) => set("currency", v)} options={currencies} searchable />
            <ListEditor<Line>
              c={c}
              items={p.items}
              onChange={(v) => set("items", v)}
              make={() => ({ desc: "", qty: "1", price: "" })}
              addLabel={t.addItem}
              titleOf={(x, i) => x.desc || `${t.colItem} ${i + 1}`}
              render={(x, s) => (
                <>
                  <Input label={t.colItem} value={x.desc} onChange={(e) => s({ desc: e.target.value })} dir="auto" />
                  <Two>
                    <Input label={t.colQty} value={x.qty} onChange={(e) => s({ qty: e.target.value })} inputMode="decimal" dir="ltr" />
                    <Input label={t.colPrice} value={x.price} onChange={(e) => s({ price: e.target.value })} inputMode="decimal" dir="ltr" />
                  </Two>
                </>
              )}
            />
            <Two>
              <Input label={t.discountPct} value={p.discount} onChange={(e) => set("discount", e.target.value)} inputMode="decimal" dir="ltr" />
              <Input label={t.taxPct} value={p.taxRate} onChange={(e) => set("taxRate", e.target.value)} inputMode="decimal" dir="ltr" />
            </Two>
            <Stats className="lg:grid-cols-2">
              <Stat label={t.subtotal} value={money(tt.sub, p.currency)} />
              <Stat label={t.total} value={money(tt.total, p.currency)} />
            </Stats>
          </Section>
          <Section title={t.closing}>
            <Area label={t.sec_payment} value={p.payment} onChange={(v) => set("payment", v)} rows={3} />
            <Area label={t.sec_why} value={p.why} onChange={(v) => set("why", v)} rows={3} />
            <Area label={t.sec_terms} value={p.terms} onChange={(v) => set("terms", v)} rows={4} />
          </Section>
        </>
      }
    />
  );
}
