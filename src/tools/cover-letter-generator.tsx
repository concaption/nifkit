"use client";
import { DatePicker } from "@/components/ui/DatePicker";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { FileText, RotateCcw } from "@/components/icons";
import { CopyButton, ErrorText, download, type ToolProps } from "./kit";
import { DocShell, useDraft } from "./_business-2/DocShell";
import { AccentPicker, Area, PaperFont, Section, TemplatePicker } from "./_business-2/ui";
import { blankLetter, isLetter, letterDoc, letterDocx, letterText, writeBody, type Design, type Kind, type Letter } from "./_business-2/letter";

function Two({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-2">{children}</div>;
}

export default function CoverLetterGenerator({ t, c }: ToolProps) {
  const [l, setL] = useDraft<Letter>("toolkit.business2.cover-letter", () => blankLetter(t), isLetter);
  const set = <K extends keyof Letter>(k: K, v: Letter[K]) => setL((cur) => ({ ...cur, [k]: v }));
  const doc = useMemo(() => letterDoc(l, t), [l, t]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileBase = ((l.name.trim() || t.fileBase) + "-cover-letter").replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, "-").toLowerCase();

  const docx = async () => {
    setBusy(true);
    setErr(null);
    try {
      download(await letterDocx(l, t), `${fileBase}.docx`);
    } catch {
      setErr(c.error);
    }
    setBusy(false);
  };

  const signoffs = ["so_sincerely", "so_kind", "so_best", "so_respect", "so_thanks"].map((k) => ({ value: t[k], label: t[k] }));

  return (
    <DocShell
      t={t}
      c={c}
      doc={doc}
      fileBase={fileBase}
      title={`${t.coverLetter} - ${l.name}`}
      author={l.name}
      onSave={() => l}
      onLoad={(d) => (isLetter(d) ? (setL({ ...blankLetter(t), ...d }), true) : false)}
      onReset={() => setL(blankLetter(t))}
      extraActions={
        <>
          <Button variant="secondary" className="gap-1.5" isLoading={busy} onClick={docx}>
            <FileText size={15} aria-hidden="true" />
            {t.downloadDocx}
          </Button>
          <CopyButton text={letterText(l, t)} c={c} size="md" />
        </>
      }
      editor={
        <>
          <ErrorText msg={err} />
          <Section title={t.design} open>
            <TemplatePicker<Kind>
              label={t.letterType}
              value={l.kind}
              onChange={(v) => set("kind", v)}
              options={(["standard", "career", "graduate", "referral", "short"] as Kind[]).map((v) => ({ value: v, label: t["kind_" + v] }))}
            />
            <TemplatePicker<Design> label={t.layout} value={l.design} onChange={(v) => set("design", v)} options={(["formal", "modern", "minimal"] as Design[]).map((v) => ({ value: v, label: t["design_" + v] }))} />
            {l.design === "modern" && <AccentPicker label={t.accent} value={l.accent} onChange={(v) => set("accent", v)} />}
            <PaperFont t={t} paper={l.paper} font={l.font} setPaper={(v) => set("paper", v)} setFont={(v) => set("font", v)} />
          </Section>
          <Section title={t.aboutJob} open>
            <Two>
              <Input label={t.role} value={l.role} onChange={(e) => set("role", e.target.value)} dir="auto" />
              <Input label={t.company} value={l.company} onChange={(e) => set("company", e.target.value)} dir="auto" />
              <Input label={t.recipient} value={l.recipient} onChange={(e) => set("recipient", e.target.value)} placeholder={t.recipientPh} dir="auto" />
              <Input label={t.recipientTitle} value={l.recipientTitle} onChange={(e) => set("recipientTitle", e.target.value)} dir="auto" />
              <Input label={t.source} value={l.source} onChange={(e) => set("source", e.target.value)} placeholder={t.sourcePh} dir="auto" />
              <DatePicker label={t.date} value={l.date} onChange={(v) => set("date", v)} />
            </Two>
            <Area label={t.companyAddress} value={l.companyAddress} onChange={(v) => set("companyAddress", v)} rows={2} />
          </Section>
          <Section title={t.aboutYou} open>
            <Two>
              <Input label={t.fullName} value={l.name} onChange={(e) => set("name", e.target.value)} dir="auto" />
              <Input label={t.yourTitle} value={l.title} onChange={(e) => set("title", e.target.value)} dir="auto" />
              <Input label={t.email} type="email" value={l.email} onChange={(e) => set("email", e.target.value)} dir="ltr" />
              <Input label={t.phone} value={l.phone} onChange={(e) => set("phone", e.target.value)} dir="ltr" />
              <Input label={t.address} value={l.address} onChange={(e) => set("address", e.target.value)} dir="auto" />
              <Input label={t.link} value={l.link} onChange={(e) => set("link", e.target.value)} dir="ltr" />
            </Two>
          </Section>
          <Section title={t.content} open>
            <Two>
              <Input label={t.field} value={l.field} onChange={(e) => set("field", e.target.value)} placeholder={t.fieldPh} dir="auto" />
              <Input label={t.years} value={l.years} onChange={(e) => set("years", e.target.value)} dir="auto" />
              {l.kind === "career" && <Input label={t.prevField} value={l.prevField} onChange={(e) => set("prevField", e.target.value)} dir="auto" />}
              {l.kind === "graduate" && <Input label={t.degree} value={l.degree} onChange={(e) => set("degree", e.target.value)} placeholder={t.degreePh} dir="auto" />}
              {l.kind === "referral" && <Input label={t.referrer} value={l.referrer} onChange={(e) => set("referrer", e.target.value)} dir="auto" />}
              <Input label={t.availability} value={l.availability} onChange={(e) => set("availability", e.target.value)} placeholder={t.availabilityPh} dir="auto" />
            </Two>
            <Input label={t.skills} value={l.skills} onChange={(e) => set("skills", e.target.value)} placeholder={t.skillsPh} dir="auto" />
            <Area label={t.achievement} value={l.achievement} onChange={(v) => set("achievement", v)} rows={2} placeholder={t.achievementPh} />
            <Area label={t.why} value={l.why} onChange={(v) => set("why", v)} rows={2} placeholder={t.whyPh} />
            <Select label={t.signoff} value={l.signoff} onChange={(v) => set("signoff", v)} options={signoffs.some((s) => s.value === l.signoff) ? signoffs : [{ value: l.signoff, label: l.signoff }, ...signoffs]} />
          </Section>
          <Section title={t.letterText} open>
            <Area label={t.body} value={l.body ?? writeBody(l, t)} onChange={(v) => set("body", v)} rows={14} hint={l.body === null ? t.bodyAuto : t.bodyEdited} />
            {l.body !== null && (
              <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => set("body", null)}>
                <RotateCcw size={14} aria-hidden="true" />
                {t.regenerate}
              </Button>
            )}
          </Section>
        </>
      }
    />
  );
}
