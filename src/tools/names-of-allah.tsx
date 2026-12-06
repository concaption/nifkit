"use client";
// The 99 Names of Allah (Asma ul Husna): Arabic with full vowel marks, transliteration and a short
// meaning, a search, and a flashcard mode that remembers which names you know (on this device).
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Check, Info, RotateCcw, Shuffle } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, Segmented, fmt, type ToolProps, EmptyState } from "./kit";
import { Note } from "./_pdf-3/ui";
import { num, pageLang } from "./_faith/format";
import { useArabicFont } from "./_islamic-2/arabic-font";
import { NAMES } from "./_islamic-2/names";

const KEY = "nifkit:names-of-allah:known";

export default function NamesOfAllah({ t, c }: ToolProps) {
  const lang = pageLang();
  const font = useArabicFont("naskh");
  const [mode, setMode] = useState<"list" | "cards">("list");
  const [q, setQ] = useState("");
  const [known, setKnown] = useState<Set<number>>(new Set());
  useEffect(() => {
    try {
      setKnown(new Set(JSON.parse(localStorage.getItem(KEY) ?? "[]") as number[]));
    } catch {
      /* storage blocked */
    }
  }, []);
  const saveKnown = (s: Set<number>) => {
    setKnown(new Set(s));
    try {
      localStorage.setItem(KEY, JSON.stringify([...s]));
    } catch {
      /* storage blocked */
    }
  };
  const all = useMemo(() => NAMES.map(([ar, tr], i) => ({ i, ar, tr, meaning: t[`n${i + 1}`] ?? "" })), [t]);
  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ'’ً-ْٰ-]/g, "");
  const shown = q.trim() ? all.filter((n) => norm(`${n.tr} ${n.meaning} ${n.ar} ${n.i + 1}`).includes(norm(q.trim()))) : all;
  const style = { "--ar": font } as CSSProperties;
  const plain = all.map((n) => `${n.i + 1}. ${n.ar} - ${n.tr} - ${n.meaning}`).join("\n");

  return (
    <div className="space-y-4 [&_[lang=ar]]:[font-family:var(--ar)]" style={style}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label={t.mode}
          value={mode}
          onChange={setMode}
          options={[
            { value: "list", label: t.modeList },
            { value: "cards", label: t.modeCards },
          ]}
        />
        <p className="text-sm text-text-secondary">{fmt(t.progress, { n: num(known.size, lang), total: num(99, lang) })}</p>
      </div>
      {mode === "list" ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1">
              <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} />
            </div>
            <CopyButton text={plain} c={c} label={t.copyAll} />
          </div>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((n) => (
              <li key={n.i} className={cn("panel flex items-start gap-3", known.has(n.i) && "border-semantic-success/50")}>
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-surface-section text-xs tabular-nums text-text-secondary">{num(n.i + 1, lang)}</span>
                <div className="min-w-0 flex-1">
                  <p lang="ar" dir="rtl" className="text-end text-3xl leading-[1.8] text-text-primary">
                    {n.ar}
                  </p>
                  <p className="font-medium text-text-primary">{n.tr}</p>
                  <p className="text-sm text-text-secondary">{n.meaning}</p>
                </div>
                <button
                  type="button"
                  aria-pressed={known.has(n.i)}
                  aria-label={fmt(t.markKnown, { name: n.tr })}
                  title={t.known}
                  onClick={() => {
                    const s = new Set(known);
                    if (s.has(n.i)) s.delete(n.i);
                    else s.add(n.i);
                    saveKnown(s);
                  }}
                  className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary", known.has(n.i) ? "border-semantic-success bg-semantic-success text-semantic-success-foreground" : "border-border text-text-tertiary hover:border-border-hover")}
                >
                  <Check size={15} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ol>
          {!shown.length && <EmptyState compact title={t.noMatch} />}
        </>
      ) : (
        <Cards t={t} lang={lang} all={all} known={known} saveKnown={saveKnown} />
      )}
      <Note icon={<Info size={15} />}>{t.listNote}</Note>
    </div>
  );
}

type Name = { i: number; ar: string; tr: string; meaning: string };

function Cards({ t, lang, all, known, saveKnown }: { t: Record<string, string>; lang: string; all: Name[]; known: Set<number>; saveKnown: (s: Set<number>) => void }) {
  const [dir, setDir] = useState<"ar" | "meaning">("ar");
  const [which, setWhich] = useState<"todo" | "all">("todo");
  const [order, setOrder] = useState<number[]>(() => all.map((n) => n.i));
  const [pos, setPos] = useState(0);
  const [flip, setFlip] = useState(false);
  const deck = order.filter((i) => which === "all" || !known.has(i));
  const cur = all[deck[Math.min(pos, deck.length - 1)] ?? 0];
  const next = (k: boolean | null) => {
    if (k !== null && cur) {
      const s = new Set(known);
      if (k) s.add(cur.i);
      else s.delete(cur.i);
      saveKnown(s);
    }
    setFlip(false);
    setPos((p) => (k && which === "todo" ? p : p + 1) % Math.max(1, deck.length - (k && which === "todo" ? 1 : 0)));
  };
  const shuffle = () => {
    const a = all.map((n) => n.i);
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    setOrder(a);
    setPos(0);
    setFlip(false);
  };
  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div className="panel grid gap-3 sm:grid-cols-2">
        <Select
          label={t.cardFront}
          value={dir}
          onChange={(v) => (setDir(v as "ar" | "meaning"), setFlip(false))}
          options={[
            { value: "ar", label: t.frontArabic },
            { value: "meaning", label: t.frontMeaning },
          ]}
          searchable={false}
        />
        <Select
          label={t.deck}
          value={which}
          onChange={(v) => (setWhich(v as "todo" | "all"), setPos(0), setFlip(false))}
          options={[
            { value: "todo", label: t.deckTodo },
            { value: "all", label: t.deckAll },
          ]}
          searchable={false}
        />
      </div>
      {!deck.length || !cur ? (
        <div className="panel space-y-3 text-center">
          <p className="text-lg font-semibold text-text-primary">{t.allKnown}</p>
          <Button type="button" variant="secondary" className="gap-1.5" onClick={() => saveKnown(new Set())}>
            <RotateCcw size={15} aria-hidden="true" />
            {t.resetProgress}
          </Button>
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={() => setFlip(!flip)}
            aria-live="polite"
            className="panel flex min-h-64 w-full flex-col items-center justify-center gap-2 text-center transition-colors hover:border-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
          >
            <span className="text-xs tabular-nums text-text-tertiary">{fmt(t.cardOf, { n: num(Math.min(pos, deck.length - 1) + 1, lang), total: num(deck.length, lang) })}</span>
            {(dir === "ar" || flip) && (
              <span lang="ar" dir="rtl" className="text-5xl leading-[1.8] text-text-primary">
                {cur.ar}
              </span>
            )}
            {(dir === "meaning" || flip) && <span className="text-lg text-text-primary">{cur.meaning}</span>}
            {flip && <span className="font-medium text-text-secondary">{fmt(t.numbered, { n: num(cur.i + 1, lang), name: cur.tr })}</span>}
            {!flip && <span className="text-xs text-text-tertiary">{t.tapToFlip}</span>}
          </button>
          <div className="flex flex-wrap justify-center gap-2">
            <Button type="button" variant="secondary" onClick={() => next(false)}>
              {t.again}
            </Button>
            <Button type="button" variant="primary" className="gap-1.5" onClick={() => next(true)}>
              <Check size={15} aria-hidden="true" />
              {t.iKnowIt}
            </Button>
            <Button type="button" variant="ghost" className="gap-1.5" onClick={shuffle}>
              <Shuffle size={15} aria-hidden="true" />
              {t.shuffle}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
