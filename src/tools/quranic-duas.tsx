"use client";
// Duas from the Quran (the "Rabbana" supplications and others), grouped by theme, in the Tanzil Uthmani
// Arabic with Pickthall's public-domain English. Copy any dua or save it as a square image to share.
import { useMemo, useState, type CSSProperties } from "react";
import { Image as ImageIcon, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import { cn } from "@/lib/utils";
import { CopyButton, download, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { num, pageLang } from "./_faith/format";
import { Attribution, useScripture, verseImage } from "./_faith/scripture";
import { useArabicFont } from "./_islamic-2/arabic-font";
import { DUA_THEME, DUA_THEMES, type DuaTheme } from "./_islamic-2/duas";
import { QURAN_META } from "./_islamic-2/quran-meta";

export default function QuranicDuas({ t, c }: ToolProps) {
  const lang = pageLang();
  const font = useArabicFont("quran");
  const ar = useScripture("quran-duas/ar");
  const en = useScripture("quran-duas/pickthall");
  const [theme, setTheme] = useState<DuaTheme | "all">("all");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const list = useMemo(() => {
    if (!ar.doc || !en.doc) return [];
    return ar.doc.sections.map((sec, i) => {
      const [s, a, b] = sec.id.split("-").map(Number);
      const ref = `${s}:${a}${b ? `-${b}` : ""}`;
      return { id: sec.id, ref, sura: s, theme: DUA_THEME[sec.id], ar: sec.verses.map((v) => v.text).join(" ۝ "), en: (en.doc!.sections[i]?.verses ?? []).map((v) => v.text).join(" ") };
    });
  }, [ar.doc, en.doc]);
  const shown = list.filter((d) => (theme === "all" || d.theme === theme) && (!q.trim() || `${d.en} ${d.ref} ${QURAN_META.sura[d.sura - 1][2]}`.toLowerCase().includes(q.trim().toLowerCase())));
  const refLabel = (d: (typeof list)[number]) => `${QURAN_META.sura[d.sura - 1][2]} ${d.ref}`;
  const credit = "Quran text: Tanzil.net (CC BY 3.0) · Translation: Pickthall (1930, public domain)";
  const style = { "--ar": font } as CSSProperties;
  const counts = useMemo(() => Object.fromEntries(DUA_THEMES.map((th) => [th, list.filter((d) => d.theme === th).length])), [list]);

  const image = async (d: (typeof list)[number]) => {
    setBusy(d.id);
    try {
      await document.fonts.ready;
      const blob = await verseImage({ text: `${d.ar}\n\n${d.en}`, ref: refLabel(d), attribution: credit, dir: "rtl", lang: "ar", font });
      download(blob, `dua-${d.id}.png`, "image/png");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="space-y-4 [&_[lang=ar]]:[font-family:var(--ar)]" style={style}>
      <div className="panel space-y-3">
        <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t.themes}>
          <Button type="button" size="sm" variant={theme === "all" ? "primary" : "secondary"} aria-pressed={theme === "all"} onClick={() => setTheme("all")}>
            {fmt(t.all, { n: num(list.length, lang) })}
          </Button>
          {DUA_THEMES.filter((th) => counts[th]).map((th) => (
            <Button key={th} type="button" size="sm" variant={theme === th ? "primary" : "secondary"} aria-pressed={theme === th} onClick={() => setTheme(th)}>
              {t[`th_${th}`]} <span className="ms-1 tabular-nums opacity-70">{num(counts[th], lang)}</span>
            </Button>
          ))}
        </div>
      </div>
      {(ar.error || en.error) && <p className="panel text-sm text-semantic-error">{fmt(t.loadError, { e: ar.error || en.error })}</p>}
      {(ar.loading || en.loading) && <div className="panel h-64 skeleton" aria-busy="true" />}
      <ol className="space-y-3">
        {shown.map((d) => (
          <li key={d.id} className="panel space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-text-tertiary">
                {refLabel(d)} · <span className="text-brand-primary">{t[`th_${d.theme}`]}</span>
              </p>
              <div className="flex gap-1.5">
                <CopyButton text={`${d.ar}\n\n${d.en}\n\n${refLabel(d)}\n${credit}`} c={c} />
                <Button type="button" size="sm" variant="ghost" className="gap-1.5" disabled={busy === d.id} onClick={() => image(d)}>
                  <ImageIcon size={15} aria-hidden="true" />
                  {t.image}
                </Button>
              </div>
            </div>
            <p lang="ar" dir="rtl" className={cn("text-start text-2xl leading-[2.1] text-text-primary sm:text-3xl")}>
              {d.ar}
            </p>
            <p lang="en" dir="ltr" className="text-sm leading-relaxed text-text-secondary">
              {d.en}
            </p>
          </li>
        ))}
      </ol>
      {!!list.length && !shown.length && <p className="panel text-sm text-text-tertiary">{t.noMatch}</p>}
      {ar.doc && en.doc && (
        <div className="space-y-1">
          <Attribution doc={ar.doc} label={t.source} />
          <Attribution doc={en.doc} label={t.source} translationLabel={t.translationOf} />
        </div>
      )}
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
