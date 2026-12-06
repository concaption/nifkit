"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Controls, DataTable, Panel, Segmented, fmt, type ToolProps } from "./kit";
import { cps, normalizationChanges, type NormForm } from "./_text-3/logic";
import { TwoPane } from "./_text-3/ui";
import { MiniStats } from "./_text/MiniStats";

// Mixed sample: a decomposed é (e + U+0301), the "fi" ligature, full-width letters, superscript two, a circled digit and a Hangul syllable.
const SAMPLE = "Cafe\u0301 vs Café, ﬁle, ＦＵＬＬ ｗｉｄｔｈ, x² ①, Ångström, 한국어";
const FORMS: NormForm[] = ["NFC", "NFD", "NFKC", "NFKD"];

export default function UnicodeNormalizer({ t, c }: ToolProps) {
  const [s, setS] = useState(SAMPLE);
  const [form, setForm] = useState<NormForm>("NFC");
  const text = useDeferredValue(s);
  const r = useMemo(() => {
    const out = text.normalize(form);
    const lens = Object.fromEntries(FORMS.map((f) => [f, Array.from(text.normalize(f)).length])) as Record<NormForm, number>;
    return { out, inCp: Array.from(text).length, outCp: Array.from(out).length, changes: normalizationChanges(text.slice(0, 100_000), form), lens, same: out === text };
  }, [text, form]);
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.form} showLabel value={form} onChange={setForm} options={FORMS.map((f) => ({ value: f, label: f }))} />
        <p className="max-w-md text-sm text-text-secondary">{t[`about${form}`]}</p>
      </Controls>
      <MiniStats
        items={[
          [t.inCp, r.inCp.toLocaleString()],
          [t.outCp, r.outCp.toLocaleString()],
          [t.changed, r.changes.reduce((a, x) => a + x.count, 0).toLocaleString()],
          [t.status, r.same ? t.alreadyNormal : t.differs],
        ]}
      />
      <TwoPane value={s} set={setS} output={r.out} c={c} openLabel={t.openFile} example={SAMPLE} exampleLabel={t.example} outName={`normalized-${form.toLowerCase()}.txt`} />
      <Panel className="min-w-0">
        <h2 className="text-sm font-medium text-text-primary">{fmt(t.diffTitle, { form })}</h2>
        {r.changes.length ? (
          <DataTable
            framed={false}
            dense
            maxHeight="24rem"
            className="mt-2"
            rows={r.changes.slice(0, 500)}
            columns={[
              {
                key: "from",
                header: t.before,
                render: (x) => (
                  <>
                    <span className="text-base text-text-primary">{x.from}</span>
                    <span dir="ltr" className="block font-mono text-xs text-text-tertiary">{cps(x.from)}</span>
                  </>
                ),
              },
              {
                key: "to",
                header: t.after,
                render: (x) => (
                  <>
                    <span className="text-base text-text-primary">{x.to}</span>
                    <span dir="ltr" className="block font-mono text-xs text-text-tertiary">{cps(x.to)}</span>
                  </>
                ),
              },
              { key: "count", header: t.times, numeric: true, className: "text-text-secondary", render: (x) => x.count },
            ]}
          />
        ) : (
          <p className="mt-2 text-sm text-text-tertiary">{t.noChanges}</p>
        )}
      </Panel>
      <Panel className="min-w-0">
        <h2 className="text-sm font-medium text-text-primary">{t.compareTitle}</h2>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {FORMS.map((f) => (
            <div key={f} className="rounded-xl border border-border p-2.5">
              <div className="text-xs text-text-secondary">{f}</div>
              <div className="text-lg font-semibold tabular-nums text-text-primary">{r.lens[f].toLocaleString()}</div>
              <div className="text-xs text-text-tertiary">{t.codePoints}</div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
