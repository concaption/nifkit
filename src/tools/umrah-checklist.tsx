"use client";
// Umrah checklist: the rites in order (ihram, tawaf, two rak'ahs, Zamzam, sa'i, cutting the hair) with
// tap counters for the seven circuits of tawaf and the seven laps of sa'i, plus a packing list with your
// own items. Saved in this browser and printable.
import { useEffect, useState, type CSSProperties } from "react";
import { Check, Info, Minus, Plus, Print, RotateCcw, Trash } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Tabs } from "@/components/ui/Tabs";
import { cn } from "@/lib/utils";
import { fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { num, pageLang, printHtml } from "./_faith/format";
import { useArabicFont } from "./_islamic-2/arabic-font";

const RITES = ["miqat", "ihram", "talbiyah", "arrive", "tawaf", "rakah", "zamzam", "sai", "hair", "done"] as const;
const PACK = ["passport", "visa", "tickets", "ihram", "belt", "sandals", "unscented", "toiletries", "meds", "bag", "bottle", "charger", "cash", "duas", "mat", "towel", "clothes", "umbrella"] as const;
const TALBIYAH = "لَبَّيْكَ ٱللَّٰهُمَّ لَبَّيْكَ، لَبَّيْكَ لَا شَرِيكَ لَكَ لَبَّيْكَ، إِنَّ ٱلْحَمْدَ وَٱلنِّعْمَةَ لَكَ وَٱلْمُلْكَ، لَا شَرِيكَ لَكَ";
const KEY = "nifkit:umrah-checklist";
type State = { rites: string[]; tawaf: number; sai: number; pack: string[]; custom: string[] };
const EMPTY: State = { rites: [], tawaf: 0, sai: 0, pack: [], custom: [] };

export default function UmrahChecklist({ t }: ToolProps) {
  const lang = pageLang();
  const font = useArabicFont("naskh");
  const [tab, setTab] = useState("rites");
  const [st, setSt] = useState<State>(EMPTY);
  const [item, setItem] = useState("");
  useEffect(() => {
    try {
      const v = localStorage.getItem(KEY);
      if (v) setSt({ ...EMPTY, ...(JSON.parse(v) as State) });
    } catch {
      /* storage blocked */
    }
  }, []);
  const save = (p: Partial<State>) => {
    const n = { ...st, ...p };
    setSt(n);
    try {
      localStorage.setItem(KEY, JSON.stringify(n));
    } catch {
      /* storage blocked */
    }
  };
  const toggle = (list: "rites" | "pack", id: string) => save({ [list]: st[list].includes(id) ? st[list].filter((x) => x !== id) : [...st[list], id] });
  const style = { "--ar": font } as CSSProperties;
  const print = () => {
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    const li = (s: string) => `<li>&#9744; ${esc(s)}</li>`;
    printHtml(
      `<!doctype html><meta charset="utf-8"><title>${esc(t.printTitle)}</title><body style="font-family:system-ui,sans-serif;max-width:40rem;margin:2rem auto;line-height:1.6" dir="${lang === "ar" || lang === "ur" || lang === "fa" ? "rtl" : "ltr"}"><h1>${esc(t.printTitle)}</h1><h2>${esc(t.tabRites)}</h2><ol style="list-style:none;padding:0">${RITES.map((r) => li(`${t[`r_${r}`]}: ${t[`r_${r}Hint`]}`)).join("")}</ol><h2>${esc(t.tabPack)}</h2><ul style="list-style:none;padding:0;columns:2">${[...PACK.map((p) => t[`p_${p}`]), ...st.custom].map(li).join("")}</ul></body>`,
    );
  };

  const counter = (k: "tawaf" | "sai") => {
    const n = st[k];
    const lap = Math.min(n + 1, 7);
    const sub = k === "sai" ? (n >= 7 ? t.saiDone : fmt(lap % 2 ? t.saiOdd : t.saiEven, { n: num(lap, lang) })) : n >= 7 ? t.tawafDone : fmt(t.tawafRound, { n: num(lap, lang) });
    return (
      <div className="subpanel mt-3 flex flex-col items-center gap-2">
        <div className="flex gap-1.5" aria-hidden="true">
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i} className={cn("h-3 w-3 rounded-full border", i < n ? "border-brand-primary bg-brand-primary" : "border-border")} />
          ))}
        </div>
        <p className="text-sm text-text-secondary" aria-live="polite">
          {sub}
        </p>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="ghost" aria-label={t.minusOne} disabled={!n} onClick={() => save({ [k]: n - 1 })}>
            <Minus size={15} aria-hidden="true" />
          </Button>
          <Button type="button" size="sm" variant="primary" className="gap-1.5" disabled={n >= 7} onClick={() => save({ [k]: n + 1, ...(n + 1 >= 7 && !st.rites.includes(k) ? { rites: [...st.rites, k] } : {}) })}>
            <Plus size={15} aria-hidden="true" />
            {k === "tawaf" ? t.roundDone : t.lapDone}
          </Button>
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4 [&_[lang=ar]]:[font-family:var(--ar)]" style={style}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs
          tabs={[
            { id: "rites", label: t.tabRites },
            { id: "pack", label: t.tabPack },
          ]}
          activeTab={tab}
          onChange={setTab}
        />
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={print}>
            <Print size={15} aria-hidden="true" />
            {t.print}
          </Button>
          <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => save(tab === "rites" ? { rites: [], tawaf: 0, sai: 0 } : { pack: [] })}>
            <RotateCcw size={15} aria-hidden="true" />
            {t.reset}
          </Button>
        </div>
      </div>
      {tab === "rites" ? (
        <ol className="space-y-2">
          {RITES.map((r, i) => {
            const on = st.rites.includes(r);
            return (
              <li key={r} className={cn("panel", on && "border-semantic-success/50")}>
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    aria-pressed={on}
                    aria-label={fmt(t.markDone, { step: t[`r_${r}`] })}
                    onClick={() => toggle("rites", r)}
                    className={cn("mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full border text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary", on ? "border-semantic-success bg-semantic-success text-semantic-success-foreground" : "border-border text-text-tertiary hover:border-border-hover")}
                  >
                    {on ? <Check size={14} aria-hidden="true" /> : num(i + 1, lang)}
                  </button>
                  <div className={cn("min-w-0 flex-1", on && "opacity-70")}>
                    <p className="font-medium text-text-primary">{t[`r_${r}`]}</p>
                    <p className="text-sm text-text-secondary">{t[`r_${r}Hint`]}</p>
                    {r === "talbiyah" && (
                      <div className="mt-2 space-y-1">
                        <p lang="ar" dir="rtl" className="text-xl leading-[2] text-text-primary">
                          {TALBIYAH}
                        </p>
                        <p className="text-sm italic text-text-secondary">Labbayk Allahumma labbayk, labbayka la sharika laka labbayk, innal-hamda wan-ni'mata laka wal-mulk, la sharika lak.</p>
                        <p className="text-xs text-text-tertiary">{t.talbiyahMeaning}</p>
                      </div>
                    )}
                    {r === "tawaf" && counter("tawaf")}
                    {r === "sai" && counter("sai")}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <section className="panel space-y-3" aria-label={t.tabPack}>
          <p className="text-sm text-text-secondary">{fmt(t.packed, { n: num(st.pack.length, lang), total: num(PACK.length + st.custom.length, lang) })}</p>
          <ul className="grid gap-1 sm:grid-cols-2">
            {[...PACK.map((p) => ({ id: p, label: t[`p_${p}`], custom: false })), ...st.custom.map((c) => ({ id: `c:${c}`, label: c, custom: true }))].map((x) => {
              const on = st.pack.includes(x.id);
              return (
                <li key={x.id} className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle("pack", x.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm hover:bg-surface-section focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                  >
                    <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-sm border", on ? "border-semantic-success bg-semantic-success text-semantic-success-foreground" : "border-border")}>{on && <Check size={12} aria-hidden="true" />}</span>
                    <span className={cn("truncate text-text-primary", on && "text-text-tertiary line-through")}>{x.label}</span>
                  </button>
                  {x.custom && (
                    <Button type="button" size="sm" variant="ghost" aria-label={fmt(t.remove, { item: x.label })} onClick={() => save({ custom: st.custom.filter((c) => `c:${c}` !== x.id), pack: st.pack.filter((p) => p !== x.id) })}>
                      <Trash size={14} aria-hidden="true" />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
          <form
            className="flex items-end gap-2 border-t border-border pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              const v = item.trim();
              if (v && !st.custom.includes(v)) save({ custom: [...st.custom, v] });
              setItem("");
            }}
          >
            <div className="min-w-0 flex-1">
              <Input label={t.addItem} value={item} maxLength={60} onChange={(e) => setItem(e.target.value)} />
            </div>
            <Button type="submit" variant="secondary" disabled={!item.trim()}>
              {t.add}
            </Button>
          </form>
        </section>
      )}
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
