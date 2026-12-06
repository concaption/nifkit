"use client";
// Tasbih counter: a free dhikr counter (33 / 99 / 100 / custom) with Arabic presets, plus the guided
// after-prayer tasbih (33 SubhanAllah, 33 Alhamdulillah, then 34 Allahu Akbar or 33 and the tahlil).
// Big tap target, Space / Enter to count, vibration, chime, wake lock and history (shared BeadCounter).
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Check, Minus, RotateCcw } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Segmented, type ToolProps } from "./kit";
import { BeadCounter, beadTx, type BeadPreset } from "./_faith/BeadCounter";
import { pageLang } from "./_faith/format";
import { useArabicFont } from "./_islamic-2/arabic-font";

const PHRASES: { id: string; text: string; translit: string; target: number }[] = [
  { id: "subhanallah", text: "سُبْحَانَ ٱللَّهِ", translit: "SubhanAllah", target: 33 },
  { id: "alhamdulillah", text: "ٱلْحَمْدُ لِلَّهِ", translit: "Alhamdulillah", target: 33 },
  { id: "allahuakbar", text: "ٱللَّهُ أَكْبَرُ", translit: "Allahu akbar", target: 34 },
  { id: "tahlil", text: "لَا إِلَٰهَ إِلَّا ٱللَّهُ", translit: "La ilaha illallah", target: 100 },
  { id: "istighfar", text: "أَسْتَغْفِرُ ٱللَّهَ", translit: "Astaghfirullah", target: 100 },
  { id: "subhanallahiwabihamdihi", text: "سُبْحَانَ ٱللَّهِ وَبِحَمْدِهِ", translit: "SubhanAllahi wa bihamdihi", target: 100 },
  { id: "hawqala", text: "لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِٱللَّهِ", translit: "La hawla wa la quwwata illa billah", target: 33 },
  { id: "salawat", text: "ٱللَّهُمَّ صَلِّ عَلَىٰ مُحَمَّدٍ", translit: "Allahumma salli 'ala Muhammad", target: 100 },
];
const TAHLIL_FULL = "لَا إِلَٰهَ إِلَّا ٱللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ ٱلْمُلْكُ وَلَهُ ٱلْحَمْدُ وَهُوَ عَلَىٰ كُلِّ شَيْءٍ قَدِيرٌ";

type Step = { id: string; text: string; translit: string; gloss: string; target: number };

export default function TasbihCounter({ t }: ToolProps) {
  const lang = pageLang();
  const font = useArabicFont("naskh");
  const [mode, setMode] = useState<"free" | "salah">("free");
  useEffect(() => {
    try {
      const m = localStorage.getItem("nifkit:tasbih:mode");
      if (m === "free" || m === "salah") setMode(m);
    } catch {
      /* storage blocked */
    }
  }, []);
  const pick = (m: "free" | "salah") => {
    setMode(m);
    try {
      localStorage.setItem("nifkit:tasbih:mode", m);
    } catch {
      /* storage blocked */
    }
  };
  const presets: BeadPreset[] = useMemo(
    () => [
      ...PHRASES.map((p) => ({ id: p.id, label: t[`p_${p.id}`], text: p.text, translit: p.translit, gloss: t[`g_${p.id}`], target: p.target, lang: "ar", dir: "rtl" as const })),
      { id: "custom", label: t.p_custom, target: 100 },
    ],
    [t],
  );
  const style = { "--ar": font } as CSSProperties;
  return (
    <div className="mx-auto max-w-xl space-y-4 [&_[lang=ar]]:[font-family:var(--ar)] [&_[lang=ar]]:leading-[1.9]" style={style}>
      <div className="flex justify-center">
        <Segmented
          label={t.mode}
          value={mode}
          onChange={pick}
          options={[
            { value: "free", label: t.modeFree },
            { value: "salah", label: t.modeSalah },
          ]}
        />
      </div>
      {mode === "free" ? <BeadCounter storageKey="tasbih" presets={presets} tx={beadTx(t)} lang={lang} targets={[33, 99, 100, 1000]} /> : <AfterSalah t={t} lang={lang} />}
      <p className="text-center text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}

function AfterSalah({ t, lang }: { t: Record<string, string>; lang: string }) {
  const [variant, setVariant] = useState<"34" | "tahlil">("34");
  const steps: Step[] = useMemo(() => {
    const base = PHRASES.slice(0, 3).map((p) => ({ id: p.id, text: p.text, translit: p.translit, gloss: t[`g_${p.id}`], target: 33 }));
    return variant === "34"
      ? [base[0], base[1], { ...base[2], target: 34 }]
      : [...base, { id: "tahlilFull", text: TAHLIL_FULL, translit: "La ilaha illallahu wahdahu la sharika lah, lahul-mulku wa lahul-hamdu wa huwa 'ala kulli shay'in qadir", gloss: t.g_tahlilFull, target: 1 }];
  }, [variant, t]);
  const [i, setI] = useState(0);
  const [n, setN] = useState(0);
  const [done, setDone] = useState(false);
  const hist = useRef<{ i: number; n: number; done: boolean }[]>([]);
  const nf = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  const total = steps.reduce((a, s) => a + s.target, 0);
  const counted = steps.slice(0, i).reduce((a, s) => a + s.target, 0) + n;

  const tap = useCallback(() => {
    if (done) return;
    hist.current.push({ i, n, done });
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(n + 1 >= steps[i].target ? [40, 40, 80] : 10);
    if (n + 1 >= steps[i].target) {
      if (i + 1 >= steps.length) {
        setN(n + 1);
        setDone(true);
      } else {
        setI(i + 1);
        setN(0);
      }
    } else setN(n + 1);
  }, [done, i, n, steps]);
  const undo = () => {
    const p = hist.current.pop();
    if (p) (setI(p.i), setN(p.n), setDone(p.done));
  };
  const reset = () => {
    hist.current = [];
    setI(0);
    setN(0);
    setDone(false);
  };
  useEffect(reset, [variant]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.repeat || el?.closest("input, textarea, select, button, [role=combobox], [role=listbox]")) return;
      if (e.key === " " || e.key === "Enter" || e.key === "ArrowUp") {
        e.preventDefault();
        tap();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tap]);

  const s = steps[i];
  return (
    <div className="space-y-4">
      <div className="panel">
        <Select
          label={t.sequence}
          value={variant}
          onChange={(v) => setVariant(v as "34" | "tahlil")}
          options={[
            { value: "34", label: t.seq34 },
            { value: "tahlil", label: t.seqTahlil },
          ]}
          searchable={false}
        />
      </div>
      <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }} aria-label={t.sequence}>
        {steps.map((x, k) => (
          <li key={x.id} className={cn("rounded-xl border p-2 text-center text-xs", k === i && !done ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border text-text-secondary")}>
            <span className="flex items-center justify-center gap-1 font-medium">
              {(k < i || done) && <Check size={13} aria-hidden="true" className="text-semantic-success" />}
              {x.translit.split(" ").slice(0, 2).join(" ")}
            </span>
            <span className="tabular-nums">{nf.format(k < i || done ? x.target : k === i ? n : 0)} / {nf.format(x.target)}</span>
          </li>
        ))}
      </ol>
      <div className="panel space-y-1 text-center">
        <p lang="ar" dir="rtl" className="text-2xl text-text-primary sm:text-3xl">
          {s.text}
        </p>
        <p className="text-sm italic text-text-secondary">{s.translit}</p>
        <p className="text-sm text-text-tertiary">{s.gloss}</p>
      </div>
      <div className="flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={tap}
          aria-label={`${s.translit}: ${n} / ${s.target}. ${t.beadTapHint}`}
          className={cn("relative grid aspect-square w-full max-w-[16rem] touch-manipulation select-none place-items-center rounded-full border border-border bg-surface-card shadow-card transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-primary/40", done && "ring-4 ring-semantic-success/50")}
        >
          <span className="flex flex-col items-center">
            <span className="text-6xl font-semibold tabular-nums text-text-primary" aria-live="polite">
              {nf.format(n)}
            </span>
            <span className="text-sm text-text-tertiary">/ {nf.format(s.target)}</span>
          </span>
        </button>
        <p className="text-xs text-text-tertiary" aria-live="polite">
          {done ? t.seqDone : t.beadTapHint}
        </p>
        <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-surface-section" aria-hidden="true">
          <div className="h-full bg-brand-primary transition-[width]" style={{ width: `${(Math.min(counted, total) / total) * 100}%` }} />
        </div>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={undo}>
            <Minus size={15} aria-hidden="true" />
            {t.beadUndo}
          </Button>
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={reset}>
            <RotateCcw size={15} aria-hidden="true" />
            {t.beadReset}
          </Button>
        </div>
      </div>
    </div>
  );
}
