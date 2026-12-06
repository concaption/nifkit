"use client";
// I Ching (易經): cast a hexagram with three coins or the yarrow-stalk odds (using the browser's secure random
// source), see the changing lines and the relating hexagram, and read the received Chinese text with James
// Legge's 1882 translation; or browse all 64. Offered for reflection; it makes no predictions.
import { useMemo, useState } from "react";
import { Info, Shuffle } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, Segmented, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { Attribution, useScripture, type ScriptureDoc } from "./_faith/scripture";
import { CJK_FONT, CJK_SERIF } from "./_east-asian/cycle";
import { cryptoWord, randInt } from "./_east-asian/folk";
import { KING_WEN, TRIGRAMS, castLine, hexGlyph, linesOf, reading, type LineValue, type Method } from "./_east-asian/iching";

const rand = (n: number) => randInt(n, cryptoWord);

function HexFigure({ lines, changing = [], size = "md" }: { lines: number[]; changing?: number[]; size?: "sm" | "md" }) {
  const w = size === "sm" ? "w-10" : "w-24";
  const h = size === "sm" ? "h-1" : "h-2.5";
  return (
    <div className={cn("flex flex-col-reverse gap-1", w)} aria-hidden="true">
      {lines.map((l, i) => (
        <div key={i} className="relative flex gap-[18%]">
          {l ? <span className={cn("flex-1 rounded-sm bg-text-primary", h)} /> : (
            <>
              <span className={cn("flex-1 rounded-sm bg-text-primary", h)} />
              <span className={cn("flex-1 rounded-sm bg-text-primary", h)} />
            </>
          )}
          {changing.includes(i + 1) && <span className="absolute -end-4 top-1/2 size-2 -translate-y-1/2 rounded-full bg-brand-primary" />}
        </div>
      ))}
    </div>
  );
}

function HexText({ n, zh, en, only, t }: { n: number; zh: ScriptureDoc | null; en: ScriptureDoc | null; only?: number[]; t: Record<string, string> }) {
  const zs = zh?.sections[n - 1];
  const es = en?.sections[n - 1];
  if (!zs) return <div className="h-40 skeleton rounded-xl" aria-busy="true" />;
  const rows = zs.verses.map((v, i) => ({ k: i, label: i === 0 ? t.judgement : v.n, zh: v.text, en: es?.verses[i]?.text ?? "" }));
  const shown = only ? rows.filter((r) => r.k === 0 || only.includes(r.k)) : rows;
  return (
    <div className="space-y-3">
      {shown.map((r) => (
        <div key={r.k} className={cn("rounded-lg p-2.5", r.k && only ? "bg-brand-primary-light" : "bg-surface-section")}>
          <p className="text-xs text-text-tertiary">
            <span lang="zh-Hant" style={{ fontFamily: CJK_FONT }}>
              {r.label}
            </span>
            {r.k > 0 && r.k <= 6 && <span className="ms-1">· {fmt(t.lineN, { n: r.k })}</span>}
          </p>
          <p lang="zh-Hant" className="text-lg leading-relaxed text-text-primary" style={{ fontFamily: CJK_SERIF }}>
            {r.zh}
          </p>
          {r.en && <p className="mt-1 text-sm leading-relaxed text-text-secondary">{r.en}</p>}
        </div>
      ))}
    </div>
  );
}

function Title({ n, zh, en, t }: { n: number; zh: ScriptureDoc | null; en: ScriptureDoc | null; t: Record<string, string> }) {
  const [lo, up] = KING_WEN[n - 1];
  return (
    <div className="flex items-center gap-4">
      <HexFigure lines={linesOf(n)} />
      <div>
        <p className="text-xs text-text-tertiary">{fmt(t.hexN, { n })}</p>
        <p className="text-2xl font-semibold text-text-primary">
          <span lang="zh-Hant" style={{ fontFamily: CJK_SERIF }}>
            {hexGlyph(n)} {zh?.sections[n - 1]?.title}
          </span>
        </p>
        {en && <p className="text-sm text-text-secondary">{en.sections[n - 1]?.title}</p>}
        <p className="text-xs text-text-tertiary">
          {fmt(t.trigrams, { lower: `${TRIGRAMS[lo].sym} ${TRIGRAMS[lo].zh} ${t[`tg_${TRIGRAMS[lo].key}`]}`, upper: `${TRIGRAMS[up].sym} ${TRIGRAMS[up].zh} ${t[`tg_${TRIGRAMS[up].key}`]}` })}
        </p>
      </div>
    </div>
  );
}

export default function IChing({ t, c }: ToolProps) {
  const zh = useScripture("i-ching/zh");
  const en = useScripture("i-ching/legge");
  const [view, setView] = useState<"cast" | "browse">("cast");
  const [method, setMethod] = useState<Method>("coins");
  const [values, setValues] = useState<LineValue[]>([]);
  const [pick, setPick] = useState(1);
  const r = values.length === 6 ? reading(values) : null;
  const options = useMemo(() => Array.from({ length: 64 }, (_, i) => ({ value: String(i + 1), label: `${i + 1}. ${hexGlyph(i + 1)} ${zh.doc?.sections[i]?.title ?? ""}`, description: en.doc?.sections[i]?.title })), [zh.doc, en.doc]);
  const toss = () => setValues((v) => (v.length >= 6 ? [castLine(method, rand)] : [...v, castLine(method, rand)]));
  const castAll = () => setValues(Array.from({ length: 6 }, () => castLine(method, rand)));
  const copy = r && zh.doc && en.doc ? [`${r.primary}. ${zh.doc.sections[r.primary - 1].title} / ${en.doc.sections[r.primary - 1].title}`, r.changing.length ? `${t.changingLines}: ${r.changing.join(", ")}` : t.noChanging, r.relating ? `${t.relating}: ${r.relating}. ${zh.doc.sections[r.relating - 1].title} / ${en.doc.sections[r.relating - 1].title}` : ""].filter(Boolean).join("\n") : "";
  if (zh.error || en.error) return <p className="panel text-sm text-semantic-error">{t.loadError}</p>;

  return (
    <div className="space-y-4">
      <Segmented value={view} onChange={setView} label={t.view} options={[{ value: "cast", label: t.viewCast }, { value: "browse", label: t.viewBrowse }]} />
      {view === "cast" ? (
        <>
          <section className="panel space-y-3" aria-label={t.cast}>
            <Segmented label={t.method} showLabel value={method} onChange={(m) => { setMethod(m); setValues([]); }} options={[{ value: "coins", label: t.coins }, { value: "yarrow", label: t.yarrow }]} />
            <p className="text-xs text-text-tertiary">{method === "coins" ? t.coinsHint : t.yarrowHint}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={toss}>
                <Shuffle size={16} className="me-1.5" />
                {values.length >= 6 || !values.length ? t.tossFirst : fmt(t.tossNext, { n: values.length + 1 })}
              </Button>
              <Button type="button" variant="secondary" onClick={castAll}>
                {t.castAll}
              </Button>
            </div>
            {values.length > 0 && (
              <ol className="flex flex-col-reverse gap-1 text-sm" aria-live="polite">
                {values.map((v, i) => (
                  <li key={i} className="flex items-center gap-3">
                    <span className="w-14 text-xs text-text-tertiary">{fmt(t.lineN, { n: i + 1 })}</span>
                    <HexFigure lines={[v === 7 || v === 9 ? 1 : 0]} size="sm" />
                    <span className="text-text-secondary">{t[`v${v}`]}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
          {r && (
            <section className="panel space-y-4" aria-live="polite">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <Title n={r.primary} zh={zh.doc} en={en.doc} t={t} />
                {copy && <CopyButton text={copy} c={c} />}
              </div>
              <p className="text-sm text-text-secondary">{r.changing.length ? fmt(t.changingAre, { lines: r.changing.join(", ") }) : t.noChanging}</p>
              <HexText n={r.primary} zh={zh.doc} en={en.doc} only={r.changing.length ? r.changing.concat(r.changing.length === 6 && (r.primary === 1 || r.primary === 2) ? [7] : []) : []} t={t} />
              {r.relating && (
                <div className="space-y-3 border-t border-border pt-4">
                  <p className="text-xs font-semibold text-text-tertiary">{t.relating}</p>
                  <Title n={r.relating} zh={zh.doc} en={en.doc} t={t} />
                  <HexText n={r.relating} zh={zh.doc} en={en.doc} only={[]} t={t} />
                </div>
              )}
            </section>
          )}
        </>
      ) : (
        <section className="panel space-y-4">
          <div className="max-w-md">
            <Select label={t.hexagram} value={String(pick)} onChange={(v) => setPick(Number(v))} options={options} searchable />
          </div>
          <div className="grid grid-cols-8 gap-1" dir="ltr">
            {Array.from({ length: 64 }, (_, i) => (
              <button key={i} type="button" onClick={() => setPick(i + 1)} title={`${i + 1}. ${zh.doc?.sections[i]?.title ?? ""}`} aria-label={fmt(t.hexN, { n: i + 1 })} aria-pressed={pick === i + 1} className={cn("rounded-md py-1 text-xl", pick === i + 1 ? "bg-brand-primary text-brand-on-primary" : "hover:bg-surface-section text-text-primary")} style={{ fontFamily: CJK_FONT }}>
                {hexGlyph(i + 1)}
              </button>
            ))}
          </div>
          <Title n={pick} zh={zh.doc} en={en.doc} t={t} />
          <HexText n={pick} zh={zh.doc} en={en.doc} t={t} />
        </section>
      )}
      {zh.doc && en.doc && (
        <div className="space-y-1">
          <Attribution doc={zh.doc} label={t.source} />
          <Attribution doc={en.doc} label={t.source} translationLabel={t.translation} />
        </div>
      )}
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
