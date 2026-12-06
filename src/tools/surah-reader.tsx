"use client";
// Surah reader: any of the 114 surahs (or Ayat al-Kursi, the last ten surahs) in the Tanzil Uthmani
// Arabic text, unchanged, with the public-domain Pickthall translation of the meaning underneath on
// request, adjustable size, copy and a simple "times read" counter kept on this device.
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { BookOpen, ChevronLeft, ChevronRight, Info, Minus, Plus, RotateCcw } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, Segmented, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { num, pageLang } from "./_faith/format";
import { Attribution, loadScripture, type ScriptureDoc } from "./_faith/scripture";
import { useArabicFont } from "./_islamic-2/arabic-font";
import { QURAN_META } from "./_islamic-2/quran-meta";

type Sel = { id: string; suras: number[]; from?: number; to?: number };
const QUICK: Sel[] = [
  { id: "fatiha", suras: [1] },
  { id: "yaseen", suras: [36] },
  { id: "kahf", suras: [18] },
  { id: "mulk", suras: [67] },
  { id: "rahman", suras: [55] },
  { id: "waqiah", suras: [56] },
  { id: "kursi", suras: [2], from: 255, to: 255 },
  { id: "lastTen", suras: [105, 106, 107, 108, 109, 110, 111, 112, 113, 114] },
];
const SIZES = { sm: "text-2xl", md: "text-3xl", lg: "text-4xl", xl: "text-5xl" } as const;
type S = { size: keyof typeof SIZES; translation: boolean; numbers: boolean };
type Loaded = { sura: number; ar: ScriptureDoc; en: ScriptureDoc | null }[];

export default function SurahReader({ t, c }: ToolProps) {
  const lang = pageLang();
  const font = useArabicFont("quran");
  const [s, set, reset, changed] = useStoredSettings<S>("surah-reader", { size: "md", translation: true, numbers: true });
  const [sel, setSel] = useState<Sel>({ id: "36", suras: [36] });
  const [docs, setDocs] = useState<Loaded | null>(null);
  const [err, setErr] = useState("");
  const [count, setCount] = useState(0);
  const countKey = `nifkit:surah-reader:count:${sel.id}`;

  useEffect(() => {
    const q = new URLSearchParams(location.search).get("s");
    const quick = QUICK.find((x) => x.id === q);
    if (quick) setSel(quick);
    else if (q && +q >= 1 && +q <= 114) setSel({ id: String(+q), suras: [+q] });
  }, []);
  useEffect(() => {
    let alive = true;
    setDocs(null);
    setErr("");
    Promise.all(sel.suras.map(async (n) => ({ sura: n, ar: await loadScripture(`quran-uthmani/${n}`), en: s.translation ? await loadScripture(`quran-pickthall/${n}`) : null }))).then(
      (d) => alive && setDocs(d),
      (e: Error) => alive && setErr(e.message),
    );
    return () => {
      alive = false;
    };
  }, [sel, s.translation]);
  useEffect(() => {
    try {
      setCount(+(localStorage.getItem(countKey) ?? 0) || 0);
    } catch {
      setCount(0);
    }
  }, [countKey]);
  const bump = (d: number) => {
    const n = Math.max(0, count + d);
    setCount(n);
    try {
      localStorage.setItem(countKey, String(n));
    } catch {
      /* storage blocked */
    }
  };

  const meta = (n: number) => QURAN_META.sura[n - 1];
  const title = (n: number) => `${num(n, lang)}. ${meta(n)[2]} (${meta(n)[3]})`;
  const label = (x: Sel) => (QUICK.some((q) => q.id === x.id) ? t[`q_${x.id}`] : title(x.suras[0]));
  const verses = useMemo(
    () =>
      (docs ?? []).map((d) => {
        const ar = d.ar.sections[0]?.verses ?? [];
        const en = d.en?.sections[0]?.verses ?? [];
        return {
          sura: d.sura,
          rows: ar
            .map((v, i) => ({ n: +v.n, ar: v.text, en: en[i]?.text ?? "" }))
            .filter((v) => (sel.from === undefined ? true : v.n >= sel.from && v.n <= (sel.to ?? sel.from))),
        };
      }),
    [docs, sel],
  );
  const plain = verses
    .map((b) => [title(b.sura), ...b.rows.map((r) => `${r.ar} (${b.sura}:${r.n})${s.translation && r.en ? `\n${r.en}` : ""}`)].join("\n"))
    .join("\n\n");
  const attr = docs?.[0] ? `\n\n${docs[0].ar.edition}, ${docs[0].ar.license}, tanzil.net${s.translation ? `\n${t.translationOf}: Pickthall (1930), public domain` : ""}` : "";
  const single = sel.suras.length === 1 && sel.from === undefined ? sel.suras[0] : 0;
  const style = { "--ar": font } as CSSProperties;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start [&_[lang=ar]]:[font-family:var(--ar)]" style={style}>
      <div className="min-w-0 space-y-4">
        <div className="panel space-y-3">
          <Select
            label={t.surah}
            value={single ? String(single) : ""}
            onChange={(v) => setSel({ id: v, suras: [+v] })}
            placeholder={label(sel)}
            options={QURAN_META.sura.slice(0, 114).map((m, i) => ({ value: String(i + 1), label: title(i + 1), description: `${m[1]} · ${fmt(t.ayahs, { n: num(m[0], lang) })} · ${m[4] === "M" ? t.meccan : t.medinan}` }))}
          />
          <div className="flex flex-wrap gap-2" role="group" aria-label={t.quick}>
            {QUICK.map((q) => (
              <Button key={q.id} type="button" size="sm" variant={sel.id === q.id ? "primary" : "secondary"} onClick={() => setSel(q)}>
                {t[`q_${q.id}`]}
              </Button>
            ))}
          </div>
        </div>

        <section className="panel space-y-5" aria-label={label(sel)} aria-busy={!docs && !err}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">{label(sel)}</h2>
            <div className="flex items-center gap-2">
              {single > 0 && (
                <>
                  <Button type="button" size="sm" variant="ghost" aria-label={t.prev} disabled={single <= 1} onClick={() => setSel({ id: String(single - 1), suras: [single - 1] })}>
                    <ChevronLeft size={16} aria-hidden="true" className="rtl:rotate-180" />
                  </Button>
                  <Button type="button" size="sm" variant="ghost" aria-label={t.next} disabled={single >= 114} onClick={() => setSel({ id: String(single + 1), suras: [single + 1] })}>
                    <ChevronRight size={16} aria-hidden="true" className="rtl:rotate-180" />
                  </Button>
                </>
              )}
              {docs && <CopyButton text={plain + attr} c={c} />}
            </div>
          </div>
          {err && <p className="text-sm text-semantic-error">{fmt(t.loadError, { e: err })}</p>}
          {!docs && !err && <div className="h-64 skeleton rounded-xl" />}
          {verses.map((b) => (
            <div key={b.sura} className="space-y-4">
              {sel.suras.length > 1 && (
                <h3 className="border-b border-border pb-1 text-center text-sm font-medium text-text-secondary">
                  <span lang="ar" dir="rtl" className="text-xl">
                    {meta(b.sura)[1]}
                  </span>{" "}
                  · {title(b.sura)}
                </h3>
              )}
              {b.rows.map((r) => (
                <div key={r.n} className="space-y-1.5 border-b border-border pb-3 last:border-0">
                  <p lang="ar" dir="rtl" className={cn("text-start leading-[2.1] text-text-primary", SIZES[s.size])}>
                    {r.ar}
                    {s.numbers && (
                      <span className="ms-2 inline-grid h-7 min-w-7 place-items-center rounded-full border border-border px-1 align-middle text-xs text-text-tertiary">
                        {new Intl.NumberFormat("ar-EG").format(r.n)}
                      </span>
                    )}
                  </p>
                  {s.translation && r.en && (
                    <p lang="en" dir="ltr" className="text-sm leading-relaxed text-text-secondary">
                      {s.numbers && <span className="me-1 text-xs tabular-nums text-text-tertiary">{b.sura}:{r.n}</span>}
                      {r.en}
                    </p>
                  )}
                </div>
              ))}
            </div>
          ))}
          {docs?.[0] && (
            <div className="space-y-1 border-t border-border pt-3">
              <Attribution doc={docs[0].ar} label={t.source} />
              {docs[0].en && <Attribution doc={docs[0].en} label={t.source} translationLabel={t.translationOf} />}
            </div>
          )}
        </section>

        <section className="panel flex flex-wrap items-center justify-between gap-3" aria-label={t.counter}>
          <div>
            <p className="text-sm font-semibold text-text-primary">{t.counter}</p>
            <p className="text-xs text-text-tertiary">{fmt(t.counterHint, { name: label(sel) })}</p>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="ghost" aria-label={t.minus} onClick={() => bump(-1)}>
              <Minus size={15} aria-hidden="true" />
            </Button>
            <span className="min-w-10 text-center text-2xl font-semibold tabular-nums text-text-primary" aria-live="polite">
              {num(count, lang)}
            </span>
            <Button type="button" size="sm" variant="primary" className="gap-1.5" onClick={() => bump(1)}>
              <Plus size={15} aria-hidden="true" />
              {t.readOnce}
            </Button>
            <Button type="button" size="sm" variant="ghost" aria-label={t.resetCount} onClick={() => bump(-count)}>
              <RotateCcw size={15} aria-hidden="true" />
            </Button>
          </div>
        </section>
        <Note icon={<Info size={15} />}>{t.translationNote}</Note>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.display}>
          <Segmented
            label={t.size}
            value={s.size}
            onChange={(v) => set({ size: v })}
            options={(Object.keys(SIZES) as S["size"][]).map((k) => ({ value: k, label: t[`size_${k}`] }))}
          />
          <Toggle label={t.showTranslation} hint={t.showTranslationHint} v={s.translation} set={(v) => set({ translation: v })} />
          <Toggle label={t.showNumbers} v={s.numbers} set={(v) => set({ numbers: v })} />
        </Group>
        <Note icon={<BookOpen size={15} />}>{t.textNote}</Note>
      </SettingsPanel>
    </div>
  );
}
