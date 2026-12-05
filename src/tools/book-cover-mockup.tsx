"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Check, Field, MoreOptions, type ToolProps } from "./kit";
import { MockupShell } from "./_mockups/Shell";
import { Chips, Range, Swatches, useStage } from "./_mockups/ui";
import { bookAspect, bookSize, renderBook, type BookOpts, type BookView } from "./_mockups/book";

const SPINES = [
  { value: "#0f172a", key: "navy" },
  { value: "#111827", key: "black" },
  { value: "#7f1d1d", key: "red" },
  { value: "#14532d", key: "green" },
  { value: "#f5f5f4", key: "white" },
];

export default function BookCoverMockup({ t, c }: ToolProps) {
  const [view, setView] = useState<BookView>("spine");
  const [thick, setThick] = useState(90);
  const [spine, setSpine] = useState("#0f172a");
  const [spineText, setSpineText] = useState("");
  const [paper, setPaper] = useState("#f8f5ec");
  const [hinge, setHinge] = useState(true);
  const [st, stage] = useStage(t, { mode: "solid", c1: "#eef1f5", c2: "#eef1f5", pad: 12 });
  const o: BookOpts = { view, thick, spine, spineText, paper, hinge };
  return (
    <MockupShell
      t={t}
      c={c}
      suffix="book"
      slots={[{ label: t.coverImage, sample: "cover" }]}
      deps={[view, thick, spine, spineText, paper, hinge, st]}
      base={(imgs) => {
        const g = bookSize(bookAspect(imgs[0]!), o, st);
        return [g.W, g.H];
      }}
      render={(imgs, s) => renderBook(imgs[0]!, o, st, s)}
      controls={
        <>
          <Chips label={t.view} value={view} onChange={setView} options={[{ value: "spine", label: t.viewSpine }, { value: "pages", label: t.viewPages }, { value: "flat", label: t.viewFlat }]} />
          <Range label={t.thickness} value={thick} onChange={setThick} min={16} max={260} />
          <Swatches label={t.spineColor} value={spine} onChange={setSpine} colors={SPINES.map((x) => ({ value: x.value, label: t[x.key] }))} />
          <Field label={t.spineText} htmlFor="bk-spine" className="w-full">
            <Input id="bk-spine" value={spineText} onChange={(e) => setSpineText(e.target.value)} placeholder={t.spineTextPh} maxLength={80} />
          </Field>
          {stage}
          <MoreOptions c={c} className="w-full">
            <Chips label={t.paper} value={paper} onChange={setPaper} options={[{ value: "#f8f5ec", label: t.cream }, { value: "#ffffff", label: t.white }]} />
            <Check label={t.hinge} v={hinge} set={setHinge} />
          </MoreOptions>
        </>
      }
      below={<p className="text-xs text-text-tertiary">{t.bookHint}</p>}
    />
  );
}
